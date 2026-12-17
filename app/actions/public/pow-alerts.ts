import { exampleForecast, powEmail, readRule, ruleLabel } from '../../ui/public/pow-alert.ts'

let form = document.querySelector<HTMLFormElement>('#pow-signup')
if (form) {
  let minimum = form.querySelector<HTMLInputElement>('[name=minimum]')!
  let days = form.querySelector<HTMLSelectElement>('[name=days]')!
  let message = document.getElementById('pow-message')!
  let summary = document.getElementById('pow-rule')!
  function update() {
    let rule = readRule(minimum.value, days.value)
    message.hidden = !rule
    summary.textContent = rule ? ruleLabel(rule) : 'Choose a whole number within the allowed range.'
    if (rule) message.innerHTML = powEmail(rule, exampleForecast(rule), true)
  }
  form.addEventListener('input', update)
  window.addEventListener('pageshow', () => {
    if (minimum.value !== minimum.defaultValue || !days.selectedOptions[0]?.defaultSelected) update()
  })
}
