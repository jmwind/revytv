import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { AboutPage } from '../app/actions/about-page.tsx'
import { Document, loadShell } from '../app/actions/document.tsx'
import { routes } from '../app/routes.ts'
import { Nav } from '../app/ui/nav.tsx'
import { bustCache, REFRESH_MS, WebcamGrid, WEBCAMS } from '../app/ui/public/webcams.tsx'

describe('Dashboard loading', () => {
  it('keeps TV in the desktop and collapsible mobile navigation', async () => {
    let html = await renderToString(jsx(Nav, { current: 'home' }))
    assert.equal(routes.tv.href(), '/tv')
    assert.equal(html.match(/href="\/tv"/g)?.length, 2)
    // The TV player has no theme bootstrap and must use its own document.
    assert.equal(html.match(/<a [^>]*href="\/tv"[^>]*data-rmx-document/g)?.length, 2)
    assert.ok(html.includes('aria-label="Site menu"'))
    assert.ok(!html.includes('TV mode'))
    assert.ok(html.includes('href="/audit"'))
  })

  it('serves static pages without the Remix runtime or an external stylesheet dependency', async () => {
    let shell = await loadShell({ staticPage: true })
    assert.equal(shell.scriptEntry, undefined)
    let html = await renderToString(jsx(AboutPage, { shell: { ...shell, inlineCSS: 'body{margin:0}' } }))
    assert.ok(html.includes('body{margin:0}'))
    assert.ok(!html.includes('rel="stylesheet"'))
    assert.ok(!html.includes('type="module"'))
    assert.ok(!html.includes('fonts.googleapis.com'))
  })

  it('offers themes on static pages and leaves the picker and posters off the initial request path', async () => {
    let shell = await loadShell({ staticPage: true })
    let html = await renderToString(jsx(AboutPage, { shell }))
    assert.ok(shell.themes)
    assert.ok(html.includes('aria-label="Themes"'))
    assert.ok(html.includes('data-styles="' + shell.themes.styles + '"'))
    assert.ok(html.includes('data-picker="' + shell.themes.picker + '"'))
    assert.ok(html.slice(0, html.indexOf('</head>')).includes('truflake.theme'))
    assert.ok(!html.includes('href="' + shell.themes.styles + '"'))
    assert.ok(!html.includes('src="' + shell.themes.picker + '"'))
    assert.ok(!html.includes('almanac.svg'))
    let tv = await renderToString(jsx(Document, { shell, bodyClass: 'tv', title: 'TV' }))
    assert.ok(!tv.includes('truflake.theme'))
  })

  it('preserves the same lazy theme link and appearance when Remix swaps page shells', async () => {
    for (let staticPage of [false, true]) {
      let shell = await loadShell({ staticPage })
      let html = await renderToString(jsx(Document, { shell, title: 'Truflake', children: 'Snow report' }))
      assert.match(html, /<html [^>]*data-rmx-preserve-attrs="data-theme style"/)
      let links = html.match(/<link [^>]*id="theme-css"[^>]*>/g)
      assert.equal(links?.length, 1)
      let link = links?.[0]
      assert.ok(link)
      assert.ok(link.includes('data-rmx-key="theme-css"'))
      assert.ok(link.includes('data-rmx-preserve-dom'))
      assert.ok(!link.includes('href='))
      assert.ok(html.indexOf(link) < html.indexOf('data-picker='))
    }
  })

  it('loads one low-priority analytics script only on Vercel production pages', async () => {
    let original = process.env.VERCEL_ENV
    let tracker = '/_vercel/insights/script.js'
    try {
      for (let environment of ['development', 'preview', 'production']) {
        process.env.VERCEL_ENV = environment
        for (let staticPage of [true, false]) {
          let shell = await loadShell({ staticPage })
          let html = await renderToString(jsx(Document, { shell, title: 'Truflake', children: 'Snow report' }))
          let scripts = html.match(/<script\b[^>]*>/g)?.filter(tag => tag.includes(tracker)) ?? []
          assert.equal(scripts.length, environment === 'production' ? 1 : 0)
          if (environment === 'production') {
            assert.ok(scripts[0]?.includes('async'))
            assert.ok(scripts[0]?.includes('fetchpriority="low"'))
            assert.ok(html.indexOf(tracker) > html.indexOf('Snow report'))
          }
        }
      }
    } finally {
      if (original === undefined) delete process.env.VERCEL_ENV
      else process.env.VERCEL_ENV = original
    }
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
