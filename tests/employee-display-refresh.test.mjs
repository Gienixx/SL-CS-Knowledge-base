import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import test from 'node:test'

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
