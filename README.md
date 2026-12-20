# Piano Accompaniment Studio

Turn a WAV recording into a piano accompaniment score. Preview the audio, play the score, and export it as PDF.

## Quick Start (Docker)

Install Docker Compose, Node.js with npm, and Python 3.11+ on macOS or Linux. Start Docker, then run:

```bash
npm run models:deploy
docker compose up --build -d
```

Run `npm run models:deploy` once and whenever [models.json](scripts/audio-score/models.json) changes. It downloads and verifies about 2.42 GB under `.audio-score-models/`. Docker mounts that directory read-only. See [model deployment](docs/development.md#models) for Azure Files and updates.

Open [http://localhost:3200/](http://localhost:3200/), choose a WAV file, then select **Transcribe**. Copy `.env.example` to `.env` only if you need a different port.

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
- Preview the selected recording before uploading.
- Choose **Export** next to a title or in an open score. **PDF** prints the current arrangement. **Score** saves an editable copy with piano audio, saved changes, unsaved edits and transposition.
- Use **Export** beside **Score Shelf** to back up the whole shelf. Use **Import** or drop either [file](docs/development.md#score-files) onto the shelf. Confirm to add independent copies, even for matching titles.
- Older scores with WAV audio still play and support PDF. To include them in an editable backup, transcribe the recordings again. Each score has a 40 MiB limit.
- Edit lyrics directly on the score in half-beat steps. Save your changes and bookmark the score to return to it.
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
    Upload[WAV upload] --> Server[Nuxt server]
    Server --> Models[Python models: separate piano and transcribe]
    Models --> Pipeline[TypeScript: convert notes into score data]
    Pipeline --> Score[VexFlow sheet music]
    Pipeline --> Player[Score playback]
    Models --> Piano[Original Piano playback]
```

Nuxt serves the website and starts the Python models. TypeScript prepares the notation and playback data. Docker runs these together on CPU.

**Stack:** Nuxt 3, Vue 3, TypeScript, Python, ffmpeg, Zod, VexFlow, Web Audio API, Vitest, and Playwright.

## Limitations

- One recording is processed at a time. Additional requests are rejected rather than queued.
- Transcription can misidentify notes, repeated strikes, and sustain. Note editing is not available yet.
- Jobs time out after 30 minutes. A server restart interrupts jobs still running.
- Uploads, results, and logs are not automatically deleted. See [data storage](docs/development.md#docker-data-and-logs).
- This is a local, single-server MVP without user authentication or cross-device job history. Docker exposes the website only on localhost.
- Score playback loads piano samples from an external CDN.
