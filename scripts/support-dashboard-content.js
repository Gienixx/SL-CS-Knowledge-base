import { supabase } from './supabaseClient.js?v=11'

const documents = new Map()
const controllers = new WeakMap()
if (!customElements.get('support-dashboard')) {
  customElements.define('support-dashboard', class extends HTMLElement {
    disconnectedCallback() { this.dispatchEvent(new Event('report-disconnect')) }
  })
}

async function loadReport(report) {
  if (!documents.has(report)) {
    const pending = (async () => {
      const { data, error } = await supabase.auth.getSession()
      if (error || !data.session?.access_token) throw new Error('Sign in to view reports.')
      const response = await fetch('./api/support-dashboard?layout=component&report=' + report, {
        headers: { Authorization: 'Bearer ' + data.session.access_token }, cache: 'no-store',
      })
      if (!response.ok) throw new Error(response.status === 403
        ? 'Workforce report access is required.' : 'Reports unavailable. Please try again.')
      return response.json()
    })()
    documents.set(report, pending)
    pending.catch(() => documents.delete(report))
  }
  return documents.get(report)
}

async function mount(container, report, section) {
  const [payload, application] = await Promise.all([
    loadReport(report),
    report === 'cashouts' ? import('./support-cashouts-dashboard.js?v=1') : import('./support-zendesk-dashboard.js?v=1'),
  ])
  if (!container.isConnected) return
  const host = document.createElement('support-dashboard')
  host.setAttribute('data-theme', 'dark')
  const root = host.attachShadow({ mode: 'open' })
  const styles = document.createElement('style')
  styles.textContent = payload.styles
    .replace(/:root(\[[^\]]+\])?/g, (_, attr) => attr ? ':host(' + attr + ')' : ':host')
    .replace(/\bhtml\b/g, ':host')
    .replace(/\bbody\b/g, '.dashboard-body') +
    '\n:host{display:block;background:#000;color-scheme:dark}:host([data-theme="dark"]){--bg:#000}.dashboard-body{background:#000;margin:0}.tabs{overflow-y:hidden}'
  root.append(styles)
  for (const href of payload.fonts) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'; link.href = href
    root.append(link)
  }
  const body = document.createElement('div')
  body.className = 'dashboard-body'
  body.innerHTML = payload.markup
  root.append(body)
  container.replaceChildren(host)

  const lifecycle = new AbortController()
  host.addEventListener('report-disconnect', () => lifecycle.abort(), { once: true })
  const events = new EventTarget()
  let active = section
  const addEventListener = (type, callback, options) => {
    if (type === 'hashchange') events.addEventListener(type, callback, { signal: lifecycle.signal })
    else window.addEventListener(type, callback, { ...(typeof options === 'object' ? options : { capture: !!options }), signal: lifecycle.signal })
  }
  const updateUrl = (value, replace) => {
    active = value.replace(/^#/, '')
    if (!['volume', 'productivity', 'recons', 'skips', 'churn'].includes(active)) active = 'volume'
    window.history[replace ? 'replaceState' : 'pushState'](null, '', '#' + report + '/' + active)
  }
  const location = {
    get hash() { return '#' + active },
    set hash(value) { updateUrl(value, false); events.dispatchEvent(new Event('hashchange')) },
  }
  const history = { replaceState: (_, __, value) => updateUrl(value, true) }
  const scopedDocument = {
    getElementById: id => root.getElementById(id),
    querySelectorAll: selector => root.querySelectorAll(selector),
    querySelector: selector => root.querySelector(selector),
    createElement: tag => document.createElement(tag),
    addEventListener: (type, callback, options) => type === 'scroll'
      ? addEventListener(type, callback, options)
      : root.addEventListener(type, callback, { ...(typeof options === 'object' ? options : { capture: !!options }), signal: lifecycle.signal }),
  }
  // Source anchors use local section names. Keep the site's full route in the address bar.
  root.addEventListener('click', event => {
    const anchor = event.target.closest?.('a[href^="#"]')
    if (!anchor) return
    event.preventDefault()
    location.hash = anchor.getAttribute('href')
  }, { capture: true, signal: lifecycle.signal })
  const preferences = new Map()
  const storage = { getItem: key => preferences.get(key) ?? null, setItem: (key, value) => preferences.set(key, value) }
  application.mountDashboard(scopedDocument, { addEventListener }, location, history, addEventListener, storage, structuredClone(payload.scriptData))
  return {
    setSection(value) {
      if (active === value) return
      active = value
      events.dispatchEvent(new Event('hashchange'))
    },
  }
}

export async function showSourceDashboard(container, report, section) {
  if (!['cashouts', 'zendesk'].includes(report) ||
      !['volume', 'productivity', 'recons', 'skips', 'churn'].includes(section)) return
  container.dataset.dashboardReport = report
  try {
    if (!controllers.has(container)) {
      container.textContent = 'Loading report…'
      controllers.set(container, mount(container, report, section))
    }
    const controller = await controllers.get(container)
    controller?.setSection(section)
  } catch (error) {
    controllers.delete(container)
    container.textContent = error.message
  }
}
