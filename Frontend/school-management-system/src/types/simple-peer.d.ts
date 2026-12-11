declare module '@thaunknown/simple-peer' {
  import type { Duplex } from 'streamx';

  export interface SimplePeerSignalOfferAnswer {
    type: 'offer' | 'answer' | 'pranswer' | 'rollback';
    sdp: string;
  }

  export interface SimplePeerSignalCandidate {
    type: 'candidate';
    candidate: RTCIceCandidateInit;
  }

  export interface SimplePeerSignalRenegotiate {
    type: 'renegotiate';
    renegotiate: true;
  }

  export interface SimplePeerSignalTransceiver {
    type: 'transceiverRequest';
    transceiverRequest: {
      kind: string;
      init?: RTCRtransceiverInit;
    };
  }

  export type SimplePeerSignalData =
    | SimplePeerSignalOfferAnswer
    | SimplePeerSignalCandidate
    | SimplePeerSignalRenegotiate
    | SimplePeerSignalTransceiver
    | Record<string, unknown>;

  export interface RTCRtransceiverInit {
    direction?: RTCRtpTransceiverDirection;
    sendEncodings?: RTCRtpEncodingParameters[];
    streams?: MediaStream[];
  }

  export interface SimplePeerOptions {
    initiator?: boolean;
    channelConfig?: RTCDataChannelInit;
    channelName?: string;
    config?: RTCConfiguration;
    offerOptions?: RTCOfferOptions;
    answerOptions?: RTCAnswerOptions;
    sdpTransform?: (sdp: string) => string;
    stream?: MediaStream;
    streams?: MediaStream[];
    trickle?: boolean;
    allowHalfTrickle?: boolean;
    iceCompleteTimeout?: number;
    objectMode?: boolean;
  }

  export default class SimplePeer extends Duplex {
    static WEBRTC_SUPPORT: boolean;
    static config: RTCConfiguration;
    static channelConfig: RTCDataChannelInit;

    readonly initiator: boolean;
    readonly connected: boolean;
    readonly destroyed: boolean;
    readonly _pc: RTCPeerConnection | null;

    constructor(opts?: SimplePeerOptions);

    signal(data: string | SimplePeerSignalData | RTCSessionDescriptionInit | { candidate: RTCIceCandidateInit }): void;
    send(chunk: ArrayBufferView | ArrayBuffer | Uint8Array | string | Blob): void;
    addStream(stream: MediaStream): void;
    removeStream(stream: MediaStream): void;
    addTrack(track: MediaStreamTrack, stream: MediaStream): void;
    removeTrack(track: MediaStreamTrack, stream: MediaStream): void;
    replaceTrack(oldTrack: MediaStreamTrack, newTrack: MediaStreamTrack, stream: MediaStream): void;
    addTransceiver(kind: 'audio' | 'video', init?: RTCRtransceiverInit): void;
    destroy(error?: Error): void;

    on(event: 'signal', listener: (data: SimplePeerSignalData) => void): this;
    on(event: 'connect', listener: () => void): this;
    on(event: 'stream', listener: (stream: MediaStream) => void): this;
    on(event: 'track', listener: (track: MediaStreamTrack, stream: MediaStream) => void): this;
    on(event: 'data', listener: (data: Uint8Array) => void): this;
    on(event: 'close', listener: () => void): this;
    on(event: 'error', listener: (err: Error & { code?: string }) => void): this;
    on(
      event: 'iceStateChange',
      listener: (iceConnectionState: RTCIceConnectionState, iceGatheringState: RTCIceGatheringState) => void
    ): this;
    on(event: 'signalingStateChange', listener: (signalingState: RTCSignalingState) => void): this;
    on(event: string, listener: (...args: unknown[]) => void): this;
  }
}
