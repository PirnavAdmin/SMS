import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  Phone, PhoneOff, Video, VideoOff, Mic, MicOff, Minimize2, Maximize2, PhoneIncoming
} from 'lucide-react';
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

interface DirectCallContextValue {
  startDirectCall: (contact: Pick<ChatContact, 'id' | 'name' | 'role'>, callType: 'audio' | 'video') => Promise<ChatMessage | null>;
  isInCall: boolean;
}

const DirectCallContext = createContext<DirectCallContextValue>({
  startDirectCall: async () => null,
  isInCall: false
});

export const useDirectCall = () => useContext(DirectCallContext);

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

const formatDuration = (seconds: number): string => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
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

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteIceIndexRef = useRef(0);
  const callIdRef = useRef<string | undefined>(undefined);
  const phaseRef = useRef<CallPhase>('idle');
  const elapsedRef = useRef(0);
  const ringTimerRef = useRef<number | null>(null);

  phaseRef.current = callPhase;
  elapsedRef.current = elapsedSeconds;

  const isSuperAdmin =
    (role || '').toLowerCase().includes('super') ||
    (user?.role || '').toLowerCase().includes('super');

  const stopRingtone = useCallback(() => {
    if (ringTimerRef.current !== null) {
      window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    }
  }, []);

  const playTonePulse = useCallback((freq1: number, freq2: number) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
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

  const attachStreamsToElements = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  }, []);

  useEffect(() => {
    attachStreamsToElements();
  }, [callPhase, isMinimized, hasRemoteVideo, attachStreamsToElements]);

  const cleanupMediaAndPeer = useCallback(() => {
    stopRingtone();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    remoteIceIndexRef.current = 0;
    callIdRef.current = undefined;
    setCallPhase('idle');
    setActiveCall(null);
    setIsMinimized(false);
    setIsMuted(false);
    setIsVideoEnabled(true);
    setElapsedSeconds(0);
    setHasRemoteVideo(false);
    window.dispatchEvent(new Event('chat_call_updated'));
  }, [stopRingtone]);

  // Subtle outgoing / incoming ring tone
  useEffect(() => {
    stopRingtone();
    if (callPhase === 'ringing_incoming') {
      playTonePulse(523.25, 659.25);
      ringTimerRef.current = window.setInterval(() => playTonePulse(523.25, 659.25), 2200);
    } else if (callPhase === 'calling') {
      playTonePulse(440, 440);
      ringTimerRef.current = window.setInterval(() => playTonePulse(440, 440), 2600);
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

  const acquireMedia = async (callType: 'audio' | 'video'): Promise<MediaStream | null> => {
    if (!navigator?.mediaDevices?.getUserMedia) {
      addToast('warning', 'Media Unavailable', 'Browser media devices are unavailable on this connection; connecting audio receive-only.');
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video'
      });
      setIsVideoEnabled(callType === 'video' && stream.getVideoTracks().length > 0);
      return stream;
    } catch {
      if (callType === 'video') {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setIsVideoEnabled(false);
          addToast('info', 'Camera Unavailable', 'Connected using microphone only.');
          return audioOnly;
        } catch {
          // Fallback to receive-only below
        }
      }
      addToast('info', 'Microphone Unavailable', 'Connecting call without local microphone input.');
      return null;
    }
  };

  const createPeerConnection = (callType: 'audio' | 'video', localStream: MediaStream | null): RTCPeerConnection => {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    if (localStream) {
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      if (callType === 'video') {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }
    }

    pc.ontrack = (event) => {
      event.streams[0]?.getTracks().forEach(track => {
        if (!remoteStream.getTracks().some(t => t.id === track.id)) {
          remoteStream.addTrack(track);
        }
      });
      if (event.track && !remoteStream.getTracks().some(t => t.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }
      if (event.track?.kind === 'video') {
        setHasRemoteVideo(true);
      }
      attachStreamsToElements();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && callIdRef.current) {
        sendCallSignalApi(callIdRef.current, {
          type: 'ice',
          candidate: JSON.stringify(event.candidate.toJSON())
        }).catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setCallPhase('connected');
      }
    };

    pcRef.current = pc;
    attachStreamsToElements();
    return pc;
  };

  const flushPendingIce = async (pc: RTCPeerConnection) => {
    while (pendingIceRef.current.length > 0) {
      const cand = pendingIceRef.current.shift();
      if (cand) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {}
      }
    }
  };

  // End active call from user action
  const handleEndCall = useCallback(async () => {
    const activeId = callIdRef.current;
    const secs = elapsedRef.current;
    cleanupMediaAndPeer();
    if (activeId) {
      try {
        await sendCallSignalApi(activeId, { type: 'end', durationSeconds: secs });
        window.dispatchEvent(new Event('chat_call_updated'));
        window.dispatchEvent(new Event('chat_unread_updated'));
      } catch {}
    }
  }, [cleanupMediaAndPeer]);

  // Start outgoing call (WhatsApp / Telegram flow)
  const startDirectCall = useCallback(async (
    contact: Pick<ChatContact, 'id' | 'name' | 'role'>,
    callType: 'audio' | 'video'
  ): Promise<ChatMessage | null> => {
    if (phaseRef.current !== 'idle') {
      addToast('warning', 'Call Active', 'Please end your current call before starting a new one.');
      return null;
    }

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

    try {
      const localStream = await acquireMedia(callType);
      localStreamRef.current = localStream;

      // If caller cancelled while media prompt was open
      if (phaseRef.current === 'idle') {
        localStream?.getTracks().forEach(t => t.stop());
        return null;
      }

      const pc = createPeerConnection(callType, localStream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const res = await initiateDirectCallApi({
        receiverId: contact.id,
        receiverName: contact.name,
        receiverRole: contact.role,
        callType,
        offerSdp: JSON.stringify(offer)
      });

      if (!res?.success || !res.callId) {
        throw new Error(res?.message || 'Unable to place direct call.');
      }

      callIdRef.current = res.callId;
      setActiveCall(prev => (prev ? { ...prev, callId: res.callId } : prev));
      attachStreamsToElements();
      window.dispatchEvent(new Event('chat_call_updated'));
      return res.chatMessage || null;
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Unable to start direct call.';
      addToast('error', 'Call Failed', msg);
      cleanupMediaAndPeer();
      return null;
    }
  }, [addToast, attachStreamsToElements, cleanupMediaAndPeer]);

  // Accept incoming call
  const handleAcceptIncomingCall = async () => {
    if (!activeCall?.callId || !activeCall.offerSdp) {
      addToast('error', 'Call Unavailable', 'Call session expired before answering.');
      cleanupMediaAndPeer();
      return;
    }

    const activeId = activeCall.callId;
    const cType = activeCall.callType;
    setCallPhase('connecting');

    try {
      const localStream = await acquireMedia(cType);
      localStreamRef.current = localStream;

      const pc = createPeerConnection(cType, localStream);
      await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(activeCall.offerSdp)));
      await flushPendingIce(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await sendCallSignalApi(activeId, {
        type: 'answer',
        sdp: JSON.stringify(answer)
      });

      setCallPhase('connected');
      attachStreamsToElements();
    } catch (err: any) {
      addToast('error', 'Connection Failed', err?.message || 'Could not answer call.');
      await sendCallSignalApi(activeId, { type: 'decline' }).catch(() => {});
      cleanupMediaAndPeer();
    }
  };

  // Decline incoming call
  const handleDeclineIncomingCall = async () => {
    const activeId = callIdRef.current || activeCall?.callId;
    cleanupMediaAndPeer();
    if (activeId) {
      try {
        await sendCallSignalApi(activeId, { type: 'decline' });
        window.dispatchEvent(new Event('chat_call_updated'));
        window.dispatchEvent(new Event('chat_unread_updated'));
      } catch {}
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
        if (inc && inc.callId) {
          callIdRef.current = inc.callId;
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
        }
      } catch {
        // Ignore transient network poll errors
      }
    };

    pollIncoming();
    const timer = window.setInterval(pollIncoming, 1500);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [isAuthenticated, user, isSuperAdmin]);

  // Active call signaling loop (offer/answer/ICE/status polling + 45s no-answer timeout)
  useEffect(() => {
    const activeId = activeCall?.callId;
    if (!activeId || callPhase === 'idle') return;

    let mounted = true;
    const startedAt = Date.now();

    const syncCallState = async () => {
      if (!mounted) return;
      if (phaseRef.current === 'calling' && Date.now() - startedAt > 45000) {
        addToast('info', 'No Answer', `${activeCall.peerName} did not answer.`);
        handleEndCall();
        return;
      }

      try {
        const res = await getCallStatusApi(activeId, remoteIceIndexRef.current);
        if (!mounted) return;

        if (res.status === 'declined') {
          addToast('info', 'Call Declined', `${activeCall.peerName} declined the call.`);
          cleanupMediaAndPeer();
          window.dispatchEvent(new Event('chat_unread_updated'));
          return;
        }
        if (res.status === 'ended') {
          addToast('info', 'Call Ended', `Call with ${activeCall.peerName} ended.`);
          cleanupMediaAndPeer();
          window.dispatchEvent(new Event('chat_unread_updated'));
          return;
        }

        const pc = pcRef.current;
        if (pc) {
          if (activeCall.isOutgoing && res.answerSdp && !pc.currentRemoteDescription) {
            await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(res.answerSdp)));
            await flushPendingIce(pc);
            setCallPhase('connected');
          }

          if (Array.isArray(res.iceCandidates) && res.iceCandidates.length > 0) {
            for (const rawCand of res.iceCandidates) {
              try {
                const parsed = JSON.parse(rawCand);
                if (pc.remoteDescription) {
                  await pc.addIceCandidate(new RTCIceCandidate(parsed));
                } else {
                  pendingIceRef.current.push(parsed);
                }
              } catch {}
            }
            remoteIceIndexRef.current = res.totalIceCount;
          }
        }
      } catch {
        // Retry next tick
      }
    };

    const timer = window.setInterval(syncCallState, 750);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [activeCall?.callId, activeCall?.isOutgoing, activeCall?.peerName, callPhase, addToast, cleanupMediaAndPeer, handleEndCall]);

  // Controls
  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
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

      {/* Hidden audio element for voice calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* ===================================================================== */}
      {/* INCOMING CALL NOTIFICATION MODAL (WHATSAPP / TELEGRAM STYLE)          */}
      {/* ===================================================================== */}
      {callPhase === 'ringing_incoming' && activeCall && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-[9999] rounded-3xl bg-slate-950/95 text-white border border-white/15 shadow-2xl p-4 sm:p-5 backdrop-blur-2xl animate-in slide-in-from-top-4 fade-in duration-200">
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <span className="absolute inset-0 rounded-2xl bg-emerald-500/40 animate-ping" />
              <div className={`relative w-12 h-12 rounded-2xl flex items-center justify-center text-sm font-black text-white shadow-lg ${
                activeCall.callType === 'video'
                  ? 'bg-gradient-to-tr from-sky-500 to-indigo-600'
                  : 'bg-gradient-to-tr from-emerald-500 to-teal-600'
              }`}>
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

          <div className="grid grid-cols-2 gap-2.5 mt-4">
            <button
              type="button"
              onClick={handleDeclineIncomingCall}
              className="py-2.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-rose-600/30 transition-all cursor-pointer active:scale-95"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Decline</span>
            </button>
            <button
              type="button"
              onClick={handleAcceptIncomingCall}
              className="py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/30 transition-all cursor-pointer active:scale-95"
            >
              {activeCall.callType === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
              <span>Accept</span>
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ACTIVE / OUTGOING CALL STAGE (MINIMIZABLE OVERLAY)                    */}
      {/* ===================================================================== */}
      {(callPhase === 'calling' || callPhase === 'connecting' || callPhase === 'connected') && activeCall && (
        isMinimized ? (
          <div
            onClick={() => setIsMinimized(false)}
            className="fixed bottom-4 right-4 z-[9999] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-950/95 text-white border border-white/15 shadow-2xl backdrop-blur-xl cursor-pointer hover:bg-slate-900 transition-all animate-in slide-in-from-bottom-4"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate max-w-[140px]">{activeCall.peerName}</div>
              <div className="text-[10px] font-mono text-emerald-400">
                {callPhase === 'connected' ? formatDuration(elapsedSeconds) : callPhase === 'calling' ? 'Calling...' : 'Connecting...'}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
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
              onClick={(e) => {
                e.stopPropagation();
                handleEndCall();
              }}
              className="p-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
              title="End call"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
            <div className={`relative w-full ${
              activeCall.callType === 'video' ? 'max-w-3xl h-[80dvh] max-h-[640px]' : 'max-w-sm py-8 px-6'
            } rounded-3xl bg-gradient-to-b from-slate-900 via-slate-950 to-black text-white border border-white/15 shadow-2xl overflow-hidden flex flex-col justify-between`}>
              {/* Top Bar */}
              <div className="relative z-20 flex items-center justify-between px-5 pt-4 pb-2">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${callPhase === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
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

              {/* Center Stage: Video Feed or Voice Avatar */}
              {activeCall.callType === 'video' ? (
                <div className="relative flex-1 min-h-0 flex items-center justify-center bg-black/40">
                  <video
                    ref={remoteVideoRef}
                    autoPlay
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
                        {callPhase === 'calling' ? 'Ringing...' : callPhase === 'connecting' ? 'Connecting...' : formatDuration(elapsedSeconds)}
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
                        {callPhase === 'connected' ? formatDuration(elapsedSeconds) : 'Connecting...'}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center py-8 px-4 space-y-4">
                  <div className="relative">
                    {(callPhase === 'calling' || callPhase === 'connected') && (
                      <span className={`absolute -inset-4 rounded-full ${
                        callPhase === 'connected' ? 'bg-emerald-500/15 animate-pulse' : 'bg-sky-500/25 animate-ping'
                      }`} />
                    )}
                    <div className="relative w-24 h-24 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-600 flex items-center justify-center text-2xl font-black shadow-2xl ring-4 ring-white/10">
                      {initials}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold tracking-tight">{activeCall.peerName}</h3>
                    <p className="text-xs text-slate-400 capitalize mt-0.5">{activeCall.peerRole}</p>
                    <p className="text-sm font-mono font-bold text-emerald-400 mt-2">
                      {callPhase === 'calling'
                        ? 'Ringing...'
                        : callPhase === 'connecting'
                        ? 'Connecting...'
                        : formatDuration(elapsedSeconds)}
                    </p>
                  </div>
                </div>
              )}

              {/* Bottom Call Control Bar */}
              <div className="relative z-20 flex items-center justify-center gap-4 px-5 py-4 bg-black/40 backdrop-blur-md border-t border-white/10">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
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
                  onClick={handleEndCall}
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
