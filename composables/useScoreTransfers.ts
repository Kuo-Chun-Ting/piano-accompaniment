import { asScoreError, type ScoreError } from '~/shared/score-library/scoreError'
import { importScoreFile } from '~/shared/score-library/scoreFile'
import type { useScoreLibrary } from './useScoreLibrary'

export type TransferConfirmation = {
  action: 'Import' | 'Export'
  count: number
  titles?: string[]
  run: () => Promise<void>
}

export function useScoreTransfers(library: ReturnType<typeof useScoreLibrary>) {
  const confirmation = shallowRef<TransferConfirmation>()
  const progress = ref<'Import' | 'Export' | { id: string }>()
  const error = shallowRef<ScoreError>()

  async function run(action: NonNullable<typeof progress.value>, operation: () => Promise<void>): Promise<void> {
    if (progress.value) return
    error.value = undefined
    progress.value = action
    try {
      await operation()
    } catch (cause) {
      error.value = asScoreError(cause, 'transfer')
    } finally {
      progress.value = undefined
    }
  }

  async function prepareImport(file: File): Promise<void> {
    await run('Import', async () => {
      const batch = await importScoreFile(file)
      const titles = batch.map(score => score.document.title)
      confirmation.value = {
        action: 'Import',
        count: titles.length,
        titles: titles.slice(0, 3),
        run: () => library.importScores(batch),
      }
    })
  }

  function prepareExport(): void {
    error.value = undefined
    const entries = library.scores.value
    confirmation.value = {
      action: 'Export',
      count: entries.length,
      run: () => library.exportLibrary(entries),
    }
  }

  async function confirm(): Promise<void> {
    const pending = confirmation.value
    confirmation.value = undefined
    if (pending) await run(pending.action, pending.run)
  }

  async function exportCard(id: string, format: 'pdf' | 'score'): Promise<void> {
    await run({ id }, () => library.exportCard(id, format))
  }

  return { confirmation, progress, error, prepareImport, prepareExport, confirm, exportCard }
}
