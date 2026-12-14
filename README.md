# React Media Kit

A collection of React hooks for capturing, recording, and streaming audio and video using browser media APIs and WebRTC.

## Examples

### Recorder demo

Select **Start Stream** to open the preview, choose a camera and microphone, then select **Record**. The demo downloads the recording when you stop recording or close the stream.

To try WebRTC, select **Test Here** under the live preview. To send the stream to another tab, select **Share Stream** and open **Watch a Stream** in the second tab. Follow the [WebRTC demo steps](./examples/recorder-demo/README.md#try-webrtc) to connect them.

**App source:** [`examples/recorder-demo/src/App.tsx`](./examples/recorder-demo/src/App.tsx)  
**Local setup:** [Recorder demo README](./examples/recorder-demo/README.md)

<a href="https://stackblitz.com/github/AdeosunI/react-media-kit?file=examples%2Frecorder-demo%2Fsrc%2FApp.tsx&startScript=recorder-demo" target="_blank" rel="noopener noreferrer">
  <img src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open the recorder demo in StackBlitz" />
</a>

## Hooks

**Upgrading from automatic capture?** `useStream()` now starts idle. Connect `startStream` to a button and enable recording or sharing when `streamIsLive` becomes `true`. All three hooks leave devices off on mount.

### Preview and record

Pass the `streamRef` object to `useRecorder()` so it can read the current stream when you press **Record**. This example logs the size of the finished recording.

```tsx
import { useRecorder, useStream } from "@adeosuni/react-media-kit";

export default function Recorder() {
  const {
    videoRef,
    streamRef,
    streamIsLive,
    streamIsStarting,
    startStream,
    stopStream,
    errorMessage,
  } = useStream();
  const { isRecording, toggleRecording } = useRecorder(streamRef);

  return (
    <>
      <video ref={videoRef} autoPlay muted playsInline />
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <button
        type="button"
        onClick={streamIsLive || streamIsStarting ? stopStream : startStream}
      >
        {streamIsStarting ? "Cancel" : streamIsLive ? "Stop Stream" : "Start Stream"}
      </button>
      <button
        type="button"
        disabled={!streamIsLive}
        onClick={() =>
          toggleRecording((blob) => console.log(blob.size, "bytes"))
        }
      >
        {isRecording ? "Stop Recording" : "Record"}
      </button>
    </>
  );
}
```

The `muted` attribute prevents feedback from the preview. To silence the microphone in the recording too, call `toggleMicrophone()`.

### [`useStream`](./src/useStream.ts)

`useStream()` takes no arguments. It manages one stream at a time and releases its tracks on unmount.

#### When to enable controls

| State | `streamIsStarting` | `streamIsLive` | Available actions |
| --- | --- | --- | --- |
| Idle, stopped, or failed | `false` | `false` | Call `startStream()` to start or retry. |
| Requesting access or switching inputs | `true` | `false` | Call `stopStream()` to cancel. |
| Live | `false` | `true` | Record, share over WebRTC, select devices, toggle tracks, or stop the stream. |

`startStream()` returns a `Promise<void>`. If the browser denies access, the hook sets `errorMessage` and returns to idle. Show the error and let the user retry. Repeated calls while starting or live do nothing.

Cancelling a request may leave the browser permission prompt open. If access is granted later, the hook immediately releases those tracks. Only a new call to `startStream()` can start a new session.

#### Stream state and controls

| Returned value                   | Description                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `videoRef`                       | Attach this ref to a `<video>` element. The hook sets its `srcObject` for you.                                    |
| `streamRef`                      | Holds the active `MediaStream` or `null`. Pass the ref itself to `useRecorder` and `useWebRTC`.                 |
| `streamIsStarting`               | `true` while requesting access or switching devices. You can cancel by calling `stopStream()`.                    |
| `streamIsLive`                   | `true` while the stream is active. Use it to disable controls while switching devices.                            |
| `errorMessage`                   | The latest device or stream error, or an empty string. A successful stream request clears it.                     |
| `cameras`, `mics`                | Arrays of available `MediaDeviceInfo` objects. Use `deviceId` to select an input and `label` to display its name. |
| `cameraId`, `micId`              | Selected device IDs, or `null` when unknown.                                                                      |
| `videoIsEnabled`, `micIsEnabled` | Camera and microphone toggle states.                                                                              |

| Method                               | What it does                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `startStream()`                      | Requests the default camera and microphone and starts the preview.                                   |
| `stopStream()`                       | Releases the devices, clears the preview, and cancels a pending start or switch.                     |
| `toggleCamera()`                     | Turns video off or on without stopping the stream. Recordings show black frames while video is off.  |
| `toggleMicrophone()`                 | Mutes or unmutes the microphone without stopping the stream. Recordings contain silence while muted. |
| `handleCameraChangeById(id, match?)` | Selects a camera using a `deviceId` from `cameras`.                                                  |
| `handleMicChangeById(id, match?)`    | Selects a microphone using a `deviceId` from `mics`.                                                 |
| `handleCameraChange(constraints)`    | Requests new video settings, such as `{ facingMode: "user" }`, and keeps the selected microphone.    |
| `handleMicChange(constraints)`       | Requests new audio settings, such as `{ echoCancellation: true }`, and keeps the selected camera.    |

Both ID methods default to `"exact"`, which requires the selected device. Pass `"ideal"` as the second argument to allow a fallback. Both constraint methods also accept `true` for browser defaults or `false` to omit that track.

**Switching inputs ends recording and sharing.** Changing devices or constraints releases the current stream before requesting its replacement. Use `toggleMicrophone()` or `toggleCamera()` to mute audio or hide video while keeping the recording and WebRTC connection active.

Switching devices preserves both toggle settings, even if you temporarily omit a track. For example, switching cameras while muted keeps the new microphone track muted. Stopping the stream and starting a fresh session enables both inputs again.

### [`useRecorder`](./src/useRecorder.ts)

`useRecorder(streamRef)` uses the browser's `MediaRecorder` API to record the stream in `streamRef.current` when recording starts.

| Returned value               | Description                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `isRecording`                | `true` while recording. Use it to switch the button label between **Record** and **Stop Recording**. |
| `toggleRecording(callback?)` | Starts or stops recording. Starting requires a live stream.                                          |

Pass a callback **when you start recording**. Calling `toggleRecording()` again stops recording and ignores any new callback. The original callback receives one `Blob` after the browser delivers the final data. Wait for `isRecording` to become `false` before starting another recording.

| While recording | What happens |
| --- | --- |
| Call `toggleRecording()` | The recording finishes and the preview stays live. |
| Call `stopStream()` | The recording finishes, the preview clears, and the devices are released. |
| Replace the stream | The recording finishes on the old stream. Recording on the new stream requires another call to `toggleRecording()`. |
| The stream ends or the component unmounts | The recording finishes. The callback can run after unmount. |

Your callback decides what to do with the blob. Check `blob.type` when saving it because the browser chooses the recording format. The [demo download helper](./examples/recorder-demo/src/utils/handleDownload.ts) uses the container type to choose a matching extension and leaves it off if the format is unknown.

### [`useWebRTC`](./src/useWebRTC.ts)

`useWebRTC(streamRef?, configuration?)` connects one peer at a time. You can record and share the same stream independently.

- **Send audio and video** with `useWebRTC(streamRef)`. Start the stream before creating an offer.
- **Watch without sharing devices** with `useWebRTC()`. The viewer accepts an offer without calling `useStream()`.
- **Send in both directions** by passing a live stream ref on both peers. Choose one peer to create the offer.

#### Connect two peers

The peers need to exchange two messages. This step is called signaling. The hook includes the gathered ICE candidates in each description so your app only needs to pass along the offer and answer.

| Step | Peer | Action |
| --- | --- | --- |
| 1 | Sender | Call `const offer = await sender.createOffer()` and send `offer` to the viewer. |
| 2 | Viewer | Call `const answer = await viewer.acceptOffer(offer)` and send `answer` back. |
| 3 | Sender | Call `await sender.acceptAnswer(answer)`. Watch `connectionState` for `"connected"`. |

This example runs both peers in one component so you can try the full exchange without a signaling server.

```tsx
import { useStream, useWebRTC } from "@adeosuni/react-media-kit";

export default function StreamTest() {
  const { streamRef, startStream, stopStream, streamIsLive, errorMessage } = useStream();
  const sender = useWebRTC(streamRef);
  const viewer = useWebRTC();

  function disconnect() {
    sender.disconnect();
    viewer.disconnect();
  }

  async function connect() {
    try {
      const offer = await sender.createOffer();
      const answer = await viewer.acceptOffer(offer);
      await sender.acceptAnswer(answer);
    } catch (error) {
      disconnect();
      console.error(error);
    }
  }

  const error = errorMessage || sender.errorMessage || viewer.errorMessage;
  return (
    <>
      <video ref={viewer.remoteVideoRef} autoPlay muted playsInline controls />
      <p>Connection is {sender.connectionState}</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={streamIsLive} onClick={startStream}>
        Start Stream
      </button>
      <button type="button" disabled={!streamIsLive || sender.connectionState !== "idle"} onClick={connect}>
        Connect
      </button>
      <button type="button" onClick={disconnect}>Disconnect</button>
      <button type="button" onClick={() => { disconnect(); stopStream(); }}>
        Stop Stream
      </button>
    </>
  );
}
```

#### API reference

| Return value | Description |
| --- | --- |
| `createOffer()` | Resolves to an `RTCSessionDescriptionInit` containing the local offer. Requires an active stream. |
| `acceptOffer(offer)` | Applies the incoming offer and resolves to the answer. A supplied stream ref must be live. |
| `acceptAnswer(answer)` | Applies the reply to the pending offer. Resolves before the connection necessarily finishes. |
| `disconnect()` | Cancels setup, closes this peer, clears remote playback, and returns to `"idle"`. Local capture and recording continue. |
| `connectionState` | `"idle"` before setup and after disconnect, otherwise the browser's peer state, including `"connecting"`, `"connected"`, `"disconnected"`, or `"failed"`. |
| `remoteStream` | Incoming audio and video as a `MediaStream`, or `null` before tracks arrive or after cleanup. |
| `remoteVideoRef` | Attach to the receiving `<video>`. The hook sets `srcObject`. Use playback controls to unmute. |
| `errorMessage` | Setup or connection failure, or an empty string. A new attempt or `disconnect()` clears it. |

The three signaling methods return promises. Catch rejections for invalid messages, steps called out of order, cancellation, or setup failures. ICE gathering times out after 15 seconds. To start over, disconnect both peers and exchange a fresh offer and answer. Unmounting closes the local peer.

#### Connecting separate devices

Use a private channel between the intended peers, such as your app's authenticated WebSocket connection. Send the descriptions with `JSON.stringify()` and parse them with `JSON.parse()` on receipt. The [demo](./examples/recorder-demo/src/components/WebRTCPanel.tsx) uses copy and paste. The audio and video travel over WebRTC.

The package supplies no default ICE servers. For connections across networks, pass your own `RTCConfiguration` when creating each peer. For example, use `useWebRTC(streamRef, { iceServers })` on the sender and `useWebRTC(undefined, { iceServers })` on a receive-only viewer. STUN helps peers discover reachable addresses. TURN relays media when a direct connection is unavailable. Obtain short-lived TURN credentials from your backend.

Use the [demo network settings](./examples/recorder-demo/README.md#network-settings) to test your servers. Set `iceTransportPolicy` to `"relay"` to require a TURN connection when testing.
