export const leaveEntitlements = Object.freeze([
  ['incentive_q4_previous', 'Incentive VL Q4 (Previous Year)'],
  ['incentive_q1', 'Incentive VL Q1'],
  ['incentive_q2', 'Incentive VL Q2'],
  ['incentive_q3', 'Incentive VL Q3'],
  ['incentive_q4', 'Incentive VL Q4'],
  ['holiday_new_year', 'Holiday VL - New Year'],
  ['holiday_spring', 'Holiday VL - Spring'],
  ['holiday_thanksgiving', 'Holiday VL - Thanksgiving'],
  ['holiday_christmas', 'Holiday VL - Christmas'],
  ['holiday_new_years_eve', "Holiday VL - New Year's Eve"]
].map(([value, label]) => Object.freeze({ value, label })))

export function usesNamedLeaveEntitlements(workDate) {
  return /^\d{4}-\d{2}-\d{2}$/.test(workDate || '') && workDate >= '2027-01-01'
}

export function entitlementIdentity(value, workDate) {
  if (!usesNamedLeaveEntitlements(workDate) || !leaveEntitlements.some(option => option.value === value)) return null
  const year = Number(workDate.slice(0, 4))
  if (value === 'incentive_q4_previous') {
    return { code: 'incentive_q4', year: year - 1 }
  }
  return { code: value, year }
}

export function entitlementAvailability(value, workDate, userId, requests) {
  const identity = entitlementIdentity(value, workDate)
  if (!identity || !userId) return null
  const related = requests.filter(request => request.user_id === userId
    && request.entitlement_code === identity.code && request.entitlement_year === identity.year)
  if (related.some(request => request.status === 'pending')) return { label: 'Pending', disabled: true }
  if (related.some(request => request.status === 'approved')) return { label: 'Used', disabled: true }
  return { label: '', disabled: false }
}

export function specificLeaveLabel(request) {
  return request?.entitlement_label || ''
}
