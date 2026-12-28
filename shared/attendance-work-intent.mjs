export function workIntentLabel(row) {
  if (!row) return ''
  if (row.schedule_id) return row.work_intent === 'rest_day' ? 'Rest Day Work' : ''
  if (row.work_intent === 'unavailable') return 'Work intent unavailable'
  if (row.work_intent === 'additional') return 'Additional Work Session'
  if (row.work_intent === 'work_on_vl') return 'Work on VL'
  return 'Unscheduled'
}

// The existing log RPCs have fixed return types. Read only the new label column
// for already visible IDs, under the caller's attendance row policies.
export async function loadWorkIntents(client, rows) {
  const ids = [...new Set(rows.map(row => row.attendance_id || row.id).filter(Boolean))]
  const labels = new Map()
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100)
    try {
      const { data, error } = await client.from('attendance').select('id,work_intent').in('id', batch)
      if (error) throw error
      for (const row of data || []) labels.set(row.id, row.work_intent)
    } catch {
      for (const id of batch) labels.set(id, 'unavailable')
    }
  }
  return rows.map(row => ({ ...row, work_intent: labels.get(row.attendance_id || row.id) ?? row.work_intent }))
}

export function continuationOrigin(rows, today, yesterday, dateKey, now) {
  const last = rows.filter(row => row.clock_in && row.clock_out && !row.voided_at &&
    [today, yesterday].includes(row.work_date))
    .sort((a, b) => Date.parse(b.clock_out) - Date.parse(a.clock_out) || b.id.localeCompare(a.id))[0]
  if (!last || last.attendance_status !== 'present') return null
  if (!last.schedule_id && !['additional', 'work_on_vl'].includes(last.work_intent)) return null
  if (last.work_date === today || dateKey(new Date(last.clock_out)) === today) return last
  const shift = last.work_schedules
  return Date.parse(shift?.shift_start) < now && Date.parse(shift?.shift_end) > now ? last : null
}

export function clockInParameters(schedule, workOnVL, context) {
  return {
    p_schedule_id: schedule?.id ?? null,
    p_work_date: schedule?.shift_date ?? context.workDate,
    p_intent: schedule ? (schedule.is_rest_day ? 'rest_day' : 'scheduled')
      : workOnVL ? 'work_on_vl' : 'additional',
    p_context_id: schedule ? null : context.contextId
  }
}

export function dailyWorkedMinutes(rows, date, duration, now) {
  return rows.reduce((sum, row) =>
    row.work_date === date && row.clock_in && !row.voided_at ? sum + duration(row, now) : sum, 0)
}
