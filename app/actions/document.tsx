import type { ScriptEntry } from 'remix/assets'
import type { Handle, RemixNode } from 'remix/component'
import { ImportMap } from 'remix/component/server'

import { assets, getScriptEntry, getStylesheetHref } from '../assets.ts'

export interface Shell {
  scriptEntry?: ScriptEntry
  stylesheetHref: string
  inlineCSS?: string
}

// Inline the small production stylesheet so the snow report can paint in
// the first response. Remix resolves and fingerprints the font URLs first.
let productionStyles: Promise<string> | undefined
async function readStyles(href: string) {
  let response = await assets.fetch(new Request(new URL(href, SITE_URL)))
  if (!response?.ok) throw new Error('Could not load the global stylesheet')
  return response.text()
}

export async function loadShell(options: { staticPage?: boolean } = {}): Promise<Shell> {
  let [scriptEntry, stylesheetHref] = await Promise.all([
    options.staticPage ? undefined : getScriptEntry(), getStylesheetHref(),
  ])
  if (process.env.NODE_ENV !== 'production') return { scriptEntry, stylesheetHref }
  productionStyles ??= readStyles(stylesheetHref).catch((error) => {
    productionStyles = undefined
    throw error
  })
  return { scriptEntry, stylesheetHref, inlineCSS: await productionStyles }
}

export const SITE_URL = 'https://truflake.com'

// Remix 3.3 forwards fetchpriority but only declares it for images and links.
const analyticsScript = { async: true, fetchpriority: 'low', src: '/_vercel/insights/script.js' }

// The link-preview card (public/og.png), rendered from design/og-card.html.
const OG_IMAGE = { href: `${SITE_URL}/og.png`, width: 1200, height: 630, alt: 'Truflake: Revy snow for nerds. Snow falling over the Revelstoke ridge.' }

export interface DocumentProps {
  shell: Shell
  title: string
  description?: string
  /** Path of this page, for the canonical link and the share card. */
  path?: string
  bodyClass?: string
  head?: RemixNode
  children?: RemixNode
}

export function Document(handle: Handle<DocumentProps>) {
  return () => {
    let { shell, title, description, path = '/', bodyClass, head, children } = handle.props
    let { scriptEntry, inlineCSS, stylesheetHref } = shell
    let url = `${SITE_URL}${path}`

    return (
      <html lang="en">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="color-scheme" content="light dark" />
          <meta name="theme-color" content="#f2eee6" media="(prefers-color-scheme: light)" />
          <meta name="theme-color" content="#0d0e11" media="(prefers-color-scheme: dark)" />
          {description ? <meta name="description" content={description} /> : null}
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="canonical" href={url} />
          <title>{title}</title>
          <meta property="og:type" content="website" />
          <meta property="og:site_name" content="Truflake" />
          <meta property="og:title" content={title} />
          {description ? <meta property="og:description" content={description} /> : null}
          <meta property="og:url" content={url} />
          <meta property="og:image" content={OG_IMAGE.href} />
          <meta property="og:image:type" content="image/png" />
          <meta property="og:image:width" content={String(OG_IMAGE.width)} />
          <meta property="og:image:height" content={String(OG_IMAGE.height)} />
          <meta property="og:image:alt" content={OG_IMAGE.alt} />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:title" content={title} />
          {description ? <meta name="twitter:description" content={description} /> : null}
          <meta name="twitter:image" content={OG_IMAGE.href} />
          <meta name="twitter:image:alt" content={OG_IMAGE.alt} />
          {inlineCSS ? <style>{inlineCSS}</style> : <link rel="stylesheet" href={stylesheetHref} />}
          {head}
          {scriptEntry ? (
            <>
              <ImportMap value={scriptEntry.importMap} />
              {scriptEntry.preloads.map((href) => (
                <link key={href} rel="modulepreload" href={href} />
              ))}
              <script type="module" src={scriptEntry.href}></script>
            </>
          ) : null}
        </head>
        <body class={bodyClass}>
          {children}
          {process.env.VERCEL_ENV === 'production' ? <script {...analyticsScript}></script> : null}
        </body>
      </html>
    )
  }
}
