import { dayReadout, difference, forecastDate, leadExample, metrics, plot, resultText, signedSnow, VIEWS, type SnowDay } from '../../ui/public/accuracy.ts'

function enhance(root: HTMLElement) {
  const one = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)]
  const days: SnowDay[] = JSON.parse(root.dataset.days!)
  type Summary = ReturnType<typeof metrics> & { bySeason: (string | null)[] }
  const summaries: Summary[] | undefined = root.dataset.summaries && JSON.parse(root.dataset.summaries)
  const buttons = all('[data-day]')
  const picker = root.querySelector('details')!
  const dayNav = all('.day-nav button')
  let lead = Number(one('.leads [aria-pressed=true]').dataset.lead)
  let selected = Number(one('[data-day][aria-pressed=true]').dataset.day)

  function readout(index: number) {
    one('.readout b').textContent = buttons[index]!.dataset.date!
    let day = days[index]!
    one('.readout span').textContent = dayReadout(day, lead)
    let diff = difference(day, lead)
    let text = one('.readout em')
    text.textContent = resultText(diff)
    text.dataset.sign = String(Math.sign(diff ?? 0))
  }

  function inspect(index: number) {
    buttons[selected]!.tabIndex = -1
    buttons[selected]!.setAttribute('aria-pressed', 'false')
    selected = (index + days.length) % days.length
    readout(selected)
    let button = buttons[selected]!
    button.tabIndex = 0
    button.setAttribute('aria-pressed', 'true')
    let day = days[selected]!
    one('.example').textContent = leadExample(day, lead)
    one('#forecast-name').textContent = forecastDate(day, lead) + ' forecast'
    one('.day-nav h2').textContent = button.dataset.date!
    one('.pair strong').textContent = String(day.actual ?? '—')
    one('.pair div + div strong').textContent = String(day.forecasts[lead - 1] ?? '—')
    let delta = difference(day, lead)
    let result = one('.result')
    result.dataset.sign = String(Math.sign(delta ?? 0))
    result.textContent = resultText(delta)
    let peak = Math.max(1, day.actual ?? 0, ...day.forecasts.map(v => v ?? 0))
    let revisions = one('.revisions')
    revisions.style.setProperty('--reading', (day.actual ?? 0) / peak * 100 + '%')
    revisions.dataset.actual = String(day.actual != null)
    for (let cell of all('.revisions button')) {
      let l = Number(cell.dataset.lead)
      let amount = day.forecasts[l - 1]
      cell.querySelector('span')!.dataset.missing = String(amount == null)
      cell.querySelector('span')!.style.height = (amount ?? 0) / peak * 100 + '%'
      cell.querySelector('b')!.textContent = String(amount ?? '–')
      cell.setAttribute('aria-label', l + (l === 1 ? ' day out, ' : ' days out, ') + (amount == null ? 'unavailable' : amount + ' cm'))
    }
  }

  function shareDate() {
    let url = new URL(location.href)
    url.searchParams.set('date', days[selected]!.date)
    history.replaceState(null, '', url)
  }

  function syncLinks() {
    for (let link of [null, ...root.querySelectorAll<HTMLAnchorElement>('.ranges a, .winter a')]) {
      let url = new URL(link?.href ?? location.href)
      let q = url.searchParams
      if (lead === 1) q.delete('lead')
      else q.set('lead', String(lead))
      let mode = root.dataset.view!
      if (mode === VIEWS[0]) q.delete('view')
      else q.set('view', mode.toLowerCase())
      if (link) link.href = url.href
      else history.replaceState(null, '', url)
    }
  }

  function changeLead(next: number) {
    lead = next
    for (let el of all('[data-lead]')) el.setAttribute('aria-pressed', String(Number(el.dataset.lead) === lead))
    one('#forecast-key').textContent = lead + '-day forecast'
    let totals = summaries?.[lead - 1]
    let { stats, summary, tendency } = totals ?? metrics(days, lead)
    if (totals) all('.winter span').forEach((span, i) => {
      span.textContent = totals.bySeason[i] ?? 'No comparisons'
    })
    one('.coverage').textContent = summary
    one('.tendency').textContent = tendency
    all('.stats div').forEach((el, i) => {
      let [, value, unit] = stats[i]!
      el.querySelector('strong')!.textContent = String(value)
      el.querySelector('small')!.textContent = unit
    })
    let { path, bars } = plot(days, lead)
    for (let line of all('.days path')) line.setAttribute('d', path)
    buttons.forEach((el, i) => {
      let bar = bars[i]!
      el.style.setProperty('--forecast', bar.point)
      el.style.setProperty('--error', bar.error)
      el.setAttribute('aria-label', bar.label)
      el.dataset.sign = String(Math.sign(bar.delta ?? 0))
      el.querySelector('.gap')!.textContent = signedSnow(bar.delta)
      let forecast = el.querySelector<HTMLElement>('.prediction')!
      forecast.dataset.missing = String(bar.forecast == null)
      forecast.textContent = String(bar.forecast ?? '–')
      el.querySelector<HTMLElement>('.delta')!.dataset.missing = String(bar.delta == null)
    })
    inspect(selected)
    syncLinks()
  }

  for (let el of all('[data-lead]')) el.addEventListener('click', () => changeLead(Number(el.dataset.lead)))
  for (let el of all('[data-mode]')) el.addEventListener('click', () => {
    root.dataset.view = el.dataset.mode!
    for (let mode of all('[data-mode]')) mode.setAttribute('aria-pressed', String(el === mode))
    syncLinks()
  })
  dayNav.forEach((el, i) => el.addEventListener('click', () => {
    inspect(selected + (i ? 1 : -1))
    shareDate()
  }))
  let chart = one('.days')
  function touchDay(x: number) {
    let bounds = chart.getBoundingClientRect()
    let index = Math.floor((x - bounds.left) / bounds.width * days.length)
    if (index !== selected && buttons[index]) inspect(index)
  }
  chart.addEventListener('pointerleave', () => readout(selected))
  // On a narrow chart several days fit under a fingertip. Allow scrubbing
  // horizontally without intercepting normal page scrolling.
  chart.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch' || root.dataset.view === 'Calendar') return
    touchDay(event.clientX)
  })
  chart.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch' && root.dataset.view !== 'Calendar') {
      touchDay(event.clientX)
      shareDate()
    }
  })
  buttons.forEach((button, i) => {
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') readout(i)
    })
    button.addEventListener('click', event => {
      // Touch clicks target the starting bar even after dragging.
      if (event instanceof PointerEvent && event.pointerType === 'touch' && root.dataset.view !== 'Calendar') {
        return
      }
      inspect(i)
      shareDate()
    })
    button.addEventListener('keydown', event => {
      let step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      if (root.dataset.view === 'Calendar' && event.key === 'ArrowDown') step = 7
      if (root.dataset.view === 'Calendar' && event.key === 'ArrowUp') step = -7
      if (step) {
        event.preventDefault()
        inspect(i + step)
        shareDate()
        buttons[selected]!.focus()
      }
    })
  })
  document.addEventListener('click', event => {
    if (picker.open && !picker.contains(event.target as Node)) picker.open = false
  })
  document.addEventListener('keydown', event => {
    if (picker.open && event.key === 'Escape') {
      picker.open = false
      picker.querySelector('summary')!.focus()
    }
  })
}

let calendar = document.getElementById('accuracy')
if (calendar?.dataset.days) enhance(calendar)
