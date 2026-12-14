# Development Guide

## Deploy the Azure demo

Push to `main` to run tests and publish the Linux amd64 image to GHCR. The [deployment workflow](../.github/workflows/deploy.yml) tags the image with the full commit SHA. With all three Azure secrets unset, it stops after publishing.

Before enabling deployment for the first time:

1. Open the existing `piano-accompaniment` Container App in `DefaultResourceGroup-EA`. Use single revision mode and external HTTPS ingress. Change the Quickstart target port from 80 to **3200** when switching to the real image; this app-wide change can briefly interrupt the sample site.
2. After the first publish, confirm the package is **Private** in [GitHub Packages](https://github.com/Kuo-Chun-Ting?tab=packages).
   Create a [personal access token (classic)](https://github.com/settings/tokens/new) with only `read:packages`. Set a custom expiry one year from today and a reminder before it expires. This scope covers all packages the account can read. In the Container App's registry settings, enter `ghcr.io`, your GitHub username and the token as the password. [Azure GHCR setup](https://learn.microsoft.com/en-us/azure/container-apps/github-actions#deploy-images-from-non-acr-registries)
3. Grant the deployment identity permission to update this app and read its revisions. Configure its GitHub federated credential for the `main` branch of this repo. Set `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` and `AZURE_SUBSCRIPTION_ID` in [Actions secrets](https://github.com/Kuo-Chun-Ting/piano-accompaniment/settings/secrets/actions). Run the workflow on `main` or push the next commit. [Azure OIDC setup](https://learn.microsoft.com/en-us/azure/developer/github/connect-from-azure-openid-connect)

After the revision is ready, open the public Application URL on a phone, upload a WAV of up to one minute, play the score and download its PDF. Record the cold-start and transcription times separately.

Before the pull token expires, create a separate token with the same settings and update the `ghcr.io` password in Azure. Deploy a newly published image and confirm its revision is ready and the site opens. Then revoke the old token in GitHub.

To roll back, revert the faulty commit on `main` and push. For immediate recovery, redeploy the full SHA from a previously successful deploy in [Actions](https://github.com/Kuo-Chun-Ting/piano-accompaniment/actions):

```bash
az containerapp update -g DefaultResourceGroup-EA -n piano-accompaniment \
  --image "ghcr.io/kuo-chun-ting/piano-accompaniment:<previous-successful-sha>"
```

Verify that revision is ready. The next deployment follows `main`; rerunning an older workflow skips deployment when its SHA differs from `main`.

## Score files

**Export → Score** creates a single `.score.json` file. **Export** beside **Scores** creates `Scores.library.json` with `schemaVersion: 1` and a nonempty `scores` array of complete, independently versioned scores. Each score is limited to 40 MiB of UTF-8 JSON including the Base64-encoded 16-bit FLAC. A problem with any score stops the whole download and identifies the affected titles.

**Import** recognizes either format by content. The browser validates each score and decodes one recording at a time. After confirmation, one transaction adds all copies with fresh IDs and leaves the user on the shelf. Canceling or failing the import leaves existing scores untouched.

Transcription and pitch analysis use the original 32-bit float WAV stem. The last step encodes `piano.flac` for **Original Piano**. Export embeds it in `source.referenceAudio.src` as `data:audio/flac;base64,…`. Import restores the audio as a separate Blob. Existing shelf scores with WAV audio remain playable. Re-transcribing creates a new score without the old edits.

For transcription experiments, give the model the [source schema](schemas/score-source.schema.json) and [one-bar example](schemas/score-source.example.json). Ask for `title`, `tempo` and `version`. Use `parseViewerData` to check rules such as four beats per voice. The resulting `source` can drive Score playback. To import it through the website, supply the matching 16-bit piano FLAC, beat timings and the [full file structure](../shared/score-library/scoreFile.ts).

After changing [the shared score definition](../tools/audio-score-viewer/viewerData.ts), run `node --import tsx scripts/score-source-schema.ts` and `npm test` to regenerate and verify the schema.

## Models

Docker downloads missing models into the `audio-score-models` volume before starting Nuxt. No host model directory or API key is needed. `AUDIO_SCORE_MODELS_DIR` is no longer used by Compose; existing host model files are left untouched.

[models.json](../scripts/audio-score/models.json) pins download URLs and SHA256 hashes for BS-RoFormer, All-In-One (including its Demucs dependency), and Whisper. TransKun includes its weights in the installed package. The downloads use the same upstream sources as the inference packages; their licenses still apply.

[prepare-models.py](../scripts/audio-score/prepare-models.py) verifies existing files, replaces corrupt files, and publishes downloads only after checksum validation. It prepares Hugging Face snapshot directories and pins `refs/main` after all files pass. The server starts with `HF_HUB_OFFLINE=1` so inference uses these snapshots without updating them. A failed download prevents startup and is reported in the container logs.

For local development, use the same setup script with your local runtime's model directory. On macOS:

```bash
python3 scripts/audio-score/prepare-models.py \
  --models-dir "$HOME/Library/Application Support/Piano Accompaniment/audio-score/models" \
  -- npm run dev -- --port 3200
```

On Linux, use `~/.local/share/piano-accompaniment/audio-score/models`. Python dependencies and ffmpeg must be installed first for local development; Docker installs them during its build.

## Local Python Runtime

Install ffmpeg and make it available on PATH. Create a Python virtual environment named `venv` at the location below and install [requirements.txt](../scripts/audio-score/requirements.txt) in it. The setup script above prepares the adjacent `models/` folder.

- macOS: `~/Library/Application Support/Piano Accompaniment/audio-score/`
- Linux: `~/.local/share/piano-accompaniment/audio-score/`

Docker installs its own runtime. Do not copy a macOS virtual environment into a Linux container.

For Python 3.12, `requirements.txt` pins the direct dependencies and loads [constraints.txt](../scripts/audio-score/constraints.txt) for indirect dependencies. Platform markers preserve the versions used on Linux and macOS. To update the pins, resolve in a clean environment, run `python -m pip check` and `python scripts/audio-score/check-environment.py`, then transcribe a real WAV through the website. The environment check also decodes a short WAV with faster-whisper and PyAV.

## Command-line Transcription

The CLI (command-line interface) runs transcription without the website. Use it to develop and debug the pipeline. It requires the local Python runtime and models.

From the project root:

```bash
npm run audio:score -- "./recording.wav"
```

This creates or overwrites `.audio-score/recording/` beside the WAV file. If the WAV is in the project root, stop the website and start the preview server:

```bash
npm run audio:score:serve
```

Open [the generated score](http://127.0.0.1:3200/.audio-score/recording/index.html). This server serves only files inside the project directory.

To verify the sample outputs, place `安靜.wav` and `楓.wav` in the project root, then run:

```bash
npm run audio:score -- "./安靜.wav"
npm run audio:score -- "./楓.wav"
npm run audio:score:verify
```

The source recordings are not included in Git. The verification script compares the new FLAC and the tracked WAV in `tests/fixtures/audio/` after decoding both to 16-bit PCM.

## Docker Data and Logs

View server logs:

```bash
docker compose logs -f web
```

The server stores uploads, results, and logs in `.data/audio-scores/<job-id>/`. Docker stores this directory in the `audio-score-data` volume and models in `audio-score-models`. Stopping or rebuilding the container keeps both volumes. **`docker compose down -v` deletes both the data and downloaded models.**

Completed scores reopen from their bookmarked URLs while their files remain in the data directory. Saved lyric edits are stored in each job's `lyrics.json`.
