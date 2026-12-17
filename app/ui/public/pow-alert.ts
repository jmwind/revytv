export interface PowRule {
  minimum: number
  days: number
}

export const defaultRule = { minimum: 20, days: 3 }
export const maxDays = 7
export const maxSnow = 300

export function readRule(minimum: string | null, days: string | null): PowRule | null {
  if (!minimum || !days || !/^\d+$/.test(minimum) || !/^\d+$/.test(days)) return null
  if (+minimum < 1 || +minimum > maxSnow || +days < 1 || +days > maxDays) return null
  return { minimum: +minimum, days: +days }
}

export function ruleLabel({ minimum, days }: PowRule) {
  return days === 1 ? `${minimum} cm or more tomorrow` : `${minimum} cm or more over the next ${days} days`
}

export interface PowForecast {
  start: string
  daily: number[]
  previous: number | null
}

export function exampleForecast({ minimum, days }: PowRule): PowForecast {
  // Apportion an illustrative storm, rounding cumulative amounts so the bars
  // always add up to the headline even at small thresholds.
  let weights = [5, 10, 4, 2, 6, 3, 1].slice(0, days)
  let sum = weights.reduce((a, b) => a + b)
  let total = minimum + 4
  let cumulative = 0
  let daily = weights.map((weight) => {
    let before = Math.round((total * cumulative) / sum)
    cumulative += weight
    return Math.round((total * cumulative) / sum) - before
  })
  return { start: '2027-01-14', daily, previous: Math.max(0, minimum - 4) }
}

const dateLabel = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })

// Plain tables and inline styles work in mail clients without JS, SVG or external
// images. Only numbers and UTC-formatted dates enter this HTML, never form text.
export function powEmail(rule: PowRule, forecast: PowForecast, preview = false) {
  let { daily, previous } = forecast
  if (
    !Number.isInteger(rule.minimum) ||
    daily.length !== rule.days ||
    !daily.length ||
    !daily.every((n) => Number.isFinite(n) && n >= 0) ||
    (previous !== null && (!Number.isFinite(previous) || previous < 0))
  )
    throw new Error('Invalid forecast')

  let start = Date.parse(forecast.start + 'T00:00:00Z')
  let dates = daily.map((_, i) => dateLabel.format(start + i * 86400000).replace('.', ''))
  let period = daily.length === 1 ? dates[0] : dates[0] + ' – ' + dates.at(-1)
  let total = daily.reduce((a, b) => a + b, 0)
  let peak = Math.max(1, ...daily)
  let delta = previous === null ? null : total - previous
  // The browser inherits the site theme. Standalone email has no site stylesheet.
  let blue = preview ? 'var(--route)' : '#1a4d8f'
  let muted = preview ? 'var(--ink-2)' : '#4e4a43'
  let line = preview ? 'var(--rule)' : '#d5cfc3'
  let trend =
    delta === null || delta === 0
      ? muted
      : delta > 0
        ? preview
          ? 'var(--up)'
          : '#197351'
        : preview
          ? 'var(--down)'
          : '#b83728'
  let table = 'width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse"'
  let running = 0
  let bars = daily
    .map((n) => {
      let height = Math.round((62 * n) / peak)
      return `<td style="text-align:center;vertical-align:bottom;width:${100 / daily.length}%;padding:0 3px">
      <b>${n}</b>
      <div style="margin:4px auto 0;max-width:52px;height:${height}px;background:${blue};font-size:0;line-height:0">&nbsp;</div>
    </td>`
    })
    .join('')
  let changes =
    previous === null
      ? ''
      : [previous, total]
          .map((n, i) => {
            let width = Math.round((n * 100) / Math.max(total, previous, 1))
            return `<tr><td style="padding:3px 8px 3px 0;width:74px">${i ? 'Latest' : 'Yesterday'}</td>
      <td><div style="height:9px;width:${width}%;background:${i ? blue : muted};font-size:0">&nbsp;</div></td>
      <td style="width:60px;text-align:right">${n} cm</td></tr>`
          })
          .join('')

  return `<div style="font:15px/1.4 ${preview ? 'var(--font)' : 'Arial,sans-serif'}">
    ${preview ? '' : `<div style="padding:14px 18px;margin-bottom:16px;background:${blue};color:#faf8f3;font:20px Georgia,serif">❄ Truflake · Pow alert</div>`}
    <div style="color:${blue};font-weight:600">Revelstoke alpine · <span style="white-space:nowrap">${period}</span></div>
    <div style="font-size:18px;margin-bottom:4px"><b style="font:600 46px/1.15 ${preview ? 'var(--font-cond)' : 'Arial,sans-serif'}">${total} cm</b> of snow forecast</div>
    <div style="color:${muted}">Your alert · ${ruleLabel(rule)}</div>
    <div style="border-top:1px solid ${line};padding-top:12px;margin:14px 0 8px"><b>Daily snowfall (cm)</b></div>
    <table ${table}>
      <tbody><tr>${bars}</tr>
      <tr>${dates.map((d) => `<th scope="col" style="border-top:1px solid ${line};padding:6px 0;font-size:12px;font-weight:normal;color:${muted}">${d.replace(' ', '<br>')}</th>`).join('')}</tr></tbody>
    </table>
    ${
      daily.length > 1
        ? `<div style="color:${muted};font-size:13px">Running total (cm)</div>
    <table ${table}><tr>${daily.map((n) => `<td style="text-align:center;background:${preview ? 'var(--route-soft)' : '#e7edfc'};padding:4px 0;color:${blue};font-weight:bold;width:${100 / daily.length}%">${(running += n)}</td>`).join('')}</tr></table>`
        : ''
    }
    ${
      delta === null
        ? ''
        : `<div style="margin:16px 0 6px"><b>Forecast change</b>
      <b style="color:${trend}"> · ${delta === 0 ? 'No change' : (delta > 0 ? '↑ ' : '↓ ') + Math.abs(delta) + ' cm'}</b></div>
      <table ${table}>${changes}</table>`
    }
    <div style="margin-top:14px;border-top:1px solid ${line};padding-top:12px"><a style="color:${blue}" href="${preview ? '/' : 'https://truflake.com/'}#forecast">View the live forecast →</a></div>
  </div>`
}
