import { supabase } from './supabaseClient.js?v=11'
export async function loadSupportReports(summary = false) {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token)
    throw new Error('Sign in to view reports.')
  const response = await fetch(
    './api/support-analytics' + (summary ? '?view=summary' : ''),
    {
      headers: { Authorization: 'Bearer ' + data.session.access_token },
      cache: 'no-store',
    },
  )
  if (!response.ok)
    throw new Error(
      response.status === 403
        ? 'Workforce report access is required.'
        : 'Reports unavailable. Please try again.',
    )
  return response.json()
}
