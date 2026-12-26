import {
  requireWorkforcePermission,
  WorkforceAuthorizationError,
} from '../_shared/workforce-auth.js'

export async function onRequest(context) {
  const headers = {
    'Cache-Control': 'private, no-store',
    Vary: 'Authorization',
  }
  if (context.request.method !== 'GET')
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: 'GET' },
    })
  try {
    await requireWorkforcePermission(context, 'view_workforce_reports')
    const encoded = context.env.SUPPORT_REPORTS_GZIP
    if (!encoded) {
      return Response.json({error:'Saved reports are not configured.'}, {status:503, headers})
    }
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
    const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
    const { supportReports, cashoutSummary } = await new Response(stream).json()
    // The report renderer uses text from the private export in HTML templates.
    // Accept only plain data, including for tab names and chart labels.
    if (!cashoutSummary || !supportReports?.reports || !supportReports?.daily ||
        /[<>]/.test(JSON.stringify({supportReports, cashoutSummary}))) {
      throw new Error('Invalid saved report')
    }
    const summary =
      new URL(context.request.url).searchParams.get('view') === 'summary'
    return Response.json(summary ? cashoutSummary : supportReports, { headers })
  } catch (error) {
    const status =
      error instanceof WorkforceAuthorizationError ? error.status : 500
    return Response.json({ error: 'Report unavailable' }, { status, headers })
  }
}
