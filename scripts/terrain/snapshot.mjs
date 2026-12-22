// Photograph the opening 3D view for app/ui/public/mountain-view.ts. Start the
// site first, then: node scripts/terrain/snapshot.mjs http://localhost:3000
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

const site = process.argv[2] ?? 'http://localhost:3000'
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--enable-gpu', '--ignore-gpu-blocklist',
  '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'snapshot-')), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
const port = await new Promise(resolve => browser.stderr.on('data', text => {
  let match = String(text).match(/ws:\/\/[^:]+:(\d+)/)
  if (match) resolve(match[1])
}))

// Stage size and panel height match SNAPSHOTS. The tall view uses phone assets.
async function capture({ name, width, height, panel, touch, scale, quality }) {
  let tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  let socket = new WebSocket(tab.webSocketDebuggerUrl)
  await new Promise(resolve => (socket.onopen = resolve))
  let id = 0, waiting = new Map()
  socket.onmessage = ({ data }) => {
    let message = JSON.parse(data)
    waiting.get(message.id)?.(message.result)
  }
  let send = (method, params = {}) => new Promise(resolve => {
    waiting.set(++id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })
  let run = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: scale, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', saveData: ${touch} } })
    document.addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>' +
      '[aria-label^="Mount Mackenzie 3D"] { height: ${panel}px !important; width: ${width}px !important; box-sizing: content-box; border: 0 !important; overflow: visible !important }' +
      '[aria-label^="Mount Mackenzie 3D"] .stage { flex: none !important; height: ${height}px !important }' +
      '[aria-label^="Mount Mackenzie 3D"] .stage > :not(canvas) { visibility: hidden !important }</style>'))` })
  await send('Page.navigate', { url: site + '/#terrain' })
  let map = `document.querySelector('[aria-label^="Mount Mackenzie 3D"] .stage')`
  await run(`new Promise(done => { let timer = setInterval(() => {
    document.querySelector('#terrain')?.scrollIntoView()
    if (!${map} || ${map}.querySelector('.preview')) return
    clearInterval(timer)
    let none = [...document.querySelectorAll('input[name="mountain-overlay"]')].find(input => input.value === 'none')
    none.click()
    setTimeout(done, 1500)
  }, 200) })`)
  let box = await run(`(() => { let r = ${map}.getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height } })()`)
  let { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...box, scale: 1 } })
  let file = `public/terrain/snapshot-${name}.avif`
  let { size } = await sharp(Buffer.from(data, 'base64')).avif({ quality, effort: 6 }).toFile(file)
  console.log(file, box.width + '×' + box.height, Math.round(size / 1024) + ' KB')
  return data
}

let shot = await capture({ name: 'wide', width: 1400, height: 790, panel: 640, touch: false, scale: 1.25, quality: 46 })
await sharp(Buffer.from(shot, 'base64')).resize(320).webp({ quality: 34, effort: 6 }).toFile('public/terrain/preview-lite.webp')
await capture({ name: 'tall', width: 520, height: 510, panel: 446, touch: true, scale: 1.5, quality: 46 })
browser.kill()
