import type { Composer } from 'vue-i18n'
import type { ScoreError } from '../score-library/scoreError'

export function scoreErrorText(error: ScoreError, t: Composer['t']): string {
  if (error.groups) {
    return error.groups.map(group => t('errors.group', {
      titles: group.titles.join(', '),
      reason: t('errors.' + group.code, group.params),
    })).join(' ')
  }
  const reason = t('errors.' + error.code, error.params)
  return error.entry ? t('errors.entry', { number: error.entry, reason }) : reason
}
