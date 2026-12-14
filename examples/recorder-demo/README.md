# Recorder and WebRTC Demo

<a href="https://stackblitz.com/github/AdeosunI/react-media-kit?file=examples%2Frecorder-demo%2Fsrc%2FApp.tsx&startScript=recorder-demo" target="_blank" rel="noopener noreferrer">
  <img src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open in StackBlitz" />
</a>

This demo uses [`useStream`, `useRecorder`, and `useWebRTC`](../../README.md#hooks) to preview, record, and share audio and video. Opening the page leaves your camera and microphone off.

## Requirements

- Node.js and npm
- A browser with WebRTC support. Only the sender needs camera and microphone access.

## Run locally

Already cloned the repository? Skip step 1. Already installed dependencies from the repository root? Skip step 2.

1. Clone the repository and open its root directory.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the recorder demo's Vite development server from the repository root:

   ```bash
   npm run dev --workspace=recorder-demo
   # Shorthand:
   npm run dev -w recorder-demo
   ```

4. Open the local URL printed in the terminal (usually `http://localhost:5173`).

## Try the recorder

1. Select **Start Stream** and allow camera and microphone access when prompted. The preview opens without recording.
2. Choose a camera and microphone. Hover over the preview to show the camera and microphone toggles. Changing devices preserves both toggle settings.
3. Select **Record**. The device selectors are disabled while recording because switching inputs would end the recording. You can still mute the microphone or turn off video.
4. Select **Stop Recording** to download the file and keep the preview open, or **Stop Stream** to download the recording and release both devices. The filename follows the browser's recording format, such as `recording.webm` or `recording.mp4`.

To record another clip after stopping the stream, select **Start Stream** and then **Record** again. A fresh session starts with both devices enabled.

### Cancelling or retrying

Select **Cancel** while waiting for access or switching devices to return to the start screen. The browser may still show its permission prompt. Granting a cancelled request will not reopen the preview.

If access fails, check the site's camera and microphone permissions and select **Start Stream** to retry.

## Try WebRTC

### One tab

Select **Start Stream**, then **Test Here**. The demo connects two WebRTC peers in the same tab and displays the received stream below the local preview. The remote video starts muted to prevent feedback. Use headphones before unmuting it.

### Two tabs or devices

1. **Sender** — Select **Start Stream**, then **Share Stream**. Select **Copy offer**.
2. **Viewer** — Open the demo separately and select **Watch a Stream**. Paste the offer and select **Create Answer**. This view uses no camera or microphone.
3. **Viewer** — Select **Copy answer** and return the text to the sender.
4. **Sender** — Paste the answer into **Viewer’s answer** and select **Connect**. Wait for **Connected** on both sides.

Share the full messages privately with the intended peer. Start with two tabs on one computer. For separate devices, use HTTPS on the sender and try the same local network. Some networks require a relay.

### Network settings

The demo uses no external ICE servers by default. To connect across networks, expand **Network settings (optional)** on each peer before creating an offer or answer.

1. Enter your provider's STUN URL to help discover reachable addresses.
2. For relayed connections, enter your TURN URL, username, and temporary credential. You can use TURN without a separate STUN server.
3. To check that TURN works, select **Require TURN relay** on both peers and connect. This disables direct connections. Leave it unchecked for normal use.

**Test Here** applies the same settings to both peers. The demo keeps settings in component memory through a reset and clears them when you leave the panel. Do not put TURN credentials in messages, source files, or public environment variables.

### Stop or retry

- **Disconnect** ends sharing and keeps local capture and recording active. Use it on both peers for an immediate reset.
- **Stop Stream** releases the devices, ends sharing, and finishes any recording. Switching inputs also ends sharing.
- **Reset** cancels a pending exchange. If setup fails, start again with a fresh offer and answer.

## Browser checks before release

Run these checks in Chrome, Firefox, and Safari on localhost or HTTPS.

| Check | Expected result |
| --- | --- |
| Start, deny access, then retry after granting permission | An error appears on denial. Retrying starts the preview. |
| Mute the microphone and switch cameras, then disable video and switch microphones | The muted microphone stays silent and the disabled camera stays off. |
| Record a short clip and play the download | Audio and video play. The filename matches the browser's container format. |
| Use **Test Here**, then disconnect | The second video plays, audio works after unmuting, and the local preview stays active after disconnect. |
| Connect two different browsers using the offer and answer | The viewer receives both tracks without requesting device access. |
| Enable **Require TURN relay** with valid credentials on both devices | Playback works across different networks through the relay. |

## Other commands

```bash
npm run build -w recorder-demo    # Type-check and create a production build
npm run preview -w recorder-demo  # Serve the production build locally
npm run lint -w recorder-demo     # Run ESLint
```
