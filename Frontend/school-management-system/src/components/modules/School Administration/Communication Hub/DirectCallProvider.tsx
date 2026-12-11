import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Minimize2,
  Maximize2,
  PhoneIncoming,
  Volume2,
  AlertTriangle,
  RefreshCw,
  Headphones
} from 'lucide-react';
import SimplePeer, { SimplePeerSignalData } from '@thaunknown/simple-peer';
import { useAuth } from '../../../../context/AuthContext';
import { useToast } from '../../../../context/ToastContext';
import {
  ChatContact,
  ChatMessage,
  IncomingCallInfo,
  initiateDirectCallApi,
  pollIncomingCallApi,
  getCallStatusApi,
  sendCallSignalApi
} from '../../../../api/chatApi';
import {
  acquireCallMedia,
  createCallPeer,
  feedSignalToPeer,
  playRemoteAudioStream,
  startStreamAudioLevelMonitor
} from './callKeepEngine';

type CallPhase = 'idle' | 'calling' | 'ringing_incoming' | 'connecting' | 'connected';

interface ActiveCallMeta {
  callId?: string;
  peerId: string;
  peerName: string;
  peerRole: string;
  callType: 'audio' | 'video';
  isOutgoing: boolean;
  offerSdp?: string;
}

interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

interface DirectCallContextValue {
  startDirectCall: (
    contact: Pick<ChatContact, 'id' | 'name' | 'role'>,
    callType: 'audio' | 'video'
  ) => Promise<ChatMessage | null>;
  isInCall: boolean;
}

const DirectCallContext = createContext<DirectCallContextValue>({
  startDirectCall: async () => null,
  isInCall: false
});

export const useDirectCall = () => useContext(DirectCallContext);

const formatDuration = (seconds: number): string => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
};

/**
 * Unlock Web Audio playback inside a user gesture so incoming remote audio
 * and ringtones are never blocked by browser autoplay restrictions.
 */
const unlockAudioPlayback = () => {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    window.setTimeout(() => ctx.close().catch(() => {}), 300);
  } catch {
    // Ignore audio context errors
  }
};

export const DirectCallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user, role } = useAuth();
  const { addToast } = useToast();

  const [callPhase, setCallPhase] = useState<CallPhase>('idle');
  const [activeCall, setActiveCall] = useState<ActiveCallMeta | null>(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [hasRemoteAudio, setHasRemoteAudio] = useState(false);
  const [hasLocalMic, setHasLocalMic] = useState(true);
  const [isAudioPlaybackBlocked, setIsAudioPlaybackBlocked] = useState(false);
  const [connectionLabel, setConnectionLabel] = useState<string>('Connecting...');
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);
  const [audioOutputs, setAudioOutputs] = useState<AudioOutputDevice[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>('');
  const [isRetryingMic, setIsRetryingMic] = useState(false);

  const peerRef = useRef<SimplePeer | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const silentCleanupRef = useRef<(() => void) | null>(null);
  const stopLocalMeterRef = useRef<(() => void) | null>(null);
  const stopRemoteMeterRef = useRef<(() => void) | null>(null);

  const queuedLocalIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingRemoteIceRef = useRef<string[]>([]);
  const remoteIceIndexRef = useRef(0);
  const appliedAnswerRef = useRef(false);
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());
  const notificationRef = useRef<Notification | null>(null);

  const callIdRef = useRef<string | undefined>(undefined);
  const phaseRef = useRef<CallPhase>('idle');
  const elapsedRef = useRef(0);
  const ringTimerRef = useRef<number | null>(null);
  const selectedSinkIdRef = useRef<string>('');

  const isPhaseIdle = () => phaseRef.current === 'idle';

  phaseRef.current = callPhase;
  elapsedRef.current = elapsedSeconds;
  selectedSinkIdRef.current = selectedSinkId;

  const normalizedRole = (role || '').toLowerCase().replace(/[\s_-]+/g, '');
  const normalizedUserRole = (user?.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  const isSuperAdmin = normalizedRole === 'superadmin' || normalizedUserRole === 'superadmin';

  const stopRingtone = useCallback(() => {
    if (ringTimerRef.current !== null) {
      window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    }
  }, []);

  const closeIncomingNotification = useCallback(() => {
    if (notificationRef.current) {
      try {
        notificationRef.current.close();
      } catch {}
      notificationRef.current = null;
    }
  }, []);

  const playTonePulse = useCallback((freq1: number, freq2: number) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      gain.connect(ctx.destination);

      [freq1, freq2].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);
        osc.connect(gain);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.15);
      });

      window.setTimeout(() => ctx.close().catch(() => {}), 700);
    } catch {
      // Autoplay policies may block audio until user gesture
    }
  }, []);

  const refreshAudioOutputs = useCallback(async () => {
    if (!navigator?.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices
        .filter(d => d.kind === 'audiooutput' && d.deviceId)
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Speaker ${idx + 1}`
        }));
      setAudioOutputs(outputs);
    } catch {
      // Ignore enumerateDevices errors
    }
  }, []);

  const attachLocalAndRemoteMedia = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
  }, []);

  const activateRemoteAudioPlayback = useCallback(async (stream: MediaStream | null) => {
    if (!stream) return;
    const audioTracks = stream.getAudioTracks();
    setHasRemoteAudio(audioTracks.length > 0);
    if (audioTracks.length === 0) return;

    const { playing, blockedByAutoplay } = await playRemoteAudioStream(
      remoteAudioRef.current,
      stream,
      selectedSinkIdRef.current || undefined
    );

    setIsAudioPlaybackBlocked(blockedByAutoplay);
    if (playing) {
      stopRemoteMeterRef.current?.();
      stopRemoteMeterRef.current = startStreamAudioLevelMonitor(stream, setRemoteAudioLevel);
    }
  }, []);

  useEffect(() => {
    attachLocalAndRemoteMedia();
  }, [callPhase, isMinimized, hasRemoteVideo, attachLocalAndRemoteMedia]);

  // Unlock browser AudioContext once on first user pointer/key interaction
  useEffect(() => {
    const handleFirstGesture = () => {
      unlockAudioPlayback();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  const cleanupMediaAndPeer = useCallback(() => {
    stopRingtone();
    closeIncomingNotification();

    stopLocalMeterRef.current?.();
    stopLocalMeterRef.current = null;
    stopRemoteMeterRef.current?.();
    stopRemoteMeterRef.current = null;

    silentCleanupRef.current?.();
    silentCleanupRef.current = null;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => {
        try {
          t.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }

    if (peerRef.current) {
      const peer = peerRef.current;
      peerRef.current = null;
      try {
        peer.removeAllListeners();
        peer.destroy();
      } catch {}
    }

    if (remoteAudioRef.current) {
      try {
        remoteAudioRef.current.pause();
        remoteAudioRef.current.srcObject = null;
      } catch {}
    }

    remoteStreamRef.current = null;
    queuedLocalIceRef.current = [];
    pendingRemoteIceRef.current = [];
    remoteIceIndexRef.current = 0;
    appliedAnswerRef.current = false;
    callIdRef.current = undefined;

    phaseRef.current = 'idle';
    setCallPhase('idle');
    setActiveCall(null);
    setIsMinimized(false);
    setIsMuted(false);
    setIsVideoEnabled(true);
    setElapsedSeconds(0);
    setHasRemoteVideo(false);
    setHasRemoteAudio(false);
    setHasLocalMic(true);
    setIsAudioPlaybackBlocked(false);
    setConnectionLabel('Connecting...');
    setLocalAudioLevel(0);
    setRemoteAudioLevel(0);

    window.dispatchEvent(new Event('chat_call_updated'));
  }, [closeIncomingNotification, stopRingtone]);

  // Outgoing / Incoming ringtone
  useEffect(() => {
    stopRingtone();
    if (callPhase === 'ringing_incoming') {
      playTonePulse(523.25, 659.25);
      ringTimerRef.current = window.setInterval(() => playTonePulse(523.25, 659.25), 2100);
    } else if (callPhase === 'calling') {
      playTonePulse(440, 440);
      ringTimerRef.current = window.setInterval(() => playTonePulse(440, 440), 2500);
    }
    return () => stopRingtone();
  }, [callPhase, playTonePulse, stopRingtone]);

  // Connected duration timer
  useEffect(() => {
    if (callPhase !== 'connected') {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [callPhase]);

  const handleEndCall = useCallback(async () => {
    const activeId = callIdRef.current;
    const secs = elapsedRef.current;
    if (activeId) {
      dismissedCallIdsRef.current.add(activeId);
    }
    cleanupMediaAndPeer();
    if (activeId) {
      try {
        await sendCallSignalApi(activeId, { type: 'end', durationSeconds: secs });
        window.dispatchEvent(new Event('chat_call_updated'));
        window.dispatchEvent(new Event('chat_unread_updated'));
      } catch {}
    }
  }, [cleanupMediaAndPeer]);

  const bindPeerLifecycle = useCallback(
    (peer: SimplePeer, callType: 'audio' | 'video') => {
      const handleRemoteStream = (stream: MediaStream) => {
        remoteStreamRef.current = stream;
        if (stream.getVideoTracks().length > 0) {
          setHasRemoteVideo(true);
        }
        attachLocalAndRemoteMedia();
        void activateRemoteAudioPlayback(stream);

        stream.onaddtrack = () => {
          if (stream.getVideoTracks().length > 0) {
            setHasRemoteVideo(true);
          }
          attachLocalAndRemoteMedia();
          void activateRemoteAudioPlayback(stream);
        };
      };

      peer.on('stream', handleRemoteStream);

      peer.on('track', (track: MediaStreamTrack, stream: MediaStream) => {
        const targetStream = stream || remoteStreamRef.current || new MediaStream();
        if (!targetStream.getTracks().some(t => t.id === track.id)) {
          targetStream.addTrack(track);
        }
        if (track.kind === 'video') {
          setHasRemoteVideo(true);
        }
        track.onunmute = () => {
          void activateRemoteAudioPlayback(targetStream);
        };
        handleRemoteStream(targetStream);
      });

      peer.on('iceStateChange', (iceState: RTCIceConnectionState) => {
        if (peerRef.current !== peer) return;
        if (iceState === 'checking') {
          setConnectionLabel('Securing voice link...');
        } else if (iceState === 'connected' || iceState === 'completed') {
          setConnectionLabel('Connected');
          setCallPhase('connected');
          if (remoteStreamRef.current) {
            void activateRemoteAudioPlayback(remoteStreamRef.current);
          }
        } else if (iceState === 'disconnected') {
          setConnectionLabel('Reconnecting audio...');
        }
      });

      peer.on('connect', () => {
        if (peerRef.current !== peer) return;
        setConnectionLabel('Connected');
        setCallPhase('connected');
        if (remoteStreamRef.current) {
          void activateRemoteAudioPlayback(remoteStreamRef.current);
        }
      });

      peer.on('error', (err: Error & { code?: string }) => {
        if (peerRef.current !== peer) return;
        const msg =
          err?.code === 'ERR_ICE_CONNECTION_FAILURE' || err?.code === 'ERR_CONNECTION_FAILURE'
            ? 'Could not establish direct peer audio across networks. Check firewall/network or configure TURN.'
            : err?.message || 'Call connection interrupted.';
        addToast('error', 'Call Connection Issue', msg);
        void handleEndCall();
      });

      // Fallback monitor on underlying RTCPeerConnection for browsers that complete ICE before DataChannel
      if (peer._pc) {
        peer._pc.addEventListener('connectionstatechange', () => {
          if (peerRef.current !== peer || !peer._pc) return;
          if (peer._pc.connectionState === 'connected') {
            setConnectionLabel('Connected');
            setCallPhase('connected');
            if (remoteStreamRef.current) {
              void activateRemoteAudioPlayback(remoteStreamRef.current);
            }
          }
        });
      }

      if (callType === 'video') {
        setHasRemoteVideo(false);
      }
    },
    [activateRemoteAudioPlayback, addToast, attachLocalAndRemoteMedia, handleEndCall]
  );

  // Start outgoing call (CallKeep + SimplePeer flow)
  const startDirectCall = useCallback(
    async (
      contact: Pick<ChatContact, 'id' | 'name' | 'role'>,
      callType: 'audio' | 'video'
    ): Promise<ChatMessage | null> => {
      if (phaseRef.current !== 'idle') {
        addToast('warning', 'Call Active', 'Please end your current call before starting a new one.');
        return null;
      }

      unlockAudioPlayback();
      phaseRef.current = 'calling';

      setActiveCall({
        peerId: contact.id,
        peerName: contact.name,
        peerRole: contact.role,
        callType,
        isOutgoing: true
      });
      setCallPhase('calling');
      setConnectionLabel('Calling...');
      setIsMinimized(false);
      setIsMuted(false);

      try {
        const media = await acquireCallMedia(callType);
        localStreamRef.current = media.stream;
        silentCleanupRef.current = media.cleanupAudioContext || null;
        setHasLocalMic(media.hasRealMic);
        setIsVideoEnabled(media.hasRealCamera);
        if (media.warningMessage) {
          addToast('warning', 'Audio Notice', media.warningMessage);
        }

        if (media.hasRealMic) {
          stopLocalMeterRef.current = startStreamAudioLevelMonitor(media.stream, setLocalAudioLevel);
        }

        // Caller cancelled while permissions prompt was open
        if (isPhaseIdle()) {
          cleanupMediaAndPeer();
          return null;
        }

        void refreshAudioOutputs();
        attachLocalAndRemoteMedia();

        const peer = createCallPeer({
          initiator: true,
          callType,
          localStream: media.stream
        });
        peerRef.current = peer;
        queuedLocalIceRef.current = [];
        bindPeerLifecycle(peer, callType);

        let resolveInitialCall: ((val: { callId: string; chatMessage: ChatMessage | null } | null) => void) | null = null;
        const initialCallResultPromise = new Promise<{ callId: string; chatMessage: ChatMessage | null } | null>(
          resolve => {
            resolveInitialCall = resolve;
          }
        );
        let hasCreatedServerSession = false;

        peer.on('signal', async (signalData: SimplePeerSignalData) => {
          if (peerRef.current !== peer) return;

          if ('type' in signalData && signalData.type === 'offer' && 'sdp' in signalData) {
            if (!hasCreatedServerSession) {
              hasCreatedServerSession = true;
              try {
                const res = await initiateDirectCallApi({
                  receiverId: contact.id,
                  receiverName: contact.name,
                  receiverRole: contact.role,
                  callType,
                  offerSdp: JSON.stringify(signalData)
                });

                if (!res?.success || !res.callId) {
                  throw new Error(res?.message || 'Unable to place direct call.');
                }

                if (phaseRef.current === 'idle' || peer.destroyed) {
                  await sendCallSignalApi(res.callId, { type: 'end', durationSeconds: 0 }).catch(() => {});
                  resolveInitialCall?.(null);
                  return;
                }

                callIdRef.current = res.callId;
                setActiveCall(prev => (prev ? { ...prev, callId: res.callId } : prev));
                window.dispatchEvent(new Event('chat_call_updated'));

                // Flush all ICE candidates gathered while initiateDirectCallApi was in flight
                while (queuedLocalIceRef.current.length > 0) {
                  const cand = queuedLocalIceRef.current.shift();
                  if (cand && callIdRef.current) {
                    await sendCallSignalApi(callIdRef.current, {
                      type: 'ice',
                      candidate: JSON.stringify(cand)
                    }).catch(() => {});
                  }
                }

                resolveInitialCall?.({ callId: res.callId, chatMessage: res.chatMessage || null });
              } catch (err: unknown) {
                const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
                addToast('error', 'Call Failed', apiErr?.response?.data?.message || apiErr?.message || 'Unable to start direct call.');
                cleanupMediaAndPeer();
                resolveInitialCall?.(null);
              }
            } else if (callIdRef.current) {
              await sendCallSignalApi(callIdRef.current, {
                type: 'offer',
                sdp: JSON.stringify(signalData)
              }).catch(() => {});
            }
            return;
          }

          if ('candidate' in signalData && signalData.candidate) {
            const candidateObj = signalData.candidate as RTCIceCandidateInit;
            if (callIdRef.current) {
              await sendCallSignalApi(callIdRef.current, {
                type: 'ice',
                candidate: JSON.stringify(candidateObj)
              }).catch(() => {});
            } else {
              queuedLocalIceRef.current.push(candidateObj);
            }
          }
        });

        const timeoutPromise = new Promise<null>(resolve => {
          window.setTimeout(() => resolve(null), 8000);
        });
        const result = await Promise.race([initialCallResultPromise, timeoutPromise]);
        return result?.chatMessage || null;
      } catch (err: unknown) {
        const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
        addToast('error', 'Call Failed', apiErr?.response?.data?.message || apiErr?.message || 'Unable to start direct call.');
        cleanupMediaAndPeer();
        return null;
      }
    },
    [addToast, attachLocalAndRemoteMedia, bindPeerLifecycle, cleanupMediaAndPeer, refreshAudioOutputs]
  );

  // Accept incoming call (supports accepting video call as audio-only too)
  const handleAcceptIncomingCall = async (acceptAsAudioOnly = false) => {
    if (!activeCall?.callId || !activeCall.offerSdp) {
      addToast('error', 'Call Unavailable', 'Call session expired before answering.');
      cleanupMediaAndPeer();
      return;
    }

    unlockAudioPlayback();
    closeIncomingNotification();
    stopRingtone();

    const activeId = activeCall.callId;
    const effectiveCallType: 'audio' | 'video' = acceptAsAudioOnly ? 'audio' : activeCall.callType;

    setActiveCall(prev => (prev ? { ...prev, callType: effectiveCallType } : prev));
    phaseRef.current = 'connecting';
    setCallPhase('connecting');
    setConnectionLabel('Connecting audio...');

    try {
      const media = await acquireCallMedia(effectiveCallType);
      localStreamRef.current = media.stream;
      silentCleanupRef.current = media.cleanupAudioContext || null;
      setHasLocalMic(media.hasRealMic);
      setIsVideoEnabled(media.hasRealCamera);
      if (media.warningMessage) {
        addToast('warning', 'Microphone Notice', media.warningMessage);
      }

      if (media.hasRealMic) {
        stopLocalMeterRef.current = startStreamAudioLevelMonitor(media.stream, setLocalAudioLevel);
      }

      if (isPhaseIdle()) {
        cleanupMediaAndPeer();
        return;
      }

      void refreshAudioOutputs();
      attachLocalAndRemoteMedia();

      const peer = createCallPeer({
        initiator: false,
        callType: effectiveCallType,
        localStream: media.stream
      });
      peerRef.current = peer;
      bindPeerLifecycle(peer, effectiveCallType);

      peer.on('signal', async (signalData: SimplePeerSignalData) => {
        if (peerRef.current !== peer) return;
        if ('type' in signalData && signalData.type === 'answer' && 'sdp' in signalData) {
          await sendCallSignalApi(activeId, {
            type: 'answer',
            sdp: JSON.stringify(signalData)
          }).catch(() => {});
        } else if ('candidate' in signalData && signalData.candidate) {
          await sendCallSignalApi(activeId, {
            type: 'ice',
            candidate: JSON.stringify(signalData.candidate)
          }).catch(() => {});
        }
      });

      // Notify server immediately that call is accepted so caller stops ringing
      await sendCallSignalApi(activeId, { type: 'accept' }).catch(() => {});

      const ok = feedSignalToPeer(peer, activeCall.offerSdp);
      if (!ok) {
        throw new Error('Invalid call offer SDP received.');
      }

      // Flush any caller ICE candidates that arrived while the incoming modal was ringing
      while (pendingRemoteIceRef.current.length > 0) {
        const rawCand = pendingRemoteIceRef.current.shift();
        if (rawCand) {
          feedSignalToPeer(peer, rawCand);
        }
      }
    } catch (err: unknown) {
      const e = err as Error;
      addToast('error', 'Connection Failed', e?.message || 'Could not answer call.');
      await sendCallSignalApi(activeId, { type: 'decline' }).catch(() => {});
      cleanupMediaAndPeer();
    }
  };

  const handleDeclineIncomingCall = async () => {
    const activeId = callIdRef.current || activeCall?.callId;
    if (activeId) {
      dismissedCallIdsRef.current.add(activeId);
    }
    cleanupMediaAndPeer();
    if (activeId) {
      try {
        await sendCallSignalApi(activeId, { type: 'decline' });
        window.dispatchEvent(new Event('chat_call_updated'));
        window.dispatchEvent(new Event('chat_unread_updated'));
      } catch {}
    }
  };

  // Retry acquiring real microphone mid-call and hot-swap via replaceTrack (zero renegotiation)
  const handleRetryMicrophone = async () => {
    if (!navigator?.mediaDevices?.getUserMedia || isRetryingMic) return;
    setIsRetryingMic(true);
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });
      const newTrack = fresh.getAudioTracks()[0];
      if (!newTrack) {
        addToast('warning', 'Microphone Not Found', 'No microphone input track was returned by the browser.');
        return;
      }

      const stream = localStreamRef.current || new MediaStream();
      const oldAudioTrack = stream.getAudioTracks()[0];
      const peer = peerRef.current;

      if (peer && !peer.destroyed) {
        if (oldAudioTrack) {
          peer.replaceTrack(oldAudioTrack, newTrack, stream);
          stream.removeTrack(oldAudioTrack);
          oldAudioTrack.stop();
        } else {
          peer.addTrack(newTrack, stream);
        }
      }

      stream.addTrack(newTrack);
      localStreamRef.current = stream;
      silentCleanupRef.current?.();
      silentCleanupRef.current = null;

      stopLocalMeterRef.current?.();
      stopLocalMeterRef.current = startStreamAudioLevelMonitor(stream, setLocalAudioLevel);

      setHasLocalMic(true);
      setIsMuted(false);
      addToast('success', 'Microphone Active', 'Your voice is now live on the call.');
    } catch {
      addToast(
        'error',
        'Microphone Blocked',
        'Please allow microphone access in your browser address bar settings and try again.'
      );
    } finally {
      setIsRetryingMic(false);
    }
  };

  const handleEnableRemoteAudio = async () => {
    unlockAudioPlayback();
    if (remoteStreamRef.current) {
      await activateRemoteAudioPlayback(remoteStreamRef.current);
    }
  };

  const handleSelectAudioOutput = async (sinkId: string) => {
    setSelectedSinkId(sinkId);
    selectedSinkIdRef.current = sinkId;
    if (remoteStreamRef.current) {
      await activateRemoteAudioPlayback(remoteStreamRef.current);
    }
  };

  // Global background polling for incoming calls (anywhere in app)
  useEffect(() => {
    if (!isAuthenticated || !user || isSuperAdmin) return;

    let mounted = true;
    const pollIncoming = async () => {
      if (!mounted || phaseRef.current !== 'idle') return;
      try {
        const res = await pollIncomingCallApi();
        if (!mounted || phaseRef.current !== 'idle') return;
        const inc: IncomingCallInfo | null = res?.incomingCall || null;
        if (inc && inc.callId && !dismissedCallIdsRef.current.has(inc.callId)) {
          callIdRef.current = inc.callId;
          appliedAnswerRef.current = false;
          remoteIceIndexRef.current = 0;
          pendingRemoteIceRef.current = [];
          setActiveCall({
            callId: inc.callId,
            peerId: inc.callerId,
            peerName: inc.callerName,
            peerRole: inc.callerRole,
            callType: inc.callType === 'audio' ? 'audio' : 'video',
            isOutgoing: false,
            offerSdp: inc.offerSdp
          });
          setIsMinimized(false);
          setCallPhase('ringing_incoming');

          // Desktop CallKeep-style notification when tab is backgrounded
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
            try {
              const notif = new Notification(`Incoming ${inc.callType === 'video' ? 'Video' : 'Voice'} Call`, {
                body: `${inc.callerName} (${inc.callerRole}) is calling...`,
                tag: `call-${inc.callId}`,
                requireInteraction: true
              });
              notif.onclick = () => {
                window.focus();
                notif.close();
              };
              notificationRef.current = notif;
            } catch {}
          }
        }
      } catch {
        // Ignore transient network poll errors
      }
    };

    pollIncoming();
    const timer = window.setInterval(pollIncoming, 1200);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [isAuthenticated, user, isSuperAdmin]);

  // Active call signaling loop (does NOT restart on callPhase changes so ICE sync never stalls)
  useEffect(() => {
    const activeId = activeCall?.callId;
    if (!activeId) return;

    let mounted = true;
    let inFlight = false;
    const startedAt = Date.now();

    const syncCallState = async () => {
      if (!mounted || inFlight || phaseRef.current === 'idle') return;
      if (phaseRef.current === 'calling' && Date.now() - startedAt > 45000) {
        addToast('info', 'No Answer', `${activeCall.peerName} did not answer.`);
        void handleEndCall();
        return;
      }

      inFlight = true;
      try {
        const res = await getCallStatusApi(activeId, remoteIceIndexRef.current);
        if (!mounted || isPhaseIdle()) return;

        if (res.status === 'declined') {
          dismissedCallIdsRef.current.add(activeId);
          addToast('info', 'Call Declined', `${activeCall.peerName} declined the call.`);
          cleanupMediaAndPeer();
          window.dispatchEvent(new Event('chat_unread_updated'));
          return;
        }
        if (res.status === 'ended') {
          dismissedCallIdsRef.current.add(activeId);
          addToast('info', 'Call Ended', `Call with ${activeCall.peerName} ended.`);
          cleanupMediaAndPeer();
          window.dispatchEvent(new Event('chat_unread_updated'));
          return;
        }

        if (activeCall.isOutgoing && res.status === 'accepted' && phaseRef.current === 'calling') {
          setCallPhase('connecting');
          setConnectionLabel('Connecting audio...');
        }

        const peer = peerRef.current;

        if (activeCall.isOutgoing && res.answerSdp && !appliedAnswerRef.current && peer && !peer.destroyed) {
          appliedAnswerRef.current = true;
          feedSignalToPeer(peer, res.answerSdp);
          if (phaseRef.current === 'calling') {
            setCallPhase('connecting');
            setConnectionLabel('Connecting audio...');
          }
        }

        if (Array.isArray(res.iceCandidates) && res.iceCandidates.length > 0) {
          for (const rawCand of res.iceCandidates) {
            if (peer && !peer.destroyed) {
              feedSignalToPeer(peer, rawCand);
            } else {
              pendingRemoteIceRef.current.push(rawCand);
            }
          }
          remoteIceIndexRef.current = res.totalIceCount;
        }
      } catch {
        // Retry next tick
      } finally {
        inFlight = false;
      }
    };

    void syncCallState();
    const timer = window.setInterval(syncCallState, 400);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [activeCall?.callId, activeCall?.isOutgoing, activeCall?.peerName, addToast, cleanupMediaAndPeer, handleEndCall]);

  // Controls
  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream || !hasLocalMic) return;
    const nextMuted = !isMuted;
    stream.getAudioTracks().forEach(t => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  };

  const toggleVideo = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextEnabled = !isVideoEnabled;
    stream.getVideoTracks().forEach(t => {
      t.enabled = nextEnabled;
    });
    setIsVideoEnabled(nextEnabled);
  };

  useEffect(() => {
    return () => {
      cleanupMediaAndPeer();
    };
  }, [cleanupMediaAndPeer]);

  const initials = (activeCall?.peerName || 'U')
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <DirectCallContext.Provider value={{ startDirectCall, isInCall: callPhase !== 'idle' }}>
      {children}

      {/* Always-mounted non-display-none audio output element so browser never suspends voice playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />

      {/* ===================================================================== */}
      {/* INCOMING CALL NOTIFICATION MODAL (CALLKEEP / WHATSAPP STYLE)          */}
      {/* ===================================================================== */}
      {callPhase === 'ringing_incoming' && activeCall && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-[9999] rounded-3xl bg-slate-950/95 text-white border border-white/15 shadow-2xl p-4 sm:p-5 backdrop-blur-2xl animate-in slide-in-from-top-4 fade-in duration-200">
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <span className="absolute inset-0 rounded-2xl bg-emerald-500/40 animate-ping" />
              <div
                className={`relative w-12 h-12 rounded-2xl flex items-center justify-center text-sm font-black text-white shadow-lg ${
                  activeCall.callType === 'video'
                    ? 'bg-gradient-to-tr from-sky-500 to-indigo-600'
                    : 'bg-gradient-to-tr from-emerald-500 to-teal-600'
                }`}
              >
                {initials}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-400">
                <PhoneIncoming className="w-3 h-3 animate-bounce" />
                <span>Incoming {activeCall.callType === 'video' ? 'Video' : 'Voice'} Call</span>
              </div>
              <h4 className="text-sm sm:text-base font-extrabold truncate mt-0.5">{activeCall.peerName}</h4>
              <p className="text-[11px] text-slate-400 capitalize">{activeCall.peerRole}</p>
            </div>
          </div>

          <div className={`grid ${activeCall.callType === 'video' ? 'grid-cols-3' : 'grid-cols-2'} gap-2 mt-4`}>
            <button
              type="button"
              onClick={handleDeclineIncomingCall}
              className="py-2.5 px-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-rose-600/30 transition-all cursor-pointer active:scale-95"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Decline</span>
            </button>
            {activeCall.callType === 'video' && (
              <button
                type="button"
                onClick={() => handleAcceptIncomingCall(true)}
                className="py-2.5 px-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 border border-white/15 transition-all cursor-pointer active:scale-95"
                title="Answer with voice only"
              >
                <Phone className="w-4 h-4 text-emerald-400" />
                <span>Audio</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleAcceptIncomingCall(false)}
              className="py-2.5 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/30 transition-all cursor-pointer active:scale-95"
            >
              {activeCall.callType === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
              <span>Accept</span>
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ACTIVE / OUTGOING CALL STAGE (MINIMIZABLE CALLKEEP OVERLAY)           */}
      {/* ===================================================================== */}
      {(callPhase === 'calling' || callPhase === 'connecting' || callPhase === 'connected') && activeCall && (
        isMinimized ? (
          <div
            onClick={() => setIsMinimized(false)}
            className="fixed bottom-4 right-4 z-[9999] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-950/95 text-white border border-white/15 shadow-2xl backdrop-blur-xl cursor-pointer hover:bg-slate-900 transition-all animate-in slide-in-from-bottom-4"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                callPhase === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400 animate-ping'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate max-w-[140px]">{activeCall.peerName}</div>
              <div className="text-[10px] font-mono text-emerald-400">
                {callPhase === 'connected' ? formatDuration(elapsedSeconds) : connectionLabel}
              </div>
            </div>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                toggleMute();
              }}
              disabled={!hasLocalMic}
              className={`p-1.5 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
                isMuted ? 'bg-white text-slate-900' : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setIsMinimized(false);
              }}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Expand call"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                void handleEndCall();
              }}
              className="p-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
              title="End call"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
            <div
              className={`relative w-full ${
                activeCall.callType === 'video' ? 'max-w-3xl h-[80dvh] max-h-[640px]' : 'max-w-sm py-6 px-5'
              } rounded-3xl bg-gradient-to-b from-slate-900 via-slate-950 to-black text-white border border-white/15 shadow-2xl overflow-hidden flex flex-col justify-between`}
            >
              {/* Top Bar */}
              <div className="relative z-20 flex items-center justify-between px-4 pt-3 pb-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      callPhase === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    {activeCall.callType === 'video' ? 'Direct Video Call' : 'Direct Voice Call'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMinimized(true)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Minimize"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>

              {/* Actionable Audio / Mic Diagnostics Banners */}
              {(isAudioPlaybackBlocked || !hasLocalMic) && (
                <div className="relative z-20 mx-4 mb-2 space-y-2">
                  {isAudioPlaybackBlocked && (
                    <button
                      type="button"
                      onClick={handleEnableRemoteAudio}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-lg cursor-pointer animate-pulse"
                    >
                      <Volume2 className="w-4 h-4 shrink-0" />
                      <span>Tap to Enable Caller/Receiver Voice Audio</span>
                    </button>
                  )}
                  {!hasLocalMic && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                        <span className="truncate">Mic unavailable — other person cannot hear you</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRetryMicrophone}
                        disabled={isRetryingMic}
                        className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[10px] shrink-0 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isRetryingMic ? 'animate-spin' : ''}`} />
                        <span>Retry Mic</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Center Stage: Video Feed or Voice Avatar */}
              {activeCall.callType === 'video' ? (
                <div className="relative flex-1 min-h-0 flex items-center justify-center bg-black/40">
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${hasRemoteVideo ? 'block' : 'hidden'}`}
                  />
                  {!hasRemoteVideo && (
                    <div className="flex flex-col items-center justify-center text-center p-6 space-y-3">
                      <div className="relative">
                        {callPhase === 'calling' && (
                          <span className="absolute -inset-3 rounded-full bg-sky-500/25 animate-ping" />
                        )}
                        <div className="relative w-24 h-24 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-2xl font-black shadow-2xl">
                          {initials}
                        </div>
                      </div>
                      <h3 className="text-lg font-extrabold">{activeCall.peerName}</h3>
                      <p className="text-xs font-semibold text-sky-300">
                        {callPhase === 'connected' ? formatDuration(elapsedSeconds) : connectionLabel}
                      </p>
                    </div>
                  )}

                  {/* Local Camera PiP */}
                  <div className="absolute top-3 right-3 w-24 sm:w-36 aspect-[3/4] sm:aspect-video rounded-2xl overflow-hidden border border-white/25 bg-slate-900 shadow-xl z-20">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`w-full h-full object-cover scale-x-[-1] ${isVideoEnabled ? 'block' : 'hidden'}`}
                    />
                    {!isVideoEnabled && (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <VideoOff className="w-5 h-5" />
                      </div>
                    )}
                  </div>

                  {/* Overlay name & timer when remote video active */}
                  {hasRemoteVideo && (
                    <div className="absolute top-3 left-4 z-20 px-3 py-1.5 rounded-xl bg-black/50 backdrop-blur-md border border-white/10">
                      <div className="text-xs font-extrabold">{activeCall.peerName}</div>
                      <div className="text-[10px] font-mono text-emerald-400">
                        {callPhase === 'connected' ? formatDuration(elapsedSeconds) : connectionLabel}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center py-6 px-4 space-y-4">
                  <div className="relative">
                    {(callPhase === 'calling' || callPhase === 'connected') && (
                      <span
                        className={`absolute -inset-4 rounded-full ${
                          callPhase === 'connected' ? 'bg-emerald-500/15 animate-pulse' : 'bg-sky-500/25 animate-ping'
                        }`}
                      />
                    )}
                    <div className="relative w-24 h-24 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-600 flex items-center justify-center text-2xl font-black shadow-2xl ring-4 ring-white/10">
                      {initials}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold tracking-tight">{activeCall.peerName}</h3>
                    <p className="text-xs text-slate-400 capitalize mt-0.5">{activeCall.peerRole}</p>
                    <p className="text-sm font-mono font-bold text-emerald-400 mt-2">
                      {callPhase === 'connected' ? formatDuration(elapsedSeconds) : connectionLabel}
                    </p>
                  </div>

                  {/* Live Voice Activity Indicators */}
                  {callPhase === 'connected' && (
                    <div className="flex items-center justify-center gap-4 text-[10px] text-slate-300 bg-white/5 px-3.5 py-2 rounded-2xl border border-white/10">
                      <div className="flex items-center gap-1.5">
                        <Mic className={`w-3 h-3 ${isMuted || !hasLocalMic ? 'text-rose-400' : 'text-emerald-400'}`} />
                        <span>You</span>
                        <div className="w-10 h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-emerald-400 transition-all duration-75"
                            style={{ width: `${Math.round((isMuted || !hasLocalMic ? 0 : localAudioLevel) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="w-px h-3 bg-white/15" />
                      <div className="flex items-center gap-1.5">
                        <Volume2 className={`w-3 h-3 ${hasRemoteAudio ? 'text-sky-400' : 'text-slate-500'}`} />
                        <span>Receiver</span>
                        <div className="w-10 h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-sky-400 transition-all duration-75"
                            style={{ width: `${Math.round(remoteAudioLevel * 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Audio Output Selector (when browser supports multiple speakers/headsets) */}
              {audioOutputs.length > 1 && (
                <div className="relative z-20 flex items-center justify-center gap-2 px-4 pb-2">
                  <Headphones className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    value={selectedSinkId}
                    onChange={e => void handleSelectAudioOutput(e.target.value)}
                    className="bg-white/10 text-white text-[11px] rounded-xl px-2.5 py-1 border border-white/15 max-w-[220px] truncate focus:outline-none"
                    aria-label="Audio output device"
                  >
                    {audioOutputs.map(d => (
                      <option key={d.deviceId} value={d.deviceId} className="bg-slate-900 text-white">
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Bottom Call Control Bar */}
              <div className="relative z-20 flex items-center justify-center gap-4 px-5 py-4 bg-black/40 backdrop-blur-md border-t border-white/10">
                <button
                  type="button"
                  onClick={toggleMute}
                  disabled={!hasLocalMic}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 disabled:opacity-40 ${
                    isMuted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                  title={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                >
                  {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                {activeCall.callType === 'video' && (
                  <button
                    type="button"
                    onClick={toggleVideo}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                      !isVideoEnabled ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                    title={isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
                  >
                    {isVideoEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleEndCall()}
                  className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/40 transition-all cursor-pointer active:scale-95"
                  title="End Call"
                >
                  <PhoneOff className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        )
      )}
    </DirectCallContext.Provider>
  );
};
