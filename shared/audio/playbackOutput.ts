import { toValue, watch, type MaybeRefOrGetter } from 'vue'

/** Each Web Audio context has its own output. Already-scheduled notes follow the same volume. */
export function usePlaybackOutput(volume: MaybeRefOrGetter<number>): (clock: AudioContext) => GainNode {
  let master: GainNode | undefined
  watch(() => toValue(volume), level => {
    if (master) master.gain.value = level / 100
  })
  return (clock: AudioContext): GainNode => {
    if (!master) {
      master = clock.createGain()
      master.gain.value = toValue(volume) / 100
      master.connect(clock.destination)
    }
    return master
  }
}
