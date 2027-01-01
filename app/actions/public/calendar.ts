// Links do the navigation, including before this module arrives. Arrow keys
// only move focus; Enter commits the selection to browser history.
const audit = document.querySelector('#accuracy')
audit?.addEventListener('keydown', event => {
  if (!(event instanceof KeyboardEvent) || !(event.target instanceof HTMLElement)) return
  if (event.key === 'Escape') {
    let panel = event.target.closest('details')
    if (panel) {
      panel.open = false
      panel.querySelector('summary')?.focus()
    }
    return
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  let link = event.target.closest<HTMLAnchorElement>('a[data-day], a[data-lead]')
  if (!link) return
  let offsets: Record<string, number> = link.hasAttribute('data-day')
    ? { ArrowUp: -1, ArrowDown: 1, PageUp: -7, PageDown: 7 }
    : { ArrowLeft: -1, ArrowRight: 1 }
  let step = offsets[event.key]
  if (!step) return
  event.preventDefault()
  let links = [...link.parentElement!.querySelectorAll('a')]
  links[links.indexOf(link) + step]?.focus()
})

const picker = audit?.querySelector<HTMLDetailsElement>('.ranges details')
document.addEventListener('click', event => {
  if (picker?.open && event.target instanceof Node && !picker.contains(event.target)) picker.open = false
})
