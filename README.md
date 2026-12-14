# React Media Kit

A collection of React hooks for capturing, recording, and streaming audio and video using browser media APIs and WebRTC.

## Examples

### Recorder demo

A browser-based showcase with camera and microphone selection, live preview, device controls, and recording.

**App source:** [`examples/recorder-demo/src/App.tsx`](./examples/recorder-demo/src/App.tsx)  
**Local setup:** [Recorder demo README](./examples/recorder-demo/README.md)

<a href="https://stackblitz.com/github/AdeosunI/react-media-kit?file=examples%2Frecorder-demo%2Fsrc%2FApp.tsx&startScript=recorder-demo" target="_blank" rel="noopener noreferrer">
  <img src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open the recorder demo in StackBlitz" />
</a>

## Hooks

Use `useStream()` to preview the camera and pass its `streamRef` to `useRecorder()` to record the same stream. This example logs the size of the recording when you press **Stop**.

```tsx
import { useRecorder, useStream } from "@adeosuni/react-media-kit";

export default function Recorder() {
  const { videoRef, streamRef, streamIsLive, errorMessage } = useStream();
  const { isRecording, toggleRecording } = useRecorder(streamRef);

  return (
    <>
      <video ref={videoRef} autoPlay muted playsInline />
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <button
        type="button"
        disabled={!streamIsLive}
        onClick={() =>
          toggleRecording((blob) => console.log(blob.size, "bytes"))
        }
      >
        {isRecording ? "Stop" : "Record"}
      </button>
    </>
  );
}
```

The `muted` attribute prevents feedback from the preview. The recording still includes microphone audio.

### [`useStream`](./src/useStream.ts)

`useStream()` takes no arguments. It requests camera and microphone access when the component mounts, updates the device lists when inputs change, and stops the tracks when the component unmounts.

| Returned value                   | Description                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `videoRef`                       | Attach this ref to a `<video>` element. The hook sets its `srcObject` for you.                                    |
| `streamRef`                      | Its `current` value is the active `MediaStream` or `null`. Pass the ref itself to `useRecorder`.                  |
| `streamIsLive`                   | `true` while the stream is active. Use it to disable controls while switching devices.                            |
| `errorMessage`                   | The latest device or stream error, or an empty string. A successful stream request clears it.                     |
| `cameras`, `mics`                | Arrays of available `MediaDeviceInfo` objects. Use `deviceId` to select an input and `label` to display its name. |
| `cameraId`, `micId`              | Selected device IDs, or `null` when unknown.                                                                      |
| `videoIsEnabled`, `micIsEnabled` | Camera and microphone toggle states.                                                                              |

| Method                               | What it does                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `toggleCamera()`                     | Turns video off or on without stopping the stream. Recordings show black frames while video is off.  |
| `toggleMicrophone()`                 | Mutes or unmutes the microphone without stopping the stream. Recordings contain silence while muted. |
| `handleCameraChangeById(id, match?)` | Selects a camera using a `deviceId` from `cameras`.                                                  |
| `handleMicChangeById(id, match?)`    | Selects a microphone using a `deviceId` from `mics`.                                                 |
| `handleCameraChange(constraints)`    | Requests new video settings, such as `{ facingMode: "user" }`, and keeps the selected microphone.    |
| `handleMicChange(constraints)`       | Requests new audio settings, such as `{ echoCancellation: true }`, and keeps the selected camera.    |

Both ID methods default to `"exact"`, which requires the selected device. Pass `"ideal"` as the second argument to allow a fallback. Both constraint methods also accept `true` for browser defaults or `false` to omit that track.

Changing devices or constraints stops the current stream before requesting a new one. This can end an active recording. Check `streamIsLive` and `errorMessage` for the result.

### [`useRecorder`](./src/useRecorder.ts)

`useRecorder(streamRef)` uses the browser's `MediaRecorder` API to record the stream in `streamRef.current` when recording starts.

| Returned value               | Description                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `isRecording`                | `true` while recording. Use it to switch the button label between **Record** and **Stop**. |
| `toggleRecording(callback?)` | Starts or stops recording. Does nothing if `streamRef.current` is `null`.                  |

Pass the callback **when starting**. It receives the finished `Blob` when the recorder stops, even if the stream ends on its own. Calling `toggleRecording()` again stops recording and ignores any new callback. The [recorder demo](#recorder-demo) shows how to download the blob.
