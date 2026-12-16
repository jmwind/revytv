// A floating stick, anchored wherever the left thumb lands. Keep the axes
// independent so a skier can tuck or brake while holding an edge.
export function skiStick() {
  let pointer: number | undefined,
    originX = 0,
    originY = 0
  let state = { x: 0, y: 0, steer: 0, tuck: false, brake: false }
  function release(id = pointer) {
    if (id !== pointer) return false
    pointer = undefined
    state.x = state.y = state.steer = 0
    state.tuck = state.brake = false
    return true
  }
  function press(id: number, x: number, y: number) {
    if (pointer !== undefined) return false
    originX = x
    originY = y
    pointer = id
    return true
  }
  function move(id: number, x: number, y: number) {
    if (id !== pointer) return false
    let dx = x - originX,
      dy = y - originY
    state.steer = Math.sign(dx) * Math.min(1, Math.max(0, Math.abs(dx) - 5) / 36)
    state.tuck = dy < (state.tuck ? -13 : -21)
    state.brake = dy > (state.brake ? 13 : 21)
    let k = 33 / Math.max(33, Math.hypot(dx, dy))
    state.x = dx * k
    state.y = dy * k
    return true
  }
  return { state, press, move, release }
}
