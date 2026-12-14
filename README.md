# React Media Kit

A collection of React hooks for capturing, recording, and streaming audio and video using browser media APIs and WebRTC.

## Examples

### Recorder demo

Select **Start Stream** to open the preview, choose a camera and microphone, then select **Record**. The demo downloads the recording when you stop recording or close the stream.

**App source:** [`examples/recorder-demo/src/App.tsx`](./examples/recorder-demo/src/App.tsx)  
**Local setup:** [Recorder demo README](./examples/recorder-demo/README.md)

<a href="https://stackblitz.com/github/AdeosunI/react-media-kit?file=examples%2Frecorder-demo%2Fsrc%2FApp.tsx&startScript=recorder-demo" target="_blank" rel="noopener noreferrer">
  <img src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open the recorder demo in StackBlitz" />
</a>

## Hooks

**Upgrading from automatic capture?** `useStream()` now starts idle. Connect `startStream` to a button and enable recording when `streamIsLive` becomes `true`. Neither hook requests access on mount.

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
| Live | `false` | `true` | Record, select devices, toggle tracks, or stop the stream. |

`startStream()` returns a `Promise<void>`. If the browser denies access, the hook sets `errorMessage` and returns to idle. Show the error and let the user retry. Repeated calls while starting or live do nothing.

Cancelling a request may leave the browser permission prompt open. If access is granted later, the hook immediately releases those tracks. Only a new call to `startStream()` can start a new session.

#### Stream state and controls

| Returned value                   | Description                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `videoRef`                       | Attach this ref to a `<video>` element. The hook sets its `srcObject` for you.                                    |
| `streamRef`                      | Its `current` value is the active `MediaStream` or `null`. Pass the ref itself to `useRecorder`.                  |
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

**Switching inputs ends an active recording.** Changing devices or constraints releases the current stream before requesting its replacement. To temporarily mute audio or hide video during a recording, use `toggleMicrophone()` or `toggleCamera()`.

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

Your callback decides what to do with the blob. See the [recorder demo](#recorder-demo) for a download example.
