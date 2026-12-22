import { get, post, put, route } from 'remix/routes'

export const routes = route({
  assets: get('/assets/*path'),
  home: get('/'),
  tv: get('/tv'),
  history: get('/history'),
  audit: get('/audit'),
  about: get('/about'),
  community: route({
    x: get('/x'),
    rateDraft: post('/x/rate'),
    feedback: get('/feedback'),
    suggest: post('/feedback'),
    vote: post('/feedback/vote'),
    alerts: get('/pow-alerts'),
    signup: post('/pow-alerts'),
  }),
  api: route('/api', {
    captureWebcams: post('/webcams/capture'),
    webcams: get('/webcams'),
    snowReport: get('/snow-report'),
    summerForecast: get('/summer-forecast'),
    calendarData: get('/calendar-data'),
    historical: get('/historical'),
    tvScreen: get('/tv/:code'),
    createTvScreen: post('/tv'),
    updateTvScreen: put('/tv/:code'),
  }),
  // Old static-site URLs that people (and the living-room TV) have bookmarked.
  legacy: route({
    tv: get('/tv.html'),
    about: get('/about.html'),
    calendar: get('/calendar'),
    calendarHtml: get('/calendar.html'),
    settings: get('/settings.html'),
    signIn: get('/sign-in.html'),
  }),
})
