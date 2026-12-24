# Piano Accompaniment Studio

Turn a WAV file or a short YouTube clip into a piano accompaniment score. Preview the audio, play the score, and export it as PDF.

## Quick Start (Docker)

Install Docker Compose, Node.js with npm, and Python 3.11+ on macOS or Linux. Start Docker, then run:

```bash
npm run models:deploy
docker compose up --build -d
```

Run `npm run models:deploy` once and whenever [models.json](scripts/audio-score/models.json) changes. It downloads and verifies about 2.42 GB under `.audio-score-models/`. Docker mounts that directory read-only. See [model deployment](docs/development.md#models) for Azure Files and updates.

Open [http://localhost:3200/](http://localhost:3200/), choose a WAV file or record a clip, then select **Transcribe**. Copy `.env.example` to `.env` only if you need a different port.

Open the [3D studio](http://localhost:3200/studio/) to use the piano room, sheet music and piano roll. Both views share the same library in the same browser at localhost:3200. See the [studio guide](docs/studio/README.md).

To stop:

```bash
docker compose down
```

## Background

Many piano learners can play from sheet music but struggle to learn songs by ear. Identifying chords and arranging an accompaniment that sounds like the original takes substantial effort, which can make learners give up. This project aims to make that experience accessible without requiring those skills.

## Goal

Let users specify a song title and artist, then have the application find the song and turn it into piano sheet music. Users should not need to prepare screenshots or recordings themselves.

## Features

- Upload a WAV file up to 60 seconds and 25 MB (25,000,000 bytes). The demo processes one recording at a time.
- In desktop Chrome, select **Paste a YouTube link** and load a video. Click the video or the play button to preview. See the [clip guide](docs/2026-12-21-youtube-clip-recording.md) and [recording design](docs/2026-12-20-youtube-clip-transcription.md).
  - Press Space to play or pause. If you use Tab to focus a button such as Stop or Record, Space activates that button.
  - Click inside the selection or drag the playhead to seek. Click outside to move the clip to a new start.
  - Drag either handle to see the frame at that end. Drag the space inside the selection or its top or bottom edge to move the whole clip and see its new start. The video stays paused when you release. Press Play to hear the selection from the start, or Esc during a drag to cancel it.
  - Left and Right move the playhead by 5 seconds, or 1 second with Shift. Click an end handle to adjust that end, or the top or bottom edge to move the whole clip with the same keys. Up and Down adjust preview volume in 5% steps.
  - Home returns to the start of the selection and keeps the current playback state. Stop returns there and pauses.
  - Choose **Record selection**, share this site's tab with audio, and stay on the tab until recording ends. Recording uses full player volume and restores your preview volume afterward.
- On the confirmation screen, download the WAV, adjust the selection and record again, or transcribe directly. Downloading a copy leaves the recording ready to submit.
- Preview the selected recording before uploading.
- Choose **Export** next to a title or in an open score. **PDF** prints the current arrangement. **Score** saves an editable copy with piano audio, saved changes, unsaved edits and transposition.
- Use **Export** beside **Score Shelf** to back up the whole shelf. Use **Import** or drop either [file](docs/development.md#score-files) onto the shelf. Confirm to add independent copies, even for matching titles.
- Older scores with WAV audio still play and support PDF. To include them in an editable backup, transcribe the recordings again. Each score has a 40 MiB limit.
- Add or delete notes, change their pitch or duration, and edit lyrics in half-beat steps. Save your changes and bookmark the score to return to it.
- Play the score or the separated piano audio (**Original Piano**), with seeking and tempo control.
- Cancel transcription or reconnect after refreshing while the server remains running.

## Local Development

Install Node.js, npm, ffmpeg, and the [Python runtime and models](docs/development.md#local-python-runtime). From the project root, run:

```bash
npm install
npm run dev -- --port 3200
```

Open [http://localhost:3200/](http://localhost:3200/). Press `Ctrl+C` to stop. See the [development guide](docs/development.md) for command-line transcription and Docker logs.

## Testing

```bash
npm test
npm run typecheck
npm run test:e2e
```

`npm test` runs unit and component tests. [E2E tests](docs/development.md#run-e2e-locally) use Docker, Python 3 and Chromium. They serve the static site on port 3500 and the production API on 3400. The upload flow replaces only the four AI inference tools. You can keep the app running on port 3200.

See the [test inventory](docs/test-inventory.html) for coverage.

## Architecture

```mermaid
flowchart LR
    Video[Embedded YouTube player] --> Capture[Tab audio to WAV]
    Capture --> Confirm[Preview WAV]
    File[Local WAV] --> Confirm
    Confirm -->|Transcribe| Server[Nuxt server]
    Server --> Models[Python models: separate piano and transcribe]
    Models --> Pipeline[TypeScript: convert notes into score data]
    Pipeline --> Score[VexFlow sheet music]
    Pipeline --> Player[Score playback]
    Models --> Piano[Original Piano playback]
```

The default Docker Compose setup serves the site and API on localhost. The [hosted demo](docs/development.md#deploy-to-cloudflare-and-azure) serves a static frontend and runs the API in a separate container. In both setups, the Nuxt server starts the Python models on CPU. TypeScript prepares the notation and playback data.

**Stack:** Nuxt 3, Vue 3, TypeScript, Python, ffmpeg, Zod, VexFlow, Web Audio API, Vitest, and Playwright.

## Limitations

- Recording requires a secure context (HTTPS or localhost), tab audio sharing, and an embeddable video that plays normally. When playback fails, the selection is kept for another attempt. A recording stays in memory until you leave or reload the page.
- One recording is processed at a time. Additional requests are rejected rather than queued.
- Transcription can misidentify notes, repeated strikes, and sustain.
- Jobs time out after 30 minutes. A server restart interrupts jobs still running.
- After saving the score and piano audio locally, the browser asks the server to delete the job's uploads, results, and logs. Every 10 minutes, the server removes remaining job directories older than one hour, skipping active work. Files may disappear sooner. See [storage and recovery](docs/development.md#docker-data-and-logs).
- Neither deployment provides user accounts or cross-device job history.
- Score playback loads piano samples from an external CDN.
