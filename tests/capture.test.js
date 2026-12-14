import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useRecorder, useStream } from "@adeosuni/react-media-kit";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = { HTMLIFrameElement: class {} };
const devices = new EventTarget();
Object.defineProperty(globalThis, "navigator", {
  value: { mediaDevices: devices },
});

/** Simulate independent tracks so releasing just one cannot pass a cleanup test. */
function makeStream(inputs = ["camera", "mic"]) {
  const tracks = inputs.map((deviceId) => ({
    kind: deviceId === "camera" ? "video" : "audio",
    enabled: true,
    stopped: false,
    getSettings: () => ({ deviceId }),
    stop() {
      this.stopped = true;
    },
  }));
  const stream = new EventTarget();
  Object.defineProperty(stream, "active", {
    get: () => tracks.some((track) => !track.stopped),
  });
  stream.getTracks = () => tracks;
  stream.getVideoTracks = () => tracks.filter((track) => track.kind === "video");
  stream.getAudioTracks = () => tracks.filter((track) => track.kind === "audio");
  return stream;
}

/** Deliver the last chunk asynchronously, as the browser does. */
globalThis.MediaRecorder = class {
  constructor(stream) {
    this.stream = stream;
    this.mimeType = "video/webm";
  }

  start() {
    this.state = "recording";
  }

  stop() {
    assert.equal(this.state, "recording");
    this.state = "inactive";
    queueMicrotask(() => {
      this.ondataavailable({ data: new Blob(["final"]) });
      this.onstop();
    });
  }
};

/** Run the real hooks in a React root that renders no DOM elements. */
async function mount(t) {
  devices.getUserMedia = t.mock.fn(async () => makeStream());
  devices.enumerateDevices = t.mock.fn(async () => [
    { kind: "videoinput", deviceId: "camera" },
    { kind: "audioinput", deviceId: "mic" },
  ]);
  const root = createRoot({
    nodeType: 11,
    addEventListener() {},
    ownerDocument: { defaultView: window, addEventListener() {} },
  });
  const state = {};
  function Probe() {
    const stream = useStream();
    Object.assign(state, stream, useRecorder(stream.streamRef));
    return null;
  }
  await act(() =>
    root.render(createElement(StrictMode, null, createElement(Probe))),
  );
  state.videoRef.current = { srcObject: null };
  state.unmount = () => act(() => root.unmount());
  t.after(state.unmount);
  return state;
}

test("only explicit activation requests access, even in Strict Mode", async (t) => {
  const state = await mount(t);
  devices.dispatchEvent(new Event("devicechange"));
  state.handleCameraChangeById("camera");
  state.handleMicChange(true);
  state.toggleRecording();
  assert.equal(state.isRecording, false);
  assert.equal(devices.getUserMedia.mock.callCount(), 0);
  assert.equal(devices.enumerateDevices.mock.callCount(), 0);

  await act(async () => {
    await Promise.all([state.startStream(), state.startStream()]);
  });
  assert.equal(devices.getUserMedia.mock.callCount(), 1);
  assert.equal(state.streamIsLive, true);
  assert.equal(state.streamIsStarting, false);
  assert.equal(state.videoRef.current.srcObject, state.streamRef.current);
  assert.equal(state.cameras.length, 1);

  const stream = state.streamRef.current;
  await act(state.stopStream);
  assert.equal(stream.active, false);
  assert.equal(state.streamIsLive, false);
  assert.equal(state.streamRef.current, null);
  assert.equal(state.videoRef.current.srcObject, null);
  assert.equal(state.cameras.length, 0);
  devices.dispatchEvent(new Event("devicechange"));
  assert.equal(devices.enumerateDevices.mock.callCount(), 1);
});

test("switching either input preserves mute settings on the actual replacement tracks", async (t) => {
  const state = await mount(t);
  await act(state.startStream);
  const first = state.streamRef.current;
  await act(state.toggleMicrophone);
  await act(async () => state.handleCameraChangeById("camera"));

  const second = state.streamRef.current;
  assert.notEqual(second, first);
  assert.equal(second.getAudioTracks()[0].enabled, false);
  assert.equal(second.getVideoTracks()[0].enabled, true);
  assert.equal(state.micIsEnabled, false);

  await act(state.toggleCamera);
  await act(async () => state.handleMicChangeById("mic"));
  const third = state.streamRef.current;
  assert.notEqual(third, second);
  assert.ok(third.getTracks().every((track) => !track.enabled));
  assert.equal(state.videoIsEnabled, false);
  assert.equal(state.micIsEnabled, false);

  await act(state.stopStream);
  await act(state.startStream);
  assert.ok(state.streamRef.current.getTracks().every((track) => track.enabled));
});

test("temporarily omitting video preserves the camera toggle when restored", async (t) => {
  const state = await mount(t);
  await act(state.startStream);
  await act(state.toggleCamera);
  const audioOnly = makeStream(["mic"]);
  devices.getUserMedia.mock.mockImplementationOnce(async () => audioOnly);
  await act(async () => state.handleCameraChange(false));
  assert.equal(state.cameraId, null);
  await act(async () => state.handleCameraChange(true));
  assert.equal(audioOnly.active, false);
  assert.equal(state.streamRef.current.getVideoTracks()[0].enabled, false);
  assert.equal(state.micIsEnabled, true);
});

test("the finished blob retains its format if the browser clears the recorder MIME type", async (t) => {
  const state = await mount(t);
  const finish = t.mock.fn();
  t.mock.method(MediaRecorder.prototype, "stop", function () {
    this.state = "inactive";
    this.mimeType = "";
    this.ondataavailable({ data: new Blob(["video"], { type: "video/mp4;codecs=avc1" }) });
    this.onstop();
  });
  await act(state.startStream);
  await act(() => state.toggleRecording(finish));
  await act(() => state.toggleRecording());
  const [blob] = finish.mock.calls[0].arguments;
  assert.equal(blob.type, "video/mp4;codecs=avc1");
  assert.equal(await blob.text(), "video");
});

test("a late permission grant cannot replace a restarted stream", async (t) => {
  const state = await mount(t);
  let grant;
  devices.getUserMedia.mock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = resolve;
      }),
  );
  await act(() => {
    void state.startStream();
  });
  assert.equal(state.streamIsStarting, true);
  await act(state.stopStream);
  assert.equal(state.streamIsStarting, false);
  await act(state.startStream);
  const current = state.streamRef.current;
  const late = makeStream();
  await act(async () => grant(late));
  assert.equal(late.active, false);
  assert.equal(state.streamRef.current, current);
  assert.equal(current.active, true);
});

test("a denied request stays idle until retry", async (t) => {
  const state = await mount(t);
  t.mock.method(console, "error", () => {});
  devices.getUserMedia.mock.mockImplementationOnce(async () => {
    throw new Error("Permission denied");
  });
  await act(state.startStream);
  assert.ok(state.errorMessage);
  assert.equal(state.streamIsStarting, false);
  assert.equal(state.streamIsLive, false);
  await act(state.startStream);
  assert.equal(state.errorMessage, "");
  assert.equal(state.streamIsLive, true);
});

test("unmount releases the stream and finalizes a recording", async (t) => {
  const state = await mount(t);
  const finish = t.mock.fn();
  await act(state.startStream);
  const stream = state.streamRef.current;
  await act(() => state.toggleRecording(finish));
  await state.unmount();
  assert.equal(stream.active, false);
  assert.equal(state.streamRef.current, null);
  assert.equal(finish.mock.callCount(), 1);
});

test("a scan finishing after stop cannot request a replacement", async (t) => {
  const state = await mount(t);
  let finishScan;
  devices.enumerateDevices.mock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishScan = resolve;
      }),
  );
  await act(state.startStream);
  await act(state.stopStream);
  await act(async () => {
    finishScan([
      { kind: "videoinput", deviceId: "replacement" },
      { kind: "audioinput", deviceId: "mic" },
    ]);
  });
  assert.equal(devices.getUserMedia.mock.callCount(), 1);
  assert.equal(state.streamIsLive, false);
  assert.deepEqual(state.cameras, []);
});

for (const action of ["stop recording", "stop stream", "switch camera", "lose stream"]) {
  test(`${action} delivers one final blob and leaves recording off`, async (t) => {
    const state = await mount(t);
    const recordings = [];
    await act(state.startStream);
    const original = state.streamRef.current;
    await act(() => state.toggleRecording((blob) => recordings.push(blob)));
    assert.equal(state.isRecording, true);

    await act(async () => {
      if (action === "stop recording") state.toggleRecording();
      if (action === "stop stream") state.stopStream();
      if (action === "switch camera") state.handleCameraChange(true);
      if (action === "lose stream") original.dispatchEvent(new Event("inactive"));
    });
    assert.equal(state.isRecording, false);
    assert.equal(recordings.length, 1);
    assert.equal(await recordings[0].text(), "final");
    assert.equal(original.active, action === "stop recording");
    if (!state.streamIsLive) await act(state.startStream);
    assert.equal(state.streamIsLive, true);
    assert.equal(state.isRecording, false);
  });
}
