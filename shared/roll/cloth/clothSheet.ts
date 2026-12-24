/** Page pixels. The origin is the middle of the line where the cloth leaves the upper roller. y points up and z to the viewer. */
export type SheetSize = {
  width: number
  height: number
  roller: number
  lower: number
  /** The rest of the cloth is wound below. Otherwise a rod in the hem closes the sheet. */
  bolt: boolean
}
export type SheetState = {
  /** How much cloth hangs free. */
  shown: number
  /** Which part of the cloth is leaving the roller, counted from the top of the page. */
  paid: number
  /** Three values for every hanging point, in sheet widths. */
  bends?: Float32Array
}
/** The middle of the lower edge, and how much further up and out its right end is than its left. */
export type SheetEnd = { x: number, y: number, z: number, slope: number, lean: number }
export type Sheet = {
  columns: number
  rows: number
  hangRows: number
  hangs: { from: number, to: number }
  across: number[]
  down: number[]
  positions: Float32Array
  /** Where each point lies on the cloth: from its left edge, and from the top of the page. */
  cloth: Float32Array
  triangles: number[]
}

const TURN_ROWS = 12
/** The cloth is held straight where it leaves the roller. */
const HELD_SHARE = 0.16

export function createSheet(columns: number, hangRows: number): Sheet {
  const rows = hangRows + 2 * TURN_ROWS
  const triangles: number[] = []
  for (let row = 1; row < rows; row++) {
    for (let column = 1; column < columns; column++) {
      const at = row * columns + column
      triangles.push(at - columns - 1, at - 1, at, at - columns - 1, at, at - columns)
    }
  }
  return {
    columns, rows, hangRows, hangs: { from: TURN_ROWS, to: TURN_ROWS + hangRows - 1 },
    across: shares(columns), down: shares(hangRows),
    positions: new Float32Array(rows * columns * 3), cloth: new Float32Array(rows * columns * 2), triangles,
  }
}

/** Lays the whole cloth and says where its lower end went. */
export function shapeSheet(sheet: Sheet, size: SheetSize, { shown, paid, bends }: SheetState): SheetEnd {
  const { hangRows, columns, down } = sheet
  for (let row = 0; row < TURN_ROWS; row++) {
    const angle = (1 - row / TURN_ROWS) * Math.PI / 2
    turn(sheet, row, size, { x: 0, y: size.roller * Math.sin(angle), z: size.roller * (Math.cos(angle) - 1), slope: 0, lean: 0 }, paid - size.roller * angle)
  }
  for (let row = 0; row < hangRows; row++) {
    const below = down[row]! * shown
    const loose = ease(below / (size.width * HELD_SHARE)) * size.width
    for (let column = 0; column < columns; column++) {
      const bend = (row * columns + column) * 3
      place(sheet, TURN_ROWS + row, column, size, {
        x: (bends?.[bend] ?? 0) * loose, y: (bends?.[bend + 1] ?? 0) * loose - below, z: (bends?.[bend + 2] ?? 0) * loose,
      }, paid + below)
    }
  }
  const end = readEnd(sheet)
  for (let row = 0; row < TURN_ROWS; row++) {
    const angle = (row + 1) / TURN_ROWS * Math.PI / 2
    const reach = size.lower
    turn(sheet, TURN_ROWS + hangRows + row, size, { ...end, y: end.y - reach * Math.sin(angle), z: end.z + reach * (Math.cos(angle) - 1) }, paid + shown + reach * angle)
  }
  return end
}

function turn(sheet: Sheet, row: number, size: SheetSize, { x, y, z, slope, lean }: SheetEnd, along: number): void {
  for (let column = 0; column < sheet.columns; column++) {
    const side = sheet.across[column]! - 0.5
    place(sheet, row, column, size, { x, y: y + slope * side, z: z + lean * side }, along)
  }
}

function place({ positions, cloth, columns, across }: Sheet, row: number, column: number, { width }: SheetSize, by: { x: number, y: number, z: number }, along: number): void {
  const at = row * columns + column
  positions[at * 3] = (across[column]! - 0.5) * width + by.x
  positions[at * 3 + 1] = by.y
  positions[at * 3 + 2] = by.z
  cloth[at * 2] = across[column]! * width
  cloth[at * 2 + 1] = along
}

/** The rod keeps the last row on one straight line. */
function readEnd({ positions, columns, hangs }: Sheet): SheetEnd {
  const at = (column: number, axis: number) => positions[(hangs.to * columns + column) * 3 + axis]!
  const last = columns - 1
  const middle = (axis: number) => (at(0, axis) + at(last, axis)) / 2
  return { x: middle(0), y: middle(1), z: middle(2), slope: at(last, 1) - at(0, 1), lean: at(last, 2) - at(0, 2) }
}

function shares(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i / (count - 1))
}
function ease(share: number): number {
  const t = Math.min(1, Math.max(0, share))
  return t * t * (3 - 2 * t)
}
