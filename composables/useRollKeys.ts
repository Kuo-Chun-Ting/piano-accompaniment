import type { Attack } from '~/shared/arrangement/scoreTimeline'
import type { ScoreVersion } from '~/shared/arrangement/types'
import { createPerformance, type PerformanceState } from '~/shared/audio/performanceState'
import type { PlaybackPosition } from '~/shared/audio/playbackSchedule'
import { keyWindow, upcomingAfter, type KeyWindow } from '~/shared/roll/keyboard'
import { positionBeat } from '~/shared/roll/playhead'
import { readHoles, type Hole } from '~/shared/roll/rollNotes'

/** What is played at the player's position, and how the flat keyboard shows it. The source of the sound makes no difference here. */
export function useRollKeys(
  version: Ref<ScoreVersion>, timeline: Ref<Attack[]>, position: Ref<PlaybackPosition>, showPosition: Ref<boolean>, passed: Ref<Hole[]>,
) {
  const holes = computed(() => readHoles(version.value, timeline.value))
  const perform = computed(() => createPerformance(version.value, holes.value))
  const performance = computed<PerformanceState | undefined>(() =>
    showPosition.value ? perform.value(positionBeat(position.value), passed.value) : undefined)
  // The lists stay the same objects until a key changes, so the keyboard redraws only then.
  const pressed = computed<Hole[]>(previous => keep(previous, performance.value?.pressed ?? []))
  const upcoming = computed<Hole[]>(previous => keep(previous, upcomingAfter(holes.value, performance.value?.beat)))
  const view = computed<KeyWindow>(previous => keyWindow(holes.value, position.value.measureIndex, previous))
  return { holes, performance, pressed, upcoming, view }
}

function keep(previous: Hole[] | undefined, next: Hole[]): Hole[] {
  const same = previous?.length === next.length && next.every((hole, i) => hole.id === previous[i]!.id && hole.midi === previous[i]!.midi)
  return same ? previous! : next
}
