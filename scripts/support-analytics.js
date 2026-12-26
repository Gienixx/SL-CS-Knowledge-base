import { loadSupportReports } from './support-reports.js?v=1'
import { showSourceDashboard } from './support-dashboard-frame.js?v=1'
let reports, dashboards, daily
const view = document.querySelector('#view')
function links(key, d, active) {
  return Object.entries(d.sections)
    .map(
      ([id, [label]]) =>
        '<a class="pill" ' +
        (id === active ? 'aria-current="page" ' : '') +
        'href="#' +
        key +
        '/' +
        id +
        '">' +
        label +
        '</a>',
    )
    .join('')
}
const palette = [
  '#3989dc',
  '#da5724',
  '#189b70',
  '#d38a0d',
  '#d74d80',
  '#9980ed',
]
const iso = (d) => new Date(d).toISOString().slice(0, 10)
const shift = (day, n) => iso(Date.parse(day) + 86400000 * n)
const number = (v) => parseFloat(String(v).replace(/[$,]/g, '')) || 0
const total = (rows, i) => rows.reduce((s, r) => s + number(r[i]), 0)
const dot = (i) =>
  '<i class="dot" style="background:' + palette[i % 6] + '"></i>'
function table(heads, rows) {
  return (
    '<div class="tablebox"><table><thead><tr>' +
    heads.map((v) => '<th>' + v + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (r) => '<tr>' + r.map((v) => '<td>' + v + '</td>').join('') + '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  )
}
function choices(parent, labels, active, callback) {
  const box = document.createElement('div')
  box.className = 'row'
  parent.append(box)
  labels.forEach((name, i) => {
    const b = document.createElement('button')
    b.innerHTML = name
    b.setAttribute('aria-pressed', i === active)
    b.onclick = () => callback(i)
    box.append(b)
  })
  return box
}
function chart(parent, title, heads, rows, cols, stack = false) {
  const host = document.createElement('section')
  host.className = 'panel chart'
  parent.append(host)
  let mode = stack ? 0 : 1
  const enabled = new Set(cols)
  function draw() {
    host.innerHTML = '<h2>' + title + '</h2>'
    const legend = choices(
      host,
      cols.map((c, i) => dot(i) + heads[c]),
      -1,
      (i) => {
        const c = cols[i]
        if (!enabled.has(c)) enabled.add(c)
        else if (enabled.size > 1) enabled.delete(c)
        draw()
      },
    )
    ;[...legend.children].forEach((b, i) => {
      if (enabled.has(cols[i])) b.removeAttribute('aria-pressed')
    })
    const types = ['Stacked bars', 'Grouped bars', 'Line', 'Area', 'Table']
    choices(host, types, mode, (i) => {
      mode = i
      draw()
    })
    if (mode === 4) {
      host.insertAdjacentHTML('beforeend', table(heads, rows))
      return
    }
    const series = cols.filter((c) => enabled.has(c))
    const max = Math.max(
      1,
      ...rows.map((r) =>
        mode === 0
          ? series.reduce((a, c) => a + number(r[c]), 0)
          : Math.max(...series.map((c) => number(r[c]))),
      ),
    )
    const info = document.createElement('div')
    info.className = 'meta'
    host.append(info)
    const describe = (r) =>
      r[0] + ' · ' + series.map((c) => heads[c] + ' ' + r[c]).join(' · ')
    info.textContent = describe(rows.at(-1))
    const plot = document.createElement('div')
    plot.className = 'plot'
    host.append(plot)
    const height = (v) => (number(v) * 94) / max
    if (mode === 2 || mode === 3) {
      const paths = series
        .map((c) => {
          const color = palette[cols.indexOf(c) % 6]
          const pts = rows.map((r, i) => [
            ((i + 0.5) * 1000) / rows.length,
            220 - height(r[c]) * 2.2,
          ])
          return (
            (mode === 3
              ? '<polygon fill="' +
                color +
                '" opacity=".18" points="' +
                pts[0][0] +
                ',220 ' +
                pts.join(' ') +
                ' ' +
                pts.at(-1)[0] +
                ',220"/>'
              : '') +
            '<polyline stroke="' +
            color +
            '" stroke-width="3" fill="none" points="' +
            pts.join(' ') +
            '"/>' +
            pts
              .map(
                ([x, y], i) =>
                  '<circle cx="' +
                  x +
                  '" cy="' +
                  y +
                  '" r="4" fill="' +
                  color +
                  '"><title>' +
                  describe(rows[i]) +
                  '</title></circle>',
              )
              .join('')
          )
        })
        .join('')
      plot.innerHTML =
        '<svg viewBox="0 0 1000 230" preserveAspectRatio="none">' +
        paths +
        '</svg>'
      plot.onmousemove = (e) =>
        (info.textContent = describe(
          rows[
            Math.min(
              rows.length - 1,
              Math.floor((e.offsetX * rows.length) / plot.clientWidth),
            )
          ] || rows[0],
        ))
    } else
      rows.forEach((r, i) => {
        const bar = document.createElement('div')
        bar.className = 'cluster'
        bar.title = describe(r)
        bar.onmouseenter = () => (info.textContent = bar.title)
        if (mode === 0)
          bar.style.cssText =
            'flex-direction:column-reverse;align-items:center;justify-content:flex-start'
        bar.innerHTML = series
          .map(
            (c) =>
              '<i style="height:' +
              height(r[c]) +
              '%;background:' +
              palette[cols.indexOf(c) % 6] +
              '"></i>',
          )
          .join('')
        if (rows.length <= 6 && String(r[0]).length < 14)
          bar.innerHTML += '<span>' + r[0] + '</span>'
        plot.append(bar)
      })
    if (rows.length > 6 || mode >= 2)
      host.insertAdjacentHTML(
        'beforeend',
        '<div class="meta">' + rows[0][0] + ' — ' + rows.at(-1)[0] + '</div>',
      )
  }
  draw()
}
const ranges = {}
function showReport(route) {
  const [key, id] = route.split('/'),
    cash = key === 'cashouts',
    prod = id === 'productivity'
  document.body.classList.toggle('cash', cash)
  const [date, note, base, groups] = reports[route]
  const outer = view.querySelector('.detail')
  const last = cash ? '2026-12-24' : '2026-12-25',
    first = cash ? '2026-09-27' : '2026-10-01'
  const state = (ranges[route] ??= {
    from: last,
    to: last,
    filter: null,
    group: 0,
    month: 0,
  })
  const timed = !['recons', 'churn'].includes(id)
  const single = state.from === last && state.to === last
  const records = daily[cash ? (prod ? 2 : 1) : 0].filter((r) => {
    const day = iso(r[0] + ' 2026 UTC')
    return day >= state.from && day <= state.to
  })
  function refresh() {
    showReport(route)
  }
  function range(a, b) {
    state.from = a
    state.to = b
    state.filter = null
    refresh()
  }
  outer.innerHTML =
    '<div class="row"><span class="meta">' + date + '</span></div>'
  const controls = document.createElement('section')
  controls.className = 'panel'
  outer.append(controls)
  if (timed) {
    const row = document.createElement('div')
    row.className = 'row'
    controls.append(row)
    for (const field of ['from', 'to']) {
      const label = document.createElement('label')
      label.innerHTML =
        field +
        '<input type="date" min="' +
        first +
        '" max="' +
        last +
        '" value="' +
        state[field] +
        '">'
      row.append(label)
      label.firstElementChild.onchange = (e) => {
        const v = e.target.value
        if (!v || v < first || v > last) return refresh()
        range(
          field === 'from' ? v : state.from > v ? v : state.from,
          field === 'to' ? v : state.to < v ? v : state.to,
        )
      }
    }
    controls.insertAdjacentHTML(
      'beforeend',
      '<div class="meta">Snapshot dates · US Eastern time · Presets end on ' +
        last +
        '</div>',
    )
    const options = cash
      ? [
          [
            'App',
            groups[1]?.[1][0] === 'App'
              ? groups[1][2]
              : reports['cashouts/volume'][3][1][2],
          ],
        ]
      : [
          ...reports['zendesk/volume'][3].map(([n, h, r]) => [
            n === 'Ticket drivers' ? 'Concern' : n,
            r,
          ]),
          ['Support member', reports['zendesk/productivity'][3][0][2]],
        ]
    options.forEach(([name, items], idx) => {
      const label = document.createElement('label')
      label.textContent = name
      const select = document.createElement('select')
      label.append(select)
      row.append(label)
      select.add(new Option('All ' + name.toLowerCase() + 's', ''))
      items.forEach((r, i) => select.add(new Option(r[0], i)))
      if (!cash && state.filter && state.filter[0] !== idx)
        select.disabled = true
      if (state.filter?.[0] === idx) select.value = state.filter[1]
      select.onchange = () => {
        state.filter = select.value === '' ? null : [idx, +select.value]
        refresh()
      }
    })
    const presets = cash
      ? [
          '‹',
          '›',
          'Yesterday',
          'This week',
          'Last week',
          'Last 7 days',
          'Last 14 days',
          'Last 30 days',
          'Month to date',
          'All data',
        ]
      : ['Yesterday', 'Last 7 days', 'Last 14 days', 'Full range', 'Reset all']
    choices(controls, presets, -1, (i) => {
      const p = presets[i],
        week = shift(last, -new Date(last).getUTCDay())
      if (i < 2 && cash) {
        const n = i ? 7 : -7
        const a = shift(state.from, n),
          b = shift(state.to, n)
        if (a >= first && b <= last) range(a, b)
        return
      }
      if (p === 'This week') return range(week, last)
      if (p === 'Last week') return range(shift(week, -7), shift(week, -1))
      if (p === 'Month to date') return range('2026-12-01', last)
      if (p.startsWith('Last '))
        return range(shift(last, 1 - parseInt(p.slice(5))), last)
      range(['All data', 'Full range'].includes(p) ? first : last, last)
    })
    if (cash)
      choices(
        controls,
        ['All apps', ...options[0][1].map((r) => r[0])],
        state.filter ? state.filter[1] + 1 : 0,
        (i) => {
          state.filter = i ? [0, i - 1] : null
          refresh()
        },
      )
  } else if (id === 'recons')
    choices(
      controls,
      [
        'All months',
        'Current month',
        'Previous month',
        '3 months',
        '6 months',
        'Year to date',
      ],
      state.month,
      (i) => {
        state.month = i
        refresh()
      },
    )
  else
    controls.innerHTML =
      'Sign-ups through Dec 24 · Inactivity sample from Sep 1 to Nov 24 · ET'
  function cards(metrics) {
    outer.insertAdjacentHTML(
      'beforeend',
      '<div class="metrics">' +
        metrics
          .map(
            ([name, value, desc], i) =>
              '<div class="metric">' +
              dot(i) +
              name +
              '<strong>' +
              value +
              '</strong><span class="meta">' +
              (desc || '') +
              '</span></div>',
          )
          .join('') +
        '</div>',
    )
  }
  function missing() {
    outer.insertAdjacentHTML(
      'beforeend',
      '<p>This breakdown is unavailable in the saved report. Choose another filter or return to the default date.</p>',
    )
  }
  function breakdown() {
    choices(
      outer,
      groups.map((g) => g[0]),
      state.group,
      (i) => {
        state.group = i
        state.col = null
        refresh()
      },
    )
    let [title, h, r, c = 1] = groups[state.group]
    if (id === 'recons') {
      const [start, end] = [
        [0, 8],
        [7, 8],
        [6, 7],
        [4, 7],
        [1, 7],
        [0, 8],
      ][state.month]
      r = r.slice(start, end)
      const t = groups[0][2].slice(start, end),
        n = total(t, 1),
        up = total(t, 3)
      cards([
        ['Flagged and sent', n],
        ['Increased', up],
        ['Share', ((100 * up) / n).toFixed(1) + '%'],
        ['Events added', total(t, 5)],
        ['Confirmed accounts', total(groups[1][2].slice(start, end), 2)],
      ])
    }
    const cols = h
      .map((v, i) => i)
      .filter((i) => i && !/solve$|reply$/i.test(h[i]))
    if (cols.length > 1)
      choices(
        outer,
        cols.map((i) => h[i]),
        cols.indexOf(state.col ?? c),
        (i) => {
          state.col = cols[i]
          refresh()
        },
      )
    chart(outer, title, h, r, [cols.includes(state.col) ? state.col : c])
    outer.insertAdjacentHTML('beforeend', table(h, r))
  }
  if (timed && !records.length) return missing()
  if (state.filter) {
    const [dim, i] = state.filter
    if (!cash && dim === 4 && single) {
      const [, h, items] = reports['zendesk/productivity'][3][0]
      outer.insertAdjacentHTML('beforeend', table(h, [items[i]]))
      return
    }
    if (cash && id === 'volume') {
      const rows = records.map((r) => [r[0], r[4 + i]])
      const app = groups[1][2][i][0]
      cards([[app, total(rows, 1)]])
      chart(outer, 'Processed by app', ['Date', app], rows.reverse(), [1])
      return
    }
    if (
      !single ||
      (cash && id === 'skips') ||
      (!cash && prod && dim !== 4) ||
      (!cash && !prod && dim === 4)
    )
      return missing()
    const [, heads, items] = groups[cash ? 1 : prod ? 0 : dim]
    const row = items[i]
    cards(heads.slice(1).map((h, j) => [h, row[j + 1]]))
    outer.insertAdjacentHTML('beforeend', table(heads, [row]))
    return
  }
  if (id === 'skips' && !single) return missing()
  if (id === 'recons') {
    outer.insertAdjacentHTML(
      'beforeend',
      '<p>Requests grouped by month. December covers only two requests through Dec 1.</p>',
    )
    breakdown()
    return
  }
  if (id === 'churn' || id === 'skips') {
    cards(base)
    outer.insertAdjacentHTML('beforeend', '<p>' + note + '</p>')
    breakdown()
    return
  }
  if (prod && !cash) {
    if (single) {
      cards(base)
      outer.insertAdjacentHTML('beforeend', '<p>' + note + '</p>')
      breakdown()
    } else {
      cards([['Solved', total(records, 3)]])
      chart(
        outer,
        'Solved tickets per day',
        ['Date', 'Solved'],
        records.map((r) => [r[0], r[3]]).reverse(),
        [1],
      )
      missing()
    }
    return
  }
  const sum = (i) => total(records, i)
  if (prod) {
    const byPerson = new Map(),
      byDate = new Map()
    for (const [day, member, ...counts] of records) {
      for (const [map, k] of [
        [byPerson, member],
        [byDate, day],
      ]) {
        if (!map.has(k)) map.set(k, [k, 0, 0, 0, 0])
        counts.forEach((v, i) => (map.get(k)[i + 1] += v))
      }
    }
    const heads = ['Day', 'Processed', 'Sent', 'Skipped', 'Manual']
    cards([
      ['Processed', sum(2)],
      ...heads
        .slice(2)
        .map((h, i) => [
          h,
          sum(i + 3),
          sum(2) ? ((100 * sum(i + 3)) / sum(2)).toFixed(1) + '%' : '',
        ]),
      ['Active members', byPerson.size],
    ])
    const members = [...byPerson.keys()]
    const memberRows = [...byDate.keys()].reverse().map(day => [
      day,
      ...members.map(member => total(records.filter(r => r[0] === day && r[1] === member), 2)),
    ])
    choices(outer, ['By member', 'By status'], state.productivityByStatus ? 1 : 0, i => {
      state.productivityByStatus = i === 1
      refresh()
    })
    chart(
      outer,
      'Processed per day',
      state.productivityByStatus ? heads : ['Day', ...members],
      state.productivityByStatus ? [...byDate.values()].reverse() : memberRows,
      state.productivityByStatus ? [2, 3, 4] : members.map((_, i) => i + 1),
      true,
    )
    const percent = (value, processed) => processed ? (100 * value / processed).toFixed(1) + '%' : '0.0%'
    const outcomeCells = counts => counts.slice(1).map(value => value + ' ' + percent(value, counts[0]))
    const mix = counts => '<span style="display:flex;width:145px;height:9px" aria-label="Sent, skipped, manual mix">' +
      counts.slice(1).map((value, i) => '<i style="width:' + percent(value, counts[0]) + ';background:' + palette[i] + '"></i>').join('') + '</span>'
    const activeDays = member => new Set(records.filter(r => r[1] === member && number(r[2]) > 0).map(r => r[0])).size
    const personRows = [...byPerson.values()].map(([member, ...counts]) => {
      const days = activeDays(member)
      return [member, counts[0], ...outcomeCells(counts), days, days ? (counts[0] / days).toFixed(1) : '0.0', mix(counts)]
    })
    const totals = [sum(2), sum(3), sum(4), sum(5)]
    outer.insertAdjacentHTML(
      'beforeend',
      '<h2>Each support member, whole period</h2>' +
        table(['Member', ...heads.slice(1), 'Active days', 'Avg per active day', 'Mix'],
          [...personRows, ['Total', totals[0], ...outcomeCells(totals), '', '', mix(totals)]]) +
        '<h2>Day by day, per support member</h2>' +
        table(['Day', 'Member', ...heads.slice(1), 'Mix'], records.map(([day, member, ...counts]) =>
          [day, member, counts[0], ...outcomeCells(counts), mix(counts)])) +
        '<h2>What the numbers mean</h2><p>Processed counts every Mixpanel Server Cashout Admin event by the member on that US Eastern day. Reopened cashouts processed again count each time. Sent means paid. Skipped means rejected. Manual means paid manually. Percentages use the processed total in the same row. Active days count days with at least one processed event. Average per active day is processed divided by active days.</p>' +
        '<h2>Assumptions and data gaps</h2><p>Mixpanel counts every admin action, so Productivity can exceed Daily Volume, which counts each cashout once. Requests without a Mixpanel event are excluded. Automatic payouts and the system source Tremendous are excluded from support members. App totals are available in this saved report, but app-by-member details are unavailable.</p>',
    )
    return
  }
  if (cash) {
    const peak = records.reduce((a, b) => (a[1] > b[1] ? a : b))
    cards([
      ['Total cashouts', sum(1)],
      ['Equal to 0', sum(2), 'First-time'],
      ['Greater than 0', sum(3), 'Repeat'],
      ['Average per day', Math.round(sum(1) / records.length)],
      ['Busiest day', peak[1], peak[0]],
    ])
    const heads = [
      'Day',
      'Total',
      'Equal to 0',
      'Greater than 0',
      'Eureka',
      'SurveySpin',
      'SurveyPop',
    ]
    choices(outer, ['= 0 / > 0', 'App'], state.group, (i) => {
      state.group = i
      refresh()
    })
    if (single) {
      outer.insertAdjacentHTML(
        'beforeend',
        '<p>' + reports['cashouts/volume'][1] + '</p>',
      )
      if (!state.group)
        chart(
          outer,
          'Pending Cashout Volume · Received',
          heads,
          [['Dec 24', total(groups[0][2], 1), ...groups[0][2].map(row => row[1])]],
          [2, 3],
          true,
        )
    }
    chart(
      outer,
      'Processed Pending Cashout',
      heads,
      [...records].reverse(),
      state.group ? [4, 5, 6] : [2, 3],
      true,
    )
    outer.insertAdjacentHTML('beforeend', table(heads, records))
    return
  }
  const heads = ['Day', 'New', 'Unsolved', 'Solved', 'One-touch', 'Reopened']
  cards([
    ...heads
      .slice(1)
      .map((h, i) => [
        h,
        sum(i + 1),
        i >= 3 && sum(3)
          ? Math.round((100 * sum(i + 1)) / sum(3)) + '% of solved'
          : '',
      ]),
    ['Open tickets', total(groups[0][2], 3), 'At last refresh'],
  ])
  chart(
    outer,
    'Tickets per day',
    heads,
    [...records].reverse(),
    [1, 2, 3, 4, 5],
  )
  outer.insertAdjacentHTML(
    'beforeend',
    '<h2>Daily table</h2>' + table(heads, records),
  )
  if (single) breakdown()
}
function render() {
  document.body.classList.remove('cash')
  const [key, id] = location.hash.slice(1).split('/')
  const d = Object.hasOwn(dashboards, key) ? dashboards[key] : null
  const section = d && Object.hasOwn(d.sections, id) ? d.sections[id] : null
  if (section) {
    view.innerHTML =
      '<a class="back" href="#overview">← Analytics Overview</a><p>' +
      d.title +
      '</p><h1 tabindex="-1">' +
      section[0] +
      '</h1><nav class="sections" aria-label="Dashboard sections">' +
      links(key, d, id) +
      '</nav><section class="panel detail"></section>'
    showSourceDashboard(view.querySelector('.detail'), key, id)
  } else {
    view.innerHTML =
      '<h1 tabindex="-1">Analytics Overview</h1><p>Start with Zendesk tickets or pending cashouts, then open the section you need.</p><div class="grid">' +
      Object.entries(dashboards)
        .map(
          ([key, d]) =>
            '<section class="panel"><h2>' +
            d.title +
            '</h2><p>' +
            d.description +
            '</p><div class="meta">' +
            d.date +
            '</div><div class="metrics">' +
            d.metrics
              .map(
                ([label, value, id]) =>
                  '<a class="metric" href="#' +
                  key +
                  '/' +
                  id +
                  '"><strong>' +
                  value +
                  '</strong>' +
                  label +
                  '</a>',
              )
              .join('') +
            '</div><nav class="sections" aria-label="' +
            d.title +
            ' sections">' +
            links(key, d) +
            '</nav></section>',
        )
        .join('') +
      '</div><footer>Saved reports · All dates are Eastern. Recon increase covers May–December 2026 as of Dec 1. Daily Volume and Skips use a different total from Productivity.</footer>'
  }
}

async function initialize() {
  try {
    ;({ reports, dashboards, daily } = await loadSupportReports())
    render()
    window.addEventListener('hashchange', () => {
      render()
      view.querySelector('h1').focus()
      window.scrollTo(0, 0)
    })
  } catch (error) {
    view.textContent = error.message
  }
}
initialize()
