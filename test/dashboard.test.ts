import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { AboutPage } from '../app/actions/about-page.tsx'
import { loadShell } from '../app/actions/document.tsx'
import { routes } from '../app/routes.ts'
import { Nav } from '../app/ui/nav.tsx'
import { bustCache, REFRESH_MS, WebcamGrid, WEBCAMS } from '../app/ui/public/webcams.tsx'

describe('Dashboard loading', () => {
  it('keeps the direct TV route out of the shared navigation', async () => {
    let html = await renderToString(jsx(Nav, { current: 'home' }))
    assert.equal(routes.tv.href(), '/tv')
    assert.ok(!html.includes('href="/tv"'))
    assert.ok(html.includes('href="/calendar"'))
  })

  it('serves static pages with no client runtime or external stylesheet dependency', async () => {
    let shell = await loadShell({ staticPage: true })
    assert.equal(shell.scriptEntry, undefined)
    let html = await renderToString(jsx(AboutPage, { shell: { ...shell, inlineCSS: 'body{margin:0}' } }))
    assert.ok(html.includes('body{margin:0}'))
    assert.ok(!html.includes('rel="stylesheet"'))
    assert.ok(!html.includes('type="module"'))
    assert.ok(!html.includes('fonts.googleapis.com'))
  })

  it('reserves camera space without starting downloads during server rendering', async () => {
    let html = await renderToString(jsx(WebcamGrid, { cams: WEBCAMS }))
    assert.equal(html.match(/<figure/g)?.length, WEBCAMS.length)
    assert.ok(!/<img[^>]+\bsrc=/.test(html))
    for (let { url } of WEBCAMS) {
      let first = bustCache(url, REFRESH_MS)
      assert.equal(first, bustCache(url, REFRESH_MS * 2 - 1))
      assert.ok(first !== bustCache(url, REFRESH_MS * 2))
      assert.equal(new URL(first).searchParams.getAll('t').length, 1)
    }
  })
})
