import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useEffectEvent,
  type RefObject,
} from "react";

/**
 * Camera and microphone state and the controls that change them.
 * Returned by {@link useStream}.
 */
export interface UseStreamResult {
  /**
   * Video input devices from the most recent device scan. Labels are blank
   * until the user grants camera permission.
   */
  cameras: MediaDeviceInfo[];

  /**
   * Audio input devices from the most recent device scan. Labels are blank
   * until the user grants microphone permission.
   */
  mics: MediaDeviceInfo[];

  /**
   * Selected camera ID, or `null` if unknown. During a switch this may
   * reflect the requested device until the browser reports the actual ID.
   */
  cameraId: string | null;

  /**
   * Selected microphone ID, or `null` if unknown. During a switch this may
   * reflect the requested device until the browser reports the actual ID.
   */
  micId: string | null;

  /**
   * A short message describing the most recent failure, or `""` if none.
   * Cleared when a stream starts successfully.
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
   * Restarts capture with new video settings and the selected microphone.
   * Pass `false` for audio only. Check `streamIsLive` and `errorMessage`
   * for the result.
   *
   * @param constraints Track settings, `true` for defaults, or `false` to omit video.
   */
  handleCameraChange: (
    constraints: NonNullable<MediaStreamConstraints["video"]>,
  ) => void;

  /**
   * Restarts capture with new audio settings and the selected camera.
   * Pass `false` for video only. Check `streamIsLive` and `errorMessage`
   * for the result.
   *
   * @param constraints Track settings, `true` for defaults, or `false` to omit audio.
   */
  handleMicChange: (
    constraints: NonNullable<MediaStreamConstraints["audio"]>,
  ) => void;

  /**
   * Requests a camera by ID. Pass `"ideal"` to allow a fallback if the
   * requested camera is unavailable.
   *
   * @param id A device ID from `cameras`.
   * @param match Defaults to `"exact"`, which requires the selected camera.
   */
  handleCameraChangeById: (
    id: string,
    match?: keyof ConstrainDOMStringParameters,
  ) => void;

  /**
   * Requests a microphone by ID. Pass `"ideal"` to allow a fallback if the
   * requested microphone is unavailable.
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
 * Requests camera and microphone access on mount and previews the stream
 * through `videoRef`. Device changes can restart capture. Unmounting stops
 * the active tracks and invalidates pending requests.
 *
 * @returns Device lists, selected IDs, capture state, device controls, and
 *   the latest error message. Pass `streamRef` to `useRecorder` to record.
 *
 * @example
 * ```tsx
 * const { videoRef, errorMessage } = useStream();
 * return <><video ref={videoRef} autoPlay muted playsInline />{errorMessage}</>;
 * ```
 */
const useStream = (): UseStreamResult => {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [micId, setMicId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [streamIsLive, setStreamIsLive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [micIsEnabled, setMicIsEnabled] = useState(false);
  const [videoIsEnabled, setVideoIsEnabled] = useState(false);
  const streamRequestIdRef = useRef(0);
  const deviceEnumerationRequestIdRef = useRef(0);

  /**
   * Stops the current tracks before requesting a replacement stream. Only
   * the latest request can update the preview or report a failure.
   *
   * @param constraints Audio and video settings passed to `getUserMedia`.
   * @returns A promise resolving to the stream, `null` on failure, or
   *   `undefined` if a newer request or cleanup superseded this one.
   */
  const showStream = useCallback(
    async (constraints: MediaStreamConstraints) => {
      const nextCameraId = getDeviceIdFromConstraints(constraints, "video");
      const nextMicId = getDeviceIdFromConstraints(constraints, "audio");
      const streamRequestId = ++streamRequestIdRef.current;

      try {
        streamRef.current?.getTracks().forEach(
          /** Release the previous input. */
          (track) => track.stop(),
        );
        streamRef.current = null;

        setVideoIsEnabled(false);
        setMicIsEnabled(false);
        setStreamIsLive(false);

        setCameraId(nextCameraId);
        setMicId(nextMicId);

        const nextStream =
          await navigator.mediaDevices.getUserMedia(constraints);

        if (streamRequestId !== streamRequestIdRef.current) {
          nextStream.getTracks().forEach(
            /** Release the superseded input. */
            (track) => track.stop(),
          );
          return;
        }

        streamRef.current = nextStream;
        if (videoRef.current) videoRef.current.srcObject = nextStream;

        setCameraId(
          nextStream.getVideoTracks()[0]?.getSettings().deviceId ?? null,
        );
        setMicId(
          nextStream.getAudioTracks()[0]?.getSettings().deviceId ?? null,
        );
        setVideoIsEnabled(true);
        setMicIsEnabled(true);
        setStreamIsLive(true);
        setErrorMessage("");

        return nextStream;
      } catch (error) {
        if (streamRequestId !== streamRequestIdRef.current) {
          return;
        }
        console.error("Could not access media devices.", error);
        setErrorMessage("Could not access the selected camera or microphone.");
        return null;
      }
    },
    [],
  );

  /**
   * Refreshes the input lists and discards stale scans. If a selection changes,
   * restarts capture with the first available replacement when both inputs exist.
   */
  const handleDeviceChange = useEffectEvent(async () => {
    const deviceEnumerationRequestId = ++deviceEnumerationRequestIdRef.current;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (deviceEnumerationRequestId !== deviceEnumerationRequestIdRef.current)
        return;

      const nextCameras = devices.filter(
        /** Select camera inputs. */
        (d) => d.kind === "videoinput",
      );
      const nextMics = devices.filter(
        /** Select microphone inputs. */
        (d) => d.kind === "audioinput",
      );

      setCameras(nextCameras);
      setMics(nextMics);

      const nextCameraId = nextCameras.some(
        /** Check whether the selected camera is still available. */
        (d) => d.deviceId === cameraId,
      )
        ? cameraId
        : (nextCameras[0]?.deviceId ?? null);

      const nextMicId = nextMics.some(
        /** Check whether the selected microphone is still available. */
        (d) => d.deviceId === micId,
      )
        ? micId
        : (nextMics[0]?.deviceId ?? null);

      if (nextCameraId !== cameraId || nextMicId !== micId) {
        if (nextCameraId && nextMicId) {
          await showStream({
            video: { deviceId: { exact: nextCameraId } },
            audio: { deviceId: { exact: nextMicId } },
          });
        }
      }
    } catch {
      if (
        deviceEnumerationRequestId === deviceEnumerationRequestIdRef.current
      ) {
        setErrorMessage("Could not read the available media devices.");
      }
    }
  });

  /** Start capture and monitor changes to connected devices. */
  useEffect(() => {
    /** Requests both inputs before scanning so the browser can expose device labels. */
    async function initialize() {
      const stream = await showStream({ video: true, audio: true });
      if (!stream) return;

      handleDeviceChange();
    }

    /** Forwards device changes to the latest scan logic. */
    const handler = () => {
      handleDeviceChange();
    };

    void initialize();
    navigator.mediaDevices.addEventListener("devicechange", handler);

    /** Invalidate pending work, release devices, and unsubscribe. */
    return () => {
      streamRequestIdRef.current++;
      deviceEnumerationRequestIdRef.current++;
      streamRef.current?.getTracks().forEach(
        /** Release the active input. */
        (track) => track.stop(),
      );
      navigator.mediaDevices.removeEventListener("devicechange", handler);
    };
  }, [showStream]);

  /**
   * Requests a new stream while preserving the other input by ID.
   * @param cameraConstraints Settings for the new video track.
   */
  function handleCameraChange(
    cameraConstraints: NonNullable<MediaStreamConstraints["video"]>,
  ) {
    showStream({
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
    showStream({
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
    streamIsLive,
    handleCameraChange,
    handleMicChange,
    toggleCamera,
    toggleMicrophone,
    handleCameraChangeById,
    handleMicChangeById,
  };
};

export default useStream;

/**
 * Reads a tentative selection before the browser resolves a stream request.
 *
 * @param constraints Settings for the requested stream.
 * @param kind Track kind to inspect.
 * @returns A plain string ID or a single `ideal` ID. Returns `null` for
 *   other forms, including `exact` constraints and lists.
 */
const getDeviceIdFromConstraints = (
  constraints: MediaStreamConstraints,
  kind: "audio" | "video",
): string | null => {
  if (typeof constraints[kind] === "object") {
    if (typeof constraints[kind].deviceId === "string") {
      return constraints[kind].deviceId;
    }
    if (
      typeof constraints[kind].deviceId === "object" &&
      "ideal" in constraints[kind].deviceId &&
      typeof constraints[kind].deviceId.ideal === "string"
    ) {
      return constraints[kind].deviceId.ideal;
    }
  }
  return null;
};
