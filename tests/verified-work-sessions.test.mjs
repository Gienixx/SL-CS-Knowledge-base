import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  clockInParameters, continuationOrigin, dailyWorkedMinutes, loadWorkIntents, workIntentLabel
} from '../shared/attendance-work-intent.mjs'
import {
  createPayrollV2PayslipRow, savedCreditedTime
} from '../shared/payroll-v2-payslip-formatting.mjs'

const today = '2026-12-20'
const yesterday = '2026-12-19'
const dateKey = date => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(date)
const now = new Date('2026-12-20T06:00:00Z')
const completed = {
  id: 'first', schedule_id: 'shift', work_date: yesterday, attendance_status: 'present',
  clock_in: '2026-12-20T02:00:00Z', clock_out: '2026-12-20T05:15:00Z'
}
const origin = rows => continuationOrigin(rows, today, yesterday, dateKey, now)

test('chooser sends the original date and reference, never a leave schedule as a timed shift', () => {
  assert.deepEqual(clockInParameters(null, true, { workDate: today, contextId: 'marker' }), {
    p_schedule_id: null, p_intent: 'work_on_vl', p_work_date: today, p_context_id: 'marker'
  })
  const source = origin([completed])
  assert.deepEqual(clockInParameters(null, false, { workDate: source.work_date, contextId: source.id }), {
    p_schedule_id: null, p_intent: 'additional', p_work_date: yesterday, p_context_id: 'first'
  })
  const shift = { id: 'remaining', shift_date: today }
  assert.equal(clockInParameters(shift, false).p_intent, 'scheduled')
  assert.equal(clockInParameters({ ...shift, is_rest_day: true }, false).p_intent, 'rest_day')
})

test('midnight needs a continuing overnight schedule or actual overnight punch', () => {
  const early = { ...completed, clock_out: '2026-12-20T04:15:00Z' }
  assert.equal(origin([early]), null)
  const overnight = { ...early, work_schedules: { shift_start: early.clock_in, shift_end: '2026-12-20T11:00:00Z' } }
  assert.equal(origin([overnight]), overnight)
  const next = { ...completed, id: 'second', schedule_id: null, clock_out: '2026-12-20T05:45:00Z' }
  assert.equal(origin([next, completed]), null)
  for (const work_intent of ['additional', 'work_on_vl']) {
    assert.equal(origin([{ ...next, work_intent }, completed]).id, 'second')
  }
})

test('a completed additional session does not disable another additional clock-in', async () => {
  const src = await readFile(new URL('../scripts/attendance.js', import.meta.url), 'utf8')
  const getSelection = new Function('elements', 'recentAttendance', 'ADDITIONAL_WORK_SESSION', 'WORK_ON_VL',
    src.match(/function attendanceForSelectedSchedule\(\) \{[\s\S]*?\n\}/)[0] + '; return attendanceForSelectedSchedule()')
  const rows = [completed, { ...completed, schedule_id: null, work_intent: 'additional' }]
  assert.equal(getSelection({ scheduleSelect: { value: 'extra' } }, rows, 'extra', 'vl'), null)
  assert.equal(getSelection({ scheduleSelect: { value: 'shift' } }, rows, 'extra', 'vl'), completed)
})

test('both attendance displays use persisted intent and restrict lookups to visible row IDs', async () => {
  const list = [
    { attendance_id: 'a' }, { attendance_id: 'b' }, { id: 'c', schedule_id: 'rest' }, { id: 'd' }
  ]
  const mock = { from: table => ({ select: columns => ({ in: (field, ids) => {
    assert.deepEqual([table, columns, field, ids], ['attendance', 'id,work_intent', 'id', ['a', 'b', 'c', 'd']])
    return { data: ['additional', 'work_on_vl', 'rest_day'].map((work_intent, i) => ({ id: ids[i], work_intent })) }
  } }) }) }
  assert.deepEqual((await loadWorkIntents(mock, list)).map(workIntentLabel),
    ['Additional Work Session', 'Work on VL', 'Rest Day Work', 'Unscheduled'])
  assert.equal(workIntentLabel({ work_intent: 'additional', schedule_id: 'corrected' }), '')
})

test('label lookup failure preserves available attendance rows', async () => {
  const row = { attendance_id: 'a', review_status: 'approved' }
  const client = { from: () => ({ select: () => ({ in: () => ({ error: new Error('fixture') }) }) }) }
  const [display] = await loadWorkIntents(client, [row])
  assert.equal(display.review_status, 'approved')
  assert.equal(workIntentLabel(display), 'Work intent unavailable')
})

test('daily worked totals combine all sessions, excluding other dates, gaps and voided records', () => {
  const first = { ...completed, total_worked_minutes: 480 }
  const extra = { ...first, total_worked_minutes: 60, schedule_id: null }
  assert.equal(dailyWorkedMinutes([first, extra, { ...extra, work_date: today }, { ...extra, voided_at: now }],
    yesterday, row => row.total_worked_minutes), 540)
})

test('admin and employee payslip rows use saved paid items for worked and combined totals', () => {
  const work = { item_type: 'attendance', minutes: 600, work_date: today, amount: 32 }
  const vl = { item_type: 'paid_leave', minutes: 480, work_date: today, amount: 25.6 }
  const snapshot = { work_date: today, regular_minutes: 0, additional_minutes: 600, payable_minutes: 600, classification: 'Work on VL' }
  const row = createPayrollV2PayslipRow(work, snapshot, 'USD')
  assert.equal(row.description, 'Work on VL')
  assert.deepEqual([row.regular, row.additional, row.total, row.amount], ['0h', '10h', '10h', '$32.00'])
  const paid = createPayrollV2PayslipRow(vl, snapshot, 'USD')
  assert.deepEqual([paid.date, paid.total, paid.amount], ['12/20/2026', '8h', '$25.60'])
  assert.deepEqual(savedCreditedTime([work, vl], [snapshot]), { worked: 600, additional: 600, leave: 480, credited: 1080 })
  const old = [{ item_type: 'manual_earning', amount: 32 }, vl]
  assert.deepEqual(savedCreditedTime(old, [snapshot]), { worked: 0, additional: 0, leave: 480, credited: 480 })
})
