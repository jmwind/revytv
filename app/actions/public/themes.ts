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
      <button data-mode="">Auto</button><button data-mode="light">Day</button><button data-mode="dark">Night</button>
    </div>
    <button class="dismiss" aria-label="Close themes">×</button>
  </header>
  <div class="covers">${collection.map(([id, title]) =>
    `<button data-theme="${id}"><span class="print"><i></i><span class="name">${title}</span></span></button>`
  ).join('')}</div>
  <footer><button data-theme="">Truflake Classic</button><span>Saved on this device</span></footer>
`

function selection() {
  for (let button of gallery.querySelectorAll('button')) {
    let { theme, mode } = button.dataset
    if (theme !== undefined) button.setAttribute('aria-pressed', String(theme === (root.dataset.theme || '')))
    if (mode !== undefined) button.setAttribute('aria-pressed', String(mode === root.style.colorScheme))
  }
}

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
  selection()
  window.dispatchEvent(new Event('truflake-theme'))
  if (theme !== undefined) gallery.close()
})

export function openThemes() {
  if (!gallery.isConnected) document.body.append(gallery)
  selection()
  gallery.showModal()
}
