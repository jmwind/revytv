import { css, on, ref, type Handle } from 'remix/component'

import { loadScreen, TV_CODE } from './tv-screen.ts'

interface Props {
  screenHref: string
  error: string
  close: () => void
}

const style = css({
  position: 'absolute', inset: 0, zIndex: 40, display: 'grid', placeItems: 'center',
  background: 'rgb(5 8 12 / 0.72)', color: 'var(--ink)',
  '& [role="dialog"]': {
    background: 'var(--panel)', border: '1px solid var(--rule)', borderRadius: 'var(--radius-m)',
    padding: 'clamp(16px, 3.4vh, 36px) clamp(24px, 3vw, 48px)', textAlign: 'center',
    width: 'min(88vw, max(360px, 27vw))',
  },
  '& h1': { font: '500 clamp(24px, 3.6vh, 44px) var(--font-serif)' },
  '& p': { color: 'var(--ink-2)', fontSize: 'clamp(14px, 1.9vh, 22px)', minHeight: '3em', marginTop: '0.4em', textWrap: 'balance' },
  '& [role="alert"]': { color: 'var(--down)' },
  '& .digits': { display: 'flex', justifyContent: 'center', gap: '10px', margin: '1.4vh 0 2.2vh' },
  '& .digits span': {
    width: 'clamp(42px, 7vh, 84px)', height: 'clamp(50px, 8.6vh, 104px)', display: 'grid', placeItems: 'center',
    font: '600 clamp(32px, 6vh, 72px) var(--font-cond)', background: 'var(--panel-2)', borderRadius: 'var(--radius-m)',
  },
  '& .digits .next': { boxShadow: 'inset 0 -3px var(--route)' },
  '& .keys': { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' },
  '& button': {
    border: '1px solid var(--rule)', background: 'none', borderRadius: 'var(--radius-m)', cursor: 'pointer',
    minHeight: 'clamp(40px, 6.4vh, 76px)', fontSize: 'clamp(18px, 2.8vh, 34px)', fontWeight: 600,
  },
  '& button:hover': { background: 'var(--panel-2)' },
  '& button:focus-visible': { outline: '3px solid var(--route)', outlineOffset: '1px', background: 'var(--route-soft)' },
  '& .word': { fontSize: 'clamp(14px, 2vh, 24px)', fontWeight: 500 },
})

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Delete', '0', 'Cancel']
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }

// A number pad that works with a TV remote, a keyboard or a pointer.
export function TvCodeEntry(handle: Handle<Props>) {
  let code = ''
  let error = handle.props.error
  let checking = false
  let pad: HTMLDivElement

  async function submit() {
    checking = true
    handle.update()
    try {
      await loadScreen(handle.props.screenHref, code, handle.signal)
      if (!handle.signal.aborted) location.assign('/tv?' + code)
    } catch (caught) {
      if (handle.signal.aborted) return
      error = caught instanceof Error ? caught.message : 'Could not open that code.'
      code = ''
      checking = false
      handle.update()
    }
  }

  function press(key: string) {
    if (key === 'Cancel') return handle.props.close()
    if (checking) return
    if (key === 'Delete') code = code.slice(0, -1)
    else {
      code += key
      error = ''
    }
    if (TV_CODE.test(code)) void submit()
    else handle.update()
  }

  handle.queueTask(() => {
    pad.querySelector('button')?.focus()
    window.addEventListener('keydown', (event) => {
      let step = STEPS[event.key]
      if (/^\d$/.test(event.key)) press(event.key)
      else if (event.key === 'Backspace') press('Delete')
      else if (event.key === 'Escape') press('Cancel')
      else if (step) {
        let buttons = Array.from(pad.querySelectorAll('button'))
        let index = buttons.findIndex(button => button === document.activeElement)
        if (index < 0) buttons[0]?.focus()
        else buttons[index + step]?.focus()
      } else return
      event.preventDefault()
    }, { signal: handle.signal })
  })

  return () => (
    <div mix={style}>
      <div role="dialog" aria-modal="true" aria-labelledby="tv-code-title">
        <h1 id="tv-code-title">Enter TV code</h1>
        {error ? <p role="alert">{error}</p>
          : <p role="status">{checking ? 'Opening ' + code + '…' : 'Save a layout on your computer at truflake.com/tv to get a code.'}</p>}
        <div class="digits" role="img" aria-label={code ? 'Entered ' + [...code].join(' ') : 'No digits entered'}>
          {[0, 1, 2, 3].map(i => <span key={i} class={i === code.length ? 'next' : undefined}>{code[i] ?? ''}</span>)}
        </div>
        <div class="keys" mix={ref(node => { pad = node })}>
          {KEYS.map(key => (
            <button key={key} type="button" class={key.length > 1 ? 'word' : undefined} mix={on('click', () => press(key))}>{key}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
