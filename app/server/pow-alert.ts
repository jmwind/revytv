import { powEmail, readRule } from '../ui/public/pow-alert.ts'
import { formatDate, getLocalDate } from './forecast-dates.ts'
import { shiftDate } from './forecast-totals.ts'
import type { SnowReport } from './snow-report.ts'

// Pure preparation only. A sender must check consent and delivery frequency.
// Legacy signups asked for tomorrow, before the window was configurable.
export function preparePowAlert(
  request: { minimum: number; days?: number },
  report: Pick<SnowReport, 'forecast' | 'fetchedAt'>,
) {
  let rule = readRule(String(request.minimum), String(request.days ?? 1))
  if (!rule) return null
  let today = formatDate(getLocalDate(new Date(report.fetchedAt)))
  let start = shiftDate(today, 1)
  let periods = report.forecast.filter((p) => p.day !== 'Today' && p.day !== 'Tonight')
  let daily: number[] = []
  let previous: number | null = 0
  for (let i = 0; i < rule.days; i++) {
    let date = shiftDate(start, i)
    let matches = periods.filter((p) => p.actualDate === date)
    let day = matches[0]
    if (matches.length !== 1 || !day || !Number.isFinite(day.amount) || day.amount < 0) return null
    daily.push(day.amount)
    // Compare exactly the same dates, carrying unchanged revisions forward.
    let last = day.history.findLast((r) => formatDate(getLocalDate(new Date(r.firstSeen))) < today)
    if (!last || !Number.isFinite(last.amount) || last.amount < 0) previous = null
    else if (previous !== null) previous += last.amount
  }
  let total = daily.reduce((a, b) => a + b, 0)
  if (total < rule.minimum) return null
  let forecast = { start, daily, previous }
  let window = rule.days === 1 ? 'tomorrow' : `over the next ${rule.days} days`
  return {
    subject: `Revelstoke · ${total} cm forecast ${window}`,
    html: powEmail(rule, forecast),
    forecast,
  }
}
