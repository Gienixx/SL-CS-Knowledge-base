import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { entitlementAvailability, entitlementIdentity, leaveEntitlements, usesNamedLeaveEntitlements } from '../shared/leave-entitlements.mjs'

test('the ten named choices use the selected work year and share the same Q4 across years', () => {
  assert.equal(leaveEntitlements.length, 10)
  assert.equal(new Set(leaveEntitlements.map(option => option.value)).size, 10)
  assert.deepEqual(entitlementIdentity('incentive_q4', '2027-12-30'), entitlementIdentity('incentive_q4_previous', '2028-01-01'))
  assert.deepEqual(entitlementIdentity('incentive_q4_previous', '2027-12-31'), { code: 'incentive_q4', year: 2026 })
  assert.deepEqual(entitlementIdentity('holiday_new_years_eve', '2028-12-31'), { code: 'holiday_new_years_eve', year: 2028 })
  assert.equal(entitlementIdentity('birthday_vl', '2027-01-01'), null)
  assert.equal(entitlementIdentity('leave_without_pay', '2027-01-01'), null)
})

test('the requested work date switches from generic to named Incentive VL at the cutover', () => {
  assert.equal(usesNamedLeaveEntitlements(''), false)
  assert.equal(usesNamedLeaveEntitlements('2026-12-31'), false)
  assert.equal(usesNamedLeaveEntitlements('2027-01-01'), true)
  for (const { value } of leaveEntitlements) {
    assert.equal(entitlementIdentity(value, '2026-12-31'), null)
    assert.equal(entitlementAvailability(value, '2027-01-02', 'employee', [
      { user_id: 'employee', leave_type: 'incentive_vl', status: 'approved' }
    ]).disabled, false)
  }
})

test('only a matching employee, entitlement and year can reserve or consume a choice', () => {
  const row = { user_id: 'employee', entitlement_code: 'incentive_q4', entitlement_year: 2026, leave_duration: 'half_day' }
  const option = (status, user = 'employee', start = '2027-01-01') =>
    entitlementAvailability('incentive_q4_previous', start, user, [{ ...row, status }])
  assert.deepEqual(option('approved'), { label: 'Used', disabled: true })
  assert.deepEqual(option('pending'), { label: 'Pending', disabled: true })
  for (const state of [option('approved', 'other'), option('approved', 'employee', '2028-01-01'), option('rejected'), option('cancelled')]) {
    assert.equal(state.disabled, false)
  }
  assert.equal(option('approved', 'employee', ''), null)
})

test('all UI options have SQL catalog keys and the active period unique constraint covers pending and approved', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261229230000_schedule_leave_entitlements.sql', import.meta.url), 'utf8')
  for (const { value } of leaveEntitlements) assert.ok(migration.includes("('" + value + "',"))
  assert.match(migration, /create unique index leave_requests_active_entitlement_key\s+on public\.leave_requests \(user_id, entitlement_code, entitlement_year\)\s+where entitlement_code is not null and status in \('pending', 'approved'\)/)
})
