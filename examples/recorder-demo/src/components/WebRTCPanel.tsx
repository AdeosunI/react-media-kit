import { useRef, useState, type RefObject } from "react";
import { useWebRTC } from "@adeosuni/react-media-kit";
import "./WebRTCPanel.css";

type Props =
  | { streamRef: RefObject<MediaStream | null>; onExit?: never }
  | { streamRef?: never; onExit: () => void };

/** A separate, selectable field works even when clipboard access is blocked. */
function ShareCode({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied");
    } catch {
      field.current?.select();
      setStatus("Copy the selected text manually.");
    }
  }

  return (
    <div className="share-code">
      <textarea
        ref={field}
        aria-label={label}
        readOnly
        value={text}
        onFocus={(event) => event.currentTarget.select()}
      />
      <button type="button" className="stream-button" onClick={copy}>
        Copy {label}
      </button>
      <span role="status">{status}</span>
    </div>
  );
}

/** Exchange descriptions manually or connect two real peers in this tab. */
export default function WebRTCPanel({ streamRef, onExit }: Props) {
  const [stun, setStun] = useState("");
  const [turn, setTurn] = useState("");
  const [username, setUsername] = useState("");
  const [credential, setCredential] = useState("");
  const [relayOnly, setRelayOnly] = useState(false);
  const iceServers: RTCIceServer[] = [];
  if (stun.trim()) iceServers.push({ urls: stun.trim() });
  if (turn.trim()) iceServers.push({ urls: turn.trim(), username, credential });

  const configuration: RTCConfiguration = {
    iceServers,
    iceTransportPolicy: relayOnly ? "relay" : "all",
  };
  const peer = useWebRTC(streamRef, configuration);
  const viewer = useWebRTC(undefined, configuration);
  const [localCode, setLocalCode] = useState("");
  const [input, setInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef(0);
  const sending = Boolean(streamRef);
  const state = peer.connectionState;
  const idle = state === "idle";
  const connected = state === "connected";
  const playback = testing ? viewer : peer;

  /** Cancel any exchange in progress without affecting capture or recording. */
  function reset() {
    attempt.current++;
    peer.disconnect();
    viewer.disconnect();
    setLocalCode("");
    setInput("");
    setTesting(false);
    setBusy(false);
    setError("");
  }

  /** Create an offer, return an answer, or finish the sender's handshake. */
  async function connect(testHere = false) {
    if (stun.trim() && !/^stuns?:/i.test(stun.trim())) {
      setError("Enter a STUN URL starting with stun: or stuns:.");
      return;
    }
    if ((relayOnly || turn.trim()) && !/^turns?:/i.test(turn.trim())) {
      setError("Enter a TURN URL starting with turn: or turns:.");
      return;
    }
    if (turn.trim() && (!username.trim() || !credential)) {
      setError("Enter the username and temporary credential for your TURN server.");
      return;
    }
    let message: RTCSessionDescriptionInit | undefined;
    if (!sending || localCode) {
      const expected = sending ? "answer" : "offer";
      try {
        message = JSON.parse(input);
        if (
          message?.type !== expected ||
          typeof message.sdp !== "string" ||
          !message.sdp.trim()
        ) throw new Error();
      } catch {
        setError(`Paste the complete ${expected} from the other tab or device.`);
        return;
      }
    }

    const id = ++attempt.current;
    setBusy(true);
    setError("");
    setTesting(testHere);
    try {
      if (message?.type === "offer") {
        const answer = await peer.acceptOffer(message);
        if (id === attempt.current) setLocalCode(JSON.stringify(answer));
      } else if (message) {
        await peer.acceptAnswer(message);
        if (id === attempt.current) setLocalCode("");
      } else {
        const offer = await peer.createOffer();
        if (id !== attempt.current) return;
        if (testHere) {
          const answer = await viewer.acceptOffer(offer);
          if (id === attempt.current) await peer.acceptAnswer(answer);
        } else {
          setLocalCode(JSON.stringify(offer));
        }
      }
      if (id === attempt.current) setInput("");
    } catch (reason) {
      if (id !== attempt.current) return;
      reset();
      setError(reason instanceof Error ? reason.message : "Could not connect.");
    } finally {
      if (id === attempt.current) setBusy(false);
    }
  }

  const showCode =
    !busy && Boolean(localCode) && (state === "new" || state === "connecting");
  const showInput = !busy && (sending ? showCode : idle);
  const failure = error || peer.errorMessage || viewer.errorMessage;
  const status = busy
    ? "Preparing…"
    : showCode
      ? sending ? "Waiting for answer" : "Waiting for sender"
      : state;

  return (
    <section className="peer-panel" aria-label="WebRTC">
      <div className="peer-heading">
        <h2>{sending ? "Share via WebRTC" : "Watch a stream"}</h2>
        <span className="peer-status" data-state={state} role="status">
          {status}
        </span>
      </div>

      {idle && !busy && (
        <details className="network-settings">
          <summary>Network settings (optional)</summary>
          <p>
            Leave blank for a local test. For other networks, use your own
            servers and temporary TURN credentials. These settings stay in
            this panel and are separate from the offer and answer.
          </p>
          <div className="network-fields">
            <label>
              STUN URL
              <input
                value={stun}
                placeholder="stun:stun.example.com:3478"
                spellCheck={false}
                onChange={(event) => setStun(event.target.value)}
              />
            </label>
            <label>
              TURN URL
              <input
                value={turn}
                placeholder="turns:turn.example.com:5349"
                spellCheck={false}
                onChange={(event) => setTurn(event.target.value)}
              />
            </label>
            <label>
              TURN username
              <input
                autoComplete="off"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </label>
            <label>
              TURN credential
              <input
                type="password"
                autoComplete="off"
                value={credential}
                onChange={(event) => setCredential(event.target.value)}
              />
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={relayOnly}
              onChange={(event) => setRelayOnly(event.target.checked)}
            />{" "}
            Require TURN relay
          </label>
        </details>
      )}

      {sending && idle && !busy && (
        <>
          <p>
            Connect one viewer using a private offer and answer, or test a
            second peer in this tab. Switching devices ends sharing.
          </p>
          <div className="peer-actions">
            <button className="stream-button" type="button" onClick={() => connect()}>
              Share Stream
            </button>
            <button className="secondary" type="button" onClick={() => connect(true)}>
              Test Here
            </button>
          </div>
        </>
      )}

      {showCode && (
        <>
          <p>
            {sending
              ? "Send the offer privately to a viewer. They can select Watch a Stream in another tab or on a device on the same network."
              : "Send this answer privately to the sender. Keep this page open while they connect."}
          </p>
          <ShareCode text={localCode} label={sending ? "offer" : "answer"} />
        </>
      )}

      {showInput && (
        <label>
          {sending
            ? "Viewer’s answer"
            : "Paste the sender’s offer to watch without using your camera or microphone."}
          <textarea
            placeholder={sending ? "Paste answer" : "Paste offer"}
            value={input}
            spellCheck={false}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
      )}

      {connected && sending && !testing && (
        <p>Sharing with one viewer. Disconnect to end sharing and keep your preview.</p>
      )}
      {state === "disconnected" && (
        <p>Connection interrupted. Wait for it to recover or reset both peers.</p>
      )}
      {failure && <p className="error-message" role="alert">{failure}</p>}

      {connected && playback.remoteStream && (
        <div className="peer-playback">
          <video ref={playback.remoteVideoRef} autoPlay playsInline muted controls />
          <p>Remote preview starts muted. Use the video controls to hear audio.</p>
        </div>
      )}

      <div className="peer-actions">
        {showInput && (
          <button
            type="button"
            className="stream-button"
            disabled={!input.trim()}
            onClick={() => connect()}
          >
            {sending ? "Connect" : "Create Answer"}
          </button>
        )}
        {(!idle || busy) && (
          <button type="button" className="secondary" onClick={reset}>
            {connected ? "Disconnect" : "Reset"}
          </button>
        )}
        {onExit && (
          <button type="button" className="secondary" onClick={onExit}>
            Back to Camera
          </button>
        )}
      </div>
    </section>
  );
}
