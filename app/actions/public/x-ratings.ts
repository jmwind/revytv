// Native forms work on their own. Enhance in place to keep the reading position.
for (let form of document.querySelectorAll<HTMLFormElement>('form[data-rating]')) {
  form.addEventListener('submit', async event => {
    let button = event.submitter
    if (!(button instanceof HTMLButtonElement)) return
    event.preventDefault()
    if (form.hasAttribute('aria-busy')) return
    let status = form.querySelector<HTMLElement>('[role=status]')!
    let body = new URLSearchParams({ date: form.dataset.rating!, vote: button.value })
    form.setAttribute('aria-busy', 'true')
    status.textContent = 'Saving…'
    try {
      let response = await fetch(form.action, { method: 'POST', body, headers: { Accept: 'application/json' } })
      if (response.status !== 204) {
        status.textContent = response.status === 429 ? 'Try again in a minute.' : 'Couldn’t save. Try again.'
        return
      }
      let rating = body.get('vote')
      for (let thumb of form.querySelectorAll('button')) {
        let pressed = thumb.dataset.vote === rating
        thumb.setAttribute('aria-pressed', String(pressed))
        thumb.value = pressed ? '0' : thumb.dataset.vote!
      }
      status.textContent = rating === '0' ? 'Vote removed' : 'Vote saved'
    } catch {
      status.textContent = 'Couldn’t save. Try again.'
    } finally {
      form.removeAttribute('aria-busy')
    }
  })
}
