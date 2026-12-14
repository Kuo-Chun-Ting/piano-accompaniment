/** The score uses quantized beats. Energy samples and key releases use recording time. */
export type ReviewAttack = {
  at: number
  midi: number
  startSeconds: number
  endSeconds: number
}
