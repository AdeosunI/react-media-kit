import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

type RecordingCallback = (blob: Blob) => void;

type UseRecorderResult = {
  /** `true` while a recording is in progress and `false` otherwise */
  isRecording: boolean;

  /**
   * Starts a recording if none is in progress, or stops the current one.
   *
   * - When not recording, starts a new recording. `callback`, if given, is
   *   stored and called when the recording stops.
   * - When recording, stops it. The recorder's `stop` event fires, and the
   *   stored callback is called with the recorded Blob.
   *
   * Starting does nothing if the stream ref is empty.
   *
   * @param callback Called with the recorded Blob when the recording stops. If unmounting
   * is what triggers the recording to stop, the callback will not be called.
   *
   * Stopping the recording, triggering the MediaRecorder's stop event, calling the callback, can be caused by other means.
   * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop_event MDN: MediaRecorder stop event}
   */
  toggleRecording: (callback?: RecordingCallback) => void;
};

/**
 * Records a MediaStream with the MediaRecorder API.
 *  @param streamRef Ref to the MediaStream to record. If it is unavailable, `null`,
 * recording cannot start and all methods do nothing when called
 *
 * @returns An object with:
 * - `isRecording`
 * - `toggleRecording`
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder MDN: MediaRecorder}
 */
const useRecorder = (
  streamRef: RefObject<MediaStream | null>,
): UseRecorderResult => {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current?.stop();
      }
    };
  }, []);

  const startRecording = useCallback(
    (callback?: RecordingCallback) => {
      if (!streamRef.current) return;
      mediaRecorderRef.current = new MediaRecorder(streamRef.current);
      chunks.current = [];
      mediaRecorderRef.current.ondataavailable = (e) => {
        chunks.current.push(e.data);
      };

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

  const stopRecording = useCallback(() => {
    if (!streamRef.current) return;
    mediaRecorderRef.current?.stop();
  }, [streamRef]);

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
