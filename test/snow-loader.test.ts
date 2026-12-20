import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { Document } from '../app/actions/document.tsx'

describe('Initial paint', () => {
  it('puts the stylesheet in the head and renders the report without a loading overlay', async () => {
    let html = await renderToString(jsx(Document, {
      title: 'Truflake',
      shell: { stylesheetHref: '/app.css' },
      children: 'Snow report',
    }))
    let stylesheet = html.indexOf('rel="stylesheet"')
    assert.ok(stylesheet > 0 && stylesheet < html.indexOf('</head>'))
    assert.ok(html.includes('<body>Snow report'))
    assert.ok(!html.includes('page-loader'))
  })
})
