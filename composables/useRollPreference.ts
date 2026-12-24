import { readLocal, writeLocal } from '~/shared/roll/localState'

/** An on/off choice kept in this browser. It starts on until the user turns it off. */
export function useRollPreference(name: string): Ref<boolean> {
  const key = 'studio-' + name
  const value = ref(import.meta.server || readLocal(key) !== 'off')
  watch(value, on => writeLocal(key, on ? 'on' : 'off'))
  return value
}
