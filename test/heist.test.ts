import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, it } from 'remix/test'
import * as assert from 'remix/assert'
import { lowerLift } from '../app/ui/public/heist-village.ts'
import { decodeHeights } from '../app/ui/public/terrain-data.ts'
import { chaseTime, getaway, lineup, platform, type Deal } from '../app/ui/public/heist-story.ts'

const dt = 1 / 120
describe('Pow Heist', () => {
  it('blocks the queue, knocks the nearest rider aside and limits repeated shoves', () => {
    let q = lineup()
    for (let n = 0; n < 180; n++) q.move(dt, 0, 1, false)
    assert.ok(q.player.y < 5)
    q.move(dt, 0, 1, true)
    assert.equal(q.player.shoves, 1)
    assert.ok(q.people.some((n) => n.fall > 0))
    for (let n = 0; n < 45; n++) q.move(dt, 0, 1, true)
    assert.equal(q.player.shoves, 1)
    assert.ok(q.player.y > 5)
    assert.ok(q.player.heat > 0)
  })
  it('ends the chapter for missing the cabin or attracting too much patrol attention', () => {
    let q = lineup()
    for (let i = 0; i < 61 * 120; i++) q.move(dt, 0, 0, false)
    assert.equal(q.move(dt, 0, 1, false), 'late')
    q = lineup()
    for (let i = 0; i < 1200; i++) q.move(dt, 0, 1, true)
    assert.equal(q.move(dt, 0, 0, false), 'caught')
  })
  it('allows a quiet route, collects each pass once and requires boarding at the centre', () => {
    let q = lineup()
    for (let i = 0; i < 175; i++) q.move(dt, -1, 0, false)
    for (let i = 0; i < 1320; i++) q.move(dt, 0, 1, false)
    assert.equal(q.player.y, platform)
    assert.equal(q.player.shoves, 0)
    assert.equal(q.player.cards, 1)
    assert.equal(q.move(dt, 0, 0, false), 'playing')
    for (let i = 0; i < 175; i++) q.move(dt, 1, 0, false)
    assert.equal(q.move(dt, 0, 0, false), 'aboard')
    assert.equal(chaseTime(q.player) - chaseTime({ ...q.player, cards: 0 }), 3)
    assert.equal(chaseTime({ ...q.player, heat: 60 }), chaseTime({ ...q.player, heat: 0 }) - 6)
  })

  for (let lite of [true, false]) {
    let file = lite ? 'mackenzie-lite.bin' : 'mackenzie.bin'
    let grid = decodeHeights(
      Uint8Array.from(gunzipSync(readFileSync(new URL('../public/terrain/' + file, import.meta.url)))).buffer,
      lite,
    )
    it('keeps the lower gondola on its towers and clear of ' + file, () => {
      let { height, towers, yaw, rope } = lowerLift(grid)
      assert.ok(yaw < 0 && yaw > -Math.PI / 2)
      for (let tower of towers) assert.ok(Math.abs(rope(tower.d) - tower.rope) < 0.0001)
      for (let d = 0; d <= 384; d++) {
        for (let offset of [-2.9, 2.9]) {
          let x = -(17 + d) * Math.cos(yaw) + offset * Math.sin(yaw)
          let z = -51 + (17 + d) * Math.sin(yaw) + offset * Math.cos(yaw)
          assert.ok(rope(d) - 54 * 0.079 > height(x, z))
        }
      }
    })

    function play(deal: Deal, objective: boolean, brake = false) {
      let game = getaway(grid, deal, lineup().player)
      for (let i = 0; i < 120 * 75; i++) {
        let p = game.p,
          gate = game.course.gates[p.next]
        let steer =
          gate && objective && deal === 'broadcast'
            ? Math.max(-1, Math.min(1, (gate.x - p.x) * 0.16 - 0.6 * p.heading))
            : 0
        let result = game.step(dt, {
          steer,
          tuck: !brake,
          brake,
          jump: objective && deal === 'ransom' && (i === 136 || i === 450),
        })
        if (result !== 'playing') return result
      }
      throw Error('descent did not finish')
    }
    it('requires the chosen objective and a timely finish on ' + file, () => {
      for (let deal of ['broadcast', 'ransom'] as const) {
        assert.equal(play(deal, true), 'won')
        assert.equal(play(deal, false), 'short')
        assert.equal(play(deal, true, true), 'late')
      }
    })
  }
})
