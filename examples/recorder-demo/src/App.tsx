import "./App.css";
import { useState } from "react";
import WebRTCPanel from "./components/WebRTCPanel";
import { useRecorder, useStream } from "@adeosuni/react-media-kit";
import Selector from "./components/Selector";
import VideoPlayer from "./components/VideoPlayer";
import handleDownload from "./utils/handleDownload";

function App() {
  const {
    cameras,
    mics,
    cameraId,
    micId,
    errorMessage,
    videoRef,
    streamRef,
    micIsEnabled,
    videoIsEnabled,
    streamIsLive,
    streamIsStarting,
    startStream,
    stopStream,
    handleCameraChangeById,
    handleMicChangeById,
    toggleCamera,
    toggleMicrophone,
  } = useStream();

  const { isRecording, toggleRecording } = useRecorder(streamRef);

  const [watching, setWatching] = useState(false);

  if (watching) {
    return (
      <main className="device-console">
        <WebRTCPanel onExit={() => setWatching(false)} />
      </main>
    );
  }

  if (!streamIsLive) {
    return (
      <main className="device-console">
        <div className="video-shell">
          <section className="video-frame stream-prompt">
            <h1>{streamIsStarting ? "Starting stream…" : "Camera preview"}</h1>
            <p role="status">
              {streamIsStarting
                ? "Allow camera and microphone access if prompted."
                : "Start your camera and microphone to record or share a stream."}
            </p>
            {errorMessage && <p role="alert">{errorMessage}</p>}
            <button
              type="button"
              className="stream-button"
              onClick={streamIsStarting ? stopStream : startStream}
            >
              {streamIsStarting ? "Cancel" : "Start Stream"}
            </button>
            {!streamIsStarting && (
              <button
                type="button"
                className="watch-button"
                onClick={() => setWatching(true)}
              >
                Watch a Stream
              </button>
            )}
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="device-console">
      <div className="video-shell">
        <div className="capture-actions">
          <button type="button" className="stream-button" onClick={stopStream}>
            Stop Stream
          </button>
          <button
            type="button"
            className={`record-button ${isRecording ? "is-recording" : ""}`}
            onClick={() => {
              toggleRecording((blob) => {
                handleDownload(blob, "recording.webm");
              });
            }}
          >
            {isRecording ? "Stop Recording" : "Record"}
          </button>
        </div>

        <VideoPlayer
          micIsEnabled={micIsEnabled}
          videoIsEnabled={videoIsEnabled}
          videoRef={videoRef}
          toggleCamera={toggleCamera}
          toggleMicrophone={toggleMicrophone}
        />
      </div>

      <fieldset
        className="device-selectors"
        disabled={isRecording}
        aria-label="Input devices"
      >
        <Selector
          id={cameraId}
          onChange={(event) => handleCameraChangeById(event.target.value)}
          devices={cameras}
          type="Camera"
        />

        <Selector
          id={micId}
          onChange={(event) => handleMicChangeById(event.target.value)}
          devices={mics}
          type="Microphone"
        />
      </fieldset>

      {isRecording && (
        <p className="recording-note">
          Stopping the stream also finishes and downloads your recording.
        </p>
      )}

      <WebRTCPanel streamRef={streamRef} />

      {errorMessage && (
        <p className="error-message" role="alert">
          {errorMessage}
        </p>
      )}
    </main>
  );
}

export default App;
