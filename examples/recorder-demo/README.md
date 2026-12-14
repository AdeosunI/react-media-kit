# Recorder Demo

<a href="https://stackblitz.com/github/AdeosunI/react-media-kit?file=examples%2Frecorder-demo%2Fsrc%2FApp.tsx&startScript=recorder-demo" target="_blank" rel="noopener noreferrer">
  <img src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open in StackBlitz" />
</a>

This demo uses [`useStream` and `useRecorder`](../../README.md#hooks) to preview the camera, select inputs, and save a recording. Opening the page leaves your camera and microphone off.

## Requirements

- Node.js and npm
- A modern browser with camera and microphone access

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
2. Choose a camera and microphone. Hover over the preview to show the camera and microphone toggles.
3. Select **Record**. The device selectors are disabled while recording because switching inputs would end the recording. You can still mute the microphone or turn off video.
4. Select **Stop Recording** to download `recording.webm` and keep the preview open, or **Stop Stream** to download the recording and release both devices.

To record another clip after stopping the stream, select **Start Stream** and then **Record** again.

### Cancelling or retrying

Select **Cancel** while waiting for access or switching devices to return to the start screen. The browser may still show its permission prompt. Granting a cancelled request will not reopen the preview.

If access fails, check the site's camera and microphone permissions and select **Start Stream** to retry.

## Other commands

```bash
npm run build -w recorder-demo    # Type-check and create a production build
npm run preview -w recorder-demo  # Serve the production build locally
npm run lint -w recorder-demo     # Run ESLint
```
