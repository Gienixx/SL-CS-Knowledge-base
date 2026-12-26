import { requireWorkforcePermission, WorkforceAuthorizationError } from '../_shared/workforce-auth.js'
import bundles from '../_shared/support-dashboard-bundles.js'
import { decryptDashboardArchive } from '../_shared/support-dashboard-crypto.js'

export async function onRequest(context) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization', 'X-Content-Type-Options': 'nosniff' }
  if (context.request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } })
  try {
    await requireWorkforcePermission(context, 'view_workforce_reports')
    const report = new URL(context.request.url).searchParams.get('report')
    if (!Object.hasOwn(bundles, report)) return new Response(null, { status: 404, headers })
    if (!context.env.SUPPORT_DASHBOARD_KEY) return new Response(null, { status: 503, headers })
    const archive = await decryptDashboardArchive(bundles[report], context.env.SUPPORT_DASHBOARD_KEY, report)
    return new Response(archive, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Encoding': 'gzip' } })
  } catch (error) {
    return new Response(null, { status: error instanceof WorkforceAuthorizationError ? error.status : 500, headers })
  }
}
