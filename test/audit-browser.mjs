// Optional Chrome check: NODE_ENV=production node --import remix/node-tsx test/audit-browser.mjs
// Set PLAYWRIGHT_MODULE to the installed Playwright index.mjs if not locally resolvable.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mock } from 'node:test'
import { createRequestListener } from 'remix/node-fetch-server'
import { createMemoryStore, storage } from '../app/server/storage.ts'
import { assets } from '../app/assets.ts'
import { router } from '../app/router.ts'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const store = createMemoryStore()
Object.assign(storage, store)
for (let month of ['03', '11', '12']) {
  for (let i = 1; i <= (month === '11' ? 30 : 31); i++) {
    let date = `2026-${month}-${String(i).padStart(2, '0')}`
    let history = [8, 4, 2, 1].filter(l => i % 3 || l <= 2).map(l => ({
      firstSeen: new Date(Date.parse(date) - 86400000 * l + 18 * 3600000).toISOString(),
      amount: (i + l) % 11, freezingLevel: null,
    }))
    if (i !== 11) store.data['forecast:' + date] = { date, history }
    if (i !== 7) store.data['newsnow:' + date] = { date, recordedAt: date + 'T18:00Z', newSnow: i % 12 }
  }
}
mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-01T18:00Z') })
const browser = await chromium.launch({ channel: 'chrome' })
const server = createServer(createRequestListener(router.fetch))
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
try {
  for (let mobile of [false, true]) {
    let page = await browser.newPage({ hasTouch: mobile, isMobile: mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 } })
    page.setDefaultTimeout(5000)
    let errors = []
    page.on('pageerror', error => errors.push(error.message))
    let go = query => page.goto(origin + '/audit' + query)
    let click = selector => page.locator(selector)[mobile ? 'tap' : 'click']()
    let check = async (day, lead, result) => {
      await page.waitForURL(url => url.searchParams.get('date') === day && url.searchParams.get('lead') === String(lead))
      assert.equal(await page.getAttribute('.rows [aria-current]', 'data-day'), day)
      assert.equal(await page.getAttribute('.strip [aria-current]', 'data-lead'), String(lead))
      assert.equal(await page.innerText('.result'), result)
    }
    // Hold the first module request until the tap has navigated away.
    let release
    let blocked = new Promise(resolve => { release = resolve })
    await page.route('**/*', async route => {
      if (route.request().resourceType() === 'script') await blocked
      await route.continue()
    })
    await page.goto(origin + '/calendar?year=2026&month=11&lead=2&view=difference', { waitUntil: 'commit' })
    await page.waitForSelector('[data-lead="8"]')
    let tap = click('[data-lead="8"]')
    await page.waitForURL('**/audit?lead=8*', { waitUntil: 'commit' })
    release()
    await tap
    await page.reload()
    await check('2026-11-30', 8, 'No forecast')
    await page.goBack()
    assert.equal(await page.getAttribute('.strip [aria-current]', 'data-lead'), '2')
    await go('')
    assert.equal(await page.innerText('.ranges [aria-current]'), 'Current season')
    assert.match(await page.innerText('.scores'), /57 of 61 days compared/)
    assert.equal(await page.locator('.trend path[data-sign]').count(), 3)
    await click('.ranges a:has-text("Week")')
    await page.waitForURL('**/*range=week*')
    assert.equal(await page.locator('[data-day]').count(), 7)
    await click('.ranges a:has-text("Current season")')
    await page.waitForURL('**/*range=season*')
    assert.equal(await page.innerText('.result'), 'Forecast too high by 3 cm (−3)')
    assert.ok((await page.locator('.result').boundingBox()).y < 500)
    for (let lead of [2, 3, 4, 5, 6, 7, 8, 1]) {
      await click(`[data-lead="${lead}"]`)
      let amount = [10, 0, 2, 2, 6, 6, 6, 6][lead - 1]
      await check('2026-12-31', lead, lead === 1 ? 'Forecast too high by 3 cm (−3)'
        : `Forecast too low by ${7 - amount} cm (+${7 - amount})`)
      assert.equal(await page.innerText('.pair div:last-child strong'), `${amount} cm`)
    }
    assert.equal(await page.locator('[aria-label="Next day"]').count(), 0)
    await click('[data-day="2026-12-07"]')
    await check('2026-12-07', 1, 'No report')
    await click('[data-day="2026-12-24"]')
    await check('2026-12-24', 1, 'Forecast too high by 3 cm (−3)')
    await go('?range=all&lead=2')
    await click('[aria-label="Previous detail month"]')
    await page.waitForURL('**/*detail=2026-11*')
    assert.match(await page.innerText('.scores'), /86 of .* days compared/)
    await click('.method summary')
    assert.match(await page.innerText('.method'), /56 days/)
    await go('?year=2026&month=03&lead=4&view=difference&date=2026-03-31')
    if (mobile) {
      let cdp = await page.context().newCDPSession(page)
      for (let [type, y] of [['touchStart', 460], ['touchMove', 350], ['touchMove', 200], ['touchCancel', 0]]) {
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 55, y }] : [] })
      }
      await page.waitForFunction(() => scrollY > 0)
      await check('2026-03-31', 4, 'Forecast too low by 5 cm (+5)')
    }
    await page.focus('[data-day="2026-03-31"]')
    await page.keyboard.press('PageUp')
    assert.equal(await page.getAttribute(':focus', 'data-day'), '2026-03-31')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await check('2026-03-30', 4, 'No forecast')
    await click('.ranges summary')
    await page.focus('.ranges summary')
    await page.keyboard.press('Escape')
    assert.equal(await page.getAttribute('.ranges details', 'open'), null)
    await go('?year=2027&month=01')
    assert.match(await page.innerText('.inspection'), /Reports pending/)
    assert.equal(await page.locator('[data-day]').count(), 0)
    assert.deepEqual(errors, [])
    await page.close()
    console.log(mobile ? 'Touch passed' : 'Desktop passed')
  }
} finally {
  mock.timers.reset()
  await browser.close()
  server.close()
  await assets.close()
}
