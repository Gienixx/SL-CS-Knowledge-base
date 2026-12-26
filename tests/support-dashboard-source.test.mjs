import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'
import test from 'node:test'
import { decryptDashboard } from '../functions/_shared/support-dashboard-crypto.js'
import { onRequest, dashboardArchiveResponse } from '../functions/api/support-dashboard.js'

const base64 = bytes => Buffer.from(bytes).toString('base64')

test('Workers transmits the saved gzip archive without a second compression layer', async () => {
  const StandardResponse = globalThis.Response
  globalThis.Response = class extends StandardResponse {
    constructor(body, options) {
      const encoded = options.encodeBody === 'manual' ? body : gzipSync(body)
      super(encoded, options)
    }
  }
  try {
    const html = '<!doctype html><h1>Source dashboard</h1>'
    const response = dashboardArchiveResponse(gzipSync(html), {'Cache-Control':'private, no-store'})
    assert.equal(response.headers.get('Content-Encoding'),'gzip')
    assert.equal(gunzipSync(Buffer.from(await response.arrayBuffer())).toString(),html)
    assert.equal(response.headers.get('Content-Type'),'text/html; charset=utf-8')
    const native = dashboardArchiveResponse(gzipSync('{"fixture":true}'), {}, true)
    assert.equal(native.headers.get('Content-Type'),'application/json; charset=utf-8')
    assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(await native.arrayBuffer())).toString()),{fixture:true})
  } finally { globalThis.Response = StandardResponse }
})

test('private dashboard decryption authenticates both the document and its report name', async () => {
  const raw = crypto.getRandomValues(new Uint8Array(32))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt'])
  const html = '<!doctype html><h1>Isolated report fixture</h1>'
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv,
    additionalData: new TextEncoder().encode('cashouts') }, key, gzipSync(html))
  const bundle = { iv: base64(iv), data: base64(data) }
  assert.equal(await decryptDashboard(bundle, base64(raw), 'cashouts'), html)
  await assert.rejects(decryptDashboard(bundle, base64(raw), 'zendesk'))
  const corrupted = new Uint8Array(data.slice(0)); corrupted[0] ^= 1
  await assert.rejects(decryptDashboard({ ...bundle, data: base64(corrupted) }, base64(raw), 'cashouts'))
})

test('source dashboard endpoint preserves report permission and fails closed', async () => {
  const originalFetch = globalThis.fetch
  let permitted = false
  globalThis.fetch = async url => {
    if (String(url).endsWith('/auth/v1/user')) return Response.json({id:'viewer',email:'viewer@example.test'})
    if (String(url).endsWith('/rpc/workforce_get_current_access')) return Response.json({
      user_id:'viewer',is_active:true,base_role:'agent',permissions:{view_workforce_reports:permitted},
    })
    throw new Error('Unexpected network request')
  }
  const env = {SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'}
  const call = (query, token, method = 'GET') => onRequest({env,request:new Request('https://fixture.invalid/api/support-dashboard?report='+query,{
    method,headers:token?{Authorization:'Bearer fixture'}:{},
  })})
  try {
    assert.equal((await call('cashouts',false)).status,401)
    assert.equal((await call('cashouts',true)).status,403)
    permitted=true
    assert.equal((await call('unknown',true)).status,404)
    const missing=await call('cashouts',true)
    assert.equal(missing.status,503)
    assert.equal(missing.headers.get('Cache-Control'),'private, no-store')
    assert.equal(missing.headers.get('Vary'),'Authorization')
    assert.equal((await call('cashouts&layout=component',true)).status,503)
    assert.equal((await call('cashouts',true,'POST')).status,405)
    env.SUPPORT_DASHBOARD_KEY=base64(new Uint8Array(32))
    assert.equal((await call('cashouts',true)).status,500)
    assert.equal((await call('cashouts&layout=component',true)).status,500)
  } finally { globalThis.fetch=originalFetch }
})

test('native dashboard scopes styles and controls without embedding another page', async () => {
  const viewer=await readFile(new URL('../scripts/support-dashboard-content.js',import.meta.url),'utf8')
  assert.match(viewer,/attachShadow\(\{ mode: 'open' \}\)/)
  assert.doesNotMatch(viewer,/createElement\('iframe'\)|srcdoc|new Function|\beval\(/)
  assert.match(viewer,/background:#000/)
  assert.match(viewer,/application\.mountDashboard\(scopedDocument/)
  assert.match(viewer,/lifecycle\.abort\(\)/)
  assert.match(viewer,/cache: 'no-store'/)
  const bundles=await readFile(new URL('../functions/_shared/support-dashboard-bundles.js',import.meta.url),'utf8')
  assert.doesNotMatch(bundles,/<html|const D\s*=|frame\.claudeusercontent/)
})
