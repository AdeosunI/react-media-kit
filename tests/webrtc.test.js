import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useWebRTC } from "@adeosuni/react-media-kit";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = { HTMLIFrameElement: class {} };

globalThis.MediaStream = class extends EventTarget {
  constructor(tracks = []) {
    super();
    this.tracks = tracks;
  }

  get active() {
    return this.tracks.some((track) => track.readyState === "live");
  }

  getTracks() {
    return this.tracks;
  }

  addTrack(track) {
    this.tracks.push(track);
  }
};

/** Create separate audio and video tracks owned by the caller. */
function makeStream() {
  const tracks = ["audio", "video"].map((kind) =>
    Object.assign(new EventTarget(), {
      kind,
      id: kind,
      readyState: "live",
      stop() {
        this.readyState = "ended";
      },
    }),
  );
  return new MediaStream(tracks);
}

const peers = [];
beforeEach(() => {
  peers.length = 0;
});

/** Hold ICE gathering open so tests can complete or cancel it explicitly. */
globalThis.RTCPeerConnection = class extends EventTarget {
  connectionState = "new";
  iceGatheringState = "new";
  sent = [];

  constructor(configuration) {
    super();
    this.configuration = configuration;
    peers.push(this);
  }

  addTrack(track) {
    this.sent.push(track);
  }

  async createOffer() {
    return { type: "offer", sdp: "offer" };
  }

  async createAnswer() {
    assert.equal(this.remoteDescription.type, "offer");
    return { type: "answer", sdp: "answer" };
  }

  async setRemoteDescription(description) {
    this.remoteDescription = description;
  }

  async setLocalDescription(description) {
    this.localDescription = description;
    this.iceGatheringState = "gathering";
  }

  finishGathering() {
    const { type, sdp } = this.localDescription;
    this.localDescription = { type, sdp: sdp + " with candidates" };
    this.iceGatheringState = "complete";
    this.dispatchEvent(new Event("icegatheringstatechange"));
  }

  close() {
    this.connectionState = "closed";
  }
};

/** Render the public hook in its own Strict Mode root without device access. */
async function mount(t, streamRef, config) {
  const root = createRoot({
    nodeType: 11,
    addEventListener() {},
    ownerDocument: { defaultView: window, addEventListener() {} },
  });
  const state = {};
  function Probe() {
    Object.assign(state, useWebRTC(streamRef, config));
    return null;
  }
  state.render = () =>
    act(() => root.render(createElement(StrictMode, null, createElement(Probe))));
  state.unmount = () => act(() => root.unmount());
  t.after(state.unmount);
  await state.render();
  state.remoteVideoRef.current = { srcObject: null };
  return state;
}

/** Complete a negotiation only after the asynchronous description is set. */
async function gather(start) {
  let pending;
  await act(() => {
    pending = start();
  });
  const peer = peers.at(-1);
  assert.equal(peer.iceGatheringState, "gathering");
  await act(async () => {
    peer.finishGathering();
    await pending;
  });
  return pending;
}

test("a sender and a receive-only viewer exchange complete descriptions", async (t) => {
  const local = makeStream();
  const config = { iceServers: [{ urls: "stun:example.test" }] };
  const sender = await mount(t, { current: local }, config);
  const viewer = await mount(t);
  assert.equal(peers.length, 0);
  assert.equal(sender.connectionState, "idle");

  const offer = await gather(sender.createOffer);
  assert.deepEqual(offer, { type: "offer", sdp: "offer with candidates" });
  const answer = await gather(() => viewer.acceptOffer(offer));
  assert.deepEqual(answer, { type: "answer", sdp: "answer with candidates" });
  await act(() => sender.acceptAnswer(answer));
  const [outgoing, incoming] = peers;
  assert.deepEqual(outgoing.configuration, config);
  assert.deepEqual(outgoing.sent, local.getTracks());
  assert.deepEqual(incoming.sent, []);
  assert.deepEqual(outgoing.remoteDescription, answer);
  assert.deepEqual(incoming.remoteDescription, offer);

  const remote = makeStream();
  await act(() => {
    incoming.connectionState = "connected";
    incoming.onconnectionstatechange();
    for (const track of remote.getTracks()) {
      incoming.ontrack({ track, streams: [remote] });
    }
  });
  assert.equal(viewer.connectionState, "connected");
  assert.equal(viewer.remoteVideoRef.current.srcObject, viewer.remoteStream);
  assert.deepEqual(viewer.remoteStream.getTracks(), remote.getTracks());

  await act(viewer.disconnect);
  assert.equal(incoming.connectionState, "closed");
  assert.equal(viewer.remoteStream, null);
  assert.equal(viewer.remoteVideoRef.current.srcObject, null);
  assert.equal(viewer.connectionState, "idle");
  await sender.unmount();
  assert.equal(outgoing.connectionState, "closed");
  assert.ok(local.getTracks().every((track) => track.readyState === "live"));
});

test("creating an offer requires active local media", async (t) => {
  const ref = { current: null };
  const sender = await mount(t, ref);
  await act(() => assert.rejects(sender.createOffer()));
  assert.ok(sender.errorMessage);
  ref.current = new MediaStream();
  await act(() => assert.rejects(sender.createOffer()));
  assert.equal(peers.length, 0);
});

test("a two-way answer sends local media and groups streamless remote tracks", async (t) => {
  const local = makeStream();
  const answerer = await mount(t, { current: local });
  await gather(() => answerer.acceptOffer({ type: "offer", sdp: "offer" }));
  const [peer] = peers;
  assert.deepEqual(peer.sent, local.getTracks());

  const tracks = makeStream().getTracks();
  await act(() => {
    for (const track of tracks) peer.ontrack({ track, streams: [] });
  });
  assert.deepEqual(answerer.remoteStream.getTracks(), tracks);
  await act(() => {
    local.dispatchEvent(new Event("inactive"));
  });
  assert.equal(peer.connectionState, "closed");
  assert.equal(answerer.connectionState, "idle");
});

test("a malformed answer releases the peer and allows a fresh offer", async (t) => {
  const sender = await mount(t, { current: makeStream() });
  await gather(sender.createOffer);
  await act(() =>
    assert.rejects(sender.acceptAnswer({ type: "answer", sdp: " " })),
  );
  assert.equal(peers[0].connectionState, "closed");
  assert.equal(sender.connectionState, "failed");
  assert.ok(sender.errorMessage);
  await gather(sender.createOffer);
  assert.equal(sender.errorMessage, "");
  assert.equal(sender.connectionState, "new");
});

test("a missing incoming offer cannot initiate outgoing sharing", async (t) => {
  const answerer = await mount(t, { current: makeStream() });
  await act(() => assert.rejects(answerer.acceptOffer(null)));
  assert.equal(peers.length, 0);
});

test("a connection failure clears playback without ending local capture", async (t) => {
  const local = makeStream();
  const sender = await mount(t, { current: local });
  await gather(sender.createOffer);
  const [peer] = peers;
  await act(() => sender.acceptAnswer({ type: "answer", sdp: "answer" }));
  await act(() => {
    peer.ontrack({ track: makeStream().getTracks()[0], streams: [] });
  });
  assert.ok(sender.remoteVideoRef.current.srcObject);
  await act(() => {
    peer.connectionState = "failed";
    peer.onconnectionstatechange();
  });
  assert.equal(sender.connectionState, "failed");
  assert.ok(sender.errorMessage);
  assert.equal(sender.remoteStream, null);
  assert.equal(sender.remoteVideoRef.current.srcObject, null);
  assert.equal(peer.connectionState, "closed");
  assert.ok(local.active);
});

test("replacing the capture stream closes the peer without sending the new tracks", async (t) => {
  const ref = { current: makeStream() };
  const sender = await mount(t, ref);
  const original = ref.current;
  await gather(sender.createOffer);
  ref.current = makeStream();
  await sender.render();
  assert.equal(peers.length, 1);
  assert.equal(peers[0].connectionState, "closed");
  assert.equal(sender.connectionState, "idle");
  assert.ok(original.active);
  assert.ok(ref.current.active);
});

test("disconnect cancels gathering and ignores late events after a restart", async (t) => {
  const sender = await mount(t, { current: makeStream() });
  let cancelled;
  await act(() => {
    cancelled = assert.rejects(sender.createOffer());
  });
  const [old] = peers;
  const lateTrack = old.ontrack;
  const lateState = old.onconnectionstatechange;
  await act(async () => {
    sender.disconnect();
    await cancelled;
  });
  assert.equal(old.connectionState, "closed");
  await gather(sender.createOffer);
  await act(() => {
    old.finishGathering();
    lateState();
    lateTrack({ track: makeStream().getTracks()[0], streams: [] });
  });
  assert.equal(sender.remoteStream, null);
  assert.equal(sender.errorMessage, "");
  assert.equal(sender.connectionState, "new");
});

test("disconnect rejects a pending browser operation even if it never settles", async (t) => {
  const sender = await mount(t, { current: makeStream() });
  await gather(sender.createOffer);
  peers[0].setRemoteDescription = () => new Promise(() => {});
  await act(async () => {
    const pending = sender.acceptAnswer({ type: "answer", sdp: "answer" });
    sender.disconnect();
    await assert.rejects(pending, { name: "AbortError" });
  });
  assert.equal(sender.connectionState, "idle");
  assert.equal(sender.errorMessage, "");
});
