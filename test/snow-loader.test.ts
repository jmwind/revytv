import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { Document } from '../app/actions/document.tsx'
import { SnowLoader } from '../app/ui/public/icons.tsx'

describe('Loading status', () => {
  it('renders an accessible status without depending on image requests', async () => {
    let html = await renderToString(jsx(SnowLoader, { label: 'Loading terrain…' }))
    assert.ok(html.includes('role="status"'))
    assert.ok(html.includes('Loading terrain…'))
    assert.ok(html.includes('aria-hidden="true"'))
    assert.ok(!html.includes('src=') && !html.includes('href='))
  })

  it('can paint before blocking stylesheets and dismiss before hydration', async () => {
    let html = await renderToString(jsx(Document, {
      title: 'Truflake',
      shell: {
        stylesheetHref: '/app.css',
        scriptEntry: { href: '/entry.js', importMap: { imports: {} }, preloads: [] },
      },
      children: 'Snow report',
    }))
    let loader = html.indexOf('Loading Truflake…')
    let stylesheet = html.indexOf('rel="stylesheet"')
    let content = html.indexOf('Snow report')
    assert.ok(html.includes('rel="preload" as="style" href="/app.css"'))
    let dismiss = html.indexOf('.page-loader { display:none }')
    assert.ok(loader > 0 && loader < stylesheet)
    assert.ok(html.lastIndexOf('rel="stylesheet"') < dismiss && dismiss < content)
    assert.ok(html.includes('prefers-reduced-motion:reduce'))
  })
})
