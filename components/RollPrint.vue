<script setup lang="ts">
import { printCover } from '~/assets/folio/print'

/** The printed front of a book, the same one that stands in the room. */
const props = defineProps<{ id: string, title: string }>()
const canvas = ref<HTMLCanvasElement>()
const ready = ref(false)
const SIZE = { width: 120, height: 168 }
let observer: IntersectionObserver | undefined
let seen = false

// A long shelf only prints the books that scroll into view.
onMounted(() => {
  observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer?.disconnect()
    seen = true
    void print()
  }, { rootMargin: '300px' })
  observer.observe(canvas.value!)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => [props.id, props.title], () => { if (seen) void print() })

/** The full print is far larger than a book on the shelf, so only a small copy is kept. */
async function print(): Promise<void> {
  const { id, title } = props
  const full = await printCover(id, title).catch(() => undefined)
  const context = canvas.value?.getContext('2d')
  if (!full || !context || id !== props.id || title !== props.title) return
  const ratio = Math.min(2, devicePixelRatio)
  canvas.value!.width = SIZE.width * ratio
  canvas.value!.height = SIZE.height * ratio
  context.imageSmoothingQuality = 'high'
  context.drawImage(full, 0, 0, canvas.value!.width, canvas.value!.height)
  ready.value = true
}
</script>

<template>
  <canvas ref="canvas" class="roll-print" :class="{ ready }" aria-hidden="true" />
</template>

<style scoped>
.roll-print { display: block; width: 100%; height: 100%; opacity: 0; transition: opacity .2s; }
.ready { opacity: 1; }
</style>
