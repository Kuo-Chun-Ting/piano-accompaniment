type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
type Size = Pick<DOMRect, 'width' | 'height'>
export type PanelPoint = { left: number; top: number }
export type PanelPlacement = PanelPoint & { side?: 'left' | 'right'; arrowY?: number }

export function constrainPanel(point: PanelPoint, size: Size, area: Bounds): PanelPoint {
  return {
    left: Math.max(area.left, Math.min(point.left, area.right - size.width)),
    top: Math.max(area.top, Math.min(point.top, area.bottom - size.height)),
  }
}

export function placePanel(target: Bounds, size: Size, area: Bounds): PanelPlacement {
  const gap = 16
  const centerY = (target.top + target.bottom) / 2
  const right = target.right + gap
  const left = target.left - gap - size.width
  if (right + size.width <= area.right || left >= area.left) {
    const onRight = right + size.width <= area.right
    const point = constrainPanel({ left: onRight ? right : left, top: centerY - 64 }, size, area)
    if (centerY < area.top || centerY > area.bottom) return point
    return {
      ...point,
      side: onRight ? 'right' : 'left',
      arrowY: Math.max(22, Math.min(centerY - point.top, size.height - 22)),
    }
  }

  // Wide targets such as the title or a pedal can span the whole staff.
  const below = area.bottom - target.bottom
  const above = target.top - area.top
  return constrainPanel({
    left: (target.left + target.right - size.width) / 2,
    top: below >= size.height + gap || below >= above ? target.bottom + gap : target.top - gap - size.height,
  }, size, area)
}
