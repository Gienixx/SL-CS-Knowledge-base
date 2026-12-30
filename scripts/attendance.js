import { supabase } from './supabaseClient.js?v=11'
import {
  hasWorkforcePermission,
  loadCurrentWorkforceAccess,
  redactAttendanceCorrectionForViewer
} from './workforce-permissions.js?v=2'
import { clockInParameters, continuationOrigin, dailyWorkedMinutes, loadWorkIntents, workIntentLabel } from '../shared/attendance-work-intent.mjs'
import { confirmClockOutIfNeeded } from '../shared/attendance-clock-out-confirmation.js'
import { formatScheduleOptionLabel } from '../shared/schedule-labels.js?v=2'
import { isChangedSchedule } from '../shared/workforce-schedule-status.js?v=1'
import {
  effectiveAttendanceClocks,
  formatAttendanceTimestamp,
  hasBilledOverride
} from '../shared/attendance-billed-timestamps.js?v=1'
import { calculateAttendanceSnapshotMetrics } from '../shared/attendance-snapshot-metrics.js?v=1'
import { upsertAttendanceRowById } from '../shared/team-attendance-targeted-refresh.js?v=1'

const RELEASED_SCHEDULE_STATUSES = Object.freeze(['published', 'changed'])
const SCHEDULE_PLACEHOLDER = '__SCHEDULE_PLACEHOLDER__'
const ADDITIONAL_WORK_SESSION = '__ADDITIONAL_WORK_SESSION__'
const WORK_ON_VL = '__WORK_ON_VL__'
const PAID_VL_TYPES = Object.freeze(['incentive_vl', 'birthday_vl'])
const REQUEST_TIMEOUT_MS = 15000
const HISTORY_PAGE_SIZE = 5
const OPEN_SESSION_LIMIT_MINUTES = 20 * 60
const ATTENDANCE_STATUS_LABELS = Object.freeze({
  present: 'Present',
  absent: 'Absent',
  on_leave: 'On leave',
  leave: 'Leave',
  excused: 'Excused'
})
const CORRECTION_REASON_LABELS = Object.freeze({
  forgot_clock_in: 'Forgot to clock in',
  forgot_to_clock_in: 'Forgot to clock in',
  forgot_clock_out: 'Forgot to clock out',
  forgot_to_clock_out: 'Forgot to clock out',
  system_issue: 'System issue',
  connection_issue: 'Connection issue',
  incorrect_schedule: 'Incorrect schedule',
  approved_overtime: 'Approved overtime',
  manager_confirmed: 'Manager confirmed',
  other: 'Other'
})

const elements = {
  liveClock: document.getElementById('attendanceLiveClock'),
  liveClockValue: document.getElementById('attendanceLiveClockValue'),
  liveClockPeriod: document.getElementById('attendanceLiveClockPeriod'),
  liveClockDate: document.getElementById('attendanceLiveClockDate'),
  timeZone: document.getElementById('attendanceTimeZone'),
  todayTitle: document.getElementById('attendanceTodayTitle'),
  todayBadge: document.getElementById('attendanceTodayBadge'),
  todayDate: document.getElementById('attendanceTodayDate'),
  todayShift: document.getElementById('attendanceTodayShift'),
  todayClockIn: document.getElementById('attendanceTodayClockIn'),
  todayClockOut: document.getElementById('attendanceTodayClockOut'),
  todayWorked: document.getElementById('attendanceTodayWorked'),
  todayStatus: document.getElementById('attendanceTodayStatus'),
  scheduleChooser: document.getElementById('attendanceScheduleChooser'),
  scheduleSelect: document.getElementById('attendanceScheduleSelect'),
  adminAssistHistoricalClockIn: document.getElementById('attendanceAdminAssistHistoricalClockIn'),
  adminAssistClockInDate: document.getElementById('attendanceAdminAssistClockInDate'),
  adminAssistClockInTime: document.getElementById('attendanceAdminAssistClockInTime'),
  adminAssistClockInHelp: document.getElementById('attendanceAdminAssistClockInHelp'),
  scheduleHelp: document.getElementById('attendanceScheduleHelp'),
  scheduleNotice: document.getElementById('attendanceScheduleNotice'),
  clockInButton: document.getElementById('attendanceClockInButton'),
  clockOutButton: document.getElementById('attendanceClockOutButton'),
  refreshButton: document.getElementById('attendanceRefreshButton'),
  actionMessage: document.getElementById('attendanceActionMessage'),
  adminAssist: document.getElementById('attendanceAdminAssist'),
  adminAssistTitle: document.getElementById('attendanceAdminAssistTitle'),
  adminAssistTeam: document.getElementById('attendanceAdminAssistTeam'),
  adminAssistEnter: document.getElementById('attendanceAdminAssistEnter'),
  adminAssistExit: document.getElementById('attendanceAdminAssistExit'),
  adminAssistPrevious: document.getElementById('attendanceAdminAssistPrevious'),
  adminAssistNext: document.getElementById('attendanceAdminAssistNext'),
  committedHours: document.getElementById('attendanceCommittedHours'),
  committedHoursBody: document.getElementById('attendanceCommittedHoursBody'),
  historyMonth: document.getElementById('attendanceHistoryMonth'),
  historyPeriod: document.getElementById('attendanceHistoryPeriod'),
  historyStatus: document.getElementById('attendanceHistoryStatus'),
  historyBody: document.getElementById('attendanceHistoryBody'),
  historyMessage: document.getElementById('attendanceHistoryMessage'),
  historyPrevious: document.getElementById('attendanceHistoryPrevious'),
  historyNext: document.getElementById('attendanceHistoryNext'),
  historyPageStatus: document.getElementById('attendanceHistoryPageStatus')
}

let access = null
let profileIds = []
let visibleSchedules = []
let todaySchedules = []
let recentAttendance = []
let historyRows = []
let committedHoursSummary = null
let committedHoursDateRange = null
let historyPage = 1
let activeHistoryRange = null
let busy = false
let attendanceWriteVersion = 0
let clockTimer = null
let scheduleRefreshTimer = null
let scheduleChangeChannels = []
let activeLocalDate = ''
let localDateRefreshPending = false
let adminAssistAllowed = false
let adminAssistMode = false
let adminAssistEmployees = []
let adminAssistIndex = -1
let adminAssistTarget = null
let adminAssistSnapshot = null
let adminAssistOriginalAccess = null
let adminAssistOriginalProfileIds = []
let adminAssistHistoricalClockInScheduleId = ''
let overDurationFlaggedRecordId = ''
let overDurationFlagRetryAt = 0
let clockOutConfirmationOpen = false
const pageSessionId = crypto.randomUUID()

function errorMessage(error) {
  if (/abort|timeout/i.test(`${error?.name || ''} ${error?.message || ''}`)) {
    return 'The attendance request timed out. Check your connection and try again.'
  }
  return error?.message || 'An unexpected error occurred.'
}

function requestSignal() {
  return AbortSignal.timeout(REQUEST_TIMEOUT_MS)
}

function setActionMessage(text, type = '') {
  elements.actionMessage.textContent = text
  elements.actionMessage.className = type ? `wf-message ${type}` : 'wf-message'
}

function setHistoryMessage(text, type = '') {
  elements.historyMessage.textContent = text
  elements.historyMessage.className = type ? `wf-message ${type}` : 'wf-message'
}

function showClockOutConfirmation(elapsedText) {
  return new Promise(resolve => {
    const overlay = document.createElement('div')
    overlay.className = 'attendance-clock-out-confirmation'
    overlay.setAttribute('role', 'presentation')

    const dialog = document.createElement('div')
    dialog.className = 'attendance-clock-out-confirmation-dialog'
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    dialog.setAttribute('aria-labelledby', 'attendanceClockOutConfirmationTitle')

    const title = document.createElement('h2')
    title.id = 'attendanceClockOutConfirmationTitle'
    title.textContent = 'Clock out already?'

    const message = document.createElement('p')
    message.textContent = `You've been clocked in for ${elapsedText}. Are you sure you want to clock out?`

    const actions = document.createElement('div')
    actions.className = 'attendance-clock-out-confirmation-actions'

    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.className = 'wf-row-btn'
    cancel.textContent = 'Cancel'

    const confirm = document.createElement('button')
    confirm.type = 'button'
    confirm.className = 'wf-btn attendance-action-primary'
    confirm.textContent = 'Clock Out Anyway'

    let settled = false
    const onKeyDown = event => {
      if (event.key === 'Escape') finish(false)
    }
    const finish = value => {
      if (settled) return
      settled = true
      document.removeEventListener('keydown', onKeyDown)
      overlay.remove()
      resolve(value)
    }

    cancel.addEventListener('click', () => finish(false))
    confirm.addEventListener('click', () => finish(true))
    overlay.addEventListener('click', event => {
      if (event.target === overlay) finish(false)
    })
    document.addEventListener('keydown', onKeyDown)

    actions.append(cancel, confirm)
    dialog.append(title, message, actions)
    overlay.append(dialog)
    document.body.append(overlay)
    confirm.focus()
  })
}

function parseDateKey(value) {
  const [year, month, day] = String(value).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function offsetDateKey(value, days) {
  const date = parseDateKey(value)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function localDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: access?.timezone || 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function relativeScheduleDateLabel(workDate, now = new Date()) {
  if (!workDate) return ''
  const today = localDateKey(now)
  if (workDate === today) return 'Today'
  if (workDate === offsetDateKey(today, -1)) return 'Yesterday'
  if (workDate === offsetDateKey(today, 1)) return 'Tomorrow'
  return ''
}

function formatScheduleDateLabel(workDate, now = new Date()) {
  return [relativeScheduleDateLabel(workDate, now), formatDate(workDate, false)]
    .filter(Boolean)
    .join(' · ')
}

function monthRange(value) {
  const match = /^\d{4}-\d{2}$/.test(value) ? value : localDateKey().slice(0, 7)
  const start = `${match}-01`
  const endDate = parseDateKey(start)
  endDate.setUTCMonth(endDate.getUTCMonth() + 1, 0)
  return { start, end: endDate.toISOString().slice(0, 10) }
}

function defaultHistoryPeriod(dateKey = localDateKey()) {
  return Number(String(dateKey).slice(-2)) <= 15 ? 'first' : 'second'
}

function historyRange(value, period = defaultHistoryPeriod()) {
  const month = monthRange(value)
  return period === 'second'
    ? { start: `${month.start.slice(0, 8)}16`, end: month.end }
    : { start: month.start, end: `${month.start.slice(0, 8)}15` }
}

function formatDate(value, includeWeekday = true) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    ...(includeWeekday ? { weekday: 'short' } : {}),
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(parseDateKey(value))
}

function formatTime(value, timezone = access?.timezone || 'America/New_York') {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit'
  }).format(new Date(value))
}

function formatCorrectionReason(value) {
  const rawReason = String(value || '').trim().replace(/^reason\s*:\s*/i, '')
  if (!rawReason) return '—'

  const reasonCode = rawReason.split(/\s*(?::|·|\|)\s*/, 1)[0]
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  if (CORRECTION_REASON_LABELS[reasonCode]) return CORRECTION_REASON_LABELS[reasonCode]

  const readableReason = reasonCode.replace(/_+/g, ' ').trim()
  return readableReason
    ? `${readableReason.charAt(0).toUpperCase()}${readableReason.slice(1)}`
    : '—'
}

function isSpecialDay(schedule) {
  return Boolean(schedule?.is_rest_day || schedule?.is_holiday)
}

function isOpenSchedule(schedule) {
  return Boolean(
    schedule &&
    !isSpecialDay(schedule) &&
    !schedule.shift_start &&
    !schedule.shift_end
  )
}

function specialDayType(schedule) {
  if (schedule?.is_rest_day) return 'rest_day'
  if (schedule?.is_holiday) return 'holiday'
  return null
}

function specialDayLabel(schedule) {
  if (schedule?.is_rest_day) {
    return schedule.is_holiday && schedule.holiday_name
      ? `Rest day · ${schedule.holiday_name}`
      : 'Rest day'
  }

  if (schedule?.is_holiday) {
    return schedule.holiday_name ? `Holiday · ${schedule.holiday_name}` : 'Holiday'
  }

  return ''
}

function formatShift(schedule) {
  if (!schedule) return 'No assigned shift'
  if (schedule.is_leave && schedule.leave_entitlement_label) return schedule.leave_entitlement_label

  if (schedule.is_rest_day && (!schedule.shift_start || !schedule.shift_end)) {
    return specialDayLabel(schedule)
  }

  if (!schedule.shift_start || !schedule.shift_end) {
    return schedule.is_holiday ? specialDayLabel(schedule) : 'Open schedule'
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: schedule.timezone || access?.timezone || 'America/New_York',
    hour: 'numeric',
    minute: '2-digit'
  })
  const shiftTime = `${formatter.format(new Date(schedule.shift_start))} – ${formatter.format(new Date(schedule.shift_end))}`
  const specialLabel = specialDayLabel(schedule)
  return specialLabel ? `${shiftTime} · ${specialLabel}` : shiftTime
}

function scheduleById(scheduleId) {
  return visibleSchedules.find(schedule => schedule.id === scheduleId) || null
}

function selectedSchedule() {
  return scheduleById(elements.scheduleSelect.value)
}

function isAdditionalWorkSessionSelected() {
  return elements.scheduleSelect.value === ADDITIONAL_WORK_SESSION
}

function isWorkOnVLSelected() {
  return elements.scheduleSelect.value === WORK_ON_VL
}

function isPaidVLSchedule(schedule) {
  return Boolean(schedule?.is_leave && PAID_VL_TYPES.includes(schedule.leave_type))
}

function paidLeaveWorkOptionEligible(now = new Date()) {
  if (adminAssistMode || openAttendanceRecord()) return false

  const workDate = localDateKey(now)
  const dateSchedules = todaySchedules.filter(schedule => schedule.shift_date === workDate)
  if (!dateSchedules.some(isPaidVLSchedule)) return false
  if (dateSchedules.some(schedule => schedule.is_absent)) return false
  if (dateSchedules.some(schedule => !schedule.is_leave && !schedule.is_absent)) return false
  if (hasCompletedAttendanceForDate(workDate)) return false
  return true
}

function leaveScheduleOptionLabel(schedule, now = new Date()) {
  const leaveLabel = schedule.leave_entitlement_label || (schedule.leave_type === 'incentive_vl'
    ? 'Incentive VL'
    : schedule.leave_type === 'birthday_vl'
      ? 'Birthday VL'
      : 'Unpaid leave')
  return `${formatScheduleDateLabel(schedule.shift_date, now)} · Sequence ${schedule.shift_sequence || 1} · ${leaveLabel} · Leave`
}

function scheduleForAttendance(record) {
  if (!record?.schedule_id) return null
  return record.work_schedules || scheduleById(record.schedule_id)
}

function hasCompletedAttendanceForDate(workDate) {
  return recentAttendance.some(record =>
    record.work_date === workDate &&
    Boolean(record.clock_in) &&
    Boolean(record.clock_out)
  )
}

function scheduleAvailability(schedule, now = new Date()) {
  if (!schedule) return { state: 'unavailable', startsAt: null, endsAt: null }

  if (isSpecialDay(schedule)) {
    const today = localDateKey(now)
    const yesterday = offsetDateKey(today, -1)
    const tomorrow = offsetDateKey(today, 1)
    const endsAt = schedule.shift_end ? new Date(schedule.shift_end) : null

    if (schedule.shift_date === today) {
      return { state: 'special', startsAt: null, endsAt }
    }

    if (
      schedule.shift_date === tomorrow &&
      hasCompletedAttendanceForDate(today)
    ) {
      return {
        state: 'next-day-special',
        startsAt: schedule.shift_start ? new Date(schedule.shift_start) : null,
        endsAt
      }
    }

    if (
      schedule.shift_date === yesterday &&
      endsAt &&
      now.getTime() < endsAt.getTime()
    ) {
      return { state: 'active', startsAt: schedule.shift_start ? new Date(schedule.shift_start) : null, endsAt }
    }

    return { state: schedule.shift_date < today ? 'ended' : 'future', startsAt: null, endsAt }
  }

  if (isOpenSchedule(schedule)) {
    const today = localDateKey(now)
    if (schedule.shift_date === today) {
      return { state: 'open', startsAt: null, endsAt: null }
    }
    if (isOpenSchedulePreMidnightEligible(schedule, now)) {
      return { state: 'next-day-open', startsAt: null, endsAt: null }
    }
    return {
      state: schedule.shift_date < today ? 'ended' : 'future',
      startsAt: null,
      endsAt: null
    }
  }

  if (!schedule.shift_start || !schedule.shift_end) {
    return { state: 'unavailable', startsAt: null, endsAt: null }
  }

  const startsAt = new Date(schedule.shift_start)
  const endsAt = new Date(schedule.shift_end)
  const nowMs = now.getTime()

  const tomorrow = offsetDateKey(localDateKey(now), 1)
  const isEarlyTomorrow = schedule.shift_date === tomorrow && startsAt.getHours() < 12

  if (isEarlyTomorrow && nowMs < startsAt.getTime()) {
    return { state: 'next-day-overnight', startsAt, endsAt }
  }

  if (nowMs >= endsAt.getTime()) return { state: 'ended', startsAt, endsAt }
  if (nowMs < startsAt.getTime()) return { state: 'early', startsAt, endsAt }
  return { state: 'active', startsAt, endsAt }
}

function isOpenSchedulePreMidnightEligible(schedule, now = new Date()) {
  if (!isOpenSchedule(schedule)) return false
  if (schedule.shift_date !== offsetDateKey(localDateKey(now), 1)) return false

  const timezone = access?.timezone || 'America/New_York'
  const localParts = timeZoneDateParts(now, timezone)
  return Number(localParts.hour) >= 22
}

function isUntimedRestDayWithinClockInWindow(schedule, now = new Date()) {
  if (!schedule?.is_rest_day || schedule.shift_start || schedule.shift_end) return false

  const today = localDateKey(now)
  return [today, offsetDateKey(today, 1)].includes(schedule.shift_date)
}

function minutesBetween(start, end = new Date()) {
  if (!start) return 0
  const startTime = new Date(start).getTime()
  const endTime = end instanceof Date ? end.getTime() : new Date(end).getTime()
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) return 0
  return Math.floor((endTime - startTime) / 60000)
}

function formatMinutes(totalMinutes) {
  const safeMinutes = Math.max(0, Number(totalMinutes) || 0)
  const hours = Math.floor(safeMinutes / 60)
  const minutes = safeMinutes % 60
  if (!hours) return `${minutes}m`
  return `${hours}h ${minutes}m`
}

function canUseAdminAssist() {
  return access?.is_admin === true &&
    hasWorkforcePermission(access, 'view_team_attendance') &&
    hasWorkforcePermission(access, 'correct_attendance')
}

function renderAdminAssistControls() {
  const active = adminAssistMode && adminAssistTarget
  elements.adminAssistEnter.hidden = !adminAssistAllowed || active
  elements.adminAssist.hidden = !active
  elements.adminAssistPrevious.hidden = !active
  elements.adminAssistNext.hidden = !active
  if (!active) return

  elements.adminAssistTitle.textContent = `Admin Assist · Viewing ${adminAssistTarget.full_name}`
  elements.adminAssistTeam.textContent = adminAssistTarget.team_name || 'Workforce employee'
  elements.adminAssistPrevious.disabled = adminAssistIndex <= 0
  elements.adminAssistNext.disabled = adminAssistIndex >= adminAssistEmployees.length - 1
}

async function loadAdminAssistEmployees() {
  const { data, error } = await supabase.rpc('workforce_admin_assist_list_employees')
  if (error) throw error
  adminAssistEmployees = data || []
}

function assistSnapshotRange() {
  const today = localDateKey()
  const history = historyRange(elements.historyMonth.value, elements.historyPeriod.value)
  return {
    start: history.start < offsetDateKey(today, -1) ? history.start : offsetDateKey(today, -1),
    end: history.end > offsetDateKey(today, 1) ? history.end : offsetDateKey(today, 1)
  }
}

async function loadAdminAssistSnapshot() {
  const writeVersion = attendanceWriteVersion
  const range = assistSnapshotRange()
  const { data, error } = await supabase.rpc('workforce_admin_assist_snapshot', {
    p_target_user_id: adminAssistTarget.user_id,
    p_start_date: range.start,
    p_end_date: range.end
  })
  if (error) throw error
  if (writeVersion !== attendanceWriteVersion) return

  const [attendance, history] = await Promise.all([
    loadWorkIntents(supabase, data?.attendance || []),
    loadWorkIntents(supabase, data?.history || [])
  ])
  if (writeVersion !== attendanceWriteVersion) return
  adminAssistSnapshot = { ...data, attendance, history }
  if (adminAssistTarget?.timezone) {
    elements.timeZone.textContent = adminAssistTarget.timezone
  }
  todaySchedules = adminAssistSnapshot.schedules || []
  visibleSchedules = todaySchedules.filter(schedule => !schedule.is_leave && !schedule.is_absent)
  recentAttendance = adminAssistSnapshot.attendance || []
  historyRows = (adminAssistSnapshot.history || []).map(record => ({
    ...record,
    work_schedules: record.schedule_id || record.schedule_start
      ? {
          id: record.schedule_id,
          shift_start: record.schedule_start,
          shift_end: record.schedule_end,
          timezone: record.schedule_timezone,
          status: record.schedule_status,
          is_rest_day: record.schedule_is_rest_day,
          is_holiday: record.schedule_is_holiday,
          holiday_name: record.holiday_name
        }
      : null
  }))
  renderToday()
  activeHistoryRange = historyRange(elements.historyMonth.value, elements.historyPeriod.value)
  historyPage = 1
  renderHistory()
}

function localAttendanceRow(saved, previous = null) {
  const schedule = todaySchedules.find(candidate => candidate.id === saved.schedule_id) ||
    previous?.work_schedules || null
  const scheduleForRow = saved.schedule_id
    ? schedule || {
        id: saved.schedule_id,
        shift_start: previous?.schedule_start || null,
        shift_end: previous?.schedule_end || null,
        timezone: previous?.schedule_timezone || null,
        status: previous?.schedule_status || null,
        is_rest_day: false,
        is_holiday: false
      }
    : null
  const row = redactAttendanceCorrectionForViewer(access, {
    ...previous,
    ...saved,
    id: saved.id || saved.attendance_id || previous?.id || previous?.attendance_id,
    attendance_id: saved.id || saved.attendance_id || previous?.attendance_id || previous?.id,
    user_id: saved.user_id || (adminAssistMode ? adminAssistTarget?.user_id : access?.user_id),
    work_schedules: scheduleForRow,
    schedule_start: scheduleForRow?.shift_start || null,
    schedule_end: scheduleForRow?.shift_end || null,
    schedule_timezone: scheduleForRow?.timezone || null
  })
  return row
}

function dateInRange(workDate, range) {
  return Boolean(workDate && range?.start && range?.end && workDate >= range.start && workDate <= range.end)
}

function sortLocalAttendanceRows(rows) {
  return rows.sort((left, right) =>
    right.work_date.localeCompare(left.work_date) ||
    (right.clock_in || right.created_at || '').localeCompare(left.clock_in || left.created_at || '') ||
    (right.created_at || '').localeCompare(left.created_at || '')
  )
}

async function applyAttendanceWriteResult(saved) {
  if (!saved) throw new Error('Attendance was saved, but the updated attendance row was not returned.')
  const attendanceId = saved.id || saved.attendance_id
  const previous = recentAttendance.find(record => record.id === attendanceId || record.attendance_id === attendanceId) ||
    historyRows.find(record => record.id === attendanceId || record.attendance_id === attendanceId) ||
    openAttendanceRecord()
  const row = localAttendanceRow(saved, previous)
  const todayRange = { start: offsetDateKey(localDateKey(), -1), end: offsetDateKey(localDateKey(), 1) }
  const recentAttendanceRange = adminAssistMode ? assistSnapshotRange() : todayRange
  const historyScope = adminAssistMode
    ? assistSnapshotRange()
    : activeHistoryRange || historyRange(elements.historyMonth.value, elements.historyPeriod.value)

  recentAttendance = upsertAttendanceRowById(recentAttendance, row, {
    allowInsert: dateInRange(row.work_date, recentAttendanceRange)
  })
  sortLocalAttendanceRows(recentAttendance)

  historyRows = upsertAttendanceRowById(historyRows, row, {
    allowInsert: dateInRange(row.work_date, historyScope)
  })
  sortLocalAttendanceRows(historyRows)

  renderToday()
  renderHistory()
  return row
}

async function enterAdminAssist() {
  if (!adminAssistAllowed) return
  await loadAdminAssistEmployees()
  if (!adminAssistEmployees.length) throw new Error('No active employees are available for Admin Assist.')

  adminAssistOriginalAccess = access
  adminAssistOriginalProfileIds = [...profileIds]
  adminAssistIndex = Math.max(0, adminAssistEmployees.findIndex(employee => employee.user_id !== access.user_id))
  adminAssistTarget = adminAssistEmployees[adminAssistIndex]
  adminAssistMode = true
  access = { ...access, timezone: adminAssistTarget.timezone || access.timezone }
  profileIds = [adminAssistTarget.user_id]
  renderAdminAssistControls()
  await loadAdminAssistSnapshot()
  await loadCommittedHours()
  setActionMessage('Admin Assist is ready.')
}

async function exitAdminAssist() {
  adminAssistMode = false
  adminAssistTarget = null
  adminAssistSnapshot = null
  adminAssistIndex = -1
  access = adminAssistOriginalAccess || access
  profileIds = adminAssistOriginalProfileIds.length ? adminAssistOriginalProfileIds : [access.user_id]
  renderAdminAssistControls()
  await refreshAll()
}

async function selectAdminAssistEmployee(index) {
  if (!adminAssistMode || !adminAssistEmployees[index]) return
  adminAssistIndex = index
  adminAssistTarget = adminAssistEmployees[index]
  access = { ...adminAssistOriginalAccess, timezone: adminAssistTarget.timezone || adminAssistOriginalAccess.timezone }
  profileIds = [adminAssistTarget.user_id]
  renderAdminAssistControls()
  await loadAdminAssistSnapshot()
  await loadCommittedHours()
}

function assistReason(action) {
  const reason = window.prompt(`Reason for Admin Assist ${action}:`, 'Agent unable to use Attendance page')
  return typeof reason === 'string' && reason.trim().length >= 5 ? reason.trim() : null
}

function formatLiveClockDate(date, timezone = 'America/New_York') {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date)
}

function committedHoursRows(summary) {
  const byId = new Map()
  const addTargets = targets => {
    if (!Array.isArray(targets)) return
    targets.forEach(target => {
      if (!target?.work_date) return
      const key = target.commitment_id || (String(target.work_date) + ':' + String(target.expected_minutes ?? target.target_minutes ?? 0))
      byId.set(key, target)
    })
  }
  addTargets(summary?.carryover_targets)
  ;(Array.isArray(summary?.targets) ? summary.targets : []).forEach(day => {
    addTargets(day?.targets)
  })
  return [...byId.values()].sort((a, b) => String(b.work_date).localeCompare(String(a.work_date)))
}

function formatCommittedDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: '2-digit',
    day: '2-digit',
    year: 'numeric'
  }).format(parseDateKey(value))
}

function formatCommittedHours(value) {
  const minutes = Math.max(0, Number(value) || 0)
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return remainder ? hours + 'h ' + remainder + 'm' : hours + 'h'
}

function renderCommittedHours() {
  const fragment = document.createDocumentFragment()
  const rows = committedHoursRows(committedHoursSummary || {})
  if (!rows.length) {
    const message = document.createElement('p')
    message.className = 'wf-message attendance-commitment-empty'
    message.textContent = 'No committed hours.'
    fragment.appendChild(message)
  } else {
    const table = document.createElement('table')
    table.className = 'attendance-commitment-table'
    const thead = document.createElement('thead')
    const headerRow = document.createElement('tr')
    for (const label of ['Date', 'Committed Hours', 'Rendered', 'Remaining']) {
      const header = document.createElement('th')
      header.scope = 'col'
      header.textContent = label
      headerRow.appendChild(header)
    }
    thead.appendChild(headerRow)
    const tbody = document.createElement('tbody')
    rows.forEach(target => {
      const row = document.createElement('tr')
      const renderedMinutes = target.covered_minutes ?? target.credited_minutes ?? 0
      for (const value of [
        formatCommittedDate(target.work_date),
        formatCommittedHours(target.expected_minutes ?? target.target_minutes),
        formatCommittedHours(renderedMinutes),
        formatCommittedHours(target.remaining_minutes)
      ]) {
        const cell = document.createElement('td')
        cell.textContent = value
        row.appendChild(cell)
      }
      tbody.appendChild(row)
    })
    table.append(thead, tbody)
    fragment.appendChild(table)
  }
  elements.committedHoursBody.replaceChildren(fragment)
  elements.committedHours.hidden = false
}

function defaultCommittedHoursDateRange(date = localDateKey()) {
  const [year, month, day] = date.split('-').map(Number)
  const firstHalf = day <= 15
  const monthKey = String(year) + '-' + String(month).padStart(2, '0')
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return firstHalf
    ? { from: monthKey + '-01', to: monthKey + '-15' }
    : { from: monthKey + '-16', to: monthKey + '-' + String(lastDay).padStart(2, '0') }
}

async function loadCommittedHours() {
  if (!committedHoursDateRange) committedHoursDateRange = defaultCommittedHoursDateRange()
  elements.committedHoursBody.textContent = 'Loading Committed Hours...'
  if (!adminAssistMode && access?.is_agent !== true) {
    committedHoursSummary = { status: 'No commitment required' }
    renderCommittedHours()
    return
  }
  try {
    const { data, error } = await supabase.rpc('workforce_get_attendance_committed_hours_summary', {
      p_employee_user_id: adminAssistMode ? adminAssistTarget?.user_id : access?.user_id,
      p_start_date: committedHoursDateRange.from,
      p_end_date: committedHoursDateRange.to
    })
    if (error) throw error
    committedHoursSummary = data || { status: 'No commitment required' }
    renderCommittedHours()
  } catch (error) {
    elements.committedHoursBody.textContent = 'Unable to load Committed Hours. Refresh to try again.'
    elements.committedHours.hidden = false
    console.warn('Unable to load the Committed Hours summary:', error)
  }
}
function workedMinutes(record, now = new Date()) {
  if (!record?.clock_in) return 0
  if (record.clock_out && Number.isFinite(Number(record.total_worked_minutes))) {
    return Math.max(0, Number(record.total_worked_minutes) || 0)
  }
  return minutesBetween(record.clock_in, record.clock_out || now)
}

function openAttendanceRecord() {
  return recentAttendance.find(record => record.clock_in && !record.clock_out) || null
}

function maybePersistOverDurationFlag(record, now = new Date()) {
  if (!record?.id || record.manager_review_reason || minutesBetween(record.clock_in, now) <= OPEN_SESSION_LIMIT_MINUTES) return
  if (overDurationFlaggedRecordId === record.id && Date.now() < overDurationFlagRetryAt) return

  overDurationFlaggedRecordId = record.id
  overDurationFlagRetryAt = Number.POSITIVE_INFINITY
  void supabase.rpc('workforce_flag_current_open_attendance_over_duration')
    .then(({ data, error }) => {
      if (error) throw error
      record.manager_review_reason = data?.manager_review_reason || 'open_session_over_20_hours'
    })
    .catch(error => {
      overDurationFlagRetryAt = Date.now() + 60_000
      console.error('Unable to persist the over-duration attendance flag:', error)
    })
}

function additionalOrigin(now = new Date()) {
  if (adminAssistMode) return null
  return continuationOrigin(recentAttendance, activeLocalDate, offsetDateKey(activeLocalDate, -1), localDateKey, now)
}

function additionalOption(now) {
  const origin = additionalOrigin(now)
  const option = new Option(`${formatScheduleDateLabel(origin.work_date, now)} · Additional work session · Needs review`, ADDITIONAL_WORK_SESSION)
  option.dataset.workDate = origin.work_date
  option.dataset.contextId = origin.id
  return option
}

function canClockAdditionalSession() {
  const origin = additionalOrigin()
  if (!origin || openAttendanceRecord()) return false
  const hasUnusedEligibleSchedule = visibleSchedules.some(schedule => {
    if (schedule.shift_date !== origin.work_date || schedule.is_leave || schedule.is_absent) return false
    const availability = scheduleAvailability(schedule)
    const unused = !recentAttendance.some(record => record.schedule_id === schedule.id && record.clock_in)
    return unused && ['open', 'next-day-special', 'next-day-overnight', 'special', 'early', 'active'].includes(availability.state)
  })

  return !hasUnusedEligibleSchedule
}

function attendanceForSelectedSchedule() {
  const scheduleId = elements.scheduleSelect.value
  if (scheduleId === ADDITIONAL_WORK_SESSION || scheduleId === WORK_ON_VL) return null
  if (!scheduleId) {
    return recentAttendance.find(record => !record.schedule_id && record.work_date === localDateKey()) || null
  }
  return recentAttendance.find(record => record.schedule_id === scheduleId) || null
}

function currentAttendanceRecord() {
  const openRecord = openAttendanceRecord()
  if (openRecord) return openRecord
  if (selectedSchedule()) return attendanceForSelectedSchedule()
  return recentAttendance
    .slice()
    .sort((a, b) => new Date(b.clock_in || b.created_at) - new Date(a.clock_in || a.created_at))[0] || null
}

function badgeClass(status) {
  if (status === 'present') return 'success'
  if (status === 'absent') return 'danger'
  if (status === 'on_leave' || status === 'excused') return 'warning'
  return 'muted'
}

function setBadge(element, text, modifier = 'muted') {
  element.textContent = text
  element.className = `wf-badge ${modifier}`
}

function hasAttendanceForSchedule(schedule) {
  return Boolean(schedule?.id) && recentAttendance.some(record => record.schedule_id === schedule.id)
}

function isYesterdaySchedule(schedule, now = new Date()) {
  return Boolean(schedule) && schedule.shift_date === offsetDateKey(localDateKey(now), -1)
}

function isPreviousDayScheduleEligible(schedule, now = new Date()) {
  if (!schedule || !RELEASED_SCHEDULE_STATUSES.includes(schedule.status)) return false
  if (!isYesterdaySchedule(schedule, now) || schedule.is_leave || schedule.is_absent) return false
  if (hasAttendanceForSchedule(schedule) || openAttendanceRecord()) return false

  return isSpecialDay(schedule) ||
    isOpenSchedule(schedule) ||
    Boolean(schedule.shift_start && schedule.shift_end)
}

function timeZoneDateParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date)
  return Object.fromEntries(parts.map(part => [part.type, part.value]))
}

function scheduleLocalDateKey(value, timezone) {
  if (!value) return null
  const parts = timeZoneDateParts(new Date(value), timezone)
  return `${parts.year}-${parts.month}-${parts.day}`
}

function adminAssistClockInDateRange(schedule) {
  const targetDate = schedule?.shift_date || ''
  let minimumDate = targetDate
  const timezone = schedule?.timezone || adminAssistTarget?.timezone || access?.timezone || 'America/New_York'
  const scheduleStartDate = scheduleLocalDateKey(schedule?.shift_start, timezone)
  const scheduleEndDate = scheduleLocalDateKey(schedule?.shift_end, timezone)

  if (
    scheduleStartDate === offsetDateKey(targetDate, -1) &&
    scheduleEndDate >= targetDate
  ) {
    minimumDate = scheduleStartDate
  }

  return { min: minimumDate, max: targetDate }
}

function isHistoricalAdminAssistClockInRequired(schedule, now = new Date()) {
  return adminAssistMode &&
    Boolean(schedule) &&
    scheduleAvailability(schedule, now).state === 'ended' &&
    !hasAttendanceForSchedule(schedule)
}

function localDateTimeToISOString(value, timezone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || '')
  if (!match) return null

  const [, year, month, day, hour, minute] = match
  const naiveMilliseconds = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute)
  )
  let candidateMilliseconds = naiveMilliseconds

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = timeZoneDateParts(new Date(candidateMilliseconds), timezone)
    const displayedMilliseconds = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute)
    )
    candidateMilliseconds -= displayedMilliseconds - naiveMilliseconds
  }

  const candidate = new Date(candidateMilliseconds)
  const roundTrip = timeZoneDateParts(candidate, timezone)
  if (
    roundTrip.year !== year ||
    roundTrip.month !== month ||
    roundTrip.day !== day ||
    roundTrip.hour !== hour ||
    roundTrip.minute !== minute
  ) return null

  return candidate.toISOString()
}

function renderAdminAssistHistoricalClockIn(schedule, now = new Date()) {
  const required = isHistoricalAdminAssistClockInRequired(schedule, now)
  elements.adminAssistHistoricalClockIn.hidden = !required
  elements.adminAssistClockInDate.disabled = !required || busy
  elements.adminAssistClockInTime.disabled = !required || busy

  if (!required) {
    adminAssistHistoricalClockInScheduleId = ''
    elements.adminAssistClockInDate.value = ''
    elements.adminAssistClockInTime.value = ''
    return
  }

  const range = adminAssistClockInDateRange(schedule)
  elements.adminAssistClockInDate.min = range.min
  elements.adminAssistClockInDate.max = range.max
  elements.adminAssistClockInHelp.textContent =
    range.min === range.max
      ? `Enter the target employee’s actual local Clock In time on ${range.max}.`
      : `Enter the target employee’s actual local Clock In time on ${range.min} or ${range.max}.`

  if (adminAssistHistoricalClockInScheduleId !== schedule.id) {
    adminAssistHistoricalClockInScheduleId = schedule.id
    elements.adminAssistClockInDate.value = range.max
    elements.adminAssistClockInTime.value = ''
  }
}

function readHistoricalAdminAssistClockIn(schedule) {
  if (!isHistoricalAdminAssistClockInRequired(schedule)) return { timestamp: null }

  const date = elements.adminAssistClockInDate.value
  const time = elements.adminAssistClockInTime.value
  const range = adminAssistClockInDateRange(schedule)
  if (!date || !time) {
    return { error: 'Enter the actual historical Clock In date and time.' }
  }
  if (date < range.min || date > range.max) {
    return { error: 'The historical Clock In date is outside the selected schedule window.' }
  }

  const timezone = schedule.timezone || adminAssistTarget?.timezone || access?.timezone || 'America/New_York'
  const timestamp = localDateTimeToISOString(`${date}T${time}`, timezone)
  if (!timestamp) {
    return { error: 'Enter a valid historical Clock In time.' }
  }
  if (Date.parse(timestamp) > Date.now()) {
    return { error: 'Historical Clock In cannot be in the future.' }
  }
  return { timestamp }
}

function scheduleOptionLabel(
  schedule,
  availability = scheduleAvailability(schedule),
  { managerAssist = false, hasAttendance = false, now = new Date() } = {}
) {
  const baseLabel = formatScheduleOptionLabel(schedule, access?.timezone)
  const relativeDateLabel = relativeScheduleDateLabel(schedule.shift_date, now)
  const statusLabel = isChangedSchedule(schedule) ? ' · Changed' : ''
  const overtimeLabel = schedule.is_rest_day
    ? ' · RDOT'
    : schedule.is_holiday
      ? ' · OT'
      : ''
  const availabilityLabel = availability.state === 'ended' ? ' · Ended' : ''
  const attendanceLabel = hasAttendance && (managerAssist || isYesterdaySchedule(schedule, now))
    ? ' · Attendance recorded'
    : ''
  return [
    relativeDateLabel,
    baseLabel,
    overtimeLabel.replace(/^ · /, ''),
    statusLabel.replace(/^ · /, ''),
    availabilityLabel.replace(/^ · /, ''),
    attendanceLabel.replace(/^ · /, '')
  ].filter(Boolean).join(' · ')
}

function renderScheduleChooser() {
  const previous = elements.scheduleSelect.value
  const previousContext = elements.scheduleSelect.selectedOptions[0]?.dataset.contextId
  const now = new Date()
  const leaveSchedules = todaySchedules
    .filter(schedule => schedule.is_leave && !schedule.is_absent)
    .slice()
    .sort((left, right) => left.shift_date.localeCompare(right.shift_date) || (left.shift_sequence || 0) - (right.shift_sequence || 0))
  const displayedSchedules = visibleSchedules
    .filter(schedule =>
      adminAssistMode ||
      scheduleAvailability(schedule, now).state !== 'ended' ||
      isYesterdaySchedule(schedule, now)
    )
    .slice()
    .sort((left, right) => {
      const leftTime = left.shift_start ? new Date(left.shift_start).getTime() : parseDateKey(left.shift_date).getTime()
      const rightTime = right.shift_start ? new Date(right.shift_start).getTime() : parseDateKey(right.shift_date).getTime()
      return leftTime - rightTime
    })

  elements.scheduleSelect.replaceChildren()

  if (displayedSchedules.length) {
    const assignedGroup = document.createElement('optgroup')
    assignedGroup.label = 'Assigned schedules'
    const placeholder = new Option('Select a schedule', SCHEDULE_PLACEHOLDER)
    placeholder.disabled = true
    assignedGroup.appendChild(placeholder)
    displayedSchedules.forEach(schedule => {
      const availability = scheduleAvailability(schedule, now)
      const hasAttendance = hasAttendanceForSchedule(schedule)
      const option = new Option(
        scheduleOptionLabel(schedule, availability, {
          managerAssist: adminAssistMode,
          hasAttendance,
          now
        }),
        schedule.id
      )
      option.disabled = adminAssistMode
        ? hasAttendance
        : availability.state === 'ended' && !isPreviousDayScheduleEligible(schedule, now)
      assignedGroup.appendChild(option)
    })
    elements.scheduleSelect.appendChild(assignedGroup)

    if (canClockAdditionalSession()) {
      const additionalGroup = document.createElement('optgroup')
      additionalGroup.label = 'Additional session'
      additionalGroup.appendChild(additionalOption(now))
      elements.scheduleSelect.appendChild(additionalGroup)
    }

    const optionValues = [...elements.scheduleSelect.options].map(option => option.value)
    const availableSchedule = displayedSchedules.find(schedule => {
      const alreadyRecorded = recentAttendance.some(record =>
        record.schedule_id === schedule.id && Boolean(record.clock_in)
      )
      const availability = scheduleAvailability(schedule, now)
      return !alreadyRecorded && [
        'next-day-open',
        'next-day-special',
        'special',
        'early',
        'active'
      ].includes(availability.state)
    })
    const preferred = optionValues.includes(previous) && previous
      ? previous
      : displayedSchedules.length === 1
        ? displayedSchedules[0].id
        : SCHEDULE_PLACEHOLDER

    elements.scheduleSelect.value = preferred
    elements.scheduleChooser.hidden = false
  } else {
    const assignedGroup = document.createElement('optgroup')
    assignedGroup.label = 'Assigned schedules'
    const unscheduledOption = new Option('Unscheduled attendance', SCHEDULE_PLACEHOLDER)
    unscheduledOption.disabled = true
    assignedGroup.appendChild(unscheduledOption)
    elements.scheduleSelect.appendChild(assignedGroup)
    elements.scheduleChooser.hidden = false
    elements.scheduleSelect.value = SCHEDULE_PLACEHOLDER
  }

  if (leaveSchedules.length) {
    const leaveGroup = document.createElement('optgroup')
    leaveGroup.label = 'Leave schedules'
    leaveSchedules.forEach(schedule => {
      const option = new Option(leaveScheduleOptionLabel(schedule, now), schedule.id)
      option.disabled = true
      leaveGroup.appendChild(option)
    })
    elements.scheduleSelect.appendChild(leaveGroup)
  }

  if (paidLeaveWorkOptionEligible(now)) {
    const vlGroup = document.createElement('optgroup')
    vlGroup.label = 'Paid leave work'
    const option = new Option(`${formatScheduleDateLabel(localDateKey(now), now)} · Work on VL · Needs review`, WORK_ON_VL)
    option.dataset.workDate = localDateKey(now)
    option.dataset.contextId = todaySchedules.find(row => row.shift_date === option.dataset.workDate && isPaidVLSchedule(row)).id
    vlGroup.appendChild(option)
    elements.scheduleSelect.appendChild(vlGroup)
    elements.scheduleChooser.hidden = false
  }

  if (canClockAdditionalSession() && ![...elements.scheduleSelect.options].some(option => option.value === ADDITIONAL_WORK_SESSION)) {
    const additionalGroup = document.createElement('optgroup')
    additionalGroup.label = 'Additional session'
    additionalGroup.appendChild(additionalOption(now))
    elements.scheduleSelect.appendChild(additionalGroup)
    elements.scheduleChooser.hidden = false
  }

  const restored = [...elements.scheduleSelect.options].find(option => option.value === previous)
  if (previous && restored) {
    elements.scheduleSelect.value = previousContext && restored.dataset.contextId !== previousContext
      ? SCHEDULE_PLACEHOLDER : previous
  }
}

function renderScheduleNotice() {
  const selected = selectedSchedule()
  const changedSchedules = visibleSchedules.filter(isChangedSchedule)
  const paidLeaveToday = todaySchedules.some(schedule =>
    schedule.shift_date === activeLocalDate &&
    schedule.is_leave &&
    ['incentive_vl', 'birthday_vl'].includes(schedule.leave_type)
  )

  elements.scheduleNotice.hidden = true
  elements.scheduleNotice.className = 'attendance-notice'
  elements.scheduleNotice.textContent = ''

  if (paidLeaveToday) {
    elements.scheduleNotice.textContent = 'Paid Leave — work hours will be additional.'
    elements.scheduleNotice.hidden = false
  }

  if (selected?.is_rest_day) {
    elements.scheduleNotice.textContent = selected.is_holiday
      ? 'This date is both a rest day and a holiday. All credited work is classified as RDOT so minutes are not counted twice.'
      : 'This is a rest day. You may clock in, and all credited work will be classified as RDOT.'
    elements.scheduleNotice.hidden = false
    return
  }

  if (selected?.is_holiday) {
    elements.scheduleNotice.textContent = selected.holiday_name
      ? `${selected.holiday_name}: you may clock in, and all credited work will count as overtime.`
      : 'This is a holiday. You may clock in, and all credited work will count as overtime.'
    elements.scheduleNotice.hidden = false
    return
  }

  if (changedSchedules.length) {
    elements.scheduleNotice.textContent = 'A visible schedule was changed after publication. Review the selected shift before clocking in.'
    elements.scheduleNotice.hidden = false
  }
}

function updateScheduleHelp() {
  const schedule = selectedSchedule()
  const record = attendanceForSelectedSchedule()

  if (isWorkOnVLSelected()) {
    elements.scheduleHelp.textContent = 'This paid VL date remains leave. Work will be recorded separately as pending attendance for manager review.'
    return
  }

  if (!schedule) {
    elements.scheduleHelp.textContent = canClockAdditionalSession()
      ? 'No assigned second shift found. Clock in as an additional work session for admin review.'
      : 'No assigned schedule. Your time will be recorded as unscheduled attendance.'
    return
  }

  if (record?.clock_in && record.clock_out) {
    elements.scheduleHelp.textContent = 'Attendance for this shift or work date has already been completed.'
    return
  }

  const availability = scheduleAvailability(schedule)
  if (adminAssistMode && !hasAttendanceForSchedule(schedule) && availability.state === 'ended') {
    elements.scheduleHelp.textContent = 'This ended schedule is available for an audited manager-assisted clock-in on its scheduled work date.'
  } else if (availability.state === 'next-day-special') {
    elements.scheduleHelp.textContent = schedule.is_rest_day
      ? 'Today’s attendance is complete. You can clock in early for tomorrow’s rest day, and all credited worked minutes will count as RDOT.'
      : 'Today’s attendance is complete. You can clock in early for tomorrow’s holiday, and all credited worked minutes will count as overtime.'
  } else if (availability.state === 'next-day-overnight') {
    elements.scheduleHelp.textContent = 'This early-morning shift is available for clock-in before midnight. The attendance will belong to the scheduled work date.'
  } else if (availability.state === 'next-day-open') {
    elements.scheduleHelp.textContent = 'This Open Schedule is available starting at 10:00 PM workforce time. Attendance will belong to the selected work date.'
  } else if (availability.state === 'special') {
    elements.scheduleHelp.textContent = schedule.is_rest_day
      ? 'Clock-in is available for this rest day. All credited worked minutes count as RDOT, subject to the 20-hour work-date limit.'
      : 'Clock-in is available for this holiday. All credited worked minutes count as overtime, subject to the 20-hour work-date limit.'
  } else if (availability.state === 'early') {
    elements.scheduleHelp.textContent = 'Clock-in is available. Minutes before the scheduled start count as pre-shift overtime, subject to the 20-hour work-date limit.'
  } else if (availability.state === 'active') {
    elements.scheduleHelp.textContent = isSpecialDay(schedule)
      ? 'This special-day schedule is still active. Credited work remains overtime.'
      : 'This shift is currently active. You can clock in now.'
  } else if (isPreviousDayScheduleEligible(schedule)) {
    elements.scheduleHelp.textContent = isOpenSchedule(schedule)
      ? 'This previous-day Open Schedule is available for clock-in. The actual clock-in time will be recorded now and linked to the selected work date.'
      : 'This previous-day schedule is available for clock-in. The actual clock-in time will be recorded now and linked to the selected work date.'
  } else if (availability.state === 'ended') {
    elements.scheduleHelp.textContent = isOpenSchedule(schedule)
      ? 'This Open Schedule work date has ended and is no longer available for clock-in.'
      : 'This shift or work date has ended and is no longer available for clock-in.'
  } else if (availability.state === 'future') {
    elements.scheduleHelp.textContent = isOpenSchedule(schedule)
      ? 'Open Schedule clock-in opens on the scheduled work date.'
      : 'Rest-day and holiday clock-in opens on the scheduled work date.'
  } else if (availability.state === 'open') {
    elements.scheduleHelp.textContent = 'This is an open schedule. Clock-in is available today; no fixed shift times are required.'
  } else if (availability.state === 'unavailable') {
    elements.scheduleHelp.textContent = 'This schedule is missing required shift times and cannot be used for self-service clock-in.'
  } else {
    elements.scheduleHelp.textContent = 'This schedule is not available for self-service clock-in.'
  }
}

function updateActionState() {
  const openRecord = openAttendanceRecord()
  const schedule = selectedSchedule()
  const selectedRecord = attendanceForSelectedSchedule()
  const hasExplicitSelection = Boolean(schedule) || isAdditionalWorkSessionSelected() || isWorkOnVLSelected()
  const availability = schedule ? scheduleAvailability(schedule) : null
  renderAdminAssistHistoricalClockIn(schedule, new Date())
  const scheduleClockInOpen = adminAssistMode
    ? Boolean(schedule) &&
      !hasAttendanceForSchedule(schedule) &&
      (['ended', 'next-day-open', 'next-day-special', 'next-day-overnight', 'special', 'early', 'active'].includes(availability.state) ||
        isUntimedRestDayWithinClockInWindow(schedule))
    : schedule
      ? isPreviousDayScheduleEligible(schedule) ||
        ['next-day-open', 'next-day-special', 'next-day-overnight', 'special', 'early', 'active'].includes(availability.state) ||
        availability.state === 'open' ||
        isUntimedRestDayWithinClockInWindow(schedule)
      : (isAdditionalWorkSessionSelected() && canClockAdditionalSession()) ||
        (isWorkOnVLSelected() && paidLeaveWorkOptionEligible())
  const selectedCompleted = Boolean(selectedRecord?.clock_in && selectedRecord.clock_out)

  elements.clockInButton.disabled = busy || Boolean(openRecord) || selectedCompleted || !hasExplicitSelection || !scheduleClockInOpen
  elements.clockOutButton.disabled = busy || !openRecord
  elements.scheduleSelect.disabled = busy || Boolean(openRecord)
  updateScheduleHelp()
}

function renderToday() {
  renderScheduleChooser()

  const record = currentAttendanceRecord()
  const recordSchedule = scheduleForAttendance(record)
  const fallbackSchedule = selectedSchedule() || null
  const displaySchedule = record ? recordSchedule : fallbackSchedule
  const displayDate = record?.work_date || displaySchedule?.shift_date || localDateKey()

  elements.todayDate.textContent = formatDate(displayDate)
  const sequenceLabel = displaySchedule?.shift_start && displaySchedule?.shift_end
    ? `Work Schedule · Sequence ${displaySchedule.shift_sequence || 1}`
    : displaySchedule?.is_leave
      ? 'Paid Leave'
      : displaySchedule?.id
        ? 'Open Schedule'
        : 'Unscheduled attendance'
  elements.todayShift.textContent = workIntentLabel(record) || (displaySchedule
    ? `${sequenceLabel} · ${formatShift(displaySchedule)}`
    : sequenceLabel)
  elements.todayClockIn.textContent = formatTime(record?.clock_in)
  elements.todayClockOut.textContent = formatTime(record?.clock_out)
  elements.todayWorked.textContent = recentAttendance.some(row => row.work_date === displayDate && row.clock_in)
    ? formatMinutes(dailyWorkedMinutes(recentAttendance, displayDate, workedMinutes)) : '—'
  elements.todayStatus.textContent = record
    ? ATTENDANCE_STATUS_LABELS[record.attendance_status] || record.attendance_status
    : 'Not recorded'

  if (!record) {
    elements.todayTitle.textContent = 'Ready to start your shift'
    setBadge(elements.todayBadge, 'Not clocked in', 'muted')
  } else if (record.clock_in && !record.clock_out) {
    elements.todayTitle.textContent = 'Shift in progress'
    setBadge(elements.todayBadge, specialDayType(recordSchedule) === 'rest_day' ? 'RDOT in progress' : 'Clocked in', 'success')
  } else if (record.clock_in && record.clock_out) {
    elements.todayTitle.textContent = 'Attendance completed'
    setBadge(elements.todayBadge, 'Clocked out', 'success')
  } else {
    elements.todayTitle.textContent = ATTENDANCE_STATUS_LABELS[record.attendance_status] || 'Attendance recorded'
    setBadge(elements.todayBadge, ATTENDANCE_STATUS_LABELS[record.attendance_status] || record.attendance_status, badgeClass(record.attendance_status))
  }

  renderScheduleNotice()
  updateActionState()
}

function updateLiveClock() {
  const now = new Date()
  const nextLocalDate = localDateKey(now)

  if (!activeLocalDate) {
    activeLocalDate = nextLocalDate
  } else if (nextLocalDate !== activeLocalDate) {
    activeLocalDate = nextLocalDate
    localDateRefreshPending = true
    elements.historyMonth.value = nextLocalDate.slice(0, 7)
    elements.historyPeriod.value = defaultHistoryPeriod(nextLocalDate)
  }

  const clockParts = new Intl.DateTimeFormat('en-US', {
    timeZone: access?.timezone || 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }).formatToParts(now)

  const clockPart = type =>
    clockParts.find(part => part.type === type)?.value || ''

  elements.liveClockValue.textContent =
    `${clockPart('hour')}:${clockPart('minute')}:${clockPart('second')}`

  elements.liveClockPeriod.textContent = clockPart('dayPeriod')
  elements.liveClockDate.textContent = formatLiveClockDate(
    now,
    access?.timezone || 'America/New_York'
  )
  elements.liveClock.dateTime = now.toISOString()

  const record = openAttendanceRecord()
  if (record) {
    elements.todayWorked.textContent = formatMinutes(dailyWorkedMinutes(recentAttendance, record.work_date, workedMinutes, now))
    maybePersistOverDurationFlag(record, now)
  }
  updateActionState()

  if (localDateRefreshPending && !busy) {
    localDateRefreshPending = false
    void refreshAll()
  }
}

function createTextCell(primary, secondary = '') {
  const cell = document.createElement('td')
  const main = document.createElement('span')
  main.className = 'wf-person'
  main.textContent = primary || '—'
  cell.appendChild(main)

  if (secondary) {
    const sub = document.createElement('span')
    sub.className = 'wf-subtext'
    sub.textContent = secondary
    cell.appendChild(sub)
  }
  return cell
}

function createStatusCell(record) {
  const cell = document.createElement('td')
  const line = document.createElement('div')
  line.className = 'attendance-status-line'
  const status = document.createElement('span')
  const pendingApproval = record.clock_out && !['approved', 'locked'].includes(record.review_status)
  status.className = `wf-badge ${pendingApproval ? 'warning' : badgeClass(record.attendance_status)}`
  status.textContent = pendingApproval
    ? 'For review'
    : ATTENDANCE_STATUS_LABELS[record.attendance_status] || record.attendance_status
  line.appendChild(status)

  if (record.is_late) {
    const late = document.createElement('span')
    late.className = 'wf-badge warning'
    late.textContent = 'Late'
    line.appendChild(late)
  }

  cell.appendChild(line)
  return cell
}

function createBilledTimestampCell(record, clockKey) {
  const cell = document.createElement('td')
  cell.className = 'attendance-billed-clock-cell'
  if (!hasBilledOverride(record)) {
    cell.textContent = '—'
    return cell
  }

  const clocks = effectiveAttendanceClocks(record)
  const value = clocks[clockKey]
  cell.textContent = clockKey === 'billedClockOut' && record.is_open && value
    ? 'In progress'
    : formatAttendanceTimestamp(value)
  return cell
}

function createAdjustmentsCell(record) {
  const cell = document.createElement('td')
  const wrap = document.createElement('div')
  wrap.className = 'attendance-adjustments'
  const restDayOvertime = Math.max(0, Number(record.rest_day_overtime_minutes) || 0)
  const totalOvertime = Math.max(0, Number(record.total_overtime_minutes ?? record.overtime_minutes) || 0)
  const normalOvertime = Math.max(0, totalOvertime - restDayOvertime)
  const adjustments = [
    ['Late', record.minutes_late],
    ['RDOT', restDayOvertime],
    ['OT', normalOvertime],
    ['UT', record.undertime_minutes]
  ].filter(([, minutes]) => Number(minutes) > 0)

  if (!adjustments.length) {
    cell.textContent = '—'
    return cell
  }

  adjustments.forEach(([label, minutes]) => {
    const item = document.createElement('span')
    item.className = 'wf-badge warning'
    if (label === 'RDOT') item.classList.add('attendance-rdot')
    item.textContent = `${label} ${formatMinutes(minutes)}`
    wrap.appendChild(item)
  })
  cell.appendChild(wrap)
  return cell
}

function renderHistory() {
  const selectedStatus = elements.historyStatus.value
  const rows = historyRows.filter(record => !selectedStatus || record.attendance_status === selectedStatus)
  const pageCount = Math.max(1, Math.ceil(rows.length / HISTORY_PAGE_SIZE))
  historyPage = Math.min(Math.max(1, historyPage), pageCount)
  const pageStart = (historyPage - 1) * HISTORY_PAGE_SIZE
  const visibleRows = rows.slice(pageStart, pageStart + HISTORY_PAGE_SIZE)
  elements.historyBody.replaceChildren()

  if (!visibleRows.length) {
    const row = document.createElement('tr')
    const cell = document.createElement('td')
    cell.colSpan = 9
    cell.className = 'wf-empty'
    cell.textContent = 'No attendance records match the selected period and status.'
    row.appendChild(cell)
    elements.historyBody.appendChild(row)
  } else {
    visibleRows.forEach(record => {
      const row = document.createElement('tr')
      const schedule = record.work_schedules || null
      const scheduleNote = schedule?.is_rest_day
        ? 'Rest-day overtime'
        : schedule?.is_holiday
          ? 'Holiday overtime'
          : schedule?.status === 'changed'
            ? 'Changed schedule'
            : ''
      const noteCell = document.createElement('td')
      noteCell.className = 'attendance-note-cell'
      noteCell.textContent = formatCorrectionReason(record.correction_reason)
      const clocks = effectiveAttendanceClocks(record)

      row.append(
        createTextCell(formatDate(record.work_date), record.corrected_at ? 'Corrected by an administrator' : ''),
        createTextCell(record.attendance_status === 'leave' ? schedule?.leave_entitlement_label || 'Leave' : workIntentLabel(record) || formatShift(schedule), scheduleNote),
        createTextCell(formatTime(clocks.renderedClockIn)),
        createTextCell(formatTime(clocks.renderedClockOut)),
        createTextCell(record.clock_in ? formatMinutes(workedMinutes(record)) : '—'),
        createStatusCell(record),
        createBilledTimestampCell(record, 'billedClockIn'),
        createBilledTimestampCell(record, 'billedClockOut'),
        noteCell
      )
      elements.historyBody.appendChild(row)
    })
  }

  elements.historyPrevious.disabled = historyPage <= 1
  elements.historyNext.disabled = historyPage >= pageCount
  elements.historyPageStatus.textContent = `Page ${historyPage} of ${pageCount}`

  const rangeLabel = activeHistoryRange
    ? `${formatDate(activeHistoryRange.start, false)}–${formatDate(activeHistoryRange.end, false)}`
    : 'Selected period'
  if (!rows.length) {
    setHistoryMessage(`${rangeLabel} · No matching attendance records.`)
  } else {
    const visibleEnd = Math.min(pageStart + HISTORY_PAGE_SIZE, rows.length)
    setHistoryMessage(`${rangeLabel} · Showing ${pageStart + 1}–${visibleEnd} of ${rows.length} record${rows.length === 1 ? '' : 's'}.`)
  }

  const metrics = calculateAttendanceSnapshotMetrics(historyRows)
  document.getElementById('attendanceMonthCount').textContent = metrics.records
  document.getElementById('attendancePresentCount').textContent = metrics.present
  document.getElementById('attendanceWorkedTotal').textContent = formatMinutes(metrics.totalWorkedMinutes)
  document.getElementById('attendanceBilledTotal').textContent = formatMinutes(metrics.totalBilledMinutes)
}

async function loadToday() {
  const writeVersion = attendanceWriteVersion
  if (adminAssistMode) {
    await loadAdminAssistSnapshot()
    return
  }
  const today = localDateKey()
  const rangeStart = offsetDateKey(today, -1)
  const rangeEnd = offsetDateKey(today, 1)

  const scheduleQuery = supabase
    .from('work_schedules')
    .select('id, user_id, shift_date, shift_sequence, shift_start, shift_end, timezone, status, changed_at, admin_override, is_rest_day, is_holiday, is_leave, is_absent, leave_type, leave_entitlement_label, holiday_name, notes')
    .in('user_id', profileIds)
    .gte('shift_date', rangeStart)
    .lte('shift_date', rangeEnd)
    .in('status', RELEASED_SCHEDULE_STATUSES)
    .order('shift_date')
    .order('shift_sequence')
    .abortSignal(requestSignal())

  const attendanceQuery = supabase
    .from('attendance')
    .select('id, user_id, schedule_id, work_intent, work_date, clock_in, clock_out, manager_review_reason, attendance_status, is_late, minutes_late, overtime_minutes, pre_shift_overtime_minutes, regular_minutes, post_shift_overtime_minutes, rest_day_overtime_minutes, holiday_overtime_minutes, total_overtime_minutes, total_worked_minutes, undertime_minutes, correction_reason, admin_notes, corrected_at, created_at, updated_at, work_schedules(id, shift_date, shift_sequence, shift_start, shift_end, timezone, status, is_rest_day, is_holiday, is_leave, is_absent, holiday_name, leave_entitlement_label)')
    .in('user_id', profileIds)
    .gte('work_date', rangeStart)
    .lte('work_date', rangeEnd)
    .is('voided_at', null)
    .order('created_at')
    .abortSignal(requestSignal())

  const [scheduleResult, attendanceResult] = await Promise.all([scheduleQuery, attendanceQuery])
  if (scheduleResult.error) throw scheduleResult.error
  if (attendanceResult.error) throw attendanceResult.error
  if (writeVersion !== attendanceWriteVersion) return

  todaySchedules = scheduleResult.data || []
  visibleSchedules = todaySchedules.filter(schedule => !schedule.is_leave && !schedule.is_absent)
  recentAttendance = (attendanceResult.data || [])
    .map(record => redactAttendanceCorrectionForViewer(access, record))
  renderToday()
}

async function loadHistory() {
  if (adminAssistMode) {
    await loadAdminAssistSnapshot()
    return
  }
  const range = historyRange(elements.historyMonth.value, elements.historyPeriod.value)
  activeHistoryRange = range
  historyPage = 1
  setHistoryMessage('Loading attendance history...')

  const { data, error } = await supabase.rpc(
    'workforce_list_my_attendance_log',
    {
      p_start_date: range.start,
      p_end_date: range.end
    }
  )

  if (error) throw error
  const rows = await loadWorkIntents(supabase, (data || []).filter(record => record.review_status !== 'voided'))
  historyRows = rows.map(record => ({
    ...record,
    work_schedules: record.schedule_id || record.schedule_start
      ? {
          id: record.schedule_id,
          shift_start: record.schedule_start,
          shift_end: record.schedule_end,
          timezone: record.schedule_timezone,
          status: record.schedule_status,
          is_rest_day: record.schedule_is_rest_day,
          is_holiday: record.schedule_is_holiday,
          holiday_name: record.holiday_name
        }
      : null
  }))
  renderHistory()
}

function setBusy(value, label = '') {
  busy = value
  elements.refreshButton.disabled = value
  elements.clockInButton.textContent = value && label === 'clock-in' ? 'Clocking in...' : 'Clock In'
  elements.clockOutButton.textContent = value && label === 'clock-out' ? 'Clocking out...' : 'Clock Out'
  updateActionState()
}

async function refreshAll({ silent = false } = {}) {
  if (busy) return
  setBusy(true)
  if (!silent) setActionMessage('Refreshing attendance...')

  try {
    await Promise.all([loadToday(), loadHistory(), loadCommittedHours()])
    if (!silent) setActionMessage('Attendance is up to date.', 'success')
  } catch (error) {
    setActionMessage(errorMessage(error), 'error')
    setHistoryMessage(errorMessage(error), 'error')
  } finally {
    setBusy(false)
  }
}

async function refreshEligibility() {
  if (busy || document.hidden) return
  try {
    await loadToday()
  } catch (error) {
    console.warn('Unable to refresh attendance eligibility:', error)
  }
}

async function refreshAttendanceAfterWriteFailure() {
  try {
    await loadToday()
  } catch (error) {
    console.warn('Unable to refresh attendance after a failed write:', error)
  }
}

function startEligibilityRefresh() {
  scheduleChangeChannels = profileIds.map(userId =>
    supabase
      .channel(`attendance-schedule-${pageSessionId}-${userId}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'work_schedules',
        filter: `user_id=eq.${userId}`
      }, () => void refreshEligibility())
      .subscribe()
  )

  scheduleRefreshTimer = window.setInterval(() => void refreshEligibility(), 30_000)
  document.addEventListener('visibilitychange', refreshEligibility)
  window.addEventListener('pagehide', () => {
    if (scheduleRefreshTimer) window.clearInterval(scheduleRefreshTimer)
    document.removeEventListener('visibilitychange', refreshEligibility)
    scheduleChangeChannels.forEach(channel => void supabase.removeChannel(channel))
    scheduleChangeChannels = []
  }, { once: true })
}

async function clockIn() {
  if (busy || elements.clockInButton.disabled) return
  const selectedValue = elements.scheduleSelect.value
  const workOnVLSelected = isWorkOnVLSelected()
  if (selectedValue === SCHEDULE_PLACEHOLDER || (!selectedValue && !isAdditionalWorkSessionSelected() && !workOnVLSelected)) {
    setActionMessage('Please select a schedule or additional work session before clocking in.', 'error')
    return
  }
  const scheduleId = selectedValue === ADDITIONAL_WORK_SESSION || workOnVLSelected ? null : selectedValue
  const schedule = selectedSchedule()
  if (adminAssistMode) {
    const reason = assistReason('Clock In')
    if (!reason) {
      setActionMessage('A reason of at least 5 characters is required.', 'error')
      return
    }
    const historicalClockIn = readHistoricalAdminAssistClockIn(schedule)
    if (historicalClockIn.error) {
      setActionMessage(historicalClockIn.error, 'error')
      return
    }
    attendanceWriteVersion += 1
    setBusy(true, 'clock-in')
    try {
      const payload = {
        p_target_user_id: adminAssistTarget.user_id,
        p_schedule_id: scheduleId,
        p_work_date: schedule?.shift_date || localDateKey(),
        p_reason: reason
      }
      if (historicalClockIn.timestamp) payload.p_clock_in = historicalClockIn.timestamp
      const { data, error } = await supabase.rpc('workforce_admin_assist_clock_in', payload)
      if (error) throw error
      await applyAttendanceWriteResult(data)
      setActionMessage('Admin-assisted clock-in recorded.', 'success')
    } catch (error) {
      await refreshAttendanceAfterWriteFailure()
      setActionMessage(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
    return
  }
  attendanceWriteVersion += 1
  setBusy(true, 'clock-in')
  setActionMessage(
    workOnVLSelected
      ? 'Recording work on paid VL for manager review...'
      : schedule?.is_rest_day
      ? 'Recording your rest-day overtime clock-in...'
      : schedule?.is_holiday
        ? 'Recording your holiday overtime clock-in...'
        : schedule
          ? 'Recording your clock-in...'
          : 'Recording your additional work session...'
  )

  try {
    const { data, error } = await supabase
      .rpc('workforce_clock_in', clockInParameters(schedule, workOnVLSelected, elements.scheduleSelect.selectedOptions[0].dataset))
      .abortSignal(requestSignal())
    if (error) throw error
    await applyAttendanceWriteResult(data)
    setActionMessage(
      workOnVLSelected
        ? 'Work on VL recorded and sent for manager review.'
        : schedule?.is_rest_day
        ? 'Rest-day overtime clock-in recorded successfully.'
        : schedule?.is_holiday
          ? 'Holiday overtime clock-in recorded successfully.'
          : schedule
            ? 'Clock-in recorded successfully.'
            : 'Additional work session recorded for review.',
      'success'
    )
  } catch (error) {
    await refreshAttendanceAfterWriteFailure()
    setActionMessage(errorMessage(error), 'error')
  } finally {
    setBusy(false)
  }
}

async function clockOut() {
  if (busy || clockOutConfirmationOpen || elements.clockOutButton.disabled) return
  const openRecord = openAttendanceRecord()
  if (adminAssistMode) {
    const reason = assistReason('Clock Out')
    if (!reason) {
      setActionMessage('A reason of at least 5 characters is required.', 'error')
      return
    }
    attendanceWriteVersion += 1
    setBusy(true, 'clock-out')
    try {
      const { data, error } = await supabase.rpc('workforce_admin_assist_clock_out', {
        p_target_user_id: adminAssistTarget.user_id,
        p_reason: reason
      })
      if (error) throw error
      await applyAttendanceWriteResult(data)
      setActionMessage('Admin-assisted clock-out recorded.', 'success')
    } catch (error) {
      await refreshAttendanceAfterWriteFailure()
      setActionMessage(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
    return
  }
  if (!openRecord) return
  const workedDuration = formatMinutes(workedMinutes(openRecord, new Date()))
  clockOutConfirmationOpen = true
  let confirmed = false
  try {
    confirmed = await confirmClockOutIfNeeded({
      clockIn: openRecord.clock_in,
      requestConfirmation: elapsedText => showClockOutConfirmation(elapsedText)
    })
  } finally {
    clockOutConfirmationOpen = false
  }
  if (!confirmed) return

  const clientRequestId = crypto.randomUUID()
  attendanceWriteVersion += 1
  setBusy(true, 'clock-out')
  setActionMessage('Recording your clock-out...')

  try {
    const { data, error } = await supabase
      .rpc('workforce_clock_out', {
        p_action_source: 'explicit_clock_out',
        p_client_request_id: clientRequestId,
        p_page_session_id: pageSessionId
      })
      .abortSignal(requestSignal())
    if (error) throw error
    await applyAttendanceWriteResult(data)
    setActionMessage('Clock-out recorded successfully.', 'success')
  } catch (error) {
    await refreshAttendanceAfterWriteFailure()
    setActionMessage(errorMessage(error), 'error')
  } finally {
    setBusy(false)
  }
}

async function initialize() {
  access = await loadCurrentWorkforceAccess(supabase)

  if (!access.authenticated) {
    window.location.replace(`./login?returnTo=${encodeURIComponent('./attendance')}`)
    return
  }

  if (!access.allowed) {
    window.alert('Attendance access is available only to active workforce profiles.')
    window.location.replace('./home')
    return
  }

  profileIds = [...new Set([
    ...(Array.isArray(access.linked_profile_ids) ? access.linked_profile_ids : []),
    access.user_id
  ].filter(Boolean))]

  if (!profileIds.length) throw new Error('No workforce profile is linked to this account.')

  elements.timeZone.textContent = access.timezone || 'America/New_York'
  elements.historyMonth.value = localDateKey().slice(0, 7)
  elements.historyPeriod.value = defaultHistoryPeriod()

  const workforceLink = document.getElementById('attendanceWorkforceLink')
  workforceLink.hidden = !(access.is_admin === true && hasWorkforcePermission(access, 'manage_employees'))
  adminAssistAllowed = canUseAdminAssist()
  renderAdminAssistControls()

  elements.clockInButton.addEventListener('click', clockIn)
  elements.clockOutButton.addEventListener('click', clockOut)
  elements.adminAssistEnter.addEventListener('click', () => enterAdminAssist().catch(error => setActionMessage(errorMessage(error), 'error')))
  elements.adminAssistExit.addEventListener('click', () => exitAdminAssist().catch(error => setActionMessage(errorMessage(error), 'error')))
  elements.adminAssistPrevious.addEventListener('click', () => selectAdminAssistEmployee(adminAssistIndex - 1).catch(error => setActionMessage(errorMessage(error), 'error')))
  elements.adminAssistNext.addEventListener('click', () => selectAdminAssistEmployee(adminAssistIndex + 1).catch(error => setActionMessage(errorMessage(error), 'error')))
  elements.refreshButton.addEventListener('click', () => refreshAll())
  elements.scheduleSelect.addEventListener('change', renderToday)
  elements.historyMonth.addEventListener('change', async () => {
    try {
      await loadHistory()
    } catch (error) {
      setHistoryMessage(errorMessage(error), 'error')
    }
  })
  elements.historyPeriod.addEventListener('change', async () => {
    try {
      await loadHistory()
    } catch (error) {
      setHistoryMessage(errorMessage(error), 'error')
    }
  })
  elements.historyStatus.addEventListener('change', () => {
    historyPage = 1
    renderHistory()
  })
  elements.historyPrevious.addEventListener('click', () => {
    if (historyPage <= 1) return
    historyPage -= 1
    renderHistory()
  })
  elements.historyNext.addEventListener('click', () => {
    const selectedStatus = elements.historyStatus.value
    const matchingRows = historyRows.filter(record => !selectedStatus || record.attendance_status === selectedStatus)
    if (historyPage >= Math.max(1, Math.ceil(matchingRows.length / HISTORY_PAGE_SIZE))) return
    historyPage += 1
    renderHistory()
  })

  updateLiveClock()
  clockTimer = window.setInterval(updateLiveClock, 1000)
  window.addEventListener('pagehide', () => {
    if (clockTimer) window.clearInterval(clockTimer)
  }, { once: true })

  await refreshAll({ silent: true })
  startEligibilityRefresh()
  setActionMessage('Attendance is ready.')
}

initialize().catch(error => {
  console.error('Attendance initialization failed:', error)
  setActionMessage(errorMessage(error), 'error')
  setHistoryMessage(errorMessage(error), 'error')
})
