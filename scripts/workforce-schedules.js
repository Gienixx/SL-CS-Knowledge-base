import { supabase } from './supabaseClient.js?v=11'
import {
  hasWorkforcePermission,
  loadCurrentWorkforceAccess
} from './workforce-permissions.js?v=1'
import { scheduleEndDate } from './workforce-schedule-times.js?v=1'
import {
  operationalScheduleStatus,
  scheduleStatusTags
} from '../shared/workforce-schedule-status.js?v=1'
import { formatLeaveMinutes } from '../shared/leave-duration.js?v=1'

const section = document.getElementById('scheduleManagementSection')

if (section) {
  const scheduleTableBody = document.getElementById('scheduleTableBody')
  const scheduleTableHead = document.getElementById('scheduleTableHead')
  const scheduleMessage = document.getElementById('scheduleMessage')
  const rangeLabel = document.getElementById('scheduleRangeLabel')
  const viewSelect = document.getElementById('scheduleView')
  const teamFilter = document.getElementById('scheduleTeamFilter')
  const employeeFilter = document.getElementById('scheduleEmployeeFilter')
  const previousButton = document.getElementById('previousScheduleRange')
  const todayButton = document.getElementById('currentScheduleRange')
  const nextButton = document.getElementById('nextScheduleRange')
  const refreshButton = document.getElementById('refreshSchedulesButton')
  const createButton = document.getElementById('createScheduleButton')
  const scheduleForm = document.getElementById('scheduleForm')
  const saveButton = document.getElementById('saveScheduleButton')
  const formMessage = document.getElementById('scheduleFormMessage')
  const otherTypeSelect = document.getElementById('scheduleOtherType')
  const leaveTypeField = document.getElementById('scheduleLeaveTypeField')
  const leaveTypeSelect = document.getElementById('scheduleLeaveType')
  const absenceTypeField = document.getElementById('scheduleAbsenceTypeField')
  const absenceTypeSelect = document.getElementById('scheduleAbsenceType')
  const openScheduleInput = document.getElementById('scheduleIsOpen')
  const plannedPaidHoursField = document.getElementById('schedulePlannedPaidHoursField')
  const plannedPaidHoursInput = document.getElementById('schedulePlannedPaidHours')
  const repeatWeeklyInput = document.getElementById('scheduleRepeatWeekly')
  const scheduleFrequency = document.getElementById('scheduleFrequency')
  const scheduleToDate = document.getElementById('scheduleToDate')
  const scheduleEndDateLabel = document.getElementById('scheduleEndDateLabel')
  const scheduleDayPicker = document.getElementById('scheduleDayPicker')
  const scheduleDayInputs = [...document.querySelectorAll('input[name="scheduleDay"]')]
  const scheduleCreationSummaryText = document.getElementById('scheduleCreationSummaryText')
  const tablePagination = document.getElementById('scheduleTablePagination')
  const tablePageInfo = document.getElementById('scheduleTablePageInfo')
  const tablePreviousButton = document.getElementById('previousScheduleTablePage')
  const tableNextButton = document.getElementById('nextScheduleTablePage')

  let profiles = []
  let teams = []
  let schedules = []
  let anchorDate = todayInTimeZone('America/New_York')
  let lastFocusedElement = null
  let schedulePage = 1

  const TABLE_PAGE_SIZE = 10

  const LEAVE_TYPE_LABELS = Object.freeze({
    incentive_vl: 'Incentive VL',
    birthday_vl: 'Birthday VL',
    leave_without_pay: 'Leave Without Pay'
  })

  const ABSENCE_TYPE_LABELS = Object.freeze({
    with_notification: 'ABSENT with Notif',
    without_notification: 'Absent without Notif'
  })

  function specialScheduleLabel(schedule) {
    if (schedule.is_leave) return schedule.leave_entitlement_label || LEAVE_TYPE_LABELS[schedule.leave_type] || 'Leave'
    if (schedule.is_absent) return ABSENCE_TYPE_LABELS[schedule.absence_type] || 'Absent'
    return ''
  }

  function normalizeText(value) {
    return typeof value === 'string' ? value.trim() : ''
  }

  function setMessage(element, text, type = '') {
    if (!element) return
    element.textContent = text
    element.className = type ? `wf-message ${type}` : 'wf-message'
  }

  function setLoading(button, loading, loadingText, readyText) {
    if (!button) return
    button.disabled = loading
    button.textContent = loading ? loadingText : readyText
  }

  function errorMessage(error) {
    return error?.message || 'An unexpected error occurred.'
  }

  function parseDateKey(value) {
    const [year, month, day] = value.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, day))
  }

  function dateKey(date) {
    return date.toISOString().slice(0, 10)
  }

  function addDays(value, amount) {
    const date = parseDateKey(value)
    date.setUTCDate(date.getUTCDate() + amount)
    return dateKey(date)
  }

  function datesInRange(fromDate, toDate) {
    const dates = []
    for (let date = fromDate; date <= toDate; date = addDays(date, 1)) {
      dates.push(date)
    }
    return dates
  }

  function scheduleDatesForFrequency(fromDate, toDate) {
    const dates = datesInRange(fromDate, toDate)
    if (scheduleFrequency.value === 'weekdays') {
      return dates.filter(date => {
        const weekday = parseDateKey(date).getUTCDay()
        return weekday >= 1 && weekday <= 5
      })
    }
    if (scheduleFrequency.value === 'custom') {
      const selectedDays = new Set(scheduleDayInputs
        .filter(input => input.checked)
        .map(input => Number(input.value)))
      return dates.filter(date => selectedDays.has(parseDateKey(date).getUTCDay()))
    }
    return scheduleFrequency.value === 'one' ? [fromDate] : dates
  }

  function addMonths(value, amount) {
    const date = parseDateKey(value)
    date.setUTCDate(1)
    date.setUTCMonth(date.getUTCMonth() + amount)
    return dateKey(date)
  }

  function startOfWeek(value) {
    const date = parseDateKey(value)
    const day = date.getUTCDay()
    const mondayOffset = day === 0 ? -6 : 1 - day
    date.setUTCDate(date.getUTCDate() + mondayOffset)
    return dateKey(date)
  }

  function endOfMonth(value) {
    const date = parseDateKey(value)
    date.setUTCMonth(date.getUTCMonth() + 1, 0)
    return dateKey(date)
  }

  function todayInTimeZone(timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date())

    const map = Object.fromEntries(parts.map(part => [part.type, part.value]))
    return `${map.year}-${map.month}-${map.day}`
  }

  function selectedRange() {
    if (viewSelect.value === 'month') {
      const start = `${anchorDate.slice(0, 7)}-01`
      return { start, end: endOfMonth(start) }
    }

    const start = startOfWeek(anchorDate)
    return { start, end: addDays(start, 6) }
  }

  function formatRange({ start, end }) {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })
    return `${formatter.format(parseDateKey(start))} – ${formatter.format(parseDateKey(end))}`
  }

  function formatDate(value) {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }).format(parseDateKey(value))
  }

  function formatDateTime(value, timeZone = 'America/New_York') {
    if (!value) return '—'
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(value))
  }

  function partialLeaveSummary(request, fallbackTimezone = 'America/New_York') {
    if (!request || !['half_day', 'specific_time'].includes(request.leave_duration)) return ''
    const timezone = request.requested_schedule_timezone || fallbackTimezone
    const duration = request.leave_duration === 'half_day'
      ? 'Half Day · ' + (request.leave_half === 'second' ? 'Second Half' : 'First Half')
      : 'Specific Time'
    return duration + ' · ' +
      formatDateTime(request.requested_leave_start, timezone) + ' – ' +
      formatDateTime(request.requested_leave_end, timezone) + ' · ' +
      formatLeaveMinutes(request.requested_leave_minutes) + ' · ' + timezone
  }

  function formatShift(schedule) {
    if (schedule.is_leave || schedule.is_absent) return specialScheduleLabel(schedule)
    if (schedule.is_rest_day) return 'Rest day'
    if (!schedule.shift_start && !schedule.shift_end) return 'Open schedule'

    const timezone = schedule.timezone || 'America/New_York'
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit'
    })
    const start = new Date(schedule.shift_start)
    const end = new Date(schedule.shift_end)
    const startDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(start)
    const endDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(end)

    if (startDate !== endDate) {
      const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      })
      return `${dateTimeFormatter.format(start)} → ${dateTimeFormatter.format(end)}`
    }

    return `${formatter.format(start)} – ${formatter.format(end)}`
  }

  function formatPlannedHours(minutes) {
    const hours = Math.max(0, Number(minutes) || 0) / 60
    const label = Number.isInteger(hours) ? String(hours) : String(Number(hours.toFixed(2)))
    return `${label}h planned`
  }

  function localTimeInputValue(value, timeZone) {
    if (!value) return ''
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date(value))
    const map = Object.fromEntries(parts.map(part => [part.type, part.value]))
    return `${map.hour}:${map.minute}`
  }

  function zoneParts(timestamp, timeZone) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date(timestamp))
    return Object.fromEntries(parts.map(part => [part.type, Number(part.value)]))
  }

  function zonedDateTimeToIso(localValue, timeZone) {
    if (!localValue) return null
    const match = localValue.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/)
    if (!match) throw new Error('Invalid date and time value.')

    const [, year, month, day, hour, minute] = match.map(Number)
    const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0)

    const calculateOffset = timestamp => {
      const parts = zoneParts(timestamp, timeZone)
      const represented = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second
      )
      return represented - timestamp
    }

    let timestamp = utcGuess - calculateOffset(utcGuess)
    timestamp = utcGuess - calculateOffset(timestamp)
    return new Date(timestamp).toISOString()
  }

  function profileById(userId) {
    return profiles.find(profile => profile.user_id === userId)
  }

  function teamName(teamId) {
    return teams.find(team => team.id === teamId)?.name || 'Unassigned'
  }

  function badge(text, modifier = '') {
    const span = document.createElement('span')
    span.className = modifier ? `wf-badge ${modifier}` : 'wf-badge'
    span.textContent = text
    return span
  }

  function textCell(primary, secondary = '') {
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

  function statusModifier(status) {
    if (operationalScheduleStatus({ status }) === 'published') return 'success'
    if (status === 'cancelled') return 'danger'
    return 'muted'
  }

  function filteredSchedules() {
    return schedules.filter(schedule => {
      const profile = profileById(schedule.user_id)
      const selectedTeam = teamFilter.value
      const selectedEmployee = employeeFilter.value

      return (!selectedTeam || profile?.team_id === selectedTeam) &&
        (!selectedEmployee || schedule.user_id === selectedEmployee)
    })
  }

  function renderSummary(rows) {
    document.getElementById('scheduleCount').textContent = rows.length
    document.getElementById('publishedScheduleCount').textContent = rows.filter(item => operationalScheduleStatus(item) === 'published').length
    document.getElementById('restDayCount').textContent = rows.filter(item => item.is_rest_day).length
    document.getElementById('leaveScheduleCount').textContent = rows.filter(item => item.is_leave).length
    document.getElementById('absentScheduleCount').textContent = rows.filter(item => item.is_absent).length
    document.getElementById('holidayCount').textContent = rows.filter(item => item.is_holiday).length
  }

  function renderSchedules() {
    const rows = filteredSchedules()
    scheduleTableBody.replaceChildren()
    scheduleTableHead.replaceChildren()
    renderSummary(rows)

    const range = selectedRange()
    const dates = datesInRange(range.start, range.end)
    const headerRow = document.createElement('tr')
    const userHeading = document.createElement('th')
    userHeading.textContent = 'User'
    headerRow.appendChild(userHeading)
    dates.forEach(date => {
      const heading = document.createElement('th')
      const parsed = parseDateKey(date)
      heading.innerHTML = `<strong>${new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(parsed)}</strong><span>${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(parsed)}</span>`
      headerRow.appendChild(heading)
    })
    scheduleTableHead.appendChild(headerRow)

    if (!rows.length) {
      tablePagination.hidden = true
      const row = document.createElement('tr')
      const cell = document.createElement('td')
      cell.colSpan = dates.length + 1
      cell.className = 'wf-empty'
      cell.textContent = 'No schedule entries match the selected range and filters.'
      row.appendChild(cell)
      scheduleTableBody.appendChild(row)
      return
    }

    const employeeIds = [...new Set(rows.map(schedule => schedule.user_id))]
    const pageCount = Math.ceil(employeeIds.length / TABLE_PAGE_SIZE)
    schedulePage = Math.min(Math.max(schedulePage, 1), pageCount)
    const pageStart = (schedulePage - 1) * TABLE_PAGE_SIZE
    const pageEmployeeIds = employeeIds.slice(pageStart, pageStart + TABLE_PAGE_SIZE)

    tablePagination.hidden = employeeIds.length <= TABLE_PAGE_SIZE
    tablePageInfo.textContent = `Page ${schedulePage} of ${pageCount}`
    tablePreviousButton.disabled = schedulePage === 1
    tableNextButton.disabled = schedulePage === pageCount

    pageEmployeeIds.forEach(userId => {
      const profile = profileById(userId)
      const row = document.createElement('tr')
      const userCell = document.createElement('td')
      userCell.className = 'wf-grid-user'
      userCell.innerHTML = `<strong>${profile?.full_name || 'Unknown user'}</strong><span>${teamName(profile?.team_id)}</span>`
      row.appendChild(userCell)
      dates.forEach(date => {
        const cell = document.createElement('td')
        cell.className = 'wf-grid-cell'
        const dayEntries = rows.filter(schedule => schedule.user_id === userId && schedule.shift_date === date)
        if (!dayEntries.length) {
          const empty = document.createElement('span')
          empty.className = 'wf-schedule-chip empty'
          empty.textContent = '—'
          cell.appendChild(empty)
        }
        dayEntries.forEach(schedule => {
          const chip = document.createElement('div')
          const isOpenSchedule = !schedule.is_leave && !schedule.is_absent && !schedule.is_rest_day && !schedule.is_holiday && !schedule.shift_start && !schedule.shift_end
          const chipType = schedule.is_absent ? 'absent' : schedule.is_leave ? 'leave' : schedule.is_holiday ? 'holiday' : schedule.is_rest_day ? 'rest' : isOpenSchedule ? 'open' : 'shift'
          chip.className = `wf-schedule-chip ${chipType} ${operationalScheduleStatus(schedule) === 'published' ? 'published' : 'cancelled'}`
          const editButton = document.createElement('button')
          editButton.type = 'button'
          editButton.className = 'wf-chip-main'
          const sequenceLabel = `Sequence ${schedule.shift_sequence}`
          const statusTags = scheduleStatusTags(schedule, schedule.attendance || [])
          const scheduleMeta = schedule.is_leave
            ? [partialLeaveSummary(schedule.leave_request, schedule.timezone), `Leave · ${sequenceLabel}`].filter(Boolean).join(' · ')
            : schedule.is_absent
              ? `Absent · ${sequenceLabel}`
            : isOpenSchedule
            ? `${formatPlannedHours(schedule.planned_paid_minutes)} · ${sequenceLabel}`
            : schedule.is_rest_day ? '' : sequenceLabel
          editButton.innerHTML = `<strong>${schedule.is_leave || schedule.is_absent ? specialScheduleLabel(schedule) : schedule.is_rest_day ? 'Rest day' : schedule.is_holiday ? schedule.holiday_name || 'Holiday' : formatShift(schedule)}</strong><small>${[scheduleMeta, ...statusTags].filter(Boolean).join(' · ')}</small>`
          editButton.addEventListener('click', () => openSchedule(schedule.id))
          const deleteButton = document.createElement('button')
          deleteButton.type = 'button'
          deleteButton.className = 'wf-chip-delete'
          deleteButton.textContent = '×'
          deleteButton.setAttribute('aria-label', `Delete schedule for ${profile?.full_name || 'user'} on ${date}`)
          deleteButton.addEventListener('click', () => deleteSchedule(schedule, deleteButton))
          chip.append(editButton, deleteButton)
          cell.appendChild(chip)
        })
        row.appendChild(cell)
      })
      scheduleTableBody.appendChild(row)
    })
  }

  function populateFilters() {
    const currentTeam = teamFilter.value
    const currentEmployee = employeeFilter.value
    const employeeSelect = document.getElementById('scheduleEmployee')

    teamFilter.replaceChildren(new Option('All teams', ''))
    teams
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach(team => teamFilter.appendChild(new Option(
        team.is_active ? team.name : `${team.name} (Inactive)`,
        team.id
      )))

    employeeFilter.replaceChildren(new Option('All employees', ''))
    employeeSelect.replaceChildren(new Option('Select employee', ''))
    profiles
      .filter(profile => profile.is_agent === true && ['active', 'on_leave'].includes(profile.employment_status))
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
      .forEach(profile => {
        const label = `${profile.full_name} — ${profile.employee_id}`
        employeeFilter.appendChild(new Option(label, profile.user_id))
        employeeSelect.appendChild(new Option(label, profile.user_id))
      })

    if ([...teamFilter.options].some(option => option.value === currentTeam)) teamFilter.value = currentTeam
    if ([...employeeFilter.options].some(option => option.value === currentEmployee)) employeeFilter.value = currentEmployee
  }

  function openModal() {
    const modal = document.getElementById('scheduleModal')
    lastFocusedElement = document.activeElement
    modal.hidden = false
    document.body.classList.add('modal-open')
    requestAnimationFrame(() => document.getElementById('scheduleEmployee').focus())
  }

  function closeModal() {
    const modal = document.getElementById('scheduleModal')
    modal.hidden = true
    document.body.classList.remove('modal-open')
    if (lastFocusedElement instanceof HTMLElement) lastFocusedElement.focus()
  }

  function updateScheduleFormState() {
    const otherType = otherTypeSelect.value
    const isRestDay = otherType === 'rest_day'
    const isHoliday = otherType === 'holiday'
    const isLeave = otherType === 'leave'
    const isAbsent = otherType === 'absent'
    const isOpenSchedule = openScheduleInput.checked
    const start = document.getElementById('scheduleStart')
    const end = document.getElementById('scheduleEnd')
    const holidayName = document.getElementById('scheduleHolidayName')
    const hasNoFixedTimes = isRestDay || isLeave || isAbsent || isOpenSchedule

    start.disabled = hasNoFixedTimes
    end.disabled = hasNoFixedTimes
    start.required = !hasNoFixedTimes
    end.required = !hasNoFixedTimes
    if (hasNoFixedTimes) {
      start.value = ''
      end.value = ''
    }

    holidayName.disabled = !isHoliday
    holidayName.required = isHoliday
    if (!isHoliday) holidayName.value = ''

    leaveTypeField.hidden = !isLeave
    leaveTypeSelect.disabled = !isLeave
    leaveTypeSelect.required = isLeave
    if (!isLeave) leaveTypeSelect.value = ''

    absenceTypeField.hidden = !isAbsent
    absenceTypeSelect.disabled = !isAbsent
    absenceTypeSelect.required = isAbsent
    if (!isAbsent) absenceTypeSelect.value = ''

    plannedPaidHoursField.hidden = !isOpenSchedule
    plannedPaidHoursInput.disabled = !isOpenSchedule
    plannedPaidHoursInput.required = isOpenSchedule
    if (isOpenSchedule && !plannedPaidHoursInput.value) plannedPaidHoursInput.value = '8'

    repeatWeeklyInput.disabled = isOpenSchedule || isLeave || isAbsent
    if (isOpenSchedule || isLeave || isAbsent) repeatWeeklyInput.checked = false
  }

  function selectScheduleType() {
    if (openScheduleInput.checked) otherTypeSelect.value = ''
    updateScheduleFormState()
  }

  function updateScheduleFrequency() {
    const startDate = document.getElementById('scheduleDate').value
    if (!startDate) return
    const mode = scheduleFrequency.value
    const isOneDay = mode === 'one'
    const showDays = mode === 'weekdays' || mode === 'custom'
    const startTime = document.getElementById('scheduleStart').value
    const endTime = document.getElementById('scheduleEnd').value

    if (isOneDay) scheduleToDate.value = scheduleEndDate(startDate, startTime, endTime)
    scheduleToDate.disabled = isOneDay || scheduleFrequency.disabled
    scheduleEndDateLabel.textContent = 'End Date (schedule timezone)'
    scheduleDayPicker.hidden = !showDays

    scheduleDayInputs.forEach(input => {
      if (mode === 'weekdays') input.checked = ['1', '2', '3', '4', '5'].includes(input.value)
      input.disabled = mode === 'weekdays' || scheduleFrequency.disabled
    })

    if (mode === 'one') {
      scheduleCreationSummaryText.textContent = 'Creates 1 schedule on the selected date.'
    } else if (mode === 'range') {
      scheduleCreationSummaryText.textContent = 'Creates a schedule for every day in the date range.'
    } else if (mode === 'weekdays') {
      scheduleCreationSummaryText.textContent = 'Creates schedules every Monday–Friday in the date range.'
    } else {
      const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
      const selectedNames = scheduleDayInputs.filter(input => input.checked).map(input => names[Number(input.value)])
      scheduleCreationSummaryText.textContent = selectedNames.length
        ? `Creates schedules on ${selectedNames.join(', ')} in the date range.`
        : 'Select at least one day to create schedules on.'
    }
  }

  function resetScheduleForm() {
    scheduleForm.reset()
    document.getElementById('scheduleId').value = ''
    document.getElementById('scheduleModalTitle').textContent = 'Create Schedule'
    document.getElementById('scheduleDate').value = anchorDate
    scheduleToDate.value = anchorDate
    scheduleFrequency.value = 'one'
    document.getElementById('scheduleSequence').value = '1'
    document.getElementById('scheduleTimezone').value = 'America/New_York'
    plannedPaidHoursInput.value = '8'
    document.getElementById('scheduleEmployee').value = employeeFilter.value || ''
    scheduleFrequency.disabled = false
    setMessage(formMessage, '')
    updateScheduleFormState()
    updateScheduleFrequency()
  }

  function openSchedule(scheduleId = '') {
    resetScheduleForm()
    const schedule = schedules.find(item => item.id === scheduleId)

    if (schedule) {
      document.getElementById('scheduleModalTitle').textContent = 'Edit Schedule Entry'
      document.getElementById('scheduleId').value = schedule.id
      document.getElementById('scheduleEmployee').value = schedule.user_id
      document.getElementById('scheduleDate').value = schedule.shift_date
      scheduleToDate.value = schedule.shift_date
      scheduleFrequency.value = 'one'
      scheduleFrequency.disabled = true
      document.getElementById('scheduleSequence').value = String(schedule.shift_sequence)
      document.getElementById('scheduleTimezone').value = schedule.timezone || 'America/New_York'
      otherTypeSelect.value = schedule.is_absent
        ? 'absent'
        : schedule.is_leave
          ? 'leave'
          : schedule.is_rest_day
            ? 'rest_day'
            : schedule.is_holiday
              ? 'holiday'
              : ''
      leaveTypeSelect.value = schedule.leave_type || ''
      absenceTypeSelect.value = schedule.absence_type || ''
      openScheduleInput.checked = !schedule.is_leave && !schedule.is_absent && !schedule.is_rest_day && !schedule.is_holiday && !schedule.shift_start && !schedule.shift_end
      plannedPaidHoursInput.value = String((Number(schedule.planned_paid_minutes) || 480) / 60)
      document.getElementById('scheduleHolidayName').value = schedule.holiday_name || ''
      document.getElementById('scheduleNotes').value = schedule.notes || ''
      document.getElementById('scheduleStart').value = localTimeInputValue(schedule.shift_start, schedule.timezone)
      document.getElementById('scheduleEnd').value = localTimeInputValue(schedule.shift_end, schedule.timezone)
      updateScheduleFormState()
      updateScheduleFrequency()
    }

    openModal()
  }

  async function loadScheduleData() {
    schedulePage = 1
    const range = selectedRange()
    rangeLabel.textContent = formatRange(range)
    setLoading(refreshButton, true, 'Refreshing...', 'Refresh')
    setMessage(scheduleMessage, 'Loading schedule entries...')

    try {
      const [profileResult, teamResult, scheduleResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('user_id, full_name, employee_id, employment_status, is_agent, team_id, timezone')
          .order('full_name'),
        supabase
          .from('teams')
          .select('id, name, is_active')
          .order('name'),
        supabase
          .from('work_schedules')
          .select('id, user_id, team_id, shift_date, shift_sequence, shift_start, shift_end, timezone, status, is_rest_day, is_holiday, is_leave, is_absent, leave_type, leave_entitlement_label, absence_type, holiday_name, notes, planned_paid_minutes, updated_at, changed_at, changed_by, admin_override, leave_request:leave_requests!work_schedules_leave_request_id_fkey(leave_duration, leave_half, requested_leave_start, requested_leave_end, requested_leave_minutes, requested_schedule_timezone), attendance(id, schedule_id, clock_in, clock_out, billed_clock_out, voided_at)')
          .gte('shift_date', range.start)
          .lte('shift_date', range.end)
          .order('shift_date')
          .order('shift_sequence')
      ])

      if (profileResult.error) throw profileResult.error
      if (teamResult.error) throw teamResult.error
      if (scheduleResult.error) throw scheduleResult.error

      profiles = profileResult.data || []
      teams = teamResult.data || []
      schedules = scheduleResult.data || []
      populateFilters()
      renderSchedules()
      setMessage(scheduleMessage, `${schedules.length} schedule entr${schedules.length === 1 ? 'y' : 'ies'} loaded.`)
    } catch (error) {
      schedules = []
      renderSchedules()
      setMessage(scheduleMessage, errorMessage(error), 'error')
    } finally {
      setLoading(refreshButton, false, 'Refreshing...', 'Refresh')
    }
  }

  async function saveSchedule(event) {
    event.preventDefault()

    const scheduleId = document.getElementById('scheduleId').value || null
    const userId = document.getElementById('scheduleEmployee').value
    const shiftDate = document.getElementById('scheduleDate').value
    const startTime = document.getElementById('scheduleStart').value
    const endTime = document.getElementById('scheduleEnd').value
    const expectedOneDayEndDate = scheduleEndDate(shiftDate, startTime, endTime)
    const toDate = scheduleFrequency.value === 'one' ? expectedOneDayEndDate : scheduleToDate.value
    const sequence = Number(document.getElementById('scheduleSequence').value)
    const timezone = normalizeText(document.getElementById('scheduleTimezone').value) || 'America/New_York'
    const status = 'published'
    const otherType = otherTypeSelect.value
    const isRestDay = otherType === 'rest_day'
    const isHoliday = otherType === 'holiday'
    const isLeave = otherType === 'leave'
    const isAbsent = otherType === 'absent'
    const isOpenSchedule = openScheduleInput.checked
    const specialSubtype = isLeave ? leaveTypeSelect.value : isAbsent ? absenceTypeSelect.value : null
    const plannedPaidHours = Number(plannedPaidHoursInput.value)
    const plannedPaidMinutes = Math.round(plannedPaidHours * 60)
    const holidayName = normalizeText(document.getElementById('scheduleHolidayName').value) || null
    const notes = normalizeText(document.getElementById('scheduleNotes').value) || null
    const repeatWeekly = repeatWeeklyInput.checked
    const sourceDate = shiftDate
    const scheduleDates = scheduleId ? [shiftDate] : scheduleDatesForFrequency(shiftDate, toDate)

    if (!userId || !sourceDate || !Number.isInteger(sequence) || sequence < 1 || sequence > 99) {
      setMessage(formMessage, 'Employee, date, and a shift sequence from 1 to 99 are required.', 'error')
      return
    }

    if (!toDate || toDate < shiftDate) {
      setMessage(formMessage, 'Select an End Date that is on or after the Start Date.', 'error')
      return
    }

    if (scheduleFrequency.value === 'one' && toDate !== expectedOneDayEndDate) {
      setMessage(formMessage, 'One-day schedules must use the calculated same-day or overnight End Date.', 'error')
      return
    }

    if (!scheduleDates.length) {
      setMessage(formMessage, 'Select at least one day that falls within the date range.', 'error')
      return
    }

    if (isHoliday && !holidayName) {
      setMessage(formMessage, 'Enter the holiday name.', 'error')
      return
    }

    if (isLeave && !specialSubtype) {
      setMessage(formMessage, 'Select a leave type.', 'error')
      return
    }

    if (isAbsent && !specialSubtype) {
      setMessage(formMessage, 'Select an absent type.', 'error')
      return
    }

    if (isOpenSchedule && (
      !Number.isFinite(plannedPaidHours)
      || plannedPaidMinutes < 15
      || plannedPaidMinutes > 1440
    )) {
      setMessage(formMessage, 'Planned paid hours must be between 0.25 and 24.', 'error')
      return
    }

    if (!isRestDay && !isLeave && !isAbsent && !isOpenSchedule && (!startTime || !endTime)) {
      setMessage(formMessage, 'Shift start and end times are required.', 'error')
      return
    }

    setLoading(saveButton, true, 'Saving...', 'Save Schedule')
    setMessage(formMessage, 'Saving schedule entry...')

    try {
      let lastSavedSchedule = null
      for (const targetDate of scheduleDates) {
        const targetStart = isRestDay || isLeave || isAbsent || isOpenSchedule
          ? null
          : zonedDateTimeToIso(`${targetDate}T${startTime}`, timezone)
        const targetEndDate = scheduleEndDate(targetDate, startTime, endTime)
        const targetEnd = isRestDay || isLeave || isAbsent || isOpenSchedule
          ? null
          : zonedDateTimeToIso(`${targetEndDate}T${endTime}`, timezone)
        const rpcArgs = {
          p_schedule_id: scheduleId,
          p_user_id: userId,
          p_shift_date: targetDate,
          p_shift_sequence: sequence,
          p_timezone: timezone,
          p_status: status,
          p_schedule_type: otherType,
          p_subtype: specialSubtype,
          p_notes: notes
        }
        const { data: savedSchedule, error } = isLeave || isAbsent
          ? await supabase.rpc('workforce_admin_save_nonworking_schedule', {
              ...rpcArgs
            })
          : isOpenSchedule
            ? await supabase.rpc('workforce_admin_save_open_schedule', {
              p_schedule_id: scheduleId,
              p_user_id: userId,
              p_shift_date: targetDate,
              p_shift_sequence: sequence,
              p_timezone: timezone,
              p_status: status,
              p_notes: notes,
              p_planned_paid_minutes: plannedPaidMinutes
            })
          : await supabase.rpc('workforce_admin_save_schedule_and_repeat', {
              p_schedule_id: scheduleId,
              p_user_id: userId,
              p_shift_date: targetDate,
              p_shift_sequence: sequence,
              p_shift_start: targetStart,
              p_shift_end: targetEnd,
              p_timezone: timezone,
              p_status: status,
              p_is_rest_day: isRestDay,
              p_is_holiday: isHoliday,
              p_holiday_name: holidayName,
              p_notes: notes,
              p_repeat_weekly: repeatWeekly
            })
        if (error) throw error
        lastSavedSchedule = savedSchedule
      }

      const separateLeaveCreated = isLeave && scheduleId &&
        scheduleDates.length === 1 &&
        lastSavedSchedule?.id !== scheduleId
      setMessage(
        formMessage,
        separateLeaveCreated
          ? 'Attendance-linked work schedule preserved; leave saved as a separate sequence.'
          : repeatWeekly
          ? `${scheduleDates.length} schedule entr${scheduleDates.length === 1 ? 'y was' : 'ies were'} saved and added to weekly automation.`
          : `${scheduleDates.length} schedule entr${scheduleDates.length === 1 ? 'y' : 'ies'} saved successfully.`,
        'success'
      )
      anchorDate = sourceDate
      await loadScheduleData()
      window.setTimeout(closeModal, 600)
    } catch (error) {
      setMessage(formMessage, errorMessage(error), 'error')
    } finally {
      setLoading(saveButton, false, 'Saving...', 'Save Schedule')
    }
  }

  async function deleteSchedule(schedule, button) {
    const profile = profileById(schedule.user_id)
    const employeeName = profile?.full_name || 'this employee'
    const confirmed = window.confirm(
      `Delete ${employeeName}'s schedule for ${formatDate(schedule.shift_date)}? ` +
      'Schedules with attendance, payroll, leave, correction, or audit history cannot be deleted.'
    )

    if (!confirmed) return

    setLoading(button, true, 'Deleting...', 'Delete')
    setMessage(scheduleMessage, 'Deleting schedule entry...')

    try {
      const { error } = await supabase.rpc('workforce_admin_delete_schedule', {
        p_schedule_id: schedule.id
      })
      if (error) throw error

      await loadScheduleData()
      setMessage(scheduleMessage, 'Schedule entry deleted successfully.', 'success')
    } catch (error) {
      console.error('Schedule deletion failed:', error)
      setMessage(scheduleMessage, errorMessage(error), 'error')
      setLoading(button, false, 'Deleting...', 'Delete')
    }
  }

  async function initialize() {
    const access = await loadCurrentWorkforceAccess(supabase)

    if (!access.authenticated || access.is_admin !== true || !hasWorkforcePermission(access, 'manage_schedules')) {
      section.hidden = true
      return
    }

    const scheduleViewButton = document.getElementById('scheduleViewButton')
    if (scheduleViewButton) scheduleViewButton.hidden = false

    document.querySelectorAll('[data-schedule-close]').forEach(button => {
      button.addEventListener('click', closeModal)
    })
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeModal()
    })

    previousButton.addEventListener('click', async () => {
      anchorDate = viewSelect.value === 'month' ? addMonths(anchorDate, -1) : addDays(anchorDate, -7)
      await loadScheduleData()
    })
    todayButton.addEventListener('click', async () => {
      anchorDate = todayInTimeZone('America/New_York')
      await loadScheduleData()
    })
    nextButton.addEventListener('click', async () => {
      anchorDate = viewSelect.value === 'month' ? addMonths(anchorDate, 1) : addDays(anchorDate, 7)
      await loadScheduleData()
    })
    refreshButton.addEventListener('click', loadScheduleData)
    createButton.addEventListener('click', () => openSchedule())
    scheduleFrequency.addEventListener('change', updateScheduleFrequency)
    document.getElementById('scheduleDate').addEventListener('change', updateScheduleFrequency)
    ;['scheduleStart', 'scheduleEnd'].forEach(id => {
      const input = document.getElementById(id)
      input.addEventListener('change', updateScheduleFrequency)
      input.addEventListener('input', updateScheduleFrequency)
    })
    scheduleDayInputs.forEach(input => input.addEventListener('change', updateScheduleFrequency))
    viewSelect.addEventListener('change', loadScheduleData)
    teamFilter.addEventListener('change', () => {
      schedulePage = 1
      renderSchedules()
    })
    employeeFilter.addEventListener('change', () => {
      schedulePage = 1
      renderSchedules()
    })
    tablePreviousButton.addEventListener('click', () => {
      if (schedulePage <= 1) return
      schedulePage -= 1
      renderSchedules()
    })
    tableNextButton.addEventListener('click', () => {
      schedulePage += 1
      renderSchedules()
    })
    otherTypeSelect.addEventListener('change', () => {
      if (otherTypeSelect.value) openScheduleInput.checked = false
      updateScheduleFormState()
    })
    openScheduleInput.addEventListener('change', selectScheduleType)
    scheduleForm.addEventListener('submit', saveSchedule)

    await loadScheduleData()
  }

  initialize().catch(error => {
    console.error('Schedule management initialization failed:', error)
    setMessage(scheduleMessage, errorMessage(error), 'error')
  })
}
