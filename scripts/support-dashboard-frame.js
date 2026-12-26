import { supabase } from './supabaseClient.js?v=11'

const documents = new Map()
export async function showSourceDashboard(container, report, section) {
  if (!['cashouts', 'zendesk'].includes(report) ||
      !['volume', 'productivity', 'recons', 'skips', 'churn'].includes(section)) return
  container.textContent = 'Loading report…'
  try {
    if (!documents.has(report)) {
      const pending = (async () => {
        const { data, error } = await supabase.auth.getSession()
        if (error || !data.session?.access_token) throw new Error('Sign in to view reports.')
        const response = await fetch('./api/support-dashboard?report=' + report, {
          headers: { Authorization: 'Bearer ' + data.session.access_token }, cache: 'no-store',
        })
        if (!response.ok) throw new Error(response.status === 403
          ? 'Workforce report access is required.' : 'Reports unavailable. Please try again.')
        return URL.createObjectURL(new Blob([await response.text()], { type: 'text/html' }))
      })()
      documents.set(report, pending)
      pending.catch(() => documents.delete(report))
    }
    const documentUrl = await documents.get(report)
    if (!container.isConnected) return
    const frame = document.createElement('iframe')
    frame.title = (report === 'cashouts' ? 'Pending Cashouts' : 'Zendesk Support') + ' dashboard'
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('referrerpolicy', 'no-referrer')
    frame.style.cssText = 'width:100%;height:85vh;min-height:620px;border:0;display:block'
    frame.src = documentUrl + '#' + section
    container.replaceChildren(frame)
  } catch (error) {
    container.textContent = error.message
  }
}
