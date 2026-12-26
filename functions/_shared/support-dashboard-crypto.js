export async function decryptDashboardArchive(bundle, encodedKey, report) {
  const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('raw', decode(encodedKey), 'AES-GCM', false, ['decrypt'])
  return crypto.subtle.decrypt({
    name: 'AES-GCM', iv: decode(bundle.iv),
    additionalData: new TextEncoder().encode(report),
  }, key, decode(bundle.data))
}

export async function decryptDashboard(bundle, encodedKey, report) {
  const archive = await decryptDashboardArchive(bundle, encodedKey, report)
  const body = new Blob([archive]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(body).text()
}
