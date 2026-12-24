<script setup lang="ts">
import type { Strip } from '~/shared/roll/rollShelf'

const props = defineProps<{ read: () => Promise<Strip | undefined> }>()
const root = ref<SVGSVGElement>()
const strip = shallowRef<Strip>()
let observer: IntersectionObserver | undefined
let seen = false

// A long shelf only reads the songs that scroll into view.
onMounted(() => {
  observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer?.disconnect()
    seen = true
    void load()
  }, { rootMargin: '200px' })
  observer.observe(root.value!)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.read, () => { if (seen) void load() })

async function load(): Promise<void> {
  const { read } = props
  const found = await read()
  if (read === props.read) strip.value = found
}
</script>

<template>
  <svg ref="root" class="strip" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <template v-if="strip">
      <path class="bass" :d="strip.bass" /><path class="treble" :d="strip.treble" />
    </template>
  </svg>
</template>

<style scoped>
.strip { display: block; width: 100%; height: 34px; border-radius: 3px; background: var(--sheet); }
path { fill: none; stroke-width: 2; vector-effect: non-scaling-stroke; }
.treble { stroke: var(--treble); }
.bass { stroke: var(--bass); }
</style>
