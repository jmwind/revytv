import { trickName, buildCourse, descent, routes, type Controls, type Grid } from './ski-course.ts'

export const platform = 46
export const limit = 60
const passXs = [-5.4, 1.25, 5.4]
const passYs = [10, 22, 34]
export const clamp = (x: number, max: number) => Math.max(-max, Math.min(max, x))

// Distances are metres from the back of the queue. The outside lanes
// are always traversable. Shoving is a noisy shortcut with a cooldown.
export function lineup() {
  let player = { x: 0, y: 0, time: 0, heat: 0, shoves: 0, cards: 0, cooldown: 0, step: 0, lean: 0 }
  let people = Array.from({ length: 18 * 7 }, (_, i) => {
    let row = Math.floor(i / 7),
      col = (i % 7) - 3
    let x = col * 1.29 + Math.sin(i * 43.3) * 0.23 + Math.sin(row * 0.85) * 0.32
    let distance = 5 + row * 2 + 0.46 * Math.sin(i * 42) + 0.22 * Math.cos(col * 8 + row)
    return { x, home: x, y: distance, push: 0, fall: 0 }
  })
  let patrol = [13, 26, 39].map((y) => ({ y, x: 0 }))
  let cards = passXs.map((x, i) => ({ x, y: passYs[i]!, taken: false }))
  let result: 'playing' | 'caught' | 'late' | 'aboard' = 'playing'
  let message = '',
    until = 0
  function radio(line: string, duration = 2) {
    message = line
    until = player.time + duration
  }
  function move(dt: number, horizontal: number, forward: number, shove: boolean) {
    if (result !== 'playing') return result
    let p = player
    p.time += dt
    p.cooldown = Math.max(0, p.cooldown - dt)
    let length = Math.max(1, Math.hypot(horizontal, forward))
    let dx = (horizontal / length) * 4.6 * dt,
      dy = (forward / length) * 4.6 * dt
    p.lean += (horizontal - p.lean) * Math.min(1, dt * 9)
    p.step += Math.hypot(dx, dy) * 3
    let x = clamp(p.x + dx, 6.4)
    let y = Math.max(0, Math.min(platform, p.y + dy))
    let near = false
    for (let [i, guard] of patrol.entries()) {
      guard.x = Math.sin(p.time * (0.94 + i * 0.14) + i * 2.1) * 5.6
      if ((x - guard.x) ** 2 + (y - guard.y) ** 2 < 2.2 ** 2) near = true
    }
    p.heat = Math.max(0, p.heat + dt * (near ? 46 : -2))
    let blocked = false
    for (let npc of people) {
      npc.push *= Math.exp(-dt * 3.4)
      npc.fall = Math.max(0, npc.fall - dt)
      npc.x += (npc.home - npc.x) * dt * 0.65 + npc.push * dt
      let d = npc.y - p.y
      if (Math.abs(npc.x - x) > 0.82 || npc.fall > 0) continue
      if (shove && !p.cooldown && d > -0.2 && d < 2.65) {
        npc.push = npc.x > x ? 9 : -9
        npc.fall = 1.65
        p.cooldown = 0.5
        p.shoves++
        p.heat += 21
        radio(
          ['“Buddy, I was here at FOUR.”', '“That’s my good knee!”', '“Is this the singles line?”'][
            p.shoves % 3
          ]!,
        )
      } else if (Math.abs(npc.y - y) < 0.88 && Math.abs(npc.x - x) < 0.72) {
        // Slide sideways even when pressing up against the line.
        if (Math.abs(npc.y - p.y) >= 0.88) y = p.y
        else x = p.x
        blocked = true
      }
    }
    p.x = x
    p.y = y
    for (let card of cards)
      if (!card.taken && (x - card.x) ** 2 + (y - card.y) ** 2 < 1.25 ** 2) {
        card.taken = true
        p.cards++
        p.heat = Math.max(0, p.heat - 32)
        radio('Crew pass lifted. −32 heat.')
      }
    if (p.time > until)
      message = near
        ? 'Patrol spotted you. Move!'
        : blocked
          ? 'Shove or cut to the outside lanes.'
          : y > platform - 4
            ? 'Board the gold cabin in the centre.'
            : ''
    if (p.heat >= 100) result = 'caught'
    else if (p.time >= limit) result = 'late'
    else if (y >= platform - 1.35 && Math.abs(x) < 1.85) result = 'aboard'
    return result
  }
  return {
    player,
    people,
    patrol,
    cards,
    move,
    get message() {
      return message
    },
  }
}
export type Lineup = ReturnType<typeof lineup>
export type Deal = 'broadcast' | 'ransom'

export function chaseTime(player: Lineup['player']) {
  return 52 + player.cards * 3 - Math.floor(player.heat / 10)
}

export function getaway(grid: Grid, deal: Deal, player: Lineup['player']) {
  let broadcast = deal === 'broadcast'
  let course = buildCourse(grid, routes[broadcast ? 0 : 1]!)
  // An express leg to the uplink, on the same surveyed centreline as Race.
  course.length = Math.min(course.length, broadcast ? 485 : 530)
  course.gates = course.gates.filter((g) => g.s < course.length - 25)
  let run = descent(course, true)
  let p = run.state
  let deadline = chaseTime(player)
  let landings = 0,
    streak = 0,
    bonus = 0
  let message = '',
    until = 0
  let target = broadcast ? 3 : 2
  function step(dt: number, input: Controls) {
    let air = p.air,
      hits = p.hits,
      next = p.next
    run.step(dt, input)
    if (p.next !== next) {
      if (p.hits > hits) {
        streak++
        bonus += 100 * streak
        message = broadcast ? 'Signal boosted!' : 'Checkpoint · +2s'
        if (!broadcast) deadline += 2
      } else {
        streak = 0
        message = broadcast ? 'Missed the relay' : 'Missed the time bonus'
      }
      until = p.time + 1.4
    }
    if (air > 0 && p.air === 0 && p.airTime >= 0.5) {
      landings++
      let landed = 125 + 300 * (p.trick.flips + p.trick.spins)
      bonus += landed
      message = (trickName(p) || 'Stuck it!') + ' +' + landed
      until = p.time + 1.4
    }
    if (p.time > until) message = ''
    if (p.time >= deadline) return 'late'
    if (p.finished) return (broadcast ? p.hits : landings) >= target ? 'won' : 'short'
    return 'playing'
  }
  return {
    course,
    p,
    step,
    target,
    get deadline() {
      return deadline
    },
    get progress() {
      return broadcast ? p.hits : landings
    },
    get message() {
      return message
    },
    get score() {
      return Math.max(
        0,
        Math.round((deadline - p.time) * 40 + player.cards * 350 + bonus + 1000 - player.heat * 6),
      )
    },
  }
}
