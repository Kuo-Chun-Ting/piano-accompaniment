# Development Guide

## Deploy the Azure demo

Push to `main` to run tests and publish the Linux amd64 image to GHCR. The [deployment workflow](../.github/workflows/deploy.yml) tags the image with the full commit SHA. The deploy job skips Azure when all four secrets are unset or a newer commit is on `main`. Partial configuration fails before either site changes.

Before enabling deployment for the first time:

1. Open the existing `piano-accompaniment` Container App in `DefaultResourceGroup-EA`. Use single revision mode and external HTTPS ingress. Change the Quickstart target port from 80 to **3200** when switching to the real image; this app-wide change can briefly interrupt the sample site.
2. Keep the [GHCR package](https://github.com/Kuo-Chun-Ting?tab=packages) private and grant this repository Actions access. Use the East Asia Standard registry `pianoaccompanimentacr` with **RBAC Registry Permissions** and ARM audience authentication enabled. Under **Security → Identity** on the Container App, enable **System assigned**. On this registry, grant [AcrPull](https://learn.microsoft.com/en-us/azure/container-apps/managed-identity-image-pull) to the app identity and [Container Registry Data Importer and Data Reader](https://learn.microsoft.com/en-us/azure/container-registry/container-registry-import-images) to `piano-accompaniment-github-deploy`.
3. Grant the deployment identity permission to update this app and read its revisions. Configure its GitHub federated credential for the `main` branch of this repo. Set `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` and `AZURE_SUBSCRIPTION_ID` in [Actions secrets](https://github.com/Kuo-Chun-Ting/piano-accompaniment/settings/secrets/actions). [Azure OIDC setup](https://learn.microsoft.com/en-us/azure/developer/github/connect-from-azure-openid-connect)
4. Create an Azure Static Web App on the Free plan. Choose **Other** as the deployment source to keep the existing workflow. Copy **Manage deployment token** into the repository's `AZURE_STATIC_WEB_APPS_API_TOKEN` Actions secret.
5. In the Container App, open **Networking → CORS**. Allow only the static site's HTTPS origin, methods GET, POST and DELETE, and headers `Content-Type` and `X-Audio-Filename`. Check OPTIONS preflight from the new site. CORS does not authenticate callers.
6. [Prepare the Azure Files share](#read-only-azure-files-models) before deploying the API.
7. Check that `CONTAINER_APP_ORIGIN` in [deploy.yml](../.github/workflows/deploy.yml) matches the Container App's HTTPS origin, without a path. If the hostname changes, update this value and rebuild the site.

The test job runs type checking and unit and component tests. The publish job builds the API image and static site once. Only the static build and E2E step receives `STATIC_API_ORIGIN` from `CONTAINER_APP_ORIGIN`. After E2E passes, the job pushes the tested image and uploads `.output/static/public` as the `static-site` artifact.

Before changing either service, deploy checks the API hostname and the downloaded site's `index.html`. ACR imports the published digest from GHCR using the deploy job's short-lived `GITHUB_TOKEN` with `packages: read`. Rerunning the same commit can replace its ACR tag. Deployment stops if the tag's digest differs from the published digest. The Container App pulls by digest using its own identity. The workflow keeps existing registry connections and publishes the static site only after the requested revision is ready.

The workflow updates the image and [scaling settings](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/container-apps/update?view=rest-resource-manager-containerapps-2025-07-01) in one revision. Before publishing the static site, it checks the [ready revision](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/container-apps-revisions/get-revision?view=rest-resource-manager-containerapps-2025-07-01) for replica limits of 0–1 and the [Container App](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/container-apps/get?view=rest-resource-manager-containerapps-2025-07-01) for a 300-second cooldown. Keep 4 vCPU and 8 GiB for the single worker.

After deployment, check the Actions summary for the new image and cooldown. Start a transcription, wait until the upload is accepted, then switch away from Safari. Compare the last HTTP request and the replica count in Azure Monitor without polling the app. Test reopening the tab and opening a new tab separately. Repeat the settings check after the next deployment. The cooldown does not guarantee that a job or its files will survive.

### First ACR cold start

1. Match the active revision and its `.azurecr.io` image digest to the Actions summary. Wait for **0 replicas** after the 300-second cooldown. Avoid requests to the API while waiting.
2. Open the static site, choose **New Score** if the shelf is visible, select a WAV and click **Transcribe** once. In the browser's Network tab, check that `GET /api/ready` returns `{"ready":true,"busy":false}` and the upload starts automatically. With `busy: true`, the site keeps the selected file and skips the upload. An upload can still receive HTTP 409 if another request takes the slot first. To check startup alone, call `GET /api/ready` directly instead. Either path wakes the app.
3. In Log Analytics, match the `PulledImage` event in `ContainerAppSystemLogs` to the new revision, replica and ACR image. Record the pull duration separately from the wait for readiness. Flag cache hits or missing events. If startup fails, inspect that replica's system logs before deciding on [rollback](#deployment-rollback).

### Read-only Azure Files models

The production demo uses `DefaultResourceGroup-EA` in East Asia. Apply these settings once.

| Resource | Configuration |
|---|---|
| Storage account `pianoaccompaniment` | StorageV2, Azure Files, HDD, pay-as-you-go, Standard LRS. Blob tier Hot. Public endpoint open to all networks with authentication required. Anonymous blob access off. Secure transfer required, TLS 1.2 minimum, Microsoft-managed encryption keys. |
| [Classic file share](https://learn.microsoft.com/en-us/azure/storage/files/create-classic-file-share) `piano-models` | SMB, Transaction optimized, encryption in transit required, Azure Backup off. Soft delete retention is seven days for shares, blobs and blob containers. |
| Container Apps environment `managedEnvironment-DefaultResource-9822` | Enable the system-assigned identity under **Settings → Identity**. On the storage account, enable [Managed Identity for SMB](https://learn.microsoft.com/en-us/azure/storage/files/files-managed-identities) under **Settings → Configuration** and allow Kerberos. |
| Storage account IAM | Grant the environment identity **Storage File Data SMB MI Admin** on the account. This preview feature requires administrative access to all SMB shares in the account. The role grants no Blob data access. |
| Environment → Settings → Volume mounts | [Add an SMB share](https://learn.microsoft.com/en-us/azure/container-apps/storage-mounts) with name and share name `piano-models`, account `pianoaccompaniment`, authentication **Managed identity**, identity **System assigned**, access **Read only**. This limits writes through the mount. The environment identity retains its broader role. |
| GitHub Actions | Grant the existing deployment identity **Reader** on the single environment resource `storages/piano-models` for `Microsoft.App/managedEnvironments/storages/read`. No storage key is needed in GitHub or the mount. |

Before the first deployment and after changing the manifest, run one publisher at a time from the project root. Sign in with Azure CLI on a trusted machine. The [publisher](../scripts/audio-score/prepare-models.py#L152) uses the CLI's default key authentication. Shared Key access is enabled and the publisher needs permission to list account keys. These keys grant full access to account data, including any future blobs. Keep credentials outside Git.

```bash
npm run models:deploy -- --azure pianoaccompaniment piano-models
```

The command prepares [local models](#models), uploads the version, downloads it into a temporary directory for SHA-256 verification and publishes the index last. Allow about 2.42 GB of extra disk space and network transfer for verification. Reruns verify published files without overwriting them. An interrupted first upload can be retried with the same command.

Push the matching code to `main`. The workflow checks `ReadOnly` and mounts the share at `/runtime/model-store` with the image update. Verify the new revision, the mount path and the startup logs (`model-check`, `models-ready`, `Listening on`). Keep previous model versions until their revisions are retired.

Azure Container Apps sets [`CONTAINER_APP_NAME`](https://learn.microsoft.com/en-us/azure/container-apps/environment-variables#built-in-environment-variables). When present, the worker starts preparing Whisper in `/tmp/piano-whisper` alongside piano separation. Allow about 1.62 GB of temporary space. After copying from the read-only mount, the worker verifies SHA-256 checksums and the snapshot reference before renaming the staging directory. Later jobs check only that the required files exist and the snapshot reference matches. Missing files or a mismatched reference trigger a fresh copy. Local Docker and native runs keep using the original model paths.

Only lyric recognition waits for the cache. If an earlier transcription stage fails, the worker stops the background copy. If cache preparation fails or exceeds 120 seconds, lyric recognition uses the mounted model for that job. Check the job’s `pipeline.log` for `whisper-copy` or a cache warning. Copy time overlaps other stages and should not be added to the total.

To roll back a model change, redeploy the matching image and manifest. To resume downloading on startup, rebuild with a writable model directory and the download entrypoint. Keep the [Demucs cache symlink](../Dockerfile#L47-L49). Remove the workflow's binding check and remove the model mount and volume from the app in the same revision as the image change. Verify transcription before retiring experiment-only resources. Preserve the shared storage account.

### Run E2E locally

Start Docker and install Python 3. After `npm ci`, `npx nuxt prepare` and `npx playwright install chromium`, run the [same suite as CI](2026-12-16-e2e-design.md).

```bash
npm run test:e2e
npm run test:e2e -- tests/e2e/audio-studio.spec.ts
```

Both commands build the static site (3500) and the production API image (3400). To reuse an image built from the same backend code, run `npm run test:e2e -- --image <tag>`. Port 3200 stays available.

Import `test` from `tests/fixtures/site.ts` and use `newPage` for isolated browsers. Playwright checks the API origin and forwards requests to the local container. The upload flow runs the production CLI and FFmpeg. The script mounts replacements for four inference commands in the test container only. Use `api.inference` to hold or release an inference step. For flows that start with a completed score, use `restoreJob` from `tests/e2e/restoreJob.ts`. The image starts through its normal model check using a read-only directory of placeholder files and a matching index. Check Azure ingress separately after deployment.

The suite includes language selection and a three-second tab recording with a local video and a simulated YouTube player. The recording test checks the beginning and end of the audio and compares the downloaded WAV with the submitted bytes. See [project verification rules](../PROJECT.md) for when to record a full minute with a real video.

### Studio graphics

Local E2E runs include a WebGL check that compares the rendered room before and after a camera turn. GitHub Actions runs the other tests with WebGL disabled to exercise the fallback views. To reproduce that mode locally, run `PLAYWRIGHT_WEBGL=off npm run test:e2e`. The setting only affects Playwright.

To check the 3D room before each branch push, install the hook once per clone from the repository root. If you already have a pre-push hook, integrate the check with it instead of replacing it.

```bash
ln -s ../../scripts/pre-push .git/hooks/pre-push
```

The hook builds the outgoing revision in a temporary directory with your installed dependencies and runs only `studio-3d.spec.ts` on port 3500. It requires Python 3 and Playwright Chromium. If the check fails, Git stops the push. Run `npm run test:e2e -- tests/e2e/studio-3d.spec.ts` to diagnose it in your working directory.

On Azure, open the new site with zero backend replicas and no pending job. Verify the shelf, a missing bookmark and WAV preview make no API requests. **Transcribe** checks `GET /api/ready` before sending audio. Test cancellation while waiting, then transcribe a one-minute test WAV, play Original Piano and download the PDF. Record startup and transcription times separately. Reload the saved score without a running backend.

### Moving an existing library

Each site has its own IndexedDB. In the original browser, finish any pending transcription on the old site. Export the shelf and import it on the new site. Check the saved edits, drafts, transposition and audio after a reload. Bookmark the new copies. Keep old WAV-only scores on the original site and transfer the others individually. The transfer does not delete scores from either site.

### Deployment rollback

The Container App's `ghcr.io` connection is only for rollback to pre-ACR releases. Keep its pull token valid while those releases are needed. Before expiry, replace it with a classic GitHub token scoped to `read:packages` if GHCR rollback is still required. Once a verified ACR release covers rollback, the app's GHCR connection and dedicated token can be retired. GitHub Actions continues publishing to GHCR with its own short-lived token.

To roll back both sites, revert the faulty commit on `main` and push. If static publication failed, check the live site and API compatibility first. For backend-only recovery, copy the complete image reference from a successful [Actions](https://github.com/Kuo-Chun-Ting/piano-accompaniment/actions) summary. Use a previous ACR digest when available.

```bash
az containerapp update -g DefaultResourceGroup-EA -n piano-accompaniment \
  --image "<previous-successful-image-reference>"
```

Verify that revision is ready. The next deployment follows `main`; rerunning an older workflow skips deployment when its SHA differs from `main`.

## Add an interface language

1. Copy [locales/en.json](../locales/en.json) to `locales/<language-tag>.json`. Translate the values and keep the same keys and named placeholders.
2. In [shared/ui/language.ts](../shared/ui/language.ts), register the dictionary in `messages`, add the language's own name to `languageNames`, and update `browserLanguage`. Browser preferences are checked in order. All Chinese variants currently use Traditional Chinese (`zh-TW`). English is the fallback.
3. Add a browser preference case to [language.test.ts](../tests/unit/ui/language.test.ts). Run `npm test` to check keys, placeholders and preference handling. Run `npm run test:e2e` to verify language selection survives a reload on the static site.

The static site renders English first. After mounting, the toolbar applies the saved choice or follows the browser. Selecting the browser default clears the saved choice. All languages share the same URL, including `?score=`.

Translate messages at display time so open dialogs and errors update immediately. Keep score titles, lyrics, notation and the recording credits page in their original language.

## Score files

**Export → Score** creates a single `.score.json` file. **Export** beside **Score Shelf** creates `Scores.library.json` with `schemaVersion: 1` and a nonempty `scores` array of complete, independently versioned scores. Each score is limited to 40 MiB of UTF-8 JSON including the Base64-encoded 16-bit FLAC. A problem with any score stops the whole download and identifies the affected titles.

**Import** recognizes either format by content. The browser validates each score and decodes one recording at a time. After confirmation, one transaction adds all copies with fresh IDs and leaves the user on the shelf. Canceling or failing the import leaves existing scores untouched.

Import ignores the old arrangement fields `level`, `intensity`, `sectionId`, `sectionLabel`, and `chordSymbols`. New exports omit them. Older clients that require them cannot open new exports.

Transcription and pitch analysis use the original 32-bit float WAV stem. The last step encodes `piano.flac` for **Original Piano**. Export embeds it in `source.referenceAudio.src` as `data:audio/flac;base64,…`. Import restores the audio as a separate Blob. Existing shelf scores with WAV audio remain playable. Re-transcribing creates a new score without the old edits.

For transcription experiments, give the model the [source schema](schemas/score-source.schema.json) and [one-bar example](schemas/score-source.example.json). Ask for `title`, `tempo` and `version`. Use `parseScoreData` to check rules such as four beats per voice. The resulting `source` can drive Score playback. To import it through the website, supply the matching 16-bit piano FLAC, beat timings and the [full file structure](../shared/score-library/scoreFile.ts).

After changing [the shared score definition](../shared/schemas/scoreData.ts), run `node --import tsx scripts/score-source-schema.ts` and `npm test` to regenerate and verify the schema.

## Models

Run `npm run models:deploy` with Python 3.11+ on macOS or Linux before the first Docker start and after changing [models.json](../scripts/audio-score/models.json). The command verifies cached files, downloads missing or corrupt files and checks SHA-256 before publishing the version index. TransKun ships its own weights. Upstream model licenses still apply.

The local store is `.audio-score-models/` (ignored by Git and Docker builds). [Production](#read-only-azure-files-models) uses Azure Files. Both mount the store read-only. The image selects a directory by the SHA-256 of the manifest and exposes it at `/runtime/models`. Demucs uses the same checkpoint through its cache symlink. Startup checks the index version, sizes and snapshot references, then sets `HF_HUB_OFFLINE=1`. Missing or inconsistent files prevent startup. Run the deployment command again before rebuilding the image.

## Local Python Runtime

Install ffmpeg and make it available on PATH. Create a Python virtual environment named `venv` at the location below and install [requirements.txt](../scripts/audio-score/requirements.txt) in it. For development outside Docker, prepare the runtime’s adjacent `models/` folder once. On Linux use `~/.local/share/piano-accompaniment/audio-score/models`. On macOS run the following command.

```bash
python3 scripts/audio-score/prepare-models.py --models-dir "$HOME/Library/Application Support/Piano Accompaniment/audio-score/models"
```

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

The CLI writes `score.json`, `piano.flac`, `piano.mid`, and `report.json` to `.audio-score/recording/` beside the WAV file.

To verify existing transcriptions, start Docker and run `npm run audio:score:verify`. Each song under `.audio-score/{安靜,楓}/` needs `score.json`, `piano.flac`, `work/cleaned-notes.json` and `work/structure/normalized.json`. The command reuses these files without running AI inference.

1. Check notation and playback against the saved notes and beats. Compare each FLAC with the corresponding WAV in `tests/fixtures/audio/` after decoding both to 16-bit PCM.
2. Build the current static site once using the E2E script. Chromium opens each saved score, checks layout, plays Score with local samples and seeks in the actual Original Piano track.
3. Run the score rendering component tests.

Only regenerate the inputs when needed. Place the two source recordings (not included in Git) in the project root and run:

```bash
npm run audio:score -- "./安靜.wav"
npm run audio:score -- "./楓.wav"
npm run audio:score:verify
```

## Docker Data and Logs

View server logs:

```bash
docker compose logs -f web
```

Web uploads must be WAV files of at most 25,000,000 bytes and 60 seconds. The picker and API check the header when possible. The worker checks decoded audio before separation and rejects excess duration. Local CLI runs and score imports have no web upload limit.

The server stores uploads, results, and logs in `.data/audio-scores/<job-id>/`. Docker stores this directory in the `audio-score-data` volume. **`docker compose down -v` deletes the data volume.** The separate `.audio-score-models/` directory survives.

After saving the score and piano audio locally, the browser [requests deletion](../composables/useScoreLibrary.ts) of the job directory, including the upload, results and job logs. The server [checks every 10 minutes](../server/plugins/audioScore.ts) and [removes inactive directories](../server/services/audioScoreJobs.ts) whose last modification was over an hour ago. Processing updates this timestamp on success, failure or cancellation. If the server restarts mid-job, cleanup uses the last directory modification time.

Bookmarks resolve only in the current browser's library. The browser keeps the job ID and acceptance time in `localStorage` for up to [90 minutes](../shared/audio-transcription/trackedJob.ts). On return to the same origin, it checks the shelf before requesting a missing result. If a download or local write fails, recovery depends on the server files still being available. Neither the cleanup threshold nor the browser's tracking window guarantees availability. A failed or cancelled job prompts the user to reselect a file and stops polling.

## Rebuild the three example scores

Choose **Try an example** below the source picker, then select a recording to preview its WAV from `public/examples/`. **Open example score** opens the saved copy or imports the matching `.score.json` with its isolated piano track. Neither step calls the transcription API.

After a transcription pipeline change, run `npx tsx scripts/build-score-examples.ts` on a machine with the local models installed. To replace one recording, update its WAV, [credits](../public/examples/credits.html) and [catalog entry](../shared/score-library/scoreExamples.ts), then pass its slug, e.g. `npx tsx scripts/build-score-examples.ts unify`. Keep the slug for the same piece so existing edits survive. Use a new slug for a different piece.

Check the result with `npm run test:e2e -- tests/e2e/score-examples.spec.ts`. Delete an old example from your browser shelf only if you want to discard your edits and see the rebuilt version.
