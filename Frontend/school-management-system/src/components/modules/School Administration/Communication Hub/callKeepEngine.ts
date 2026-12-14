import 'webrtc-adapter';
import SimplePeer, { SimplePeerSignalData } from '@thaunknown/simple-peer';
import { fetchCallIceServersApi } from '../../../../api/chatApi';

export type CallType = 'audio' | 'video';

let cachedBackendIceServers: RTCIceServer[] | null = null;

function parseEnvIceServers(): RTCIceServer[] {
  const envServers: RTCIceServer[] = [];

  const stunUrlsRaw = (import.meta.env?.VITE_STUN_URLS as string | undefined)?.trim();
  if (stunUrlsRaw) {
    const stunUrls = stunUrlsRaw
      .split(',')
      .map(u => u.trim())
      .filter(Boolean);
    if (stunUrls.length > 0) {
      envServers.push({ urls: stunUrls });
    }
  }

  const turnUrlsRaw = (import.meta.env?.VITE_TURN_URLS as string | undefined)?.trim();
  if (turnUrlsRaw) {
    const urls = turnUrlsRaw
      .split(',')
      .map(u => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const turnServer: RTCIceServer = { urls };
      const username = (import.meta.env?.VITE_TURN_USERNAME as string | undefined)?.trim();
      const credential = (import.meta.env?.VITE_TURN_CREDENTIAL as string | undefined)?.trim();
      if (username) turnServer.username = username;
      if (credential) turnServer.credential = credential;
      envServers.push(turnServer);
    }
  }

  return envServers;
}

/**
 * Load WebRTC ICE servers dynamically from backend configuration (/api/chat/call/ice-servers)
 * and VITE_STUN_URLS / VITE_TURN_* environment variables.
 * Never permanently caches an empty failure so calls recover immediately once backend/env is ready.
 */
export async function loadRtcConfiguration(forceRefresh = false): Promise<RTCConfiguration> {
  if (!cachedBackendIceServers || cachedBackendIceServers.length === 0 || forceRefresh) {
    try {
      const res = await fetchCallIceServersApi();
      if (res?.success && Array.isArray(res.iceServers) && res.iceServers.length > 0) {
        cachedBackendIceServers = res.iceServers;
      }
    } catch {
      // Backend may not expose /api/chat/call/ice-servers yet; fall back to env-configured ICE servers
    }
  }

  const backendServers = cachedBackendIceServers || [];
  const envServers = parseEnvIceServers();

  // Combine backend-configured servers with env-configured STUN/TURN servers (deduped by serialized urls)
  const seen = new Set<string>();
  const iceServers: RTCIceServer[] = [];
  for (const srv of [...backendServers, ...envServers]) {
    const key = JSON.stringify(srv);
    if (!seen.has(key)) {
      seen.add(key);
      iceServers.push(srv);
    }
  }

  return {
    iceServers,
    iceCandidatePoolSize: 4
  };
}

export interface AcquiredMediaResult {
  stream: MediaStream;
  hasRealMic: boolean;
  hasRealCamera: boolean;
  isSilentFallbackTrack: boolean;
  cleanupAudioContext?: () => void;
  warningMessage?: string;
}

/**
 * Create a silent fallback audio MediaStreamTrack so the WebRTC peer always
 * negotiates a sendrecv audio m-line and can later hot-swap in a real mic
 * track via peer.replaceTrack() without requiring SDP renegotiation.
 */
function createSilentFallbackStream(): { stream: MediaStream; cleanup: () => void } {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const dest = ctx.createMediaStreamDestination();
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      const track = dest.stream.getAudioTracks()[0];
      if (track) {
        track.enabled = false;
      }
      return {
        stream: dest.stream,
        cleanup: () => {
          try {
            osc.stop();
          } catch {}
          ctx.close().catch(() => {});
        }
      };
    }
  } catch {
    // Fall back to empty MediaStream if AudioContext is unavailable
  }
  return { stream: new MediaStream(), cleanup: () => {} };
}

/**
 * Request microphone (and camera for video calls) with voice-optimized DSP constraints.
 * Falls back gracefully to audio-only or a silent hot-swappable track if hardware/permission fails.
 */
export async function acquireCallMedia(callType: CallType): Promise<AcquiredMediaResult> {
  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true
  };

  if (!navigator?.mediaDevices?.getUserMedia) {
    const fallback = createSilentFallbackStream();
    return {
      stream: fallback.stream,
      hasRealMic: false,
      hasRealCamera: false,
      isSilentFallbackTrack: fallback.stream.getAudioTracks().length > 0,
      cleanupAudioContext: fallback.cleanup,
      warningMessage: 'Microphone requires HTTPS or localhost. Connected receive-only.'
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: callType === 'video' ? { facingMode: 'user' } : false
    });
    return {
      stream,
      hasRealMic: stream.getAudioTracks().length > 0,
      hasRealCamera: callType === 'video' && stream.getVideoTracks().length > 0,
      isSilentFallbackTrack: false
    };
  } catch (err) {
    if (callType === 'video') {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false
        });
        return {
          stream: audioOnly,
          hasRealMic: audioOnly.getAudioTracks().length > 0,
          hasRealCamera: false,
          isSilentFallbackTrack: false,
          warningMessage: 'Camera unavailable; connected using microphone only.'
        };
      } catch {
        // Fall through to silent fallback below
      }
    }

    const fallback = createSilentFallbackStream();
    const errName = (err as Error)?.name || '';
    const warningMessage =
      errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
        ? 'Microphone permission blocked. Allow mic access so the other person can hear you.'
        : 'Microphone unavailable. Connected receive-only — tap Retry Mic once available.';

    return {
      stream: fallback.stream,
      hasRealMic: false,
      hasRealCamera: false,
      isSilentFallbackTrack: fallback.stream.getAudioTracks().length > 0,
      cleanupAudioContext: fallback.cleanup,
      warningMessage
    };
  }
}

/**
 * Create a configured SimplePeer instance backed by webrtc-adapter.
 */
export function createCallPeer(options: {
  initiator: boolean;
  callType: CallType;
  localStream: MediaStream;
  rtcConfig?: RTCConfiguration;
}): SimplePeer {
  const { initiator, callType, localStream, rtcConfig } = options;
  const hasAnyTracks = localStream.getTracks().length > 0;

  return new SimplePeer({
    initiator,
    trickle: true,
    allowHalfTrickle: true,
    config: rtcConfig || { iceServers: [], iceCandidatePoolSize: 4 },
    stream: hasAnyTracks ? localStream : undefined,
    offerOptions: {
      offerToReceiveAudio: true,
      offerToReceiveVideo: callType === 'video'
    },
    answerOptions: {
      offerToReceiveAudio: true,
      offerToReceiveVideo: callType === 'video'
    }
  });
}

/**
 * Parse a raw SDP or candidate string from the signaling server and feed it into SimplePeer.
 */
export function feedSignalToPeer(peer: SimplePeer, rawSignal: string): boolean {
  if (!rawSignal || peer.destroyed) return false;
  try {
    const parsed = JSON.parse(rawSignal) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return false;

    const signalType = typeof parsed.type === 'string' ? parsed.type : '';
    if ('candidate' in parsed && signalType !== 'offer' && signalType !== 'answer') {
      // Handle both raw SimplePeer signal ({ type: 'candidate', candidate: { ... } })
      // and flat RTCIceCandidateInit ({ candidate: '...', sdpMid: '0', sdpMLineIndex: 0 })
      const candidateInit =
        parsed.candidate && typeof parsed.candidate === 'object'
          ? (parsed.candidate as RTCIceCandidateInit)
          : (parsed as unknown as RTCIceCandidateInit);
      peer.signal({ candidate: candidateInit });
      return true;
    }

    peer.signal(parsed as SimplePeerSignalData);
    return true;
  } catch {
    return false;
  }
}

/**
 * Attach a MediaStream's audio tracks to an <audio> element and explicitly call .play()
 * so browser autoplay restrictions are detected and reported.
 */
export async function playRemoteAudioStream(
  audioEl: HTMLAudioElement | null,
  stream: MediaStream | null,
  sinkId?: string
): Promise<{ playing: boolean; blockedByAutoplay: boolean }> {
  if (!audioEl || !stream) {
    return { playing: false, blockedByAutoplay: false };
  }

  const audioTracks = stream.getAudioTracks();
  if (audioTracks.length === 0) {
    return { playing: false, blockedByAutoplay: false };
  }

  audioTracks.forEach(track => {
    track.enabled = true;
  });

  // Only rebind srcObject if the audio track set actually changed (prevents audio/media glitches)
  const existingStream = audioEl.srcObject instanceof MediaStream ? audioEl.srcObject : null;
  const existingIds = existingStream ? existingStream.getAudioTracks().map(t => t.id).join(',') : '';
  const nextIds = audioTracks.map(t => t.id).join(',');

  if (!existingStream || existingIds !== nextIds) {
    const audioOnlyStream = new MediaStream(audioTracks);
    audioEl.srcObject = audioOnlyStream;
  }
  audioEl.muted = false;
  audioEl.volume = 1.0;

  if (!audioEl.paused && existingIds === nextIds) {
    return { playing: true, blockedByAutoplay: false };
  }

  if (sinkId && typeof (audioEl as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId === 'function') {
    try {
      await (audioEl as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(sinkId);
    } catch {
      // Ignore if device is no longer available
    }
  }

  try {
    await audioEl.play();
    return { playing: true, blockedByAutoplay: false };
  } catch (err) {
    const blocked = (err as Error)?.name === 'NotAllowedError';
    return { playing: false, blockedByAutoplay: blocked };
  }
}

/**
 * Monitor normalized audio level (0..1) of a MediaStream via Web Audio AnalyserNode.
 */
export function startStreamAudioLevelMonitor(
  stream: MediaStream | null,
  onLevel: (level: number) => void
): () => void {
  if (!stream || stream.getAudioTracks().length === 0) {
    onLevel(0);
    return () => {};
  }

  let rafId = 0;
  let stopped = false;
  let ctx: AudioContext | null = null;

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return () => {};

    ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const source = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    let lastEmit = 0;

    const tick = (now: number) => {
      if (stopped) return;
      if (now - lastEmit >= 90) {
        lastEmit = now;
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        const normalized = Math.min(1, avg / 55);
        onLevel(normalized);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
  } catch {
    onLevel(0);
  }

  return () => {
    stopped = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (ctx) ctx.close().catch(() => {});
    onLevel(0);
  };
}

/**
 * Create a mix-minus outbound audio stream for multi-party calls:
 * mixes the host's local microphone with all *other* participants' remote audio
 * so every participant hears everyone else without echoing their own voice back.
 */
export function createMixMinusAudioTrack(
  localStream: MediaStream | null,
  otherRemoteStreams: MediaStream[]
): { track: MediaStreamTrack | null; cleanup: () => void } {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return { track: null, cleanup: () => {} };

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const dest = ctx.createMediaStreamDestination();
    const sources: MediaStreamAudioSourceNode[] = [];

    const attachAudioStream = (stream: MediaStream | null) => {
      if (!stream || stream.getAudioTracks().length === 0) return;
      const src = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
      src.connect(dest);
      sources.push(src);
    };

    attachAudioStream(localStream);
    for (const remote of otherRemoteStreams) {
      attachAudioStream(remote);
    }

    const mixedTrack = dest.stream.getAudioTracks()[0] || null;

    return {
      track: mixedTrack,
      cleanup: () => {
        sources.forEach(s => {
          try {
            s.disconnect();
          } catch {}
        });
        ctx.close().catch(() => {});
      }
    };
  } catch {
    return { track: null, cleanup: () => {} };
  }
}
