import type { ScriptEntry } from 'remix/assets'
import type { Handle, RemixNode } from 'remix/component'
import { ImportMap } from 'remix/component/server'

import { assets, getScriptEntry, getStylesheetHref } from '../assets.ts'

export interface Shell {
  scriptEntry?: ScriptEntry
  stylesheetHref: string
  inlineCSS?: string
  themes?: { styles: string; picker: string }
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
  let [scriptEntry, stylesheetHref, styles, picker] = await Promise.all([
    options.staticPage ? undefined : getScriptEntry(), getStylesheetHref(),
    assets.getHref('app/actions/public/themes.css'), assets.getHref('app/actions/public/themes.ts'),
  ])
  let shell = { scriptEntry, stylesheetHref, themes: { styles, picker } }
  if (process.env.NODE_ENV !== 'production') return shell
  productionStyles ??= readStyles(stylesheetHref).catch((error) => {
    productionStyles = undefined
    throw error
  })
  return { ...shell, inlineCSS: await productionStyles }
}

// Shared HTML stays cacheable. Restore before paint, including on pages with
// no Remix runtime. Only returning theme users or picker clicks load the CSS.
const themeBoot = `(()=>{
  const {styles,picker}=document.currentScript.dataset,root=document.documentElement
  const link=document.getElementById('theme-css')
  let sheet,retry
  function load(){
    return sheet??=new Promise((resolve,reject)=>{
      link.onload=resolve
      link.onerror=()=>{sheet=null;retry=true;link.removeAttribute('href');reject()}
      link.setAttribute('blocking','render')
      link.rel='stylesheet'
      link.href=styles
    })
  }
  async function restore(){
    let t,m
    try{
      t=localStorage.getItem('truflake.theme')
      m=localStorage.getItem('truflake.mode')
    }catch{return}
    root.style.colorScheme=m==='dark'||m==='light'?m:''
    if(t){
      root.dataset.theme=t
      try{await load()}catch{}
      if(root.dataset.theme===t&&!getComputedStyle(root).getPropertyValue('--row'))delete root.dataset.theme
    }else delete root.dataset.theme
    window.dispatchEvent(new Event('truflake-theme'))
  }
  restore()
  window.addEventListener('pageshow',e=>{if(e.persisted)restore()})
  window.addEventListener('storage',e=>{
    if(!e.key||e.key==='truflake.theme'||e.key==='truflake.mode')restore()
  })
  document.addEventListener('click',async e=>{
    let b=e.target.closest('#pick-theme')
    if(!b||b.hasAttribute('aria-busy'))return
    b.setAttribute('aria-busy','true')
    try{
      let [gallery]=await Promise.all([import(picker),load()])
      if(retry){retry=false;await restore()}
      if(!b.isConnected)return
      b.title='Themes'
      b.focus({preventScroll:true})
      gallery.openThemes()
    }catch{
      b.title='Could not load themes. Try again.'
      b.focus()
    }finally{b.removeAttribute('aria-busy')}
  })
})()`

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
    let themes = bodyClass === 'tv' ? undefined : shell.themes
    let url = `${SITE_URL}${path}`

    return (
      <html lang="en" data-rmx-preserve-attrs={themes ? 'data-theme style' : undefined}>
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="color-scheme" content="light dark" />
          <meta name="theme-color" content="#f2eee6" media="(prefers-color-scheme: light)" />
          <meta name="theme-color" content="#0d0e11" media="(prefers-color-scheme: dark)" />
          {/* Remix reconciles the head on navigation. Keep the lazy link and its load
              promise together across routes, including when Classic is active. */}
          {themes ? (
            <>
              <link id="theme-css" data-rmx-key="theme-css" data-rmx-preserve-dom="" fetchpriority="high" />
              <script data-styles={themes.styles} data-picker={themes.picker}>{themeBoot}</script>
            </>
          ) : null}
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
