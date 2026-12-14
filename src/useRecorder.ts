import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

/**
 * Receives the assembled recording after the recorder stops.
 * @param blob All recorded chunks in the recorder’s output format.
 */
type RecordingCallback = (blob: Blob) => void;

type UseRecorderResult = {
  /** `true` while a recording is in progress and `false` otherwise */
  isRecording: boolean;

  /**
   * Starts or stops recording. Pass a callback when starting to receive
   * the finished `Blob`. Does nothing when the stream ref is empty.
   *
   * @param callback Supplied when starting and ignored when stopping. Receives
   *   the recording when the recorder fires its stop event, which can happen
   *   after unmount or when the stream ends.
   * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop_event MDN: MediaRecorder stop event}
   */
  toggleRecording: (callback?: RecordingCallback) => void;
};

/**
 * Records the stream held by the ref when recording starts. Switching the
 * ref to another stream does not redirect an active recording.
 *
 * @param streamRef Ref to the source stream, such as the one from `useStream`.
 * @returns `isRecording` and `toggleRecording` to start or stop capture.
 *
 * @example
 * ```tsx
 * const { streamRef, streamIsLive } = useStream();
 * const { isRecording, toggleRecording } = useRecorder(streamRef);
 * return (
 *   <button disabled={!streamIsLive} onClick={() => toggleRecording(console.log)}>
 *     {isRecording ? "Stop" : "Record"}
 *   </button>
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
  const chunks = useRef<Blob[]>([]);

  /** Register cleanup for the lifetime of the hook. */
  useEffect(() => {
    /** Stop an active recorder on unmount. */
    return () => {
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current?.stop();
      }
    };
  }, []);

  /**
   * Starts a fresh recording if the stream is available.
   * @param callback Receives the final blob after the stop event.
   */
  const startRecording = useCallback(
    (callback?: RecordingCallback) => {
      if (!streamRef.current) return;
      mediaRecorderRef.current = new MediaRecorder(streamRef.current);
      chunks.current = [];
      /** Collect each chunk in delivery order. */
      mediaRecorderRef.current.ondataavailable = (e) => {
        chunks.current.push(e.data);
      };

      /** Combine all chunks after the final data event. */
      mediaRecorderRef.current.onstop = () => {
        setIsRecording(false);
        const blob = new Blob(chunks.current, {
          type: mediaRecorderRef.current!.mimeType,
        });
        if (callback) {
          callback(blob);
        }
      };

      mediaRecorderRef.current.start();

      setIsRecording(true);
    },
    [streamRef],
  );

  /** Requests a stop. The stop event clears the recording state. */
  const stopRecording = useCallback(() => {
    if (!streamRef.current) return;
    mediaRecorderRef.current?.stop();
  }, [streamRef]);

  /**
   * Starts or stops the recorder when a stream is present.
   * @param callback Completion handler for a new recording only.
   */
  const toggleRecording = useCallback(
    (callback?: RecordingCallback) => {
      if (!streamRef.current) return;
      if (!isRecording) {
        startRecording(callback);
      } else {
        stopRecording();
      }
    },
    [isRecording, startRecording, stopRecording, streamRef],
  );

  return {
    isRecording,
    toggleRecording,
  };
};

export default useRecorder;
