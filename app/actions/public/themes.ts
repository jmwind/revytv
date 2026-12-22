// Loaded on first open. Native dialog supplies focus containment and Escape.
const collection = [
  ['dawn', 'First Light'], ['green', 'Green Screen'], ['pop', 'Pow!'],
  ['ink', 'Indigo Ink'], ['patrol', 'Ski Patrol'], ['neon', 'Après ’86'],
  ['park', 'National Park'], ['bau', 'Bauhaus'], ['candy', 'Sugar Rush'],
  ['atlas', 'Field Notes'], ['noir', 'Black Diamond'], ['boreal', 'Aurora'],
] as const

const root = document.documentElement
const gallery = document.createElement('dialog')
gallery.id = 'theme-gallery'
gallery.setAttribute('aria-labelledby', 'theme-heading')
gallery.innerHTML = `
  <header>
    <h2 id="theme-heading">Themes</h2>
    <div role="group" aria-label="Appearance">
      <button data-mode="" title="Follow device appearance">Auto</button><button data-mode="light">Day</button><button data-mode="dark">Night</button>
    </div>
    <button class="dismiss" aria-label="Close themes">×</button>
  </header>
  <div class="covers">${collection.map(([id, title]) =>
    `<button data-theme="${id}"><span class="print"><i></i><span class="name">${title}</span></span></button>`
  ).join('')}</div>
  <footer>
    <div><strong></strong><span>Saved on this device</span></div>
    <button data-theme="">Truflake Classic</button>
  </footer>
`

const covers = gallery.querySelector<HTMLElement>('.covers')!
const cards = Array.from(covers.querySelectorAll('button'))

function selection() {
  gallery.querySelector('footer strong')!.textContent = collection.find(([id]) => id === root.dataset.theme)?.[1] ?? ''
  for (let button of gallery.querySelectorAll('button')) {
    let { theme, mode } = button.dataset
    if (theme !== undefined) button.setAttribute('aria-pressed', String(theme === (root.dataset.theme || '')))
    if (mode !== undefined) button.setAttribute('aria-pressed', String(mode === root.style.colorScheme))
  }
}

gallery.addEventListener('keydown', event => {
  // Let the dialog handle Escape without stopping the map flyover behind it.
  if (event.key === 'Escape') return event.stopPropagation()
  if (event.altKey || event.metaKey || event.ctrlKey) return
  let index = cards.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  // Read the current column count so navigation follows the responsive grid.
  let columns = getComputedStyle(covers).gridTemplateColumns.split(' ').length
  switch (event.key) {
    case 'ArrowRight': index++; break
    case 'ArrowLeft': index--; break
    case 'ArrowDown': index += columns; break
    case 'ArrowUp': index -= columns; break
    case 'Home': index = 0; break
    case 'End': index = cards.length - 1; break
    default: return
  }
  event.preventDefault()
  cards[index]?.focus()
})

gallery.addEventListener('click', event => {
  let button = (event.target as Element).closest('button')
  if (!button) {
    if (event.target === gallery) gallery.close()
    return
  }
  let { theme, mode } = button.dataset
  if (theme === undefined && mode === undefined) return gallery.close()
  if (theme) root.dataset.theme = theme
  else if (theme === '') delete root.dataset.theme
  if (mode !== undefined) root.style.colorScheme = mode
  try {
    let key = theme !== undefined ? 'truflake.theme' : 'truflake.mode'
    let value = theme ?? mode
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    gallery.querySelector('footer span')!.textContent = 'For this page only'
  }
  window.dispatchEvent(new Event('truflake-theme'))
  if (theme !== undefined) gallery.close()
})

// Another tab or a page restored from the back/forward cache can change the selection.
window.addEventListener('truflake-theme', () => {
  if (gallery.open) selection()
})

export function openThemes() {
  if (!gallery.isConnected) {
    // Back can detach an open dialog. Its open flag survives, but its modal state does not.
    gallery.close()
    document.body.append(gallery)
  }
  selection()
  gallery.showModal()
  let active = covers.querySelector<HTMLButtonElement>('[aria-pressed=true]')
  if (active) active.focus()
  else covers.scrollTop = 0
}
