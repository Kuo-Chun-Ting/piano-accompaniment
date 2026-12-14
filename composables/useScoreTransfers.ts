import { importScoreFile } from '~/shared/score-library/scoreFile'
import type { useScoreLibrary } from './useScoreLibrary'

type Confirmation = {
  action: 'Import' | 'Export'
  title: string
  description: string
  run: () => Promise<void>
}

export function useScoreTransfers(library: ReturnType<typeof useScoreLibrary>) {
  const confirmation = shallowRef<Confirmation>()
  const progress = ref<'Import' | 'Export' | { id: string }>()
  const error = ref('')

  async function run(action: NonNullable<typeof progress.value>, operation: () => Promise<void>): Promise<void> {
    if (progress.value) return
    error.value = ''
    progress.value = action
    try {
      await operation()
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'Could not transfer scores. Please try again.'
    } finally {
      progress.value = undefined
    }
  }

  async function prepareImport(file: File): Promise<void> {
    await run('Import', async () => {
      const batch = await importScoreFile(file)
      const titles = batch.map(score => score.document.title)
      const count = titles.length
      const preview = count === 1 ? 'This score will be added to Scores.' : titles.slice(0, 3).join(' · ') + (count > 3 ? ' …' : '')
      confirmation.value = {
        action: 'Import',
        title: count === 1 ? `Import “${titles[0]}”?` : `Import ${count} scores?`,
        description: library.scores.value.length ? 'Existing scores won’t be replaced.' : preview,
        run: () => library.importScores(batch),
      }
    })
  }

  function prepareExport(): void {
    error.value = ''
    const entries = library.scores.value
    confirmation.value = {
      action: 'Export',
      title: entries.length === 1 ? 'Export 1 score?' : `Export all ${entries.length} scores?`,
      description: 'The file includes piano audio and unsaved edits.',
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
