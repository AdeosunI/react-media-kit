import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

/**
 * Camera and microphone state and the controls that change them.
 * Returned by {@link useStream}.
 */
export interface UseStreamResult {
  /**
   * Starts a new session with both inputs enabled. Device changes preserve
   * their toggle settings until the session ends. Calls while starting or live
   * do nothing. Check `streamIsLive` and `errorMessage` for the result.
   * @returns A promise that resolves even if access is denied. After a
   *   failure, call `startStream()` again to retry.
   */
  startStream: () => Promise<void>;

  /**
   * Releases both devices, clears the preview and device lists, and finishes
   * any active recording. Cancels a pending start or switch. If the browser
   * grants access after cancellation, the hook releases those tracks immediately.
   */
  stopStream: () => void;

  /** `true` while waiting for a new stream, including device switches. */
  streamIsStarting: boolean;

  /**
   * Available cameras. The list is empty until the first device scan
   * after activation and clears when capture stops.
   */
  cameras: MediaDeviceInfo[];

  /**
   * Available microphones. The list is empty until the first device scan
   * after activation and clears when capture stops.
   */
  mics: MediaDeviceInfo[];

  /**
   * Active camera ID, or `null` if unavailable.
   */
  cameraId: string | null;

  /**
   * Active microphone ID, or `null` if unavailable.
   */
  micId: string | null;

  /**
   * A short message describing the most recent failure, or `""` if none.
   * Starting a new request or stopping the stream clears the message.
   */
  errorMessage: string;

  /**
   * Attach to a `<video>` element to show the preview. The hook sets its
   * `srcObject`, so don't set it yourself.
   */
  videoRef: RefObject<HTMLVideoElement | null>;

  /**
   * The active MediaStream, or `null`. Read it to record, but don't stop its
   * tracks, because the hook owns them.
   */
  streamRef: RefObject<MediaStream | null>;

  /** `false` when the microphone track is disabled/muted. */
  micIsEnabled: boolean;

  /** `false` when the camera track is disabled. */
  videoIsEnabled: boolean;

  /**
   * `true` while a stream is active. `false` during a device switch and after
   * a failed request.
   */
  streamIsLive: boolean;

  /**
   * Replaces a live stream with new video settings and the selected microphone.
   * Preserves both camera and microphone toggle settings.
   * Ends any active recording. Does nothing while idle or starting.
   * Pass `false` for audio only. Check `streamIsLive` and `errorMessage`
   * for the result.
   *
   * @param constraints Track settings, `true` for defaults, or `false` to omit video.
   */
  handleCameraChange: (
    constraints: NonNullable<MediaStreamConstraints["video"]>,
  ) => void;

  /**
   * Replaces a live stream with new audio settings and the selected camera.
   * Preserves both camera and microphone toggle settings.
   * Ends any active recording. Does nothing while idle or starting.
   * Pass `false` for video only. Check `streamIsLive` and `errorMessage`
   * for the result.
   *
   * @param constraints Track settings, `true` for defaults, or `false` to omit audio.
   */
  handleMicChange: (
    constraints: NonNullable<MediaStreamConstraints["audio"]>,
  ) => void;

  /**
   * Switches cameras on a live stream and ends any active recording.
   * Pass `"ideal"` to allow a fallback if the requested camera is unavailable.
   *
   * @param id A device ID from `cameras`.
   * @param match Defaults to `"exact"`, which requires the selected camera.
   */
  handleCameraChangeById: (
    id: string,
    match?: keyof ConstrainDOMStringParameters,
  ) => void;

  /**
   * Switches microphones on a live stream and ends any active recording.
   * Pass `"ideal"` to allow a fallback if the requested microphone is unavailable.
   *
   * @param id A device ID from `mics`.
   * @param match Defaults to `"exact"`, which requires the selected microphone.
   */
  handleMicChangeById: (
    id: string,
    match?: keyof ConstrainDOMStringParameters,
  ) => void;

  /**
   * Turns the camera track on or off. The track is disabled, not stopped, so
   * the stream stays active. A recording made while the camera is off contains
   * black frames. Does nothing if there is no stream.
   */
  toggleCamera: () => void;

  /**
   * Turns the microphone track on or off. The track is disabled, not stopped,
   * so the stream stays active. A recording made while the microphone is off
   * is silent. Does nothing if there is no stream.
   */
  toggleMicrophone: () => void;
}

/**
 * Starts idle. Call `startStream()` to request camera and microphone access.
 * Attach `videoRef` to a video element to preview the stream. Calling
 * `stopStream()` or unmounting releases the tracks and cancels pending requests.
 *
 * @returns Device lists, selected IDs, capture state, device controls, and
 *   the latest error message. Pass `streamRef` to `useRecorder` to record.
 *
 * @example
 * ```tsx
 * const {
 *   videoRef, startStream, stopStream, streamIsLive, streamIsStarting,
 * } = useStream();
 * const active = streamIsLive || streamIsStarting;
 * return (
 *   <>
 *     <video ref={videoRef} autoPlay muted playsInline />
 *     <button type="button" onClick={active ? stopStream : startStream}>
 *       {streamIsStarting ? "Cancel" : streamIsLive ? "Stop" : "Start"}
 *     </button>
 *   </>
 * );
 * ```
 */
const useStream = (): UseStreamResult => {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [streamIsStarting, setStreamIsStarting] = useState(false);
  const [micIsEnabled, setMicIsEnabled] = useState(false);
  const [videoIsEnabled, setVideoIsEnabled] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pendingRequest = useRef<symbol | null>(null);
  // Keep each input's last setting even when a switch temporarily omits it.
  const enabledInputs = useRef({ audio: true, video: true });
  const cameraId = stream?.getVideoTracks()[0]?.getSettings().deviceId ?? null;
  const micId = stream?.getAudioTracks()[0]?.getSettings().deviceId ?? null;

  /** Invalidate pending permissions and release hardware, including on unmount. */
  const releaseStream = useCallback(() => {
    pendingRequest.current = null;
    const previous = streamRef.current;
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    for (const track of previous?.getTracks() ?? []) track.stop();
  }, []);

  /** Release inputs on unmount without setting component state. */
  useEffect(() => releaseStream, [releaseStream]);

  /** Return to idle without allowing device events to reopen the stream. */
  const stopStream = useCallback(() => {
    releaseStream();
    setStream(null);
    setStreamIsStarting(false);
    setVideoIsEnabled(false);
    setMicIsEnabled(false);
    setCameras([]);
    setMics([]);
    setErrorMessage("");
  }, [releaseStream]);

  /**
   * Replace the current stream. A permission prompt cannot be dismissed
   * programmatically, so release any tracks granted after cancellation.
   * @param constraints Audio and video settings passed to the browser.
   */
  const showStream = useCallback(
    async (constraints: MediaStreamConstraints) => {
      const previous = streamRef.current;
      enabledInputs.current = previous
        ? {
            audio:
              previous.getAudioTracks()[0]?.enabled ?? enabledInputs.current.audio,
            video:
              previous.getVideoTracks()[0]?.enabled ?? enabledInputs.current.video,
          }
        : { audio: true, video: true };
      stopStream();
      const request = Symbol();
      pendingRequest.current = request;
      setStreamIsStarting(true);
      try {
        const next = await navigator.mediaDevices.getUserMedia(constraints);
        if (pendingRequest.current !== request) {
          for (const track of next.getTracks()) track.stop();
          return;
        }

        // Apply mute settings before the preview, recorder or peer sees the tracks.
        for (const track of next.getAudioTracks()) {
          track.enabled = enabledInputs.current.audio;
        }
        for (const track of next.getVideoTracks()) {
          track.enabled = enabledInputs.current.video;
        }
        streamRef.current = next;
        setStream(next);
        setVideoIsEnabled(next.getVideoTracks()[0]?.enabled ?? false);
        setMicIsEnabled(next.getAudioTracks()[0]?.enabled ?? false);
      } catch (error) {
        if (pendingRequest.current !== request) return;
        console.error("Could not access media devices.", error);
        setErrorMessage("Could not access the selected camera or microphone.");
      } finally {
        if (pendingRequest.current === request) {
          pendingRequest.current = null;
          setStreamIsStarting(false);
        }
      }
    },
    [stopStream],
  );

  /** Request both inputs once, even if the user clicks twice before rendering. */
  const startStream = useCallback(async () => {
    if (streamRef.current || pendingRequest.current) return;
    await showStream({ video: true, audio: true });
  }, [showStream]);

  /** Only monitor devices and attach the preview during a live session. */
  useEffect(() => {
    if (!stream || streamRef.current !== stream) return;
    const video = videoRef.current;
    if (video) video.srcObject = stream;
    const devices = navigator.mediaDevices;
    let scanId = 0;

    /** Ignore stale scans and replace disconnected inputs during capture. */
    async function refreshDevices() {
      const scan = ++scanId;
      try {
        const inputs = await devices.enumerateDevices();
        if (scan !== scanId || streamRef.current !== stream) return;

        const cameras = inputs.filter((d) => d.kind === "videoinput");
        const mics = inputs.filter((d) => d.kind === "audioinput");
        setCameras(cameras);
        setMics(mics);

        const nextCamera =
          cameraId && !cameras.some((d) => d.deviceId === cameraId)
            ? cameras[0]?.deviceId
            : cameraId;
        const nextMic =
          micId && !mics.some((d) => d.deviceId === micId)
            ? mics[0]?.deviceId
            : micId;
        if (
          nextCamera &&
          nextMic &&
          (nextCamera !== cameraId || nextMic !== micId)
        ) {
          void showStream({
            video: { deviceId: { exact: nextCamera } },
            audio: { deviceId: { exact: nextMic } },
          });
        }
      } catch {
        if (scan === scanId && streamRef.current === stream) {
          setErrorMessage("Could not read the available media devices.");
        }
      }
    }

    /** Reset controls if the browser ends capture outside the hook. */
    function handleInactive() {
      if (streamRef.current === stream) stopStream();
    }

    void refreshDevices();
    devices.addEventListener("devicechange", refreshDevices);
    stream.addEventListener("inactive", handleInactive);
    return () => {
      scanId++;
      devices.removeEventListener("devicechange", refreshDevices);
      stream.removeEventListener("inactive", handleInactive);
      if (video?.srcObject === stream) video.srcObject = null;
    };
  }, [stream, cameraId, micId, showStream, stopStream]);

  /**
   * Requests a new stream while preserving the other input by ID.
   * @param cameraConstraints Settings for the new video track.
   */
  function handleCameraChange(
    cameraConstraints: NonNullable<MediaStreamConstraints["video"]>,
  ) {
    if (!streamRef.current) return;
    void showStream({
      video: cameraConstraints,
      audio: micId !== null ? { deviceId: { exact: micId } } : false,
    });
  }

  /**
   * Requests a new stream while preserving the other input by ID.
   * @param micConstraints Settings for the new audio track.
   */
  function handleMicChange(
    micConstraints: NonNullable<MediaStreamConstraints["audio"]>,
  ) {
    if (!streamRef.current) return;
    void showStream({
      video: cameraId !== null ? { deviceId: { exact: cameraId } } : false,
      audio: micConstraints,
    });
  }

  /**
   * Selects a camera by device ID.
   * @param nextCameraId ID from the device list.
   * @param match Use `exact` (default) to require the ID or `ideal` to allow a fallback.
   */
  function handleCameraChangeById(
    nextCameraId: string,
    match: keyof ConstrainDOMStringParameters = "exact",
  ) {
    handleCameraChange({ deviceId: { [match]: nextCameraId } });
  }

  /**
   * Selects a microphone by device ID.
   * @param nextMicId ID from the device list.
   * @param match Use `exact` (default) to require the ID or `ideal` to allow a fallback.
   */
  function handleMicChangeById(
    nextMicId: string,
    match: keyof ConstrainDOMStringParameters = "exact",
  ) {
    handleMicChange({ deviceId: { [match]: nextMicId } });
  }

  /** Toggles the first video track, if present, and updates the control state. */
  const toggleCamera = useCallback(() => {
    if (streamRef.current) {
      const videoTracks = streamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        videoTracks[0]!.enabled = !videoTracks[0]!.enabled;
        setVideoIsEnabled(videoTracks[0]!.enabled);
      }
    }
  }, [setVideoIsEnabled, streamRef]);

  /** Toggles the first audio track, if present, and updates the control state. */
  const toggleMicrophone = useCallback(() => {
    if (streamRef.current) {
      const audioTracks = streamRef.current.getAudioTracks();
      if (audioTracks.length > 0) {
        audioTracks[0]!.enabled = !audioTracks[0]!.enabled;
        setMicIsEnabled(audioTracks[0]!.enabled);
      }
    }
  }, [setMicIsEnabled, streamRef]);

  return {
    cameras,
    mics,
    cameraId,
    micId,
    errorMessage,
    videoRef,
    streamRef,
    micIsEnabled,
    videoIsEnabled,
    streamIsLive: stream !== null,
    streamIsStarting,
    startStream,
    stopStream,
    handleCameraChange,
    handleMicChange,
    toggleCamera,
    toggleMicrophone,
    handleCameraChangeById,
    handleMicChangeById,
  };
};

export default useStream;
