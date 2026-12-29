import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import test from 'node:test'

test('all employee cards use reviewed slots and the status request loads independently', async () => {
  const [chart, migration, visibility, index] = await Promise.all([
    'org-chart.html',
    'supabase/migrations/20261229193000_filter_employee_displays.sql',
    'scripts/org-employee-visibility.js',
    'scripts/index.js'
  ].map(path => readFile(new URL('../' + path, import.meta.url), 'utf8')))
  const cards = [...chart.matchAll(/data-org-card="([a-z0-9-]+)"/g)].map(match => match[1])
  const mapped = [...migration.matchAll(/\('([a-z0-9-]+)', '[a-f0-9-]{36}'::uuid\)/g)].map(match => match[1])
  assert.equal(cards.length, 9)
  assert.deepEqual(cards.sort(), mapped.sort())
  assert.equal(new Set(cards).size, cards.length)
  assert.match(chart, /type="module" src="\.\/scripts\/org-employee-visibility\.js/)
  assert.doesNotMatch(index, /org-employee-visibility/)
  assert.match(visibility, /rpc\('workforce_visible_org_cards'\)/)
  assert.doesNotMatch(visibility, /profileDetails|p_labels/)
})

test('employee displays revalidate on returning and coalesce refresh events', async () => {
  const source = await readFile(new URL('../scripts/employee-display-refresh.js', import.meta.url), 'utf8')
  const page = new EventTarget()
  const document = new EventTarget()
  const setup = runInNewContext(source.replace('export function', 'function') + '\nrefreshEmployeeDisplay', {
    document, window: page, Promise
  })
  let requests = 0
  let complete
  const refresh = setup(() => {
    requests++
    return new Promise(resolve => { complete = resolve })
  })
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(requests, 0)
  document.hidden = false
  const initial = refresh()
  page.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  document.dispatchEvent(new Event('visibilitychange'))
  await Promise.resolve()
  assert.equal(requests, 1)
  complete()
  await initial
  page.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  const restored = refresh()
  await Promise.resolve()
  assert.equal(requests, 2)
  complete()
  await restored
})
