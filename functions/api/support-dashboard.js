import { requireWorkforcePermission, WorkforceAuthorizationError } from '../_shared/workforce-auth.js'
import bundles from '../_shared/support-dashboard-bundles.js'
import legacyBundles from '../_shared/support-dashboard-legacy-bundles.js'
import { decryptDashboardArchive } from '../_shared/support-dashboard-crypto.js'

export function dashboardArchiveResponse(archive, headers, native = false) {
  // The archive is already compressed. Workers must transmit it unchanged.
  return new Response(archive, { encodeBody: 'manual', headers: {
    ...headers, 'Content-Type': native ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', 'Content-Encoding': 'gzip',
  } })
}

export async function onRequest(context) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization', 'X-Content-Type-Options': 'nosniff' }
  if (context.request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } })
  try {
    await requireWorkforcePermission(context, 'view_workforce_reports')
    const params = new URL(context.request.url).searchParams
    const report = params.get('report')
    const native = params.get('layout') === 'component'
    if (!Object.hasOwn(bundles, report)) return new Response(null, { status: 404, headers })
    if (!context.env.SUPPORT_DASHBOARD_KEY) return new Response(null, { status: 503, headers })
    const archive = await decryptDashboardArchive((native ? bundles : legacyBundles)[report], context.env.SUPPORT_DASHBOARD_KEY, report)
    return dashboardArchiveResponse(archive, headers, native)
  } catch (error) {
    return new Response(null, { status: error instanceof WorkforceAuthorizationError ? error.status : 500, headers })
  }
}
