import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

/**
 * Receives the assembled recording after the recorder stops.
 * @param blob All recorded chunks. Use `blob.type` to identify the browser's
 *   recording format when choosing a file extension.
 */
type RecordingCallback = (blob: Blob) => void;

type UseRecorderResult = {
  /** Stays `true` until the recorder fires its stop event after the final chunk. */
  isRecording: boolean;

  /**
   * Starts or stops recording. Pass a callback when starting to receive
   * the finished `Blob`. Starting requires a live stream and never requests
   * device access. Stopping a recording keeps the preview live. Wait for
   * `isRecording` to clear before starting another recording.
   *
   * @param callback Supplied when starting and ignored when stopping. Receives
   *   the recording when the recorder fires its stop event, which can happen
   *   after unmount or when the stream ends.
   * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop_event MDN: MediaRecorder stop event}
   */
  toggleRecording: (callback?: RecordingCallback) => void;
};

/**
 * Records an already active stream. Stopping or replacing the stream ends
 * the recording and delivers the final blob. Starting another stream leaves
 * recording off until you call `toggleRecording()` again.
 *
 * @param streamRef The ref object returned by `useStream()`.
 * @returns `isRecording` and `toggleRecording` to control recording independently
 *   of the camera and microphone.
 *
 * @example
 * ```tsx
 * const {
 *   streamRef, streamIsLive, streamIsStarting, startStream, stopStream,
 * } = useStream();
 * const { isRecording, toggleRecording } = useRecorder(streamRef);
 * if (!streamIsLive) {
 *   return (
 *     <button type="button" onClick={streamIsStarting ? stopStream : startStream}>
 *       {streamIsStarting ? "Cancel" : "Start Stream"}
 *     </button>
 *   );
 * }
 * return (
 *   <>
 *     <button
 *       type="button"
 *       onClick={() => toggleRecording((blob) => console.log(blob.size))}
 *     >
 *       {isRecording ? "Stop Recording" : "Record"}
 *     </button>
 *     <button type="button" onClick={stopStream}>Stop Stream</button>
 *   </>
 * );
 * ```
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder MDN: MediaRecorder}
 */
const useRecorder = (
  streamRef: RefObject<MediaStream | null>,
): UseRecorderResult => {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  /** Ask for the final data once, including when the stream ref is already empty. */
  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder?.state === "recording") recorder.stop();
  }, []);

  useEffect(() => stopRecording, [stopRecording]);

  /** Ref changes are visible after the stream owner renders a stop or switch. */
  useEffect(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.stream !== streamRef.current) stopRecording();
  });

  /**
   * Start only on live input. Keep the recorder until its final data arrives
   * so repeated clicks cannot mix recordings or stop the same recorder twice.
   * @param callback Receives the completed blob for this recording.
   */
  const toggleRecording = useCallback(
    (callback?: RecordingCallback) => {
      if (mediaRecorderRef.current) {
        stopRecording();
        return;
      }

      const stream = streamRef.current;
      if (!stream?.active) return;

      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];

      /** Collect chunks in delivery order, including the last data event. */
      recorder.ondataavailable = (event) => {
        chunks.push(event.data);
      };

      /** Finish this session before invoking the caller's completion handler. */
      recorder.onstop = () => {
        mediaRecorderRef.current = null;
        setIsRecording(false);
        // Some browsers reset recorder.mimeType before dispatching stop.
        const type = chunks.find((chunk) => chunk.type)?.type || recorder.mimeType;
        callback?.(new Blob(chunks, { type }));
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    },
    [stopRecording, streamRef],
  );

  return {
    isRecording,
    toggleRecording,
  };
};

export default useRecorder;
