import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** Signaling, connection status, and remote playback for one WebRTC peer. */
export interface UseWebRTCResult {
  /**
   * Start sharing the active local stream. Send the returned offer to the
   * other peer and pass its reply to `acceptAnswer()`.
   * @returns A JSON-serializable offer including gathered ICE candidates.
   * @throws If the stream is inactive, a session exists, or setup fails.
   */
  createOffer: () => Promise<RTCSessionDescriptionInit>;

  /**
   * Accept an offer and return the answer to send back to its creator.
   * Omit the hook's stream ref to receive without sharing local media.
   * @param offer The complete offer from the initiating peer.
   * @returns A JSON-serializable answer including gathered ICE candidates.
   * @throws If a session exists, a supplied ref is inactive, or setup fails.
   */
  acceptOffer: (
    offer: RTCSessionDescriptionInit,
  ) => Promise<RTCSessionDescriptionInit>;

  /**
   * Apply the answer to the pending local offer. Wait for `connectionState`
   * to become `"connected"` before indicating that media is flowing.
   * @param answer The other peer's reply to this session's offer.
   * @returns A promise that resolves once the browser applies the answer.
   * @throws If there is no pending offer or the browser rejects the answer.
   */
  acceptAnswer: (answer: RTCSessionDescriptionInit) => Promise<void>;

  /**
   * Cancel setup or close this peer and clear remote playback. Local capture
   * and recording continue. Call on each peer to reset both immediately.
   */
  disconnect: () => void;

  /** `"idle"` before setup or after disconnect, otherwise the peer's state. */
  connectionState: "idle" | RTCPeerConnectionState;

  /** Incoming tracks grouped for playback, or `null` until a track arrives. */
  remoteStream: MediaStream | null;

  /** Attach to a remote `<video>`. Use `autoPlay playsInline muted controls` for a muted preview. */
  remoteVideoRef: RefObject<HTMLVideoElement | null>;

  /** Latest setup or connection failure. Cleared on disconnect or a fresh attempt. */
  errorMessage: string;
}

type Session = {
  peer: RTCPeerConnection;
  source: MediaStream | null;
  controller: AbortController;
  awaitingAnswer: boolean;
};

/** Some browser operations remain pending if the peer closes mid-negotiation. */
function whileOpen<T>(signal: AbortSignal, operation: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    function cancel() {
      reject(signal.reason);
    }

    signal.addEventListener("abort", cancel, { once: true });
    operation.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", cancel);
    });
    if (signal.aborted) cancel();
  });
}

/** Wait for a complete SDP so the signaling transport needs only two messages. */
async function localDescription(
  { peer, controller: { signal } }: Session,
  description: RTCSessionDescriptionInit,
): Promise<RTCSessionDescriptionInit> {
  signal.throwIfAborted();
  await whileOpen(signal, peer.setLocalDescription(description));
  signal.throwIfAborted();

  if (peer.iceGatheringState !== "complete") {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        finish(new Error("ICE gathering timed out. Check your ICE servers and retry."));
      }, 15000);

      /** Clear all waiters regardless of which event ended gathering. */
      function finish(error?: Error) {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        peer.removeEventListener("icegatheringstatechange", check);
        if (error) reject(error);
        else resolve();
      }

      function cancel() {
        finish(signal.reason);
      }

      function check() {
        if (peer.iceGatheringState === "complete") finish();
      }

      signal.addEventListener("abort", cancel);
      peer.addEventListener("icegatheringstatechange", check);
    });
  }

  signal.throwIfAborted();
  const local = peer.localDescription;
  if (!local?.sdp) throw new Error("WebRTC did not produce a local description.");
  return { type: local.type, sdp: local.sdp };
}

/** Check the message before passing an untrusted remote description to WebRTC. */
function checkDescription(
  description: RTCSessionDescriptionInit,
  type: "offer" | "answer",
) {
  if (
    description?.type !== type ||
    typeof description.sdp !== "string" ||
    !description.sdp.trim()
  ) {
    throw new Error(`Expected a WebRTC ${type} with an SDP string.`);
  }
}

/**
 * Share audio and video with one peer or receive a stream without requesting
 * devices. Your app transports the offer and answer. Each description includes
 * gathered ICE candidates, so no separate candidate messages are needed.
 *
 * Stopping or replacing the local stream ends sharing. A new stream requires
 * a fresh exchange. Unmounting closes the connection.
 *
 * @param streamRef Live media to send, typically from `useStream()`. Omit for
 *   a receive-only peer that calls `acceptOffer()`.
 * @param configuration Browser peer configuration, including optional STUN
 *   and TURN servers. Applied when a new session starts.
 * @returns Signaling methods, connection state, remote media and playback ref.
 *
 * @example
 * ```tsx
 * const { streamRef, startStream, streamIsLive } = useStream();
 * const sender = useWebRTC(streamRef);
 * const viewer = useWebRTC();
 *
 * // In one tab, pass the messages directly between the two peers.
 * async function connect() {
 *   const offer = await sender.createOffer();
 *   const answer = await viewer.acceptOffer(offer);
 *   await sender.acceptAnswer(answer);
 * }
 *
 * return (
 *   <>
 *     <button type="button" onClick={startStream}>Start Stream</button>
 *     <button type="button" disabled={!streamIsLive || sender.connectionState !== "idle"}
 *       onClick={() => connect().catch(console.error)}>Connect</button>
 *     <video ref={viewer.remoteVideoRef} autoPlay playsInline muted controls />
 *   </>
 * );
 * ```
 */
const useWebRTC = (
  streamRef?: RefObject<MediaStream | null>,
  configuration?: RTCConfiguration,
): UseWebRTCResult => {
  const sessionRef = useRef<Session | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [connectionState, setConnectionState] =
    useState<UseWebRTCResult["connectionState"]>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  /** Release only the peer. The caller retains ownership of local tracks. */
  const release = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    session.controller.abort();
    session.peer.ontrack = null;
    session.peer.onconnectionstatechange = null;
    session.peer.close();
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, []);

  /** Close pending and live connections when the component unmounts. */
  useEffect(() => release, [release]);

  /** Return to idle and clear playback and previous errors. */
  const disconnect = useCallback(() => {
    release();
    setRemoteStream(null);
    setConnectionState("idle");
    setErrorMessage("");
  }, [release]);

  /** Late failures from a cancelled attempt must not close its replacement. */
  const fail = useCallback(
    (session: Session | null, error: unknown) => {
      if (session !== sessionRef.current) return;
      release();
      setRemoteStream(null);
      setConnectionState("failed");
      setErrorMessage(
        error instanceof Error ? error.message : "WebRTC connection failed.",
      );
    },
    [release],
  );

  /** A newly selected camera is shared only after another explicit exchange. */
  useEffect(() => {
    const source = sessionRef.current?.source;
    if (source && (source !== streamRef?.current || !source.active)) {
      disconnect();
    }
  });

  /** Support video elements that mount only after a remote track arrives. */
  useEffect(() => {
    const video = remoteVideoRef.current;
    if (video && video.srcObject !== remoteStream) video.srcObject = remoteStream;
  });

  /** Start a fresh session as the initiator or as the recipient of an offer. */
  const negotiate = useCallback(
    async (incomingOffer: { offer: RTCSessionDescriptionInit } | null) => {
      if (sessionRef.current) {
        throw new Error("Disconnect before starting a new session.");
      }
      let session: Session | null = null;
      try {
        const source = streamRef?.current ?? null;
        if ((!incomingOffer || streamRef) && !source?.active) {
          throw new Error("Start a local stream before sharing audio or video.");
        }
        if (incomingOffer) checkDescription(incomingOffer.offer, "offer");

        const peer = new RTCPeerConnection(configuration);
        const controller = new AbortController();
        session = { peer, source, controller, awaitingAnswer: false };
        sessionRef.current = session;
        setConnectionState("new");
        setErrorMessage("");

        source?.addEventListener("inactive", disconnect, {
          signal: controller.signal,
        });
        peer.onconnectionstatechange = () => {
          if (sessionRef.current !== session) return;
          if (peer.connectionState === "failed") {
            fail(session, new Error("WebRTC connection failed. Check connectivity and retry."));
          } else {
            setConnectionState(peer.connectionState);
          }
        };

        let incoming: MediaStream | undefined;
        peer.ontrack = ({ track, streams }) => {
          if (sessionRef.current !== session) return;
          incoming ??= streams[0] ?? new MediaStream();
          if (!incoming.getTracks().includes(track)) incoming.addTrack(track);
          setRemoteStream(incoming);
        };

        if (incomingOffer) {
          await whileOpen(controller.signal, peer.setRemoteDescription(incomingOffer.offer));
          controller.signal.throwIfAborted();
        }
        if (source) {
          for (const track of source.getTracks()) peer.addTrack(track, source);
        }
        const description = await whileOpen(
          controller.signal,
          incomingOffer ? peer.createAnswer() : peer.createOffer(),
        );
        const result = await localDescription(session, description);
        controller.signal.throwIfAborted();
        session.awaitingAnswer = !incomingOffer;
        return result;
      } catch (error) {
        fail(session, error);
        throw error;
      }
    },
    [configuration, disconnect, fail, streamRef],
  );

  /** Initiate the exchange using the current local tracks. */
  const createOffer = useCallback(() => negotiate(null), [negotiate]);

  /** Respond to the remote offer, optionally contributing local tracks. */
  const acceptOffer = useCallback(
    (offer: RTCSessionDescriptionInit) => negotiate({ offer }),
    [negotiate],
  );

  /** Apply only one response to the outstanding offer. */
  const acceptAnswer = useCallback(
    async (answer: RTCSessionDescriptionInit) => {
      const session = sessionRef.current;
      if (!session?.awaitingAnswer) {
        throw new Error("Create an offer before applying its answer.");
      }
      session.awaitingAnswer = false;
      try {
        checkDescription(answer, "answer");
        await whileOpen(
          session.controller.signal,
          session.peer.setRemoteDescription(answer),
        );
        session.controller.signal.throwIfAborted();
      } catch (error) {
        fail(session, error);
        throw error;
      }
    },
    [fail],
  );

  return {
    createOffer,
    acceptOffer,
    acceptAnswer,
    disconnect,
    connectionState,
    remoteStream,
    remoteVideoRef,
    errorMessage,
  };
};

export default useWebRTC;
