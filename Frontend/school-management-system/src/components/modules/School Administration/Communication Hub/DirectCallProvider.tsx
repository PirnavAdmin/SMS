import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
  Headphones,
  UserPlus,
  Search,
  X,
  Users,
  Check
} from 'lucide-react';
import SimplePeer, { SimplePeerSignalData } from '@thaunknown/simple-peer';
import { useAuth } from '../../../../context/AuthContext';
import { useToast } from '../../../../context/ToastContext';
import {
  ChatContact,
  ChatMessage,
  IncomingCallInfo,
  fetchChatContactsApi,
  initiateDirectCallApi,
  pollIncomingCallApi,
  getCallStatusApi,
  sendCallSignalApi,
  sortContactsByRecency
} from '../../../../api/chatApi';
import {
  acquireCallMedia,
  createCallPeer,
  createMixMinusAudioTrack,
  feedSignalToPeer,
  loadRtcConfiguration,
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

interface CallParticipantUI {
  legId: string;
  callId?: string;
  peerId: string;
  peerName: string;
  peerRole: string;
  phase: 'calling' | 'connecting' | 'connected';
  connectionLabel: string;
  remoteStream: MediaStream | null;
  hasRemoteVideo: boolean;
  hasRemoteAudio: boolean;
  remoteAudioLevel: number;
  isAudioPlaybackBlocked: boolean;
}

interface CallLegRuntime {
  legId: string;
  callId?: string;
  peerId: string;
  peerName: string;
  peerRole: string;
  isOutgoing: boolean;
  offerSdp?: string;
  phase: 'calling' | 'connecting' | 'connected';
  connectionLabel: string;
  peer: SimplePeer | null;
  outboundStream: MediaStream | null;
  currentOutboundAudioTrack: MediaStreamTrack | null;
  remoteStream: MediaStream | null;
  hasRemoteVideo: boolean;
  hasRemoteAudio: boolean;
  remoteAudioLevel: number;
  isAudioPlaybackBlocked: boolean;
  queuedLocalIce: RTCIceCandidateInit[];
  pendingRemoteIce: string[];
  remoteIceIndex: number;
  appliedAnswer: boolean;
  stopRemoteMeter?: () => void;
  mixCleanup?: () => void;
  mixedAudioTrack?: MediaStreamTrack | null;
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
  addParticipantToCall: (contact: Pick<ChatContact, 'id' | 'name' | 'role'>) => Promise<void>;
  isInCall: boolean;
}

const DirectCallContext = createContext<DirectCallContextValue>({
  startDirectCall: async () => null,
  addParticipantToCall: async () => {},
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

const getInitials = (name: string): string =>
  (name || 'U')
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/**
 * Memoized <video> element that binds `srcObject` only when the MediaStream reference changes,
 * preventing continuous blinking during 90ms audio-meter and 1s call-timer re-renders.
 */
const CallVideoView = React.memo<{
  stream: MediaStream | null;
  muted?: boolean;
  className?: string;
}>(({ stream, muted = true, className }) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
      if (stream) {
        el.play().catch(() => {});
      }
    }
  }, [stream]);

  return <video ref={videoRef} autoPlay muted={muted} playsInline className={className} />;
});

/**
 * Memoized hidden <audio> element that registers itself stably per legId without
 * churning refs on re-render.
 */
const CallAudioView = React.memo<{
  legId: string;
  registerAudioEl: (legId: string, el: HTMLAudioElement | null) => void;
}>(({ legId, registerAudioEl }) => {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    registerAudioEl(legId, audioRef.current);
    return () => {
      registerAudioEl(legId, null);
    };
  }, [legId, registerAudioEl]);

  return <audio ref={audioRef} autoPlay playsInline className="sr-only" />;
});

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
  const [participants, setParticipants] = useState<CallParticipantUI[]>([]);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [hasLocalMic, setHasLocalMic] = useState(true);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [audioOutputs, setAudioOutputs] = useState<AudioOutputDevice[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>('');
  const [isRetryingMic, setIsRetryingMic] = useState(false);

  // WhatsApp-style "Add user to call" drawer state
  const [showAddUserPicker, setShowAddUserPicker] = useState(false);
  const [availableContacts, setAvailableContacts] = useState<ChatContact[]>([]);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [addRoleFilter, setAddRoleFilter] = useState<'all' | 'staff' | 'student' | 'parent' | 'admin'>('all');
  const [addClassFilter, setAddClassFilter] = useState<string>('all');
  const [loadingAddContacts, setLoadingAddContacts] = useState(false);
  const [addContactSearch, setAddContactSearch] = useState('');

  const legsRef = useRef<Map<string, CallLegRuntime>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const [localMediaStream, setLocalMediaStream] = useState<MediaStream | null>(null);
  const remoteAudioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());

  const registerAudioEl = useCallback((legId: string, el: HTMLAudioElement | null) => {
    if (el) {
      remoteAudioRefs.current.set(legId, el);
    } else {
      remoteAudioRefs.current.delete(legId);
    }
  }, []);

  const silentCleanupRef = useRef<(() => void) | null>(null);
  const stopLocalMeterRef = useRef<(() => void) | null>(null);
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());
  const notificationRef = useRef<Notification | null>(null);
  const phaseRef = useRef<CallPhase>('idle');
  const elapsedRef = useRef(0);
  const ringTimerRef = useRef<number | null>(null);
  const selectedSinkIdRef = useRef<string>('');
  const isMutedRef = useRef(false);

  const isPhaseIdle = () => phaseRef.current === 'idle';

  phaseRef.current = callPhase;
  elapsedRef.current = elapsedSeconds;
  selectedSinkIdRef.current = selectedSinkId;
  isMutedRef.current = isMuted;

  const normalizedRole = (role || '').toLowerCase().replace(/[\s_-]+/g, '');
  const normalizedUserRole = (user?.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  const isSuperAdmin = normalizedRole === 'superadmin' || normalizedUserRole === 'superadmin';

  const syncParticipantsState = useCallback(() => {
    const list: CallParticipantUI[] = Array.from(legsRef.current.values()).map(leg => ({
      legId: leg.legId,
      callId: leg.callId,
      peerId: leg.peerId,
      peerName: leg.peerName,
      peerRole: leg.peerRole,
      phase: leg.phase,
      connectionLabel: leg.connectionLabel,
      remoteStream: leg.remoteStream,
      hasRemoteVideo: leg.hasRemoteVideo,
      hasRemoteAudio: leg.hasRemoteAudio,
      remoteAudioLevel: leg.remoteAudioLevel,
      isAudioPlaybackBlocked: leg.isAudioPlaybackBlocked
    }));
    setParticipants(list);

    if (list.length > 0 && phaseRef.current !== 'ringing_incoming' && phaseRef.current !== 'idle') {
      const anyConnected = list.some(p => p.phase === 'connected');
      const anyConnecting = list.some(p => p.phase === 'connecting');
      const nextPhase: CallPhase = anyConnected ? 'connected' : anyConnecting ? 'connecting' : 'calling';
      phaseRef.current = nextPhase;
      setCallPhase(nextPhase);
    }
  }, []);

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

  const attachLocalAndRemoteVideo = useCallback(() => {
    setLocalMediaStream(localStreamRef.current);
    syncParticipantsState();
  }, [syncParticipantsState]);

  /**
   * Rebuild Web Audio mix-minus outbound tracks whenever a participant joins or leaves.
   * - 1-on-1 call: sends raw microphone track directly.
   * - 2+ participants: each peer receives (localMic + all other peers' audio),
   *   preventing echo while allowing all call participants to hear each other.
   */
  const rebuildOutboundMixes = useCallback(() => {
    const legs = Array.from(legsRef.current.values());
    const rawLocalStream = localStreamRef.current;
    const rawLocalAudioTrack = rawLocalStream?.getAudioTracks()[0] || null;

    if (legs.length <= 1) {
      for (const leg of legs) {
        leg.mixCleanup?.();
        leg.mixCleanup = undefined;
        leg.mixedAudioTrack?.stop();
        leg.mixedAudioTrack = null;

        if (
          rawLocalAudioTrack &&
          leg.peer &&
          !leg.peer.destroyed &&
          leg.outboundStream &&
          leg.currentOutboundAudioTrack &&
          leg.currentOutboundAudioTrack !== rawLocalAudioTrack
        ) {
          try {
            leg.peer.replaceTrack(leg.currentOutboundAudioTrack, rawLocalAudioTrack, leg.outboundStream);
            leg.currentOutboundAudioTrack = rawLocalAudioTrack;
          } catch {}
        }
      }
      return;
    }

    for (const leg of legs) {
      if (!leg.peer || leg.peer.destroyed || !leg.outboundStream || !leg.currentOutboundAudioTrack) {
        continue;
      }

      const otherRemoteStreams = legs
        .filter(other => other.legId !== leg.legId && other.remoteStream && other.remoteStream.getAudioTracks().length > 0)
        .map(other => other.remoteStream as MediaStream);

      leg.mixCleanup?.();
      leg.mixCleanup = undefined;
      leg.mixedAudioTrack?.stop();
      leg.mixedAudioTrack = null;

      if (otherRemoteStreams.length === 0) {
        if (rawLocalAudioTrack && leg.currentOutboundAudioTrack !== rawLocalAudioTrack) {
          try {
            leg.peer.replaceTrack(leg.currentOutboundAudioTrack, rawLocalAudioTrack, leg.outboundStream);
            leg.currentOutboundAudioTrack = rawLocalAudioTrack;
          } catch {}
        }
        continue;
      }

      const mix = createMixMinusAudioTrack(rawLocalStream, otherRemoteStreams);
      if (mix.track) {
        try {
          leg.peer.replaceTrack(leg.currentOutboundAudioTrack, mix.track, leg.outboundStream);
          leg.currentOutboundAudioTrack = mix.track;
          leg.mixedAudioTrack = mix.track;
          leg.mixCleanup = mix.cleanup;
        } catch {
          mix.cleanup();
        }
      } else {
        mix.cleanup();
      }
    }
  }, []);

  const activateLegAudioPlayback = useCallback(
    async (leg: CallLegRuntime) => {
      if (!leg.remoteStream) return;
      const audioTracks = leg.remoteStream.getAudioTracks();
      leg.hasRemoteAudio = audioTracks.length > 0;
      if (audioTracks.length === 0) {
        syncParticipantsState();
        return;
      }

      const audioEl = remoteAudioRefs.current.get(leg.legId) || null;
      const { playing, blockedByAutoplay } = await playRemoteAudioStream(
        audioEl,
        leg.remoteStream,
        selectedSinkIdRef.current || undefined
      );

      leg.isAudioPlaybackBlocked = blockedByAutoplay;
      if (playing) {
        leg.stopRemoteMeter?.();
        leg.stopRemoteMeter = startStreamAudioLevelMonitor(leg.remoteStream, level => {
          leg.remoteAudioLevel = level;
          setParticipants(prev =>
            prev.map(p => (p.legId === leg.legId ? { ...p, remoteAudioLevel: level } : p))
          );
        });
      }
      syncParticipantsState();
    },
    [syncParticipantsState]
  );

  useEffect(() => {
    attachLocalAndRemoteVideo();
    legsRef.current.forEach(leg => {
      if (leg.remoteStream && !leg.hasRemoteAudio) {
        void activateLegAudioPlayback(leg);
      }
    });
  }, [callPhase, isMinimized, participants.length, attachLocalAndRemoteVideo, activateLegAudioPlayback]);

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

  const teardownLegResources = useCallback((leg: CallLegRuntime) => {
    leg.stopRemoteMeter?.();
    leg.stopRemoteMeter = undefined;
    leg.mixCleanup?.();
    leg.mixCleanup = undefined;
    leg.mixedAudioTrack?.stop();
    leg.mixedAudioTrack = null;

    if (leg.peer) {
      const peer = leg.peer;
      leg.peer = null;
      try {
        peer.removeAllListeners();
        peer.destroy();
      } catch {}
    }

    const audioEl = remoteAudioRefs.current.get(leg.legId);
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.srcObject = null;
      } catch {}
      remoteAudioRefs.current.delete(leg.legId);
    }
    leg.remoteStream = null;
  }, []);

  const cleanupMediaAndPeer = useCallback(() => {
    stopRingtone();
    closeIncomingNotification();

    stopLocalMeterRef.current?.();
    stopLocalMeterRef.current = null;
    silentCleanupRef.current?.();
    silentCleanupRef.current = null;

    legsRef.current.forEach(leg => teardownLegResources(leg));
    legsRef.current.clear();

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => {
        try {
          t.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }
    setLocalMediaStream(null);

    phaseRef.current = 'idle';
    setCallPhase('idle');
    setActiveCall(null);
    setParticipants([]);
    setIsMinimized(false);
    setIsMuted(false);
    setIsVideoEnabled(true);
    setElapsedSeconds(0);
    setHasLocalMic(true);
    setLocalAudioLevel(0);
    setShowAddUserPicker(false);
    setAddContactSearch('');
    setAddRoleFilter('all');
    setAddClassFilter('all');

    window.dispatchEvent(new Event('chat_call_updated'));
  }, [closeIncomingNotification, stopRingtone, teardownLegResources]);

  const removeParticipantLeg = useCallback(
    async (legId: string, notifyServer = true, toastMessage?: string) => {
      const leg = legsRef.current.get(legId);
      if (!leg) return;

      const callId = leg.callId;
      if (callId) {
        dismissedCallIdsRef.current.add(callId);
      }

      teardownLegResources(leg);
      legsRef.current.delete(legId);

      if (toastMessage) {
        addToast('info', 'Participant Update', toastMessage);
      }

      if (legsRef.current.size === 0) {
        cleanupMediaAndPeer();
      } else {
        rebuildOutboundMixes();
        syncParticipantsState();
      }

      if (notifyServer && callId) {
        try {
          await sendCallSignalApi(callId, { type: 'end', durationSeconds: elapsedRef.current });
          window.dispatchEvent(new Event('chat_call_updated'));
          window.dispatchEvent(new Event('chat_unread_updated'));
        } catch {}
      }
    },
    [addToast, cleanupMediaAndPeer, rebuildOutboundMixes, syncParticipantsState, teardownLegResources]
  );

  // Outgoing / Incoming ringtone (only while primary outgoing/incoming call is ringing)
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
    const activeCallIds: string[] = [];
    legsRef.current.forEach(leg => {
      if (leg.callId) {
        activeCallIds.push(leg.callId);
        dismissedCallIdsRef.current.add(leg.callId);
      }
    });
    if (activeCall?.callId && !activeCallIds.includes(activeCall.callId)) {
      activeCallIds.push(activeCall.callId);
      dismissedCallIdsRef.current.add(activeCall.callId);
    }

    const secs = elapsedRef.current;
    cleanupMediaAndPeer();

    if (activeCallIds.length > 0) {
      await Promise.allSettled(
        activeCallIds.map(id => sendCallSignalApi(id, { type: 'end', durationSeconds: secs }))
      );
      window.dispatchEvent(new Event('chat_call_updated'));
      window.dispatchEvent(new Event('chat_unread_updated'));
    }
  }, [activeCall?.callId, cleanupMediaAndPeer]);

  const bindLegPeerLifecycle = useCallback(
    (leg: CallLegRuntime, peer: SimplePeer) => {
      const handleRemoteStream = (stream: MediaStream) => {
        if (legsRef.current.get(leg.legId)?.peer !== peer) return;
        leg.remoteStream = stream;
        if (stream.getVideoTracks().length > 0) {
          leg.hasRemoteVideo = true;
        }
        attachLocalAndRemoteVideo();
        void activateLegAudioPlayback(leg);
        if (legsRef.current.size > 1) {
          rebuildOutboundMixes();
        }

        stream.onaddtrack = () => {
          if (stream.getVideoTracks().length > 0) {
            leg.hasRemoteVideo = true;
          }
          attachLocalAndRemoteVideo();
          void activateLegAudioPlayback(leg);
          if (legsRef.current.size > 1) {
            rebuildOutboundMixes();
          }
        };
      };

      peer.on('stream', handleRemoteStream);

      peer.on('track', (track: MediaStreamTrack, stream: MediaStream) => {
        if (legsRef.current.get(leg.legId)?.peer !== peer) return;
        const targetStream = stream || leg.remoteStream || new MediaStream();
        if (!targetStream.getTracks().some(t => t.id === track.id)) {
          targetStream.addTrack(track);
        }
        if (track.kind === 'video') {
          leg.hasRemoteVideo = true;
        }
        track.onunmute = () => {
          void activateLegAudioPlayback(leg);
          if (legsRef.current.size > 1) {
            rebuildOutboundMixes();
          }
        };
        handleRemoteStream(targetStream);
      });

      peer.on('iceStateChange', (iceState: RTCIceConnectionState) => {
        if (legsRef.current.get(leg.legId)?.peer !== peer) return;
        if (iceState === 'checking') {
          leg.connectionLabel = 'Securing voice link...';
          syncParticipantsState();
        } else if (iceState === 'connected' || iceState === 'completed') {
          leg.phase = 'connected';
          leg.connectionLabel = 'Connected';
          syncParticipantsState();
          if (leg.remoteStream) {
            void activateLegAudioPlayback(leg);
          }
          if (legsRef.current.size > 1) {
            rebuildOutboundMixes();
          }
        } else if (iceState === 'disconnected') {
          leg.connectionLabel = 'Reconnecting audio...';
          syncParticipantsState();
        }
      });

      peer.on('connect', () => {
        if (legsRef.current.get(leg.legId)?.peer !== peer) return;
        leg.phase = 'connected';
        leg.connectionLabel = 'Connected';
        syncParticipantsState();
        if (leg.remoteStream) {
          void activateLegAudioPlayback(leg);
        }
        if (legsRef.current.size > 1) {
          rebuildOutboundMixes();
        }
      });

      peer.on('error', (err: Error & { code?: string }) => {
        if (legsRef.current.get(leg.legId)?.peer !== peer) return;
        const msg =
          err?.code === 'ERR_ICE_CONNECTION_FAILURE' || err?.code === 'ERR_CONNECTION_FAILURE'
            ? `Could not connect audio with ${leg.peerName}. Check network/TURN settings.`
            : err?.message || `Call with ${leg.peerName} was interrupted.`;
        addToast('error', 'Call Connection Issue', msg);
        void removeParticipantLeg(leg.legId, true);
      });

      if (peer._pc) {
        peer._pc.addEventListener('connectionstatechange', () => {
          if (legsRef.current.get(leg.legId)?.peer !== peer || !peer._pc) return;
          if (peer._pc.connectionState === 'connected') {
            leg.phase = 'connected';
            leg.connectionLabel = 'Connected';
            syncParticipantsState();
            if (leg.remoteStream) {
              void activateLegAudioPlayback(leg);
            }
          }
        });
      }
    },
    [activateLegAudioPlayback, addToast, attachLocalAndRemoteVideo, rebuildOutboundMixes, removeParticipantLeg, syncParticipantsState]
  );

  // Dial an outgoing leg (used both for initial 1-on-1 call and for WhatsApp-style Add User)
  const dialOutgoingLeg = useCallback(
    async (
      contact: Pick<ChatContact, 'id' | 'name' | 'role'>,
      callType: 'audio' | 'video',
      localStream: MediaStream
    ): Promise<ChatMessage | null> => {
      const legId = `LEG-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const rtcConfig = await loadRtcConfiguration();
      if (!rtcConfig.iceServers || rtcConfig.iceServers.length === 0) {
        addToast('warning', 'ICE Config Missing', 'No STUN/TURN servers configured; cross-network calls may not connect.');
      }
      const outboundStream = new MediaStream(localStream.getTracks());
      const rawAudioTrack = outboundStream.getAudioTracks()[0] || null;

      const peer = createCallPeer({
        initiator: true,
        callType,
        localStream: outboundStream,
        rtcConfig
      });

      const leg: CallLegRuntime = {
        legId,
        peerId: contact.id,
        peerName: contact.name,
        peerRole: contact.role,
        isOutgoing: true,
        phase: 'calling',
        connectionLabel: 'Ringing...',
        peer,
        outboundStream,
        currentOutboundAudioTrack: rawAudioTrack,
        remoteStream: null,
        hasRemoteVideo: false,
        hasRemoteAudio: false,
        remoteAudioLevel: 0,
        isAudioPlaybackBlocked: false,
        queuedLocalIce: [],
        pendingRemoteIce: [],
        remoteIceIndex: 0,
        appliedAnswer: false
      };

      legsRef.current.set(legId, leg);
      bindLegPeerLifecycle(leg, peer);
      syncParticipantsState();

      // Apply mix-minus immediately if other participants are already in the call
      if (legsRef.current.size > 1) {
        rebuildOutboundMixes();
      }

      let resolveInitialCall: ((val: { callId: string; chatMessage: ChatMessage | null } | null) => void) | null = null;
      const initialCallResultPromise = new Promise<{ callId: string; chatMessage: ChatMessage | null } | null>(
        resolve => {
          resolveInitialCall = resolve;
        }
      );
      let hasCreatedServerSession = false;

      peer.on('signal', async (signalData: SimplePeerSignalData) => {
        if (legsRef.current.get(legId)?.peer !== peer) return;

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

              if (isPhaseIdle() || peer.destroyed || !legsRef.current.has(legId)) {
                await sendCallSignalApi(res.callId, { type: 'end', durationSeconds: 0 }).catch(() => {});
                resolveInitialCall?.(null);
                return;
              }

              leg.callId = res.callId;
              setActiveCall(prev => (prev && !prev.callId ? { ...prev, callId: res.callId } : prev));
              syncParticipantsState();
              window.dispatchEvent(new Event('chat_call_updated'));

              if (leg.queuedLocalIce.length > 0 && leg.callId) {
                const targetCallId = leg.callId;
                const batch = leg.queuedLocalIce.splice(0, leg.queuedLocalIce.length);
                await Promise.allSettled(
                  batch.map(cand =>
                    sendCallSignalApi(targetCallId, {
                      type: 'ice',
                      candidate: JSON.stringify(cand)
                    })
                  )
                );
              }

              resolveInitialCall?.({ callId: res.callId, chatMessage: res.chatMessage || null });
            } catch (err: unknown) {
              const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
              addToast(
                'error',
                'Call Failed',
                apiErr?.response?.data?.message || apiErr?.message || `Unable to call ${contact.name}.`
              );
              await removeParticipantLeg(legId, false);
              resolveInitialCall?.(null);
            }
          } else if (leg.callId) {
            await sendCallSignalApi(leg.callId, {
              type: 'offer',
              sdp: JSON.stringify(signalData)
            }).catch(() => {});
          }
          return;
        }

        if ('candidate' in signalData && signalData.candidate) {
          const candidateObj = signalData.candidate as RTCIceCandidateInit;
          if (leg.callId) {
            await sendCallSignalApi(leg.callId, {
              type: 'ice',
              candidate: JSON.stringify(candidateObj)
            }).catch(() => {});
          } else {
            leg.queuedLocalIce.push(candidateObj);
          }
        }
      });

      const timeoutPromise = new Promise<null>(resolve => {
        window.setTimeout(() => resolve(null), 8000);
      });
      const result = await Promise.race([initialCallResultPromise, timeoutPromise]);
      return result?.chatMessage || null;
    },
    [addToast, bindLegPeerLifecycle, rebuildOutboundMixes, removeParticipantLeg, syncParticipantsState]
  );

  // Start outgoing call (WhatsApp / CallKeep flow)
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
      setIsMinimized(false);
      setIsMuted(false);
      setShowAddUserPicker(false);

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

        if (isPhaseIdle()) {
          cleanupMediaAndPeer();
          return null;
        }

        void refreshAudioOutputs();
        attachLocalAndRemoteVideo();

        return await dialOutgoingLeg(contact, callType, media.stream);
      } catch (err: unknown) {
        const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
        addToast('error', 'Call Failed', apiErr?.response?.data?.message || apiErr?.message || 'Unable to start direct call.');
        cleanupMediaAndPeer();
        return null;
      }
    },
    [addToast, attachLocalAndRemoteVideo, cleanupMediaAndPeer, dialOutgoingLeg, refreshAudioOutputs]
  );

  // Add another user directly into the ongoing call (WhatsApp-style "Add participant")
  const addParticipantToCall = useCallback(
    async (contact: Pick<ChatContact, 'id' | 'name' | 'role'>) => {
      if (phaseRef.current === 'idle' || phaseRef.current === 'ringing_incoming' || !activeCall) {
        addToast('warning', 'No Active Call', 'Start or accept a call before adding another user.');
        return;
      }

      const existingLegs = Array.from(legsRef.current.values());
      if (existingLegs.some(l => l.peerId.toLowerCase() === contact.id.toLowerCase())) {
        addToast('info', 'Already in Call', `${contact.name} is already part of this call.`);
        return;
      }

      if (existingLegs.some(l => l.phase === 'calling')) {
        addToast('info', 'Please Wait', 'Wait for the current ring to connect before adding another participant.');
        return;
      }

      if (!localStreamRef.current) {
        addToast('error', 'Call Audio Unavailable', 'Local call stream is not ready.');
        return;
      }

      setShowAddUserPicker(false);
      setAddContactSearch('');
      addToast('info', 'Adding Participant', `Calling ${contact.name} to join this call...`);
      await dialOutgoingLeg(contact, activeCall.callType, localStreamRef.current);
    },
    [activeCall, addToast, dialOutgoingLeg]
  );

  // Open WhatsApp-style Add User contact picker inside the active call
  const handleOpenAddUserPicker = async () => {
    if (showAddUserPicker) {
      setShowAddUserPicker(false);
      return;
    }

    const existingLegs = Array.from(legsRef.current.values());
    if (existingLegs.some(l => l.phase === 'calling')) {
      addToast('info', 'Connecting...', 'Wait for the current participant to pick up before adding another user.');
      return;
    }

    setShowAddUserPicker(true);
    setLoadingAddContacts(true);
    try {
      const res = await fetchChatContactsApi();
      if (res?.success && Array.isArray(res.data)) {
        setAvailableContacts(res.data);
      }
      if (Array.isArray(res?.classes)) {
        setAvailableClasses(res.classes);
      }
    } catch {
      addToast('error', 'Contacts Unavailable', 'Could not load contacts to add to the call.');
    } finally {
      setLoadingAddContacts(false);
    }
  };

  // Accept incoming call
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
      attachLocalAndRemoteVideo();

      const rtcConfig = await loadRtcConfiguration();
      const outboundStream = new MediaStream(media.stream.getTracks());
      const rawAudioTrack = outboundStream.getAudioTracks()[0] || null;
      const peer = createCallPeer({
        initiator: false,
        callType: effectiveCallType,
        localStream: outboundStream,
        rtcConfig
      });

      const existingIncomingLeg = Array.from(legsRef.current.values()).find(l => l.callId === activeId);
      const leg: CallLegRuntime = existingIncomingLeg || {
        legId: activeId,
        callId: activeId,
        peerId: activeCall.peerId,
        peerName: activeCall.peerName,
        peerRole: activeCall.peerRole,
        isOutgoing: false,
        offerSdp: activeCall.offerSdp,
        phase: 'connecting',
        connectionLabel: 'Connecting audio...',
        peer: null,
        outboundStream: null,
        currentOutboundAudioTrack: null,
        remoteStream: null,
        hasRemoteVideo: false,
        hasRemoteAudio: false,
        remoteAudioLevel: 0,
        isAudioPlaybackBlocked: false,
        queuedLocalIce: [],
        pendingRemoteIce: [],
        remoteIceIndex: 0,
        appliedAnswer: false
      };

      leg.phase = 'connecting';
      leg.connectionLabel = 'Connecting audio...';
      leg.peer = peer;
      leg.outboundStream = outboundStream;
      leg.currentOutboundAudioTrack = rawAudioTrack;
      legsRef.current.set(leg.legId, leg);

      bindLegPeerLifecycle(leg, peer);
      syncParticipantsState();

      peer.on('signal', async (signalData: SimplePeerSignalData) => {
        if (legsRef.current.get(leg.legId)?.peer !== peer) return;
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

      await sendCallSignalApi(activeId, { type: 'accept' }).catch(() => {});

      const ok = feedSignalToPeer(peer, activeCall.offerSdp);
      if (!ok) {
        throw new Error('Invalid call offer SDP received.');
      }

      while (leg.pendingRemoteIce.length > 0) {
        const rawCand = leg.pendingRemoteIce.shift();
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
    const activeId = activeCall?.callId;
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

  // Retry acquiring real microphone mid-call and hot-swap across all legs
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
      if (oldAudioTrack) {
        stream.removeTrack(oldAudioTrack);
      }
      stream.addTrack(newTrack);
      localStreamRef.current = stream;

      if (legsRef.current.size <= 1) {
        legsRef.current.forEach(leg => {
          if (leg.peer && !leg.peer.destroyed && leg.outboundStream) {
            if (leg.currentOutboundAudioTrack) {
              leg.peer.replaceTrack(leg.currentOutboundAudioTrack, newTrack, leg.outboundStream);
            } else {
              leg.peer.addTrack(newTrack, leg.outboundStream);
            }
            leg.currentOutboundAudioTrack = newTrack;
          }
        });
      } else {
        rebuildOutboundMixes();
      }

      oldAudioTrack?.stop();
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

  const handleEnableAllRemoteAudio = async () => {
    unlockAudioPlayback();
    for (const leg of legsRef.current.values()) {
      if (leg.remoteStream) {
        await activateLegAudioPlayback(leg);
      }
    }
  };

  const handleSelectAudioOutput = async (sinkId: string) => {
    setSelectedSinkId(sinkId);
    selectedSinkIdRef.current = sinkId;
    for (const leg of legsRef.current.values()) {
      if (leg.remoteStream) {
        await activateLegAudioPlayback(leg);
      }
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
          const incomingLeg: CallLegRuntime = {
            legId: inc.callId,
            callId: inc.callId,
            peerId: inc.callerId,
            peerName: inc.callerName,
            peerRole: inc.callerRole,
            isOutgoing: false,
            offerSdp: inc.offerSdp,
            phase: 'calling',
            connectionLabel: 'Incoming call...',
            peer: null,
            outboundStream: null,
            currentOutboundAudioTrack: null,
            remoteStream: null,
            hasRemoteVideo: false,
            hasRemoteAudio: false,
            remoteAudioLevel: 0,
            isAudioPlaybackBlocked: false,
            queuedLocalIce: [],
            pendingRemoteIce: [],
            remoteIceIndex: 0,
            appliedAnswer: false
          };

          legsRef.current.clear();
          legsRef.current.set(inc.callId, incomingLeg);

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
          phaseRef.current = 'ringing_incoming';
          setCallPhase('ringing_incoming');
          syncParticipantsState();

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

    void pollIncoming();
    const timer = window.setInterval(pollIncoming, 1200);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [isAuthenticated, user, isSuperAdmin, syncParticipantsState]);

  // Multi-leg active call signaling loop
  useEffect(() => {
    const activeId = activeCall?.callId;
    if (!activeId) return;

    let mounted = true;
    let inFlight = false;
    const ringingStartedAt = new Map<string, number>();
    const connectingStartedAt = new Map<string, number>();

    const syncAllLegs = async () => {
      if (!mounted || inFlight || isPhaseIdle()) return;

      const legsSnapshot = Array.from(legsRef.current.values()).filter(l => Boolean(l.callId));
      if (legsSnapshot.length === 0) return;

      inFlight = true;
      try {
        await Promise.all(
          legsSnapshot.map(async leg => {
            if (!mounted || isPhaseIdle() || !leg.callId) return;

            if (leg.phase === 'calling' && leg.isOutgoing) {
              if (!ringingStartedAt.has(leg.legId)) {
                ringingStartedAt.set(leg.legId, Date.now());
              }
              const started = ringingStartedAt.get(leg.legId) || Date.now();
              if (Date.now() - started > 45000) {
                if (legsRef.current.size <= 1) {
                  addToast('info', 'No Answer', `${leg.peerName} did not answer.`);
                  void handleEndCall();
                } else {
                  await removeParticipantLeg(leg.legId, true, `${leg.peerName} did not answer.`);
                }
                return;
              }
            }

            if (leg.phase === 'connecting') {
              if (!connectingStartedAt.has(leg.legId)) {
                connectingStartedAt.set(leg.legId, Date.now());
              }
              const connStarted = connectingStartedAt.get(leg.legId) || Date.now();
              if (Date.now() - connStarted > 12000 && leg.connectionLabel !== 'Still connecting — check firewall/TURN...') {
                leg.connectionLabel = 'Still connecting — check firewall/TURN...';
                syncParticipantsState();
              }
            }

            try {
              const res = await getCallStatusApi(leg.callId, leg.remoteIceIndex);
              if (!mounted || isPhaseIdle() || !legsRef.current.has(leg.legId)) return;

              if (res.status === 'declined') {
                await removeParticipantLeg(leg.legId, false, `${leg.peerName} declined the call.`);
                return;
              }
              if (res.status === 'ended') {
                const msg =
                  legsRef.current.size <= 1
                    ? `Call with ${leg.peerName} ended.`
                    : `${leg.peerName} left the call.`;
                await removeParticipantLeg(leg.legId, false, msg);
                return;
              }

              if (leg.isOutgoing && res.status === 'accepted' && leg.phase === 'calling') {
                leg.phase = 'connecting';
                leg.connectionLabel = 'Connecting audio...';
                syncParticipantsState();
              }

              const peer = leg.peer;

              if (leg.isOutgoing && res.answerSdp && !leg.appliedAnswer && peer && !peer.destroyed) {
                leg.appliedAnswer = true;
                feedSignalToPeer(peer, res.answerSdp);
                if (leg.phase === 'calling') {
                  leg.phase = 'connecting';
                  leg.connectionLabel = 'Connecting audio...';
                  syncParticipantsState();
                }
              }

              if (Array.isArray(res.iceCandidates) && res.iceCandidates.length > 0) {
                for (const rawCand of res.iceCandidates) {
                  if (peer && !peer.destroyed) {
                    feedSignalToPeer(peer, rawCand);
                  } else {
                    leg.pendingRemoteIce.push(rawCand);
                  }
                }
                leg.remoteIceIndex = res.totalIceCount;
              }
            } catch {
              // Retry next tick
            }
          })
        );
      } finally {
        inFlight = false;
      }
    };

    void syncAllLegs();
    const timer = window.setInterval(syncAllLegs, 400);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [activeCall?.callId, addToast, handleEndCall, removeParticipantLeg, syncParticipantsState]);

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

  const anyAudioPlaybackBlocked = useMemo(
    () => participants.some(p => p.isAudioPlaybackBlocked),
    [participants]
  );

  const anyInviteRinging = useMemo(
    () => participants.some(p => p.phase === 'calling'),
    [participants]
  );

  const roleCounts = useMemo(() => {
    let staff = 0;
    let student = 0;
    let parent = 0;
    let admin = 0;
    for (const c of availableContacts) {
      if (c.role === 'teacher') staff += 1;
      else if (c.role === 'student') student += 1;
      else if (c.role === 'parent') parent += 1;
      else if (c.role === 'admin') admin += 1;
    }
    return {
      all: availableContacts.length,
      staff,
      student,
      parent,
      admin
    };
  }, [availableContacts]);

  const filteredAddContacts = useMemo(() => {
    const q = addContactSearch.trim().toLowerCase();
    const filtered = availableContacts.filter(c => {
      if (addRoleFilter === 'staff' && c.role !== 'teacher') return false;
      if (addRoleFilter === 'student' && c.role !== 'student') return false;
      if (addRoleFilter === 'parent' && c.role !== 'parent') return false;
      if (addRoleFilter === 'admin' && c.role !== 'admin') return false;

      if (addClassFilter !== 'all' && (c.role === 'student' || c.role === 'parent')) {
        if ((c.className || '').toLowerCase() !== addClassFilter.toLowerCase()) {
          return false;
        }
      }

      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.role || '').toLowerCase().includes(q) ||
        (c.staffCategory || '').toLowerCase().includes(q) ||
        (c.className || '').toLowerCase().includes(q) ||
        (c.department || '').toLowerCase().includes(q) ||
        (c.employeeId || '').toLowerCase().includes(q) ||
        (c.admissionNo || '').toLowerCase().includes(q) ||
        (c.id || '').toLowerCase().includes(q)
      );
    });
    return sortContactsByRecency(filtered);
  }, [availableContacts, addContactSearch, addRoleFilter, addClassFilter]);

  const primaryParticipant = participants[0];
  const isGroupCall = participants.length > 1;
  const headerTitle = isGroupCall
    ? `${activeCall?.callType === 'video' ? 'Group Video Call' : 'Group Voice Call'} • ${participants.length + 1}`
    : activeCall?.callType === 'video'
    ? 'Direct Video Call'
    : 'Direct Voice Call';

  const summaryName = isGroupCall
    ? participants.map(p => p.peerName.split(' ')[0]).join(', ')
    : primaryParticipant?.peerName || activeCall?.peerName || 'Contact';

  return (
    <DirectCallContext.Provider
      value={{
        startDirectCall,
        addParticipantToCall,
        isInCall: callPhase !== 'idle'
      }}
    >
      {children}

      {/* Per-participant hidden audio playback elements */}
      {participants.map(p => (
        <CallAudioView key={`audio-${p.legId}`} legId={p.legId} registerAudioEl={registerAudioEl} />
      ))}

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
                {getInitials(activeCall.peerName)}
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
      {/* ACTIVE / OUTGOING CALL STAGE (MINIMIZABLE WHATSAPP / CALLKEEP OVERLAY)*/}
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
              <div className="text-xs font-extrabold truncate max-w-[160px]">{summaryName}</div>
              <div className="text-[10px] font-mono text-emerald-400">
                {callPhase === 'connected'
                  ? formatDuration(elapsedSeconds)
                  : primaryParticipant?.connectionLabel || 'Calling...'}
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
              className={`relative w-full transition-all duration-200 ${
                activeCall.callType === 'video'
                  ? showAddUserPicker
                    ? 'max-w-5xl h-[82dvh] max-h-[640px]'
                    : 'max-w-3xl h-[82dvh] max-h-[640px]'
                  : showAddUserPicker
                  ? 'max-w-3xl max-h-[88dvh] md:h-[520px]'
                  : 'max-w-md max-h-[88dvh]'
              } rounded-3xl bg-gradient-to-b from-slate-900 via-slate-950 to-black text-white border border-white/15 shadow-2xl overflow-hidden flex flex-col md:flex-row`}
            >
              {/* Left / Main Call Column */}
              <div className="flex-1 min-w-0 min-h-0 flex flex-col justify-between">
                {/* Top Bar with WhatsApp-style Add User & Minimize */}
                <div className="relative z-20 flex items-center justify-between px-4 pt-3.5 pb-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        callPhase === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 truncate">
                      {headerTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleOpenAddUserPicker()}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                        showAddUserPicker
                          ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                      title="Add students, staff, parents, or admins to this call"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add People</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMinimized(true)}
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                      title="Minimize"
                    >
                      <Minimize2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Actionable Audio / Mic Diagnostics Banners */}
                {(anyAudioPlaybackBlocked || !hasLocalMic) && (
                  <div className="relative z-20 mx-4 mb-2 space-y-2 shrink-0">
                    {anyAudioPlaybackBlocked && (
                      <button
                        type="button"
                        onClick={() => void handleEnableAllRemoteAudio()}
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
                          onClick={() => void handleRetryMicrophone()}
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

                {/* Center Stage: Video Grid/Feed OR Voice Stage */}
                {activeCall.callType === 'video' ? (
                  <div className="relative flex-1 min-h-0 flex items-center justify-center bg-black/40 p-2">
                    <div
                      className={`w-full h-full grid gap-2 ${
                        participants.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {participants.map(p => (
                        <div
                          key={p.legId}
                          className="relative w-full h-full rounded-2xl overflow-hidden bg-slate-900/80 border border-white/10 flex items-center justify-center"
                        >
                          <CallVideoView
                            stream={p.remoteStream}
                            muted
                            className={`w-full h-full object-cover ${p.hasRemoteVideo ? 'block' : 'hidden'}`}
                          />
                          {!p.hasRemoteVideo && (
                            <div className="flex flex-col items-center justify-center text-center p-4 space-y-2.5">
                              <div className="relative">
                                {p.phase === 'calling' && (
                                  <span className="absolute -inset-3 rounded-full bg-sky-500/25 animate-ping" />
                                )}
                                <div className="relative w-20 h-20 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-xl font-black shadow-2xl">
                                  {getInitials(p.peerName)}
                                </div>
                              </div>
                              <h3 className="text-base font-extrabold">{p.peerName}</h3>
                              <p className="text-xs font-semibold text-sky-300">
                                {p.phase === 'connected' ? formatDuration(elapsedSeconds) : p.connectionLabel}
                              </p>
                            </div>
                          )}

                          <div className="absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-xl bg-black/55 backdrop-blur-md border border-white/10 flex items-center gap-2">
                            <div>
                              <div className="text-[11px] font-extrabold leading-tight">{p.peerName}</div>
                              <div className="text-[10px] font-mono text-emerald-400">
                                {p.phase === 'connected' ? formatDuration(elapsedSeconds) : p.connectionLabel}
                              </div>
                            </div>
                            {isGroupCall && (
                              <button
                                type="button"
                                onClick={() => void removeParticipantLeg(p.legId, true)}
                                className="p-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white cursor-pointer"
                                title={`Remove ${p.peerName}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Local Camera PiP */}
                    <div className="absolute bottom-3 right-3 w-24 sm:w-36 aspect-[3/4] sm:aspect-video rounded-2xl overflow-hidden border border-white/25 bg-slate-900 shadow-xl z-20">
                      <CallVideoView
                        stream={localMediaStream}
                        muted
                        className={`w-full h-full object-cover scale-x-[-1] ${isVideoEnabled ? 'block' : 'hidden'}`}
                      />
                      {!isVideoEnabled && (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <VideoOff className="w-5 h-5" />
                        </div>
                      )}
                    </div>
                  </div>
                ) : isGroupCall ? (
                  <div className="flex-1 min-h-0 flex flex-col justify-between py-3 px-4 space-y-2.5">
                    <div className="text-center shrink-0">
                      <div className="text-sm font-mono font-bold text-emerald-400">
                        {callPhase === 'connected' ? formatDuration(elapsedSeconds) : 'Connecting group call...'}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        You + {participants.length} participant{participants.length > 1 ? 's' : ''}
                      </p>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                      {participants.map(p => (
                        <div
                          key={p.legId}
                          className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-white/5 border border-white/10"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              {p.phase === 'calling' && (
                                <span className="absolute -inset-1 rounded-full bg-sky-500/30 animate-ping" />
                              )}
                              <div className="relative w-10 h-10 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-600 flex items-center justify-center text-xs font-black">
                                {getInitials(p.peerName)}
                              </div>
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">{p.peerName}</div>
                              <div className="text-[10px] text-slate-400 capitalize flex items-center gap-1.5">
                                <span>{p.peerRole}</span>
                                <span>•</span>
                                <span className={p.phase === 'connected' ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                                  {p.phase === 'connected' ? 'Connected' : p.connectionLabel}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="w-10 h-1.5 rounded-full bg-white/10 overflow-hidden" title="Participant voice level">
                              <div
                                className="h-full bg-sky-400 transition-all duration-75"
                                style={{ width: `${Math.round(p.remoteAudioLevel * 100)}%` }}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => void removeParticipantLeg(p.legId, true)}
                              className="p-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white transition-colors cursor-pointer"
                              title={`Disconnect ${p.peerName}`}
                            >
                              <PhoneOff className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-center gap-2 text-[10px] text-slate-300 bg-white/5 px-3 py-1.5 rounded-xl border border-white/10 shrink-0">
                      <Mic className={`w-3 h-3 ${isMuted || !hasLocalMic ? 'text-rose-400' : 'text-emerald-400'}`} />
                      <span>Your Mic</span>
                      <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-75"
                          style={{ width: `${Math.round((isMuted || !hasLocalMic ? 0 : localAudioLevel) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center py-5 px-4 space-y-3.5">
                    <div className="relative">
                      {(callPhase === 'calling' || callPhase === 'connected') && (
                        <span
                          className={`absolute -inset-4 rounded-full ${
                            callPhase === 'connected' ? 'bg-emerald-500/15 animate-pulse' : 'bg-sky-500/25 animate-ping'
                          }`}
                        />
                      )}
                      <div className="relative w-24 h-24 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-600 flex items-center justify-center text-2xl font-black shadow-2xl ring-4 ring-white/10">
                        {getInitials(primaryParticipant?.peerName || activeCall.peerName)}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-lg font-extrabold tracking-tight">
                        {primaryParticipant?.peerName || activeCall.peerName}
                      </h3>
                      <p className="text-xs text-slate-400 capitalize mt-0.5">
                        {primaryParticipant?.peerRole || activeCall.peerRole}
                      </p>
                      <p className="text-sm font-mono font-bold text-emerald-400 mt-1.5">
                        {callPhase === 'connected'
                          ? formatDuration(elapsedSeconds)
                          : primaryParticipant?.connectionLabel || 'Calling...'}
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
                          <Volume2
                            className={`w-3 h-3 ${primaryParticipant?.hasRemoteAudio ? 'text-sky-400' : 'text-slate-500'}`}
                          />
                          <span>Receiver</span>
                          <div className="w-10 h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-sky-400 transition-all duration-75"
                              style={{ width: `${Math.round((primaryParticipant?.remoteAudioLevel || 0) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Audio Output Selector (when browser supports multiple speakers/headsets) */}
                {audioOutputs.length > 1 && (
                  <div className="relative z-20 flex items-center justify-center gap-2 px-4 pb-2 shrink-0">
                    <Headphones className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <select
                      value={selectedSinkId}
                      onChange={e => void handleSelectAudioOutput(e.target.value)}
                      className="bg-white/10 text-white text-[11px] rounded-xl px-2.5 py-1 border border-white/15 max-w-[240px] truncate focus:outline-none"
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
                <div className="relative z-20 flex items-center justify-center gap-3.5 px-5 py-3.5 bg-black/40 backdrop-blur-md border-t border-white/10 shrink-0">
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

                  <button
                    type="button"
                    onClick={() => void handleOpenAddUserPicker()}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                      showAddUserPicker
                        ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                    title="Add User to Call"
                  >
                    <UserPlus className="w-5 h-5" />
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

              {/* Right Side Column: Wide WhatsApp-style "Add Everyone (Staff / Students / Parents / Admins)" Panel */}
              {showAddUserPicker && (
                <div className="w-full md:w-[360px] shrink-0 border-t md:border-t-0 md:border-l border-white/15 bg-slate-900/90 flex flex-col min-h-0 max-h-[42dvh] md:max-h-full p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-400">
                      <Users className="w-4 h-4" />
                      <span>Add Everyone to Call</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddUserPicker(false)}
                      className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer"
                      title="Close picker"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Role Filter Pills: Everyone, Staff, Students, Parents, Admins */}
                  <div className="flex items-center gap-1 flex-wrap shrink-0">
                    {(
                      [
                        { id: 'all', label: `All (${roleCounts.all})` },
                        { id: 'staff', label: `Staff (${roleCounts.staff})` },
                        { id: 'student', label: `Students (${roleCounts.student})` },
                        { id: 'parent', label: `Parents (${roleCounts.parent})` },
                        { id: 'admin', label: `Admins (${roleCounts.admin})` }
                      ] as const
                    ).map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAddRoleFilter(tab.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                          addRoleFilter === tab.id
                            ? 'bg-emerald-500 text-slate-950 shadow-sm'
                            : 'bg-white/10 hover:bg-white/15 text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Search + Class Filter */}
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={addContactSearch}
                        onChange={e => setAddContactSearch(e.target.value)}
                        placeholder="Search name, ID, class..."
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-white/10 border border-white/10 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    {availableClasses.length > 0 && (addRoleFilter === 'all' || addRoleFilter === 'student' || addRoleFilter === 'parent') && (
                      <select
                        value={addClassFilter}
                        onChange={e => setAddClassFilter(e.target.value)}
                        className="bg-white/10 text-white text-[11px] rounded-xl px-2 py-1.5 border border-white/10 max-w-[110px] truncate focus:outline-none"
                        aria-label="Filter by class"
                      >
                        <option value="all" className="bg-slate-900 text-white">All Classes</option>
                        {availableClasses.map(cls => (
                          <option key={cls} value={cls} className="bg-slate-900 text-white">
                            {cls}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Scrollable Contacts List (All Roles) */}
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
                    {loadingAddContacts ? (
                      <div className="py-8 text-center text-xs text-slate-400">Loading everyone...</div>
                    ) : filteredAddContacts.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">No matching users found.</div>
                    ) : (
                      filteredAddContacts.slice(0, 200).map(contact => {
                        const alreadyInCall = participants.some(
                          p => p.peerId.toLowerCase() === contact.id.toLowerCase()
                        );
                        const roleLabel =
                          contact.role === 'teacher'
                            ? contact.staffCategory || 'Staff'
                            : contact.role === 'student'
                            ? 'Student'
                            : contact.role === 'parent'
                            ? 'Parent'
                            : 'Admin';

                        return (
                          <div
                            key={contact.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="relative shrink-0">
                                <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-[11px] font-black text-white">
                                  {getInitials(contact.name)}
                                </div>
                                {contact.isOnline && (
                                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-900" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{contact.name}</div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {roleLabel}
                                  {contact.className ? ` • ${contact.className}${contact.section ? `-${contact.section}` : ''}` : ''}
                                  {contact.department ? ` • ${contact.department}` : ''}
                                </div>
                              </div>
                            </div>

                            {alreadyInCall ? (
                              <span className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-bold flex items-center gap-1 shrink-0">
                                <Check className="w-3 h-3" />
                                <span>In Call</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={anyInviteRinging}
                                onClick={() => void addParticipantToCall(contact)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shrink-0 transition-all active:scale-95"
                              >
                                <Phone className="w-3 h-3" />
                                <span>{anyInviteRinging ? 'Wait' : 'Call'}</span>
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      )}
    </DirectCallContext.Provider>
  );
};
