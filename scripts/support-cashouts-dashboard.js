// Source dashboard calculations and controls, scoped to the site component.
export function mountDashboard(document, window, location, history, addEventListener, localStorage, sourceData) {

const D = sourceData.data_0;
D.hourly = sourceData.data_1;  
D.carry = sourceData.data_2
D.pendingFlagged = sourceData.data_3;  
D.pvd = sourceData.data_4;   
D.S = sourceData.data_5;
D.T = sourceData.data_6;  
const ET = "America/New_York";
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const n0 = n => Math.round(n).toLocaleString("en-US");
const pc = (n, d) => d ? (n / d * 100).toFixed(1) + "%" : "0.0%";
const usd = c => "$" + (c / 100).toLocaleString("en-US", { maximumFractionDigits: 0 });
const usd2 = c => "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"], DAY = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const ms = s => Date.parse(s + "T00:00:00Z");
const addDays = (s, n) => new Date(ms(s) + n * 864e5).toISOString().slice(0, 10);
const dow = s => new Date(ms(s)).getUTCDay();
const sunday = s => addDays(s, -dow(s));
const diff = (a, b) => Math.round((ms(b) - ms(a)) / 864e5);
const fmtD = (s, w) => (w ? DAY[dow(s)] + ", " : "") + MON[+s.slice(5, 7) - 1] + " " + (+s.slice(8));
const fmtDY = s => fmtD(s) + ", " + s.slice(0, 4);
const todayET = () => new Date().toLocaleDateString("en-CA", { timeZone: ET });
const stampET = iso => new Date(iso).toLocaleString("en-US", { timeZone: ET, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET";
const MONTHS = ["May","June","July","August","September","October"];

const days = D.days, MIN = days[0], MAX = days[days.length - 1];
const di = new Map(days.map((d, i) => [d, i]));
const APPS = D.apps.slice(0, 3);
const COUNTRY = { US: "United States", GB: "United Kingdom", CA: "Canada", AU: "Australia", FR: "France", DE: "Germany", MX: "Mexico", NL: "Netherlands", ES: "Spain", PH: "Philippines", IN: "India", IE: "Ireland", NG: "Nigeria", Unknown: "Unknown" };
const ctryName = c => COUNTRY[c] || c;
const reasonName = r => r === "" ? "No reason recorded" : r.replace(/([a-z])([A-Z])/g, "$1 $2");
const CYCLE = ["--c1","--c2","--c3","--c4","--c5","--c6","--c7","--c8"];
const TOPAGENTS = ["Jerson", "Tristan", "Jean", "Arez", "Arby", "Gen", "Amora", "Ford"];
const OUT = [["S", "Sent", "--o-sent"], ["K", "Skipped", "--o-skipped"], ["M", "Manual", "--o-manual"], ["O", "Other", "--o-other"]];

 
const TODAY = todayET(), YEST = addDays(TODAY, -1);
const DEF = YEST < MAX ? (YEST < MIN ? MIN : YEST) : MAX;
const tabFromHash = () => ({ "#productivity": "productivity", "#recons": "recons", "#skips": "skips", "#churn": "churn" })[location.hash] || "volume";
const st = { tab: tabFromHash(), start: DEF, end: DEF, app: -1, vdim: "ft", pdim: "member", rm: "all", pv: { grp: "prov", meas: "cost", ct: "hbar", rng: "1m" }, sk: { top: 15, ct1: "hbar", ct2: "line", ct3: "line", ct4: "hbar", per4: "", gran: "month", slots2: null, slots3: null, r3: "" }, pend: "status", ct: { carry: "stacked", age: "grouped", pend: "stacked", vol: "stacked", cre: "stacked", prod: "stacked", rT: "grouped", rC: "grouped" } };

function quickRange(q) {
  const s = sunday(TODAY);
  if (q === "yest") return [YEST, YEST];
  if (q === "this") return [s, addDays(s, 6)];
  if (q === "last") return [addDays(s, -7), addDays(s, -1)];
  if (q === "7") return [addDays(YEST, -6), YEST];
  if (q === "14") return [addDays(YEST, -13), YEST];
  if (q === "30") return [addDays(YEST, -29), YEST];
  if (q === "mtd") { let f = TODAY.slice(0, 8) + "01"; if (f > YEST) f = YEST.slice(0, 8) + "01"; return [f, YEST]; }
  if (q === "all") return [MIN, MAX];
}
function setRange(a, b) { if (a > b) [a, b] = [b, a]; st.start = a; st.end = b; render(); }
function span() {  
  const a = st.start < MIN ? MIN : st.start, b = st.end > MAX ? MAX : st.end;
  return a > b ? null : [di.get(a), di.get(b)];
}
function dayList() { const s = span(); if (!s) return []; return days.slice(s[0], s[1] + 1); }

 
const tip = $("tip");
function showTip(e, html) {
  tip.innerHTML = html; tip.style.opacity = 1;
  const r = tip.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY + 14;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
  tip.style.left = Math.max(8, x) + "px"; tip.style.top = Math.max(8, y) + "px";
}
const hideTip = () => { tip.style.opacity = 0; };
document.addEventListener("mouseover", e => { const t = e.target.closest("[data-tip]"); if (t) showTip(e, t.dataset.tip); });
document.addEventListener("mousemove", e => { if (e.target.closest("[data-tip]") && tip.style.opacity === "1") showTip(e, e.target.closest("[data-tip]").dataset.tip); });
document.addEventListener("mouseout", e => { if (e.target.closest("[data-tip]") && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest("[data-tip]") === e.target.closest("[data-tip]"))) hideTip(); });
document.addEventListener("scroll", hideTip, true);



function chart(el, cats, series, type, opt) {
  opt = opt || {};
  const fm = opt.fmt || n0, n = cats.length;
  if (!n) { el.innerHTML = '<div class="empty">No data in this period.</div>'; return; }
  const add = opt.additive !== false, totals = cats.map((_, i) => series.reduce((a, s) => a + s.vals[i], 0));
  const cell = (s, i) => s.nul && s.nul[i] ? "–" : fm(s.vals[i]) + (s.sub ? ` <span class="pc">${esc(s.sub(i))}</span>` : "");
  if (type === "table") {
    el.innerHTML = '<div class="tablewrap scroll"><table><thead><tr><th>' + esc(opt.first || "Day") + '</th>' + series.map(s => `<th>${esc(s.name)}</th>`).join("") + (add && series.length > 1 ? "<th>Total</th>" : "") + (opt.extra || []).map(x => `<th>${esc(x.name)}</th>`).join("") + '</tr></thead><tbody>' +
      cats.map((c, i) => `<tr><td>${esc(c.title)}</td>${series.map(s => `<td>${cell(s, i)}</td>`).join("")}${add && series.length > 1 ? `<td>${fm(totals[i])}</td>` : ""}${(opt.extra || []).map(x => `<td>${(x.fmt || fm)(x.vals[i])}</td>`).join("")}</tr>`).join("") + '</tbody></table></div>';
    return;
  }
  const W = opt.W || 760, H = opt.H || 270, L = 44, R = 8, T = 10, B = opt.B || 30, iw = W - L - R, ih = H - T - B;
  const pf = i => opt.partial && opt.partial[i] ? ' fill-opacity="0.45" stroke="var(--ink-3)" stroke-dasharray="3 2"' : '';    
  const stackedMode = add && (type === "stacked" || type === "area");
  let mx = Math.max(1, ...(stackedMode ? totals : series.flatMap(s => s.vals)));
  const step = mx <= 5 ? 1 : (() => { const r = mx / 5, p = Math.pow(10, Math.floor(Math.log10(r))), q = r / p; return (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10) * p; })();
  mx = Math.ceil(mx / step) * step;
  const y = v => T + ih - v / mx * ih, bw = iw / n, cx = i => L + (i + 0.5) * bw;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "Chart")}">`;
  for (let v = 0; v <= mx; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fm(v)}</text>`;
  const k = series.length;
  if (type === "stacked" || type === "grouped") {
    const gw = Math.min(type === "stacked" ? 64 : 90, Math.max(2, bw - Math.min(4, bw * 0.2)));
    const sw = type === "grouped" ? Math.max(2, gw / k - 2) : gw;
    cats.forEach((c, i) => {
      let yy = T + ih;
      series.forEach((se, j) => {
        const h = se.vals[i] / mx * ih; if (h <= 0) return;
        if (type === "stacked") { yy -= h; s += `<rect x="${cx(i) - gw / 2}" y="${yy}" width="${gw}" height="${Math.max(h - (h > 3 ? 1 : 0), 1)}" rx="2" fill="var(${se.color})"${pf(i)}/>`; }
        else s += `<rect x="${cx(i) - gw / 2 + j * (gw / k)}" y="${y(se.vals[i])}" width="${sw}" height="${h}" rx="2" fill="var(${se.color})"${pf(i)}/>`;
      });
    });
  } else {
     
    const base = cats.map(() => 0);
    series.forEach(se => {
      const lo = base.slice(), hi = stackedMode && type === "area" ? se.vals.map((v, i) => base[i] + v) : se.vals.slice();
      if (type === "area") {
        const top = hi.map((v, i) => `${cx(i)},${y(v)}`).join(" "), bot = (stackedMode ? lo : lo.map(() => 0)).map((v, i) => `${cx(i)},${y(v)}`).reverse().join(" ");
        s += `<polygon points="${top} ${bot}" fill="var(${se.color})" fill-opacity="${stackedMode ? 0.85 : 0.35}"/>`;
      }
      const runs = []; let run = [];
      hi.forEach((v, i) => { if (se.nul && se.nul[i]) { if (run.length) runs.push(run); run = []; } else run.push([i, v]); });
      if (run.length) runs.push(run);
      if (type === "line" || !stackedMode) runs.forEach(r => { if (r.length > 1) s += `<polyline points="${r.map(p => `${cx(p[0])},${y(p[1])}`).join(" ")}" fill="none" stroke="var(${se.color})" stroke-width="${se.dash ? 2.5 : 2}"${se.dash ? ' stroke-dasharray="7 4"' : ''} stroke-linejoin="round"/>`; });
      if (type === "line" && n <= 40) runs.forEach(r => r.forEach(p => s += `<circle cx="${cx(p[0])}" cy="${y(p[1])}" r="3" fill="var(${se.color})" stroke="var(--surface)" stroke-width="1.5"/>`));
      if (stackedMode && type === "area") hi.forEach((v, i) => base[i] = v);
    });
  }
  const every = opt.rotate ? 1 : Math.max(1, Math.ceil(n / 12));
  cats.forEach((c, i) => {
    const rows = series.map(se => `<div class="tr"><span><i style="background:var(${se.color})"></i>${esc(se.name)}</span><b>${se.nul && se.nul[i] ? "none processed" : fm(se.vals[i]) + (se.sub ? " (" + esc(se.sub(i)) + ")" : "")}</b></div>`).join("");
    const tp = `<b>${esc(c.title)}</b>${rows}${add && k > 1 ? `<div class="tr"><span>Total</span><b>${fm(totals[i])}</b></div>` : ""}${(opt.extra || []).map(x => `<div class="tr"><span><i style="background:var(${x.color})"></i>${esc(x.name)}</span><b>${(x.fmt || fm)(x.vals[i])}</b></div>`).join("")}`;
    s += `<rect x="${L + i * bw}" y="${T}" width="${bw}" height="${ih}" fill="transparent" data-tip="${esc(tp)}"/>`;
    if (i % every === 0) s += opt.rotate ? `<text transform="rotate(-38 ${cx(i)} ${T + ih + 12})" x="${cx(i)}" y="${T + ih + 12}" text-anchor="end">${esc(c.label)}</text>` : `<text x="${cx(i)}" y="${H - 10}" text-anchor="middle">${esc(c.label)}</text>`;
  });
  el.innerHTML = s + "</svg>";
}
const dayCats = dl => dl.map(d => ({ label: dl.length <= 8 ? DAY[dow(d)] + " " + (+d.slice(8)) : fmtD(d), title: fmtD(d, true) }));
const TYPES = [["stacked", "Stacked bars"], ["grouped", "Grouped bars"], ["line", "Lines"], ["area", "Area"], ["table", "Table"]];
const TYPES2 = [["grouped", "Bars"], ["line", "Lines"], ["area", "Area"], ["table", "Table"]];
const legendHTML = series => series.map(s => `<span><i style="background:var(${s.color})${s.dash ? ";background:repeating-linear-gradient(90deg,var(" + s.color + ") 0 4px,transparent 4px 6px)" : ""}"></i>${esc(s.name)}</span>`).join("");
function seg(id, opts, cur, cb) {
  $(id).innerHTML = opts.map(o => `<button type="button" data-v="${o[0]}" aria-pressed="${o[0] === cur}">${esc(o[1])}</button>`).join("");
  $(id).querySelectorAll("button").forEach(b => b.onclick = () => { cb(b.dataset.v); render(); });
}
function appChips(id) {
  const s = span(); const cnt = [0, 0, 0];
  if (s) { if (st.tab === "volume") D.V.forEach(r => { if (r[0] >= s[0] && r[0] <= s[1] && r[1] < 3) cnt[r[1]] += r[6]; }); else (st.tab === "productivity" ? D.PE : D.P).forEach(r => { if (r[0] >= s[0] && r[0] <= s[1] && r[3] < 3) cnt[r[3]] += r[4]; }); }
  const all = cnt[0] + cnt[1] + cnt[2];
  $(id).innerHTML = [["All apps", all, -1]].concat(APPS.map((a, i) => [a, cnt[i], i])).map(c => `<button class="btn chip" data-a="${c[2]}" aria-pressed="${st.app === c[2]}"><span>${c[0]}</span><b>${n0(c[1])}</b></button>`).join("");
  $(id).querySelectorAll("button").forEach(b => b.onclick = () => { st.app = +b.dataset.a; render(); });
}

 
function creRows() { const s = span(); if (!s) return []; return D.cre.filter(r => r[0] >= s[0] && r[0] <= s[1] && (st.app < 0 || r[1] === st.app)); }
function volRows() { const s = span(); if (!s) return []; return D.V.filter(r => r[0] >= s[0] && r[0] <= s[1] && (st.app < 0 || r[1] === st.app)); }
 
function groupBy(rows, dim) {
  const m = new Map();
  const add = (k, name, r) => { let o = m.get(k); if (!o) { o = { name, total: 0, z: 0, g: 0, day: new Map() }; m.set(k, o); } o.total += r[6]; if (r[4] === 1) o.z += r[6]; else o.g += r[6]; o.day.set(r[0], (o.day.get(r[0]) || 0) + r[6]); };
  rows.forEach(r => {
    if (dim === "app") add(r[1], D.apps[r[1]], r);
    else if (dim === "plat") add(r[3], D.plat[r[3]], r);
    else if (dim === "ctry") add(r[2], D.ctry[r[2]], r);
    else if (dim === "reason") { const cs = D.combos[r[5]]; if (!cs.length) add("", "", r); else cs.forEach(c => add(c, c, r)); }
  });
  return [...m.values()].sort((a, b) => b.total - a.total);
}
function topWithOther(list, n) {
  if (list.length <= n) return list;
  const rest = list.slice(n), o = { name: "Other", total: 0, z: 0, g: 0, day: new Map(), other: true };
  rest.forEach(x => { o.total += x.total; o.z += x.z; o.g += x.g; x.day.forEach((v, k) => o.day.set(k, (o.day.get(k) || 0) + v)); });
  return list.slice(0, n).concat([o]);
}
const dimLabel = n => ({ app: "app", plat: "platform", ctry: "location", reason: "pending reason" })[n];
function dimName(dim, x) { return dim === "ctry" ? ctryName(x.name) : dim === "reason" ? reasonName(x.name) : x.name; }

function renderVolume() {
  appChips("vapps");
  const rows = volRows(), dl = dayList(), s = span();
  const tot = rows.reduce((a, r) => a + r[6], 0), z = rows.reduce((a, r) => a + (r[4] === 1 ? r[6] : 0), 0), g = tot - z;
  const perDay = dl.map(d => rows.filter(r => r[0] === di.get(d)).reduce((a, r) => a + r[6], 0));
  let best = -1; perDay.forEach((v, i) => { if (best < 0 || v > perDay[best]) best = i; });
  $("vtiles").innerHTML = [
    ["Total cashouts", tot, "Equal to 0 + Greater than 0", null],
    ["Equal to 0", z, pc(z, tot) + " of total (first-time)", "--c1"],
    ["Greater than 0", g, pc(g, tot) + " of total (repeat)", "--c2"],
    ["Average per day", dl.length ? tot / dl.length : 0, dl.length + (dl.length === 1 ? " day" : " days") + " in view", null],
    ["Busiest day", best >= 0 ? perDay[best] : 0, best >= 0 ? fmtD(dl[best], true) : "", null]
  ].map(t => `<div class="tile"><div class="k">${t[3] ? `<span class="dot" style="background:var(${t[3]})"></span>` : ""}${t[0]}</div><div class="v">${n0(t[1])}</div><div class="s">${esc(t[2])}</div></div>`).join("");

   
  const crows = creRows();
  seg("seg-vdim", [["ft", "= 0 / > 0"], ["app", "App"], ["plat", "Platform"], ["ctry", "Location"], ["reason", "Pending reason"]], st.vdim, v => st.vdim = v);
  seg("seg-vtype", TYPES, st.ct.vol === st.ct.cre ? st.ct.vol : "", v => { st.ct.vol = v; st.ct.cre = v; });
  const sel = (id, key) => { const e = $(id); e.innerHTML = TYPES.map(t => `<option value="${t[0]}"${t[0] === st.ct[key] ? " selected" : ""}>${esc(t[1])}</option>`).join(""); e.onchange = () => { st.ct[key] = e.value; render(); }; };
  sel("sel-vtype", "vol"); sel("sel-ctype", "cre");
  const mk = (rws, ftSeries) => {
    if (st.vdim === "ft") return ftSeries;
    let gl = topWithOther(groupBy(rws, st.vdim), st.vdim === "ctry" ? 7 : st.vdim === "reason" ? 7 : 8);
    let se = gl.map((x, i) => ({ name: dimName(st.vdim, x), color: x.other ? "--cother" : CYCLE[i % 8], vals: dl.map(d => x.day.get(di.get(d)) || 0) }));
    if (st.vdim === "app") se = se.filter(x => x.name !== "Other");
    return se;
  };
  const sumDay = (rws, d, f) => rws.filter(r => r[0] === di.get(d) && f(r)).reduce((a, r) => a + r[6], 0);
  const series = mk(rows, [{ name: "Equal to 0", color: "--c1", vals: dl.map(d => sumDay(rows, d, r => r[4] === 1)) },
                           { name: "Greater than 0", color: "--c2", vals: dl.map(d => sumDay(rows, d, r => r[4] === 0)) }]);
  const cseries = mk(crows, [{ name: "Equal to 0", color: "--c1", vals: dl.map(d => sumDay(crows, d, r => r[4] === 1)) }, { name: "Greater than 0", color: "--c2", vals: dl.map(d => sumDay(crows, d, r => r[4] === 0)) }]);
  const bys = st.vdim === "ft" ? "" : ", split by " + dimLabel(st.vdim);
  $("vsub").textContent = sourceData.text_7 + (st.vdim === "ft" ? ", Equal to 0 and Greater than 0 shown separately." : bys + ".");
  $("csub").textContent = sourceData.text_8 + (st.vdim === "ft" ? "." : bys + ".");
  const cz = dl.map(d => sumDay(crows, d, r => r[4] === 1)), cg = dl.map(d => sumDay(crows, d, r => r[4] === 0));
  const czT = cz.reduce((a, v) => a + v, 0), cgT = cg.reduce((a, v) => a + v, 0), cT = czT + cgT;
  const identHTML = (label, z, g) => { const t = z + g; return `<span>${label} <b>${n0(t)}</b></span><span><i style="background:var(--c1)"></i>Equal to 0 <b>${n0(z)}</b> (${pc(z, t)})</span><span><i style="background:var(--c2)"></i>Greater than 0 <b>${n0(g)}</b> (${pc(g, t)})</span>`; };
  $("cident").innerHTML = identHTML("Received", czT, cgT);
  $("vident").innerHTML = identHTML("Processed", z, g);
  const cextra = [{ name: "Equal to 0", color: "--c1", vals: cz }, { name: "Greater than 0", color: "--c2", vals: cg }];
  $("vlegend").innerHTML = legendHTML(series); $("clegend").innerHTML = legendHTML(cseries);
  $("vlegend").hidden = $("clegend").hidden = st.vdim === "ft";    
  const nt = $("vnote"); nt.hidden = st.vdim !== "reason"; nt.textContent = sourceData.text_9;
  chart($("vchart"), dayCats(dl), series, st.ct.vol, { additive: true, aria: "Processed Pending Cashout per day", W: 540, H: 300 });
  chart($("cchart"), dayCats(dl), cseries, st.ct.cre, { additive: true, aria: "Pending Cashout Volume per day", W: 540, H: 300, extra: st.vdim === "ft" ? [] : cextra });

   
  const blocks = [["app", "Per app", 8], ["plat", "Per platform", 8], ["ctry", "Per location", 10], ["reason", "Per pending reason", 40]];
  $("vbreak").innerHTML = blocks.map(b => {
    let gl = groupBy(rows, b[0]); gl = topWithOther(gl, b[2]);
    const mx = Math.max(1, ...gl.map(x => x.total));
    const body = gl.map(x => `<tr><td>${esc(dimName(b[0], x))}</td><td>${n0(x.total)}</td><td>${n0(x.z)}</td><td>${n0(x.g)}</td><td>${pc(x.total, tot)}</td><td class="barcell"><span class="bar" style="width:${Math.max(1, x.total / mx * 80)}px"></span></td></tr>`).join("") || `<tr><td colspan="6" class="empty">No data in this period.</td></tr>`;
    const sum = b[0] === "reason" ? "" : `<tfoot><tr><td>Total</td><td>${n0(tot)}</td><td>${n0(z)}</td><td>${n0(g)}</td><td>100%</td><td></td></tr></tfoot>`;
    return `<div class="panel"><h2 style="margin-bottom:6px">${b[1]}</h2>${b[0] === "reason" ? '<p class="vnote">Shares are of all cashouts; a cashout can have several reasons.</p>' : ""}<div class="tablewrap ${b[0] === "reason" ? "scroll" : ""}"><table><thead><tr><th>${b[1].replace("Per ", "")[0].toUpperCase() + b[1].replace("Per ", "").slice(1)}</th><th>Total</th><th>= 0</th><th>&gt; 0</th><th>Share</th><th></th></tr></thead><tbody>${body}</tbody>${sum}</table></div></div>`;
  }).join("");

   
  const hdr = `<thead><tr><th>Day</th><th>Total</th><th>Equal to 0</th><th>Greater than 0</th>${APPS.map(a => `<th>${a}</th>`).join("")}</tr></thead>`;
  const by = {}; rows.forEach(r => { const o = by[r[0]] || (by[r[0]] = { t: 0, z: 0, a: [0, 0, 0, 0] }); o.t += r[6]; if (r[4] === 1) o.z += r[6]; o.a[r[1]] += r[6]; });
  const body = dl.slice().reverse().map(d => { const o = by[di.get(d)] || { t: 0, z: 0, a: [0, 0, 0, 0] }; return `<tr><td>${fmtD(d, true)}</td><td>${n0(o.t)}</td><td>${n0(o.z)}</td><td>${n0(o.t - o.z)}</td>${o.a.slice(0, 3).map(v => `<td>${n0(v)}</td>`).join("")}</tr>`; }).join("");
  $("vdaily").innerHTML = hdr + `<tbody>${body}</tbody>`;
  renderPending();
  renderCarry();
  $("autoTo").textContent = fmtD(MAX); $("autoN").textContent = n0(D.auto); $("tremN").textContent = n0(D.tremendous);
}

 
const CARRY_ASOF_DAY = new Date(D.carry.asof).toLocaleDateString("en-CA", { timeZone: ET });
const hrs1 = v => v < 0 ? "–" : (Math.round(v * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function renderCarry() {
  const K = D.carry, by = new Map();
  K.rows.forEach(r => { if (st.app >= 0 && r[1] !== st.app) return; let o = by.get(r[0]); if (!o) { o = [0, 0, 0, 0, 0, 0]; by.set(r[0], o); } for (let i = 0; i < 6; i++) o[i] += r[i + 2]; });
  const cd = dayList().filter(d => d >= K.first && d <= K.last);
  const Z = [0, 0, 0, 0, 0, 0], g = d => by.get(d) || Z;               
  const final = d => addDays(d, 1) < CARRY_ASOF_DAY;                     
  const sel = (id, key, list) => { const e = $(id); e.innerHTML = list.map(t => `<option value="${t[0]}"${t[0] === st.ct[key] ? " selected" : ""}>${esc(t[1])}</option>`).join(""); e.onchange = () => { st.ct[key] = e.value; render(); }; };
  sel("sel-kytype", "carry", TYPES); sel("sel-kyage", "age", TYPES2);
  $("carrynote").textContent = sourceData.text_10;
  if (!cd.length) { $("carrychart").innerHTML = $("carryage").innerHTML = '<div class="empty">No carry-over data for these dates.</div>'; $("carrytiles").innerHTML = ""; $("carrylegend").innerHTML = ""; $("agenote").textContent = ""; $("carryfoot").textContent = ""; return; }
  const cats = cd.map((d, i) => ({ label: dayCats(cd)[i].label, title: fmtD(d, true) + (final(d) ? "" : " (not final)") }));
  const partial = cd.map(d => !final(d));
  const col = j => cd.map(d => g(d)[j]);
  const series = [{ name: "Processed the next day", color: "--c3", vals: col(2) }, { name: "Processed 2+ days later", color: "--c4", vals: col(3) }, { name: "Still pending", color: "--c8", vals: col(4) }];
  const ageH = cd.map(d => { const o = g(d), n = o[2] + o[3]; return n ? o[5] / n / 3600 : -1; });
  const extra = [{ name: "Created that day", color: "--ink-3", vals: col(0) },
                 { name: "Carried over, % of created", color: "--ink-3", vals: cd.map(d => g(d)[0] ? g(d)[1] / g(d)[0] * 100 : 0), fmt: v => v.toFixed(1) + "%" },
                 { name: "Average age (hours)", color: "--c7", vals: ageH, fmt: hrs1 }];
  $("carrylegend").innerHTML = legendHTML(series) + (partial.some(Boolean) ? '<span><i class="keyfade"></i>Faded, dashed = not final (next day not finished)</span>' : "");
  chart($("carrychart"), cats, series, st.ct.carry, { additive: true, aria: "Carried-over requests per day", W: 640, H: 280, extra, partial, first: "Day created" });
  const ageSeries = [{ name: "Average age (hours)", color: "--c7", vals: ageH.map(v => Math.max(v, 0)), nul: ageH.map(v => v < 0) }];
  chart($("carryage"), cats, ageSeries, st.ct.age, { additive: false, fmt: hrs1, aria: "Average age of carried-over requests per day, hours", W: 640, H: 200, partial, first: "Day created" });
  $("agenote").textContent = sourceData.text_11;
   
  const sum = (ds, j) => ds.reduce((a, d) => a + g(d)[j], 0);
  const fin = cd.filter(final), use = fin.length ? fin : cd, soFar = fin.length ? "" : ", so far (day not final)";
  const tc = sum(cd, 0), tk = sum(cd, 1), n = cd.length;
  const un = sum(use, 2), uk = sum(use, 1), ua = sum(use, 5), up = sum(use, 2) + sum(use, 3);
  const tiles = [
    ["Average created per day", n0(tc / n), n + (n === 1 ? " day" : " days") + " in view", null],
    ["Average carried over per day", n0(tk / n), pc(tk, tc) + " of created", "--c4"],
    ["Processed the next day", uk ? pc(un, uk) : "n/a", uk ? n0(un) + " of " + n0(uk) + " carried over" + soFar : "nothing carried over", "--c3"],
    ["Average age, carried over", up ? hrs1(ua / up / 3600) + " h" : "n/a", up ? "created to processed, " + n0(up) + " requests" + soFar : "none processed yet", "--c7"],
    ["Still pending", n0(sum(cd, 4)), "carried over, not processed yet", "--c8"]
  ];
  $("carrytiles").innerHTML = tiles.map(t => `<div class="tile"><div class="k">${t[3] ? `<span class="dot" style="background:var(${t[3]})"></span>` : ""}${t[0]}</div><div class="v">${t[1]}</div><div class="s">${esc(t[2])}</div></div>`).join("");
  $("carryfoot").textContent = "Pulled " + stampET(K.asof) + sourceData.text_12;
}

 
const hourShort = h => h === 0 ? "12a" : h < 12 ? h + "a" : h === 12 ? "12p" : (h - 12) + "p";
const hourLong = h => { const f = x => (x % 12 || 12) + (x % 24 < 12 ? " AM" : " PM"); return f(h) + " to " + f(h + 1) + " ET"; };
function renderPending() {
  const P = D.hourly, a = st.start, b = st.end;
  const rows = P.rows.filter(r => r[0] >= a && r[0] <= b && (st.app < 0 || r[2] === st.app));
  const hrs = [...Array(24).keys()];
  const col = (f) => hrs.map(h => rows.filter(r => r[1] === h && f(r)).reduce((s, r) => s + r[5], 0));
  const pH = col(r => r[4] === 0), dH = col(r => r[4] === 1), zH = col(r => r[3] === 1), gH = col(r => r[3] === 0), tH = hrs.map(h => pH[h] + dH[h]);
  const sm = x => x.reduce((s, v) => s + v, 0), tot = sm(tH), pend = sm(pH), z = sm(zH), g = sm(gH);
  let best = -1; tH.forEach((v, h) => { if (v > 0 && (best < 0 || v > tH[best])) best = h; });
  const dates = [...new Set(P.rows.map(r => r[0]))].sort();
  seg("seg-hptype", TYPES, st.ct.pend, v => st.ct.pend = v);
  seg("seg-hpdim", [["status", "Not processed / processed"], ["ft", "= 0 / > 0"], ["all", "Combined"]], st.pend, v => st.pend = v);
  $("pendnote").textContent = sourceData.text_13 + stampET(P.asof) + sourceData.text_14;
  $("pendtiles").innerHTML = [["Created", tot, "requests in the selected dates", null], ["Still not processed", pend, pc(pend, tot) + " of created", "--c2"], ["Equal to 0", z, pc(z, tot) + " (first-time)", "--c1"], ["Greater than 0", g, pc(g, tot) + " (repeat)", "--c4"], ["Busiest hour", best >= 0 ? tH[best] : 0, best >= 0 ? hourLong(best) : "none"]]
    .map(t => `<div class="tile"><div class="k">${t[3] ? `<span class="dot" style="background:var(${t[3]})"></span>` : ""}${t[0]}</div><div class="v">${n0(t[1])}</div><div class="s">${esc(t[2])}</div></div>`).join("");
  const series = st.pend === "status" ? [{ name: "Already processed", color: "--c1", vals: dH }, { name: "Still not processed", color: "--c2", vals: pH }]
    : st.pend === "ft" ? [{ name: "Equal to 0", color: "--c1", vals: zH }, { name: "Greater than 0", color: "--c4", vals: gH }] : [{ name: "All created", color: "--c3", vals: tH }];
  $("pendlegend").innerHTML = legendHTML(series);
  if (!tot) $("pendchart").innerHTML = '<div class="empty"><b>No requests in this period.</b><p>The hourly data covers ' + fmtDY(dates[0]) + " to " + fmtDY(dates[dates.length - 1]) + ". Pick dates inside that range.</p></div>";
  else chart($("pendchart"), hrs.map(h => ({ label: hourShort(h), title: hourLong(h) })), series, st.ct.pend, { additive: true, first: "Hour (ET)", aria: "Cashouts created per hour" });
  $("pendfoot").textContent = sourceData.text_15 + dates[dates.length - 1].slice(5) .replace("-", "/") + sourceData.text_16;
}

 
function prodRows() { const s = span(); if (!s) return []; return D.PE.filter(r => r[0] >= s[0] && r[0] <= s[1] && (st.app < 0 || r[3] === st.app)); }   
function skipRows() { const s = span(); if (!s) return []; return D.P.filter(r => r[0] >= s[0] && r[0] <= s[1] && (st.app < 0 || r[3] === st.app)); }   
const agentColor = a => { const i = TOPAGENTS.indexOf(a); return i >= 0 ? CYCLE[i] : "--cother"; };
function renderProductivity() {
  appChips("papps");
  const rows = prodRows(), dl = dayList();
  const stTot = { S: 0, K: 0, M: 0, O: 0 }; rows.forEach(r => stTot[r[2]] += r[4]);
  const tot = stTot.S + stTot.K + stTot.M + stTot.O;
  const members = new Set(rows.map(r => D.agents[r[1]]));
  $("ptiles").innerHTML = [
    ["Processed", tot, "all support members", null],
    ["Sent", stTot.S, pc(stTot.S, tot), "--o-sent"], ["Skipped", stTot.K, pc(stTot.K, tot), "--o-skipped"], ["Manual", stTot.M, pc(stTot.M, tot), "--o-manual"],
    ["Active members", members.size, dl.length + (dl.length === 1 ? " day" : " days") + " in view", null]
  ].map(t => `<div class="tile"><div class="k">${t[3] ? `<span class="dot" style="background:var(${t[3]})"></span>` : ""}${t[0]}</div><div class="v">${n0(t[1])}</div><div class="s">${esc(t[2])}</div></div>`).join("");

   
  const mm = new Map();
  rows.forEach(r => { const a = D.agents[r[1]]; let o = mm.get(a); if (!o) { o = { a, S: 0, K: 0, M: 0, O: 0, days: new Set(), day: new Map() }; mm.set(a, o); } o[r[2]] += r[4]; o.days.add(r[0]); o.day.set(r[0], (o.day.get(r[0]) || 0) + r[4]); });
  const list = [...mm.values()].map(o => Object.assign(o, { t: o.S + o.K + o.M + o.O })).sort((a, b) => b.t - a.t);
  const cell = (v, t) => `${n0(v)}<span class="pc">${pc(v, t)}</span>`;
  $("ptable").innerHTML = `<thead><tr><th>Member</th><th>Processed</th><th>Sent</th><th>Skipped</th><th>Manual</th><th>Active days</th><th>Avg per active day</th><th>Mix</th></tr></thead><tbody>` +
    (list.map(o => `<tr><td><span class="nm"><span class="dot" style="background:var(${agentColor(o.a)})"></span>${esc(o.a)}</span></td><td>${n0(o.t)}</td><td>${cell(o.S, o.t)}</td><td>${cell(o.K, o.t)}</td><td>${cell(o.M, o.t)}</td><td>${o.days.size}</td><td>${(o.t / o.days.size).toFixed(1)}</td><td>${mix(o)}</td></tr>`).join("") || `<tr><td colspan="8" class="empty">No data in this period.</td></tr>`) +
    `</tbody><tfoot><tr><td>Total</td><td>${n0(tot)}</td><td>${cell(stTot.S, tot)}</td><td>${cell(stTot.K, tot)}</td><td>${cell(stTot.M, tot)}</td><td></td><td></td><td></td></tr></tfoot>`;

   
  seg("seg-pdim", [["member", "By member"], ["status", "By status"]], st.pdim, v => st.pdim = v);
  let series;
  if (st.pdim === "member") series = list.map(o => ({ name: o.a, color: agentColor(o.a), vals: dl.map(d => o.day.get(di.get(d)) || 0) }));
  else series = OUT.map(o => ({ name: o[1], color: o[2], vals: dl.map(d => rows.filter(r => r[0] === di.get(d) && r[2] === o[0]).reduce((a, r) => a + r[4], 0)) })).filter(s => s.vals.some(v => v));
  $("plegend").innerHTML = legendHTML(series);
  seg("seg-ptype", TYPES, st.ct.prod, v => st.ct.prod = v);
  chart($("pchart"), dayCats(dl), series, st.ct.prod, { additive: true, aria: "Processed per day" });

   
  const dd = new Map(); rows.forEach(r => { const k = r[0] + "|" + r[1]; let o = dd.get(k); if (!o) { o = { d: r[0], a: D.agents[r[1]], S: 0, K: 0, M: 0, O: 0 }; dd.set(k, o); } o[r[2]] += r[4]; });
  const dl2 = [...dd.values()].map(o => Object.assign(o, { t: o.S + o.K + o.M + o.O })).sort((a, b) => b.d - a.d || b.t - a.t);
  $("pdaily").innerHTML = `<thead><tr><th>Day</th><th>Member</th><th>Processed</th><th>Sent</th><th>Skipped</th><th>Manual</th><th>Mix</th></tr></thead><tbody>` +
    (dl2.map(o => `<tr><td>${fmtD(days[o.d], true)}</td><td><span class="nm"><span class="dot" style="background:var(${agentColor(o.a)})"></span>${esc(o.a)}</span></td><td>${n0(o.t)}</td><td>${cell(o.S, o.t)}</td><td>${cell(o.K, o.t)}</td><td>${cell(o.M, o.t)}</td><td>${mix(o)}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">No data in this period.</td></tr>`) + `</tbody>`;
}
function mix(o) {
  const t = o.S + o.K + o.M + o.O || 1;
  const tp = `<b>${esc(o.a)}</b><div class="tr"><span><i style="background:var(--o-sent)"></i>Sent</span><b>${pc(o.S, t)}</b></div><div class="tr"><span><i style="background:var(--o-skipped)"></i>Skipped</span><b>${pc(o.K, t)}</b></div><div class="tr"><span><i style="background:var(--o-manual)"></i>Manual</span><b>${pc(o.M, t)}</b></div>`;
  return `<div class="mini" data-tip="${esc(tp)}">` + [["S", "--o-sent"], ["K", "--o-skipped"], ["M", "--o-manual"], ["O", "--o-other"]].filter(x => o[x[0]]).map(x => `<div style="flex:${o[x[0]]};background:var(${x[1]})"></div>`).join("") + `</div>`;
}

 
const FULLMON = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const mAdd = (m, k) => { const t = (+m.slice(0, 4)) * 12 + (+m.slice(5) - 1) + k; return Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0"); };
const mLabel = m => FULLMON[+m.slice(5) - 1] + " " + m.slice(0, 4);
function rQuick(q) {  
  const cur = TODAY.slice(0, 7), out = [];
  if (q === "cur") return [cur];
  if (q === "prev") return [mAdd(cur, -1)];
  if (q === "3" || q === "6") { for (let k = +q; k >= 1; k--) out.push(mAdd(cur, -k)); return out; }
  if (q === "ytd") { for (let m = cur.slice(0, 4) + "-01"; m <= cur; m = mAdd(m, 1)) out.push(m); return out; }
  return Object.keys(D.recon);
}
function renderRecons() {
  document.querySelectorAll("[data-rq]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.rq === st.rm)));
  const curM = TODAY.slice(0, 7), first = Object.keys(D.recon)[0];
  $("lflFrom").textContent = fmtDY(D.reconFirstCents) + " onward";
  $("gapFrom").textContent = fmtDY(D.reconFirstCents);
  $("rdefs").textContent = "Current month = " + mLabel(curM) + " so far. Previous month = " + mLabel(mAdd(curM, -1)) + ". 3 months and 6 months = the last 3 or 6 full months before this month (" + mLabel(mAdd(curM, -3)) + " to " + mLabel(mAdd(curM, -1)) + "; " + mLabel(mAdd(curM, -6)) + " to " + mLabel(mAdd(curM, -1)) + "). Year to date = Jan 1 to now. Recon data only starts in " + mLabel(first) + ". Months are US Eastern time.";
  const want = rQuick(st.rm), have = Object.keys(D.recon).filter(m => want.includes(m));
  const none = !have.length;
  ["rtiles", "rgrid", "rlfl"].forEach(id => $(id).hidden = none);
  $("rempty").hidden = !none;
  if (none) {
    const pend = want.map(m => D.pendingFlagged[m] ? D.pendingFlagged[m] + " requests were flagged in " + mLabel(m) + " but none had been sent yet at the last update." : "").filter(Boolean).join(" ");
    $("rempty").innerHTML = "<b>No flagged-and-sent data yet for " + (want.length === 1 ? mLabel(want[0]) : "these months") + "</b><p>" + esc(pend || "There are no flagged and sent requests in this period yet.") + " Pick another period.</p>";
    renderProv(want);
    return;
  }
  const rangeTxt = have.length === 1 ? mLabel(have[0]) : mLabel(have[0]) + " to " + mLabel(have[have.length - 1]);
  const ms_ = have, R = ms_.map(m => D.recon[m]);
  const lab = ms_.map(m => ({ short: MON[+m.slice(5) - 1], full: mLabel(m) }));
  const sum = k => R.reduce((a, r) => a + (r[k] || 0), 0);
  const rcats = lab.map(l => ({ label: l.short, title: l.full }));
  const nT = sum("n"), upT = sum("up");
  $("rtiles").innerHTML = [
    ["Flagged and sent", nT, rangeTxt + ", cashouts", null],
    ["Total recon went up after", upT, pc(upT, nT) + " of flagged and sent", "--c1"],
    ["Recon events added", sum("add"), "total recon count, after the request", null],
    ["Accounts with confirmed recon today", sum("conf_users"), pc(sum("conf_users"), sum("users")) + " of accounts", "--c3"],
    ["Confirmed share of recon $", pc(sum("conf_cents"), sum("tot_cents")), usd(sum("conf_cents")) + " confirmed of " + usd(sum("tot_cents")) + " on file today", "--c3"]
  ].map((t, i) => `<div class="tile"><div class="k">${t[3] ? `<span class="dot" style="background:var(${t[3]})"></span>` : ""}${t[0]}</div><div class="v">${i === 4 ? t[1] : n0(t[1])}</div><div class="s">${esc(t[2])}</div></div>`).join("");

  seg("seg-rtypeT", TYPES2, st.ct.rT, v => st.ct.rT = v);
  chart($("rchartT"), rcats, [{ name: "Flagged and sent", color: "--cother", vals: R.map(r => r.n) }, { name: "Total recon went up after", color: "--c1", vals: R.map(r => r.up) }], st.ct.rT, { additive: false, first: "Month", W: 520, H: 230, aria: "Total recon by month" });
  $("rlegT").innerHTML = legendHTML([{ name: "Flagged and sent", color: "--cother" }, { name: "Total recon went up after", color: "--c1" }]);
  $("rtableT").innerHTML = `<thead><tr><th>Month</th><th>Flagged and sent</th><th>Accounts</th><th>Went up after</th><th>Share</th><th>Added</th></tr></thead><tbody>` +
    ms_.map((m, i) => { const r = R[i]; return `<tr><td>${lab[i].short} ${ms_[i].slice(0, 4)}</td><td>${n0(r.n)}</td><td>${n0(r.users)}</td><td>${n0(r.up)}</td><td>${pc(r.up, r.n)}</td><td>${n0(r.add)}</td></tr>`; }).join("") +
    `</tbody><tfoot><tr><td>Total</td><td>${n0(nT)}</td><td>${n0(sum("users"))}</td><td>${n0(upT)}</td><td>${pc(upT, nT)}</td><td>${n0(sum("add"))}</td></tr></tfoot>`;

  seg("seg-rtypeC", TYPES2, st.ct.rC, v => st.ct.rC = v);
  chart($("rchartC"), rcats, [{ name: "Accounts", color: "--cother", vals: R.map(r => r.users) }, { name: "Accounts with confirmed recon today", color: "--c3", vals: R.map(r => r.conf_users) }], st.ct.rC, { additive: false, first: "Month", W: 520, H: 230, aria: "Confirmed recon by month" });
  $("rlegC").innerHTML = legendHTML([{ name: "Accounts", color: "--cother" }, { name: "Accounts with confirmed recon today", color: "--c3" }]);
  $("rtableC").innerHTML = `<thead><tr><th>Month</th><th>Accounts</th><th>Confirmed today</th><th>Share</th><th>Confirmed $</th><th>Went up after</th></tr></thead><tbody>` +
    ms_.map((m, i) => { const r = R[i]; return `<tr><td>${lab[i].short} ${ms_[i].slice(0, 4)}</td><td>${n0(r.users)}</td><td>${n0(r.conf_users)}</td><td>${pc(r.conf_users, r.users)}</td><td>${usd(r.conf_cents)}</td><td>${r.lfl ? `${n0(r.lfl_conf_up)} of ${n0(r.lfl)} <span class="pc">partial</span>` : '<span class="gap">Gap</span>'}</td></tr>`; }).join("") +
    `</tbody><tfoot><tr><td>Total</td><td>${n0(sum("users"))}</td><td>${n0(sum("conf_users"))}</td><td>${pc(sum("conf_users"), sum("users"))}</td><td>${usd(sum("conf_cents"))}</td><td></td></tr></tfoot>`;

  const L = {}; ["lfl", "lfl_tot_up", "lfl_conf_up", "lfl_tot_add", "lfl_conf_add"].forEach(k => L[k] = R.reduce((a, r) => a + (r[k] || 0), 0));
  $("rlfl").hidden = !L.lfl;
  $("lfl").innerHTML = [
    [n0(L.lfl), "flagged and sent requests with both values saved"],
    [n0(L.lfl_tot_up) + " (" + pc(L.lfl_tot_up, L.lfl) + ")", "total recon $ went up after"],
    [n0(L.lfl_conf_up) + " (" + pc(L.lfl_conf_up, L.lfl) + ")", "confirmed recon $ went up after"],
    [usd2(L.lfl_tot_add), "total recon $ added"],
    [usd2(L.lfl_conf_add), "confirmed recon $ added"]
  ].map(x => `<div><b>${x[0]}</b><span>${x[1]}</span></div>`).join("");
  renderProv(want);
}

 
const PVTYPES = [["hbar", "Bars"], ["stacked", "Columns"], ["table", "Table"]];
const PVRANGES = [["7d", "Last 7 days"], ["1m", "Last month"], ["3m", "Last 3 months"], ["6m", "Last 6 months"], ["all", "All"]];
 
function addMonthsD(s, k) {
  const t = (+s.slice(0, 4)) * 12 + (+s.slice(5, 7) - 1) + k, y = Math.floor(t / 12), mo = t % 12 + 1;
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return y + "-" + String(mo).padStart(2, "0") + "-" + String(Math.min(+s.slice(8), dim)).padStart(2, "0");
}
 
function pvWindow(q) {
  const V = D.pvd, last = V.last, first = V.first;
  let a = first;
  if (q === "7d") a = addDays(last, -6);
  else if (q === "1m" || q === "3m" || q === "6m") a = addMonthsD(addDays(last, 1), -({ "1m": 1, "3m": 3, "6m": 6 })[q]);
  if (a < first) a = first;
  return [a, last];
}
function renderProv() {
  const pv = st.pv, V = D.pvd, g = pv.grp, usdc = c => "$" + Math.round(c / 100).toLocaleString("en-US");
  seg("seg-pvtype", PVTYPES, pv.ct, v => pv.ct = v);
  seg("seg-pvrange", PVRANGES, pv.rng, v => pv.rng = v);
  seg("seg-pvgrp", [["prov", "By provider"], ["buyer", "By buyer"]], g, v => pv.grp = v);
  seg("seg-pvmeas", [["cost", "Bar = cost ($)"], ["count", "Bar = count"]], pv.meas, v => pv.meas = v);
  const w = pvWindow(pv.rng), d0 = diff(V.first, w[0]), d1 = diff(V.first, w[1]), nd = d1 - d0 + 1;
  $("pvnote").textContent = sourceData.text_17 + stampET(V.asof) + ", through " + fmtDY(V.last) + "; refreshed every morning around 6 AM ET.";
  const box = $("pvchart");
  $("pvrange").textContent = (w[0] === w[1] ? fmtDY(w[0]) : fmtD(w[0]) + " to " + fmtDY(w[1])) + " (" + nd + (nd === 1 ? " day" : " days") + ", US Eastern time)";
  const m = new Map();
  V[g].forEach(r => {
    if (r[0] < d0 || r[0] > d1) return;
    const nm = V.names[g][r[1]];
    let o = m.get(nm); if (!o) { o = { name: nm, c: 0, rev: 0, ue: 0, cc: 0, crev: 0 }; m.set(nm, o); }
    o.c += r[3]; o.rev += r[4]; o.ue += r[5]; if (r[2] === 1) { o.cc += r[3]; o.crev += r[4]; }
  });
  let list = [...m.values()].sort((a, b) => b.rev - a.rev);
  if (!list.length) { $("pvleg").innerHTML = ""; box.innerHTML = '<div class="empty"><b>No reconciliation data for this period.</b><p>The data covers ' + fmtDY(V.first) + " to " + fmtDY(V.last) + ". Pick another period.</p></div>"; $("pvfoot").textContent = ""; return; }
  if (list.length > 11) { const rest = list.slice(10), o = { name: "Other (" + rest.length + ")", c: 0, rev: 0, ue: 0, cc: 0, crev: 0 }; rest.forEach(x => { o.c += x.c; o.rev += x.rev; o.ue += x.ue; o.cc += x.cc; o.crev += x.crev; }); list = list.slice(0, 10).concat([o]); }
  const tot = list.reduce((a, x) => ({ c: a.c + x.c, rev: a.rev + x.rev, ue: a.ue + x.ue, cc: a.cc + x.cc, crev: a.crev + x.crev }), { c: 0, rev: 0, ue: 0, cc: 0, crev: 0 });
  const cost = pv.meas === "cost", val = x => cost ? x.rev : x.c, cval = x => cost ? x.crev : x.cc, fmtv = cost ? usdc : n0;
  $("pvleg").innerHTML = legendHTML([{ name: "Confirmed", color: "--c3" }, { name: "Not confirmed", color: "--cother" }]);
  if (pv.ct === "hbar") {
    const mx = Math.max(...list.map(val), 1);
    box.innerHTML = list.map(x => { const tp = `<b>${esc(x.name)}</b><div class="tr"><span>Cost</span><b>${usdc(x.rev)}</b></div><div class="tr"><span>Count</span><b>${n0(x.c)}</b></div><div class="tr"><span><i style="background:var(--c3)"></i>Confirmed</span><b>${n0(x.cc)} · ${usdc(x.crev)}</b></div><div class="tr"><span><i style="background:var(--cother)"></i>Not confirmed</span><b>${n0(x.c - x.cc)} · ${usdc(x.rev - x.crev)}</b></div><div class="tr"><span>User earnings reversed</span><b>${usdc(x.ue)}</b></div>`;
      return `<div class="hrow" data-tip="${esc(tp)}"><div class="hn" title="${esc(x.name)}">${esc(x.name)}</div><div class="htrack"><span style="width:${cval(x) / mx * 100}%;background:var(--c3)"></span><span style="width:${(val(x) - cval(x)) / mx * 100}%;background:var(--cother)"></span></div><div class="hv"><b>${cost ? usdc(x.rev) : n0(x.c)}</b><span>${cost ? n0(x.c) + " recons" : usdc(x.rev)}</span></div></div>`; }).join("");
  } else if (pv.ct === "stacked") {
    const sh = x => x.name.length > 16 ? x.name.slice(0, 15) + "…" : x.name;
    chart(box, list.map(x => ({ label: sh(x), title: x.name + " (" + usdc(x.rev) + ", " + n0(x.c) + " recons)" })), [{ name: "Confirmed", color: "--c3", vals: list.map(cval) }, { name: "Not confirmed", color: "--cother", vals: list.map(x => val(x) - cval(x)) }], "stacked", { additive: true, fmt: cost ? (v => usdc(v)) : n0, rotate: true, B: 96, H: 340, aria: "Reconciliation by provider or buyer" });
  } else {
    box.innerHTML = '<div class="tablewrap scroll"><table><thead><tr><th>' + (g === "prov" ? "Provider" : "Buyer") + sourceData.text_18 +
      list.map(x => `<tr><td>${esc(x.name)}</td><td>${usdc(x.rev)}</td><td>${n0(x.c)}</td><td>${usdc(x.crev)}</td><td>${n0(x.cc)}</td><td>${n0(x.c - x.cc)}</td><td>${usdc(x.ue)}</td><td>${pc(x.rev, tot.rev)}</td></tr>`).join("") +
      `</tbody><tfoot><tr><td>Total</td><td>${usdc(tot.rev)}</td><td>${n0(tot.c)}</td><td>${usdc(tot.crev)}</td><td>${n0(tot.cc)}</td><td>${n0(tot.c - tot.cc)}</td><td>${usdc(tot.ue)}</td><td>100%</td></tr></tfoot></table></div>`;
  }
  $("pvfoot").textContent = "Total in this period (" + $("pvrange").textContent.replace(/ \(.*$/, "") + "): " + n0(tot.c) + " reconciled surveys, " + usdc(tot.rev) + " cost (" + n0(tot.cc) + " confirmed, " + usdc(tot.crev) + sourceData.text_19 + fmtDY(V.last) + sourceData.text_20 + fmtD(pvWindow("1m")[0]) + "); All = " + fmtDY(V.first) + " to " + fmtDY(V.last) + ". Today is not included until it is complete.";
}

 
const pct1 = v => v.toFixed(1) + "%";
const S1TYPES = [["hbar", "Bars"], ["stacked", "Columns"], ["table", "Table"]];
const SLOTS = 8;
function skipsAgg1() {
  const s = span(); const m = new Map();
  if (s) D.S.rows.forEach(r => {
    if (r[0] < s[0] || r[0] > s[1] || (st.app >= 0 && r[1] !== st.app)) return;
    let o = m.get(r[4]); if (!o) { o = { name: D.S.reasons[r[4]], p: 0, k: 0, k1: 0, k0: 0 }; m.set(r[4], o); }
    o.p += r[5]; if (r[3] === 1) { o.k += r[5]; if (r[2] === 1) o.k1 += r[5]; else o.k0 += r[5]; }
  });
  return [...m.values()].sort((a, b) => b.k - a.k || b.p - a.p);
}
 
function trendBuckets() {
  const Tt = D.T, last = addDays(Tt.start, Math.max(...Tt.rows.map(r => r[0])));
  let ws = mAdd(TODAY.slice(0, 7), -3) + "-01"; if (ws < Tt.start) ws = Tt.start;
  const gran = st.sk.gran, keys = [];
  const keyOf = d => gran === "week" ? sunday(d) : d.slice(0, 7);
  for (let d = ws; d <= last; d = addDays(d, 1)) { const k = keyOf(d); if (gran === "week" && k < ws) continue; if (!keys.includes(k)) keys.push(k); }
  const cats = keys.map(k => {
    if (gran === "week") { const e = addDays(k, 6), part = e > last; return { label: fmtD(k), title: "Week of " + fmtD(k) + " to " + fmtD(e > last ? last : e) + (part ? " (so far)" : "") }; }
    return { label: MON[+k.slice(5) - 1], title: mLabel(k) + (addDays(last, 1) < mAdd(k, 1) + "-01" && k === last.slice(0, 7) ? " (so far)" : "") };
  });
  return { ws, last, keys, cats, keyOf, gran };
}
function trendAgg(by, filterFn) {  
  const B = trendBuckets(), Tt = D.T, out = new Map(), ix = new Map(B.keys.map((k, i) => [k, i]));
  const team = { p: B.keys.map(() => 0), k: B.keys.map(() => 0) };  
  const src = by === "admin" && st.sk.r3 === "" ? Tt.uniq : Tt.rows;
  src.forEach(r => {
    const d = addDays(Tt.start, r[0]); if (d < B.ws || (st.app >= 0 && r[1] !== st.app)) return;
    const bi = ix.get(B.keyOf(d)); if (bi === undefined) return;
    let name, stt, n;
    if (src === Tt.uniq) { name = Tt.admins[r[2]]; stt = r[3]; n = r[4]; }
    else { if (by === "admin" && Tt.reasons[r[3]] !== st.sk.r3) return; name = by === "admin" ? Tt.admins[r[2]] : Tt.reasons[r[3]]; stt = r[4]; n = r[5]; }
    let o = out.get(name); if (!o) { o = { name, p: B.keys.map(() => 0), k: B.keys.map(() => 0) }; out.set(name, o); }
    o.p[bi] += n; if (stt === 1) o.k[bi] += n;
    if (by === "admin") { team.p[bi] += n; if (stt === 1) team.k[bi] += n; }
  });
  return { B, team, list: [...out.values()].map(o => Object.assign(o, { P: o.p.reduce((a, v) => a + v, 0), K: o.k.reduce((a, v) => a + v, 0) })).sort((a, b) => b.K - a.K || b.P - a.P) };
}
function pickSlots(key, list) {  
  let sl = st.sk[key];
  if (!sl) { sl = {}; list.slice(0, 5).forEach((o, i) => sl[o.name] = i); st.sk[key] = sl; }
  return sl;
}
function toggleSlot(key, name) {
  const sl = st.sk[key], used = new Set(Object.values(sl));
  if (name in sl) delete sl[name];
  else { if (Object.keys(sl).length >= SLOTS) return; for (let i = 0; i < SLOTS; i++) if (!used.has(i)) { sl[name] = i; break; } }
  render();
}
function trendChart(prefix, key, ctKey, agg, nameFn, minTotalForChips) {
  const sl = pickSlots(key, agg.list);
  $(prefix + "pick").innerHTML = agg.list.filter(o => o.K > 0 || o.name in sl).slice(0, 40).map(o => { const on = o.name in sl; return `<button type="button" class="pk" data-n="${esc(o.name)}" aria-pressed="${on}">${on ? `<i style="background:var(${CYCLE[sl[o.name]]})"></i>` : ""}${esc(nameFn(o.name))} <span class="pc">${n0(o.K)}</span></button>`; }).join("");
  $(prefix + "pick").querySelectorAll("button").forEach(b => b.onclick = () => toggleSlot(key, b.dataset.n));
  const chosen = agg.list.filter(o => o.name in sl).sort((a, b) => sl[a.name] - sl[b.name]);
  const series = chosen.map(o => ({ name: nameFn(o.name), color: CYCLE[sl[o.name]], vals: o.p.map((p, i) => p ? o.k[i] / p * 100 : 0), nul: o.p.map(p => !p) }));
  if (prefix === "s3" && agg.team) { const tm = agg.team; series.unshift({ name: "Team", color: "--ink", dash: true, vals: tm.p.map((p, i) => p ? tm.k[i] / p * 100 : 0), nul: tm.p.map(p => !p), sub: i => n0(tm.k[i]) + " skipped of " + n0(tm.p[i]) + " processed" }); }
  $(prefix + "leg").innerHTML = legendHTML(series) || "";
  if (!series.length || (prefix === "s3" && series.length === 1 && series[0].name === "Team" && false)) $(prefix + "chart").innerHTML = '<div class="empty">Pick at least one item above.</div>';
  else chart($(prefix + "chart"), agg.B.cats, series, st.sk[ctKey], { additive: false, fmt: pct1, first: agg.B.gran === "week" ? "Week" : "Month", aria: "Skip percent trend" });
}
 
const TYPES4 = [["hbar", "Bars"], ["table", "Table"], ["donut", "Donut"]];
function adminPeriodAgg(per, ws) {
  const Tt = D.T, src = st.sk.r3 === "" ? Tt.uniq : Tt.rows, out = new Map(), team = { p: 0, k: 0 };
  src.forEach(r => {
    const d = addDays(Tt.start, r[0]); if (d < ws || (per !== "all" && d.slice(0, 7) !== per) || (st.app >= 0 && r[1] !== st.app)) return;
    let name, stt, n;
    if (src === Tt.uniq) { name = Tt.admins[r[2]]; stt = r[3]; n = r[4]; }
    else { if (Tt.reasons[r[3]] !== st.sk.r3) return; name = Tt.admins[r[2]]; stt = r[4]; n = r[5]; }
    let o = out.get(name); if (!o) { o = { name, p: 0, k: 0 }; out.set(name, o); }
    o.p += n; team.p += n; if (stt === 1) { o.k += n; team.k += n; }
  });
  return { out, team };
}
function renderAdminBars() {
  const B = trendBuckets(), months = [];
  for (let m = B.ws.slice(0, 7); m <= B.last.slice(0, 7); m = mAdd(m, 1)) months.push(m);
  if (st.sk.per4 !== "all" && !months.includes(st.sk.per4)) st.sk.per4 = months[months.length - 1];
  const per = st.sk.per4, monLabel = m => MON[+m.slice(5) - 1] + " " + m.slice(0, 4);
  seg("seg-s4type", TYPES4, st.sk.ct4, v => st.sk.ct4 = v);
  seg("seg-s4per", months.map(m => [m, monLabel(m)]).concat([["all", "All"]]), per, v => st.sk.per4 = v);
  const perName = per === "all" ? fmtDY(B.ws) + " to " + fmtDY(B.last) : mLabel(per) + (per === B.last.slice(0, 7) && addDays(B.last, 1) < mAdd(per, 1) + "-01" ? " (so far)" : "");
  const reasonTxt = st.sk.r3 ? reasonName(st.sk.r3) : "All reasons";
  const { out, team } = adminPeriodAgg(per, B.ws), sl = st.sk.slots3 || {};
  const teamRate = team.p ? team.k / team.p * 100 : 0;
  $("s4note").textContent = "Skip % per admin for " + perName + " (US Eastern time). Reason: " + reasonTxt + sourceData.text_21 + pct1(teamRate) + ", " + n0(team.k) + " skipped of " + n0(team.p) + " processed).";
  const rows = Object.keys(sl).sort((a, b) => sl[a] - sl[b]).map(nm => { const o = out.get(nm) || { p: 0, k: 0 }; return { name: nm, p: o.p, k: o.k, v: o.p ? o.k / o.p * 100 : 0, color: CYCLE[sl[nm]] }; }).filter(o => o.p > 0).sort((a, b) => a.v - b.v);
  const box = $("s4chart"); $("s4leg").innerHTML = "";
  if (!rows.length || !team.p) { box.innerHTML = '<div class="empty">No processed requests for the picked admins in this period.</div>'; return; }
  const diffTxt = v => { const d = v - teamRate; return Math.abs(d) < 0.05 ? "Same as Team (" + pct1(teamRate) + ")" : (d < 0 ? "▼ " : "▲ ") + Math.abs(d).toFixed(1) + " pp " + (d < 0 ? "below" : "above") + " average (Team " + pct1(teamRate) + ")"; };
  const tipOf = o => `<b>${esc(o.name)}</b><div>${esc(reasonTxt)}</div><div class="tr"><span><i style="background:var(${o.color})"></i>${pct1(o.v)}</span><b>${n0(o.k)} skipped of ${n0(o.p)}</b></div><div>${esc(diffTxt(o.v))}</div>`;
  if (st.sk.ct4 === "table") {
    box.innerHTML = sourceData.text_22 +
      `<tr><td><b>Team</b></td><td><b>${pct1(teamRate)}</b></td><td>${n0(team.k)}</td><td>${n0(team.p)}</td><td>–</td></tr>` +
      rows.map(o => { const d = o.v - teamRate; return `<tr><td>${esc(o.name)}</td><td>${pct1(o.v)}</td><td>${n0(o.k)}</td><td>${n0(o.p)}</td><td>${(d < 0 ? "▼ " : "▲ ") + Math.abs(d).toFixed(1)} pp</td></tr>`; }).join("") + '</tbody></table></div>';
  } else if (st.sk.ct4 === "donut") {
    const K = rows.reduce((a, o) => a + o.k, 0);
    if (!K) { box.innerHTML = '<div class="empty">No skipped requests for the picked admins in this period.</div>'; return; }
    const cx = 130, cy = 120, R1 = 100, R0 = 62; let a0 = -Math.PI / 2, s = `<svg viewBox="0 0 260 240" style="max-width:300px;margin:0 auto" role="img" aria-label="Share of skipped requests by admin">`;
    const pt = (r, a) => (cx + r * Math.cos(a)).toFixed(2) + "," + (cy + r * Math.sin(a)).toFixed(2);
    rows.filter(o => o.k > 0).forEach(o => {
      const a1 = a0 + o.k / K * Math.PI * 2 - (rows.filter(x => x.k > 0).length === 1 ? 0.0001 : 0), big = a1 - a0 > Math.PI ? 1 : 0;
      const tp = `<b>${esc(o.name)}</b><div>${esc(reasonTxt)}</div><div class="tr"><span>Share of skipped</span><b>${pct1(o.k / K * 100)}</b></div><div class="tr"><span>Skipped</span><b>${n0(o.k)}</b></div><div>${esc(pct1(o.v) + " skip rate")}</div>`;
      s += `<path d="M${pt(R1, a0)} A${R1},${R1} 0 ${big} 1 ${pt(R1, a1)} L${pt(R0, a1)} A${R0},${R0} 0 ${big} 0 ${pt(R0, a0)} Z" fill="var(${o.color})" stroke="var(--surface)" stroke-width="2" data-tip="${esc(tp)}"/>`;
      a0 = a1;
    });
    s += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" style="font-size:22px;font-weight:600;fill:var(--ink)">${n0(K)}</text><text x="${cx}" y="${cy + 16}" text-anchor="middle">skipped</text></svg>`;
    box.innerHTML = s;
    $("s4leg").innerHTML = rows.filter(o => o.k > 0).map(o => `<span><i style="background:var(${o.color})"></i>${esc(o.name)} ${pct1(o.k / K * 100)} of skips</span>`).join("");
  } else {
    const W = 760, L = 84, Rr = 64, T = 40, rh = 40, H = T + rows.length * rh + 30, step = Math.max(...rows.map(o => o.v), teamRate) > 40 ? 10 : 5;
    const mx = Math.max(step, Math.ceil(Math.max(...rows.map(o => o.v), teamRate) / step) * step), x = v => L + v / mx * (W - L - Rr);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Skip percent per admin, one period">`;
    for (let v = 0; v <= mx; v += step) s += `<line x1="${x(v)}" x2="${x(v)}" y1="${T - 8}" y2="${H - 30}" stroke="var(--grid)"/><text x="${x(v)}" y="${H - 12}" text-anchor="middle">${v}%</text>`;
    rows.forEach((o, i) => {
      const y0 = T + i * rh, bw = Math.max(2, x(o.v) - L);
      s += `<text x="${L - 10}" y="${y0 + rh / 2 + 4}" text-anchor="end" style="font-size:13px;fill:var(--ink)">${esc(o.name)}</text><rect x="${L}" y="${y0 + 8}" width="${bw}" height="${rh - 16}" rx="3" fill="var(${o.color})"/><text x="${L + bw + 8}" y="${y0 + rh / 2 + 4}" style="font-size:13px;font-weight:600;fill:var(--ink)">${pct1(o.v)}</text>`;
      s += `<rect x="0" y="${y0}" width="${W}" height="${rh}" fill="transparent" data-tip="${esc(tipOf(o))}"/>`;
    });
    const tx = x(teamRate), anchor = tx > W - 90 ? "end" : "middle";
    s += `<line x1="${tx}" x2="${tx}" y1="${T - 8}" y2="${H - 30}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 4"/><text x="${tx}" y="${T - 16}" text-anchor="${anchor}" style="font-size:12px;font-weight:600;fill:var(--ink)">Team ${pct1(teamRate)}</text></svg>`;
    box.innerHTML = s;
  }
}
function renderSkips() {
  appChips("sapps");
  $("asofS").textContent = stampET(D.asof) + " (trend charts: " + stampET(D.T.asof) + ")";
   
  const prow = skipRows(), tt = { S: 0, K: 0, M: 0, O: 0 }; prow.forEach(r => tt[r[2]] += r[4]);
  const proc = tt.S + tt.K + tt.M, a1 = skipsAgg1(), top = a1[0], hi = a1.filter(o => o.p >= 50).sort((x, y) => y.k / y.p - x.k / x.p)[0];
  $("stiles").innerHTML = [["Processed", proc, "sent, skipped or manual", null], ["Skipped", tt.K, pc(tt.K, proc) + " skip rate", "--c2"], ["Highest skip count", top ? top.k : 0, top ? reasonName(top.name) + ", " + pct1(top.k / top.p * 100) : "none", null], ["Highest skip %", hi ? Math.round(hi.k / hi.p * 1000) / 10 : 0, hi ? reasonName(hi.name) + ", " + n0(hi.k) + " of " + n0(hi.p) + " (min 50 processed)" : "none", null]]
    .map((t, i) => `<div class="tile"><div class="k">${t[3] ? `<span class="dot" style="background:var(${t[3]})"></span>` : ""}${t[0]}</div><div class="v">${i === 3 ? t[1].toFixed(1) + "%" : n0(t[1])}</div><div class="s">${esc(t[2])}</div></div>`).join("");

   
  seg("seg-s1type", S1TYPES, st.sk.ct1, v => st.sk.ct1 = v);
  seg("seg-s1top", [["10", "Top 10"], ["15", "Top 15"], ["999", "All"]], String(st.sk.top), v => st.sk.top = +v);
  $("s1leg").innerHTML = legendHTML([{ name: "Skipped, Equal to 0 (first-time)", color: "--c1" }, { name: "Skipped, Greater than 0 (repeat)", color: "--c2" }]);
  const rows1 = a1.filter(o => o.p > 0).slice(0, st.sk.top);
  const box = $("s1chart");
  if (!rows1.length) box.innerHTML = '<div class="empty">No processed requests in this period.</div>';
  else if (st.sk.ct1 === "hbar") {
    const mx = Math.max(...rows1.map(o => o.k / o.p * 100), 1);
    box.innerHTML = rows1.map(o => { const v = o.k / o.p * 100, tp = `<b>${esc(reasonName(o.name))}</b><div class="tr"><span>Skip %</span><b>${pct1(v)}</b></div><div class="tr"><span><i style="background:var(--c1)"></i>Skipped, = 0</span><b>${n0(o.k1)}</b></div><div class="tr"><span><i style="background:var(--c2)"></i>Skipped, > 0</span><b>${n0(o.k0)}</b></div><div class="tr"><span>Processed</span><b>${n0(o.p)}</b></div>`;
      return `<div class="hrow" data-tip="${esc(tp)}"><div class="hn" title="${esc(reasonName(o.name))}">${esc(reasonName(o.name))}</div><div class="htrack"><span style="width:${o.k1 / o.p * 100 / mx * 100}%;background:var(--c1)"></span><span style="width:${o.k0 / o.p * 100 / mx * 100}%;background:var(--c2)"></span></div><div class="hv"><b>${pct1(v)}</b><span>${n0(o.k)} of ${n0(o.p)}</span></div></div>`; }).join("");
  } else if (st.sk.ct1 === "stacked") {
    const sh = x => { const r = reasonName(x.name); return r.length > 16 ? r.slice(0, 15) + "…" : r; };
    chart(box, rows1.map(o => ({ label: sh(o), title: reasonName(o.name) + " (" + n0(o.k) + " skipped of " + n0(o.p) + ")" })), [{ name: "Skipped, Equal to 0", color: "--c1", vals: rows1.map(o => o.k1 / o.p * 100) }, { name: "Skipped, Greater than 0", color: "--c2", vals: rows1.map(o => o.k0 / o.p * 100) }], "stacked", { additive: true, fmt: pct1, rotate: true, B: 96, H: 340, aria: "Skip percent per reason" });
  } else {
    box.innerHTML = sourceData.text_23 +
      rows1.map(o => `<tr><td>${esc(reasonName(o.name))}</td><td>${pct1(o.k / o.p * 100)}</td><td>${n0(o.k)}</td><td>${n0(o.p)}</td><td>${n0(o.k1)}</td><td>${n0(o.k0)}</td></tr>`).join("") + '</tbody></table></div>';
  }

   
  const gr = [["week", "Weekly"], ["month", "Monthly"]];
  ["s2", "s3"].forEach(p => { seg("seg-" + p + "type", TYPES2, st.sk["ct" + p[1]], v => st.sk["ct" + p[1]] = v); seg("seg-" + p + "gran", gr, st.sk.gran, v => st.sk.gran = v); });
  const A2 = trendAgg("reason"), Bk = A2.B;
  const rng = fmtDY(Bk.ws) + " to " + fmtDY(Bk.last);
  $("s2note").textContent = "Skip % per pending reason, " + rng + sourceData.text_24;
  trendChart("s2", "slots2", "ct2", A2, reasonName);
  $("s2reset").onclick = () => { st.sk.slots2 = null; render(); };
   
  const sel = $("s3reason"), reasonsAll = [...A2.list].filter(o => o.K > 0 && o.name !== "");
  sel.innerHTML = '<option value="">All reasons (one count per request)</option>' + reasonsAll.map(o => `<option value="${esc(o.name)}">${esc(reasonName(o.name))}</option>`).join("");
  sel.value = st.sk.r3; sel.onchange = () => { st.sk.r3 = sel.value; st.sk.slots3 = null; render(); };
  const A3 = trendAgg("admin");
  $("s3note").textContent = "Skip % per admin who processed the requests, " + rng + ", " + (st.sk.r3 ? "only requests with the reason " + reasonName(st.sk.r3) : "all reasons") + sourceData.text_25;
  trendChart("s3", "slots3", "ct3", A3, x => x);
  $("s3reset").onclick = () => { st.sk.slots3 = null; render(); };
  renderAdminBars();
  $("s2foot").textContent = (st.sk.gran === "week" ? sourceData.text_26 : "") + sourceData.text_27 + fmtDY(Bk.last) + " only.";
}

 
const CH=(function(){
"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>Math.round(n).toLocaleString("en-US");
const fmt1=n=>(Math.round(n*10)/10).toLocaleString("en-US",{minimumFractionDigits:0,maximumFractionDigits:1});
const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const ts=d=>Date.parse(d+"T00:00:00Z");
const fmtDay=d=>{const x=new Date(ts(d));return MON[x.getUTCMonth()]+" "+x.getUTCDate()};
const CT={};                        
function render(){const el=$("view-churn");if(el)view(el)}
function tickStep(mx){if(mx<=0)return{step:1,top:4};const raw=mx/4,p=Math.pow(10,Math.floor(Math.log10(raw))),f=raw/p;const step=(f<=1?1:f<=2?2:f<=5?5:10)*p;return{step,top:step*Math.max(1,Math.ceil(mx/step-1e-9))}}


const KIND_NAME={bar:"Bar",stacked:"Stacked",line:"Line",area:"Area",table:"Table",donut:"Donut"};
function chartKinds(multi){return multi?["bar","stacked","line","area","table"]:["bar","line","area","table"]}
function chartMode(id,multi,kinds,def){const ks=kinds||chartKinds(multi);const k=CT[id]||def||"bar";return ks.includes(k)?k:ks[0]}
function chartSwitch(id,multi,kinds,def){const cur=chartMode(id,multi,kinds,def);
  return'<div class="seg" role="group" aria-label="Chart type">'+(kinds||chartKinds(multi)).map(k=>'<button type="button" data-ct="'+id+'" data-k="'+k+'" aria-pressed="'+(k===cur)+'">'+(k==="bar"&&multi?"Side by side":KIND_NAME[k])+'</button>').join("")+'</div>'}
function wireSwitches(el){el.querySelectorAll("[data-ct]").forEach(b=>b.addEventListener("click",()=>{CT[b.dataset.ct]=b.dataset.k;render()}))}
function tableChart(host,cfg){
  const vf=cfg.valFmt||fmt,ns=cfg.series.length;
  if(!cfg.labels.length||!ns){host.innerHTML='<div class="empty">Nothing to show for these dates.</div>';return}
  let h='<div class="tablewrap scroll"><table><tr><th>'+esc(cfg.rowHead||"Period")+'</th>'+cfg.series.map(s=>'<th><span class="sw" style="background:'+s.color+'"></span> '+esc(s.name)+'</th>').join("")+(ns>1&&!cfg.noTotal?'<th>Total</th>':'')+'</tr>';
  cfg.labels.forEach((l,i)=>{h+='<tr><td>'+esc(cfg.fullLabels?cfg.fullLabels[i]:l)+'</td>'+cfg.series.map(s=>'<td>'+vf(s.values[i])+'</td>').join("")+(ns>1&&!cfg.noTotal?'<td><b>'+vf(cfg.series.reduce((a,s)=>a+s.values[i],0))+'</b></td>':'')+'</tr>'});
  host.innerHTML=h+'</table></div>'}
function barChart(host,cfg){
  if(cfg.mode==="table")return tableChart(host,cfg);
  const W=Math.max(260,host.clientWidth||600),H=cfg.height||240;
  const L=cfg.L||40,Rr=8,T=10,B=24,iw=W-L-Rr,ih=H-T-B,n=cfg.labels.length,ns=cfg.series.length;
  if(!n||!ns){host.innerHTML='<div class="empty">Nothing to show for these dates.</div>';return}
  const vf=cfg.valFmt||fmt;
  const mode=cfg.mode||"bar";
  const stacked=mode==="stacked"||(mode==="area"&&ns>1);
  const tot=i=>stacked?cfg.series.reduce((a,s)=>a+s.values[i],0):Math.max(...cfg.series.map(s=>s.values[i]));
  let mx=0;for(let i=0;i<n;i++)mx=Math.max(mx,tot(i));
  const sc=tickStep(cfg.maxv!=null?cfg.maxv:mx),top=sc.top,step=iw/n;
  const y=v=>T+ih-(v/top)*ih;
  const cxOf=i=>L+step*i+step/2;
  let g='';
  for(let v=0;v<=top+sc.step/2;v+=sc.step){const vv=Math.round(v*1e6)/1e6;g+='<line class="grid" x1="'+L+'" x2="'+(W-Rr)+'" y1="'+y(vv)+'" y2="'+y(vv)+'"/><text x="'+(L-6)+'" y="'+(y(vv)+3.5)+'" text-anchor="end">'+(Number.isInteger(vv)?fmt(vv):fmt1(vv))+'</text>'}
  const every=cfg.every||Math.max(1,Math.ceil(46/step));
  for(let i=0;i<n;i++)if(i%every===0)g+='<text x="'+cxOf(i)+'" y="'+(H-6)+'" text-anchor="middle">'+esc(cfg.labels[i])+'</text>';
  if(mode==="bar"||mode==="stacked"){
    const bw=mode==="stacked"?Math.max(2,Math.min(34,step*.7)):Math.max(2,Math.min(26,(step*.78)/ns-2));
    for(let i=0;i<n;i++){const cx=cxOf(i);let acc=0;
      cfg.series.forEach((s,k)=>{const v=s.values[i];if(!v)return;
        if(mode==="stacked"){const y1=y(acc+v),y0=y(acc);acc+=v;
          g+='<rect x="'+(cx-bw/2)+'" y="'+y1+'" width="'+bw+'" height="'+Math.max(0,y0-y1)+'" style="fill:'+s.color+';stroke:var(--surface);stroke-width:1.5"/>'}
        else{const x0=cx-(ns*(bw+2)-2)/2+k*(bw+2),yt=y(v),yb=y(0),r=Math.min(3,bw/2,yb-yt);
          g+='<path d="M'+x0+' '+yb+'V'+(yt+r)+'q0 -'+r+' '+r+' -'+r+'h'+(bw-2*r)+'q'+r+' 0 '+r+' '+r+'V'+yb+'z" style="fill:'+s.color+'"/>'}})}
  }else{
    const dots=n<=45;const base=cfg.series.map(()=>new Array(n).fill(0));
    if(stacked)for(let i=0;i<n;i++){let a=0;cfg.series.forEach((s,k)=>{base[k][i]=a;a+=s.values[i]})}
    const top_=k=>cfg.series[k].values.map((v,i)=>v+base[k][i]);
    const order=stacked?cfg.series.map((_,k)=>k).reverse():cfg.series.map((_,k)=>k);
    order.forEach(k=>{const s=cfg.series[k],tv=top_(k);
      const pts=tv.map((v,i)=>[cxOf(i),y(v)]);
      const line=pts.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join("");
      if(mode==="area"){const low=stacked?pts.map((p,i)=>[p[0],y(base[k][i])]).reverse():[[pts[n-1][0],y(0)],[pts[0][0],y(0)]];
        g+='<path d="'+line+low.map(p=>"L"+p[0].toFixed(1)+" "+p[1].toFixed(1)).join("")+'Z" style="fill:'+s.color+';fill-opacity:'+(stacked?.55:.22)+';stroke:none"/>'}
      g+='<path d="'+line+'" style="fill:none;stroke:'+s.color+';stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>';
      if(dots&&mode==="line")pts.forEach(p=>{g+='<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3.5" style="fill:'+s.color+';stroke:var(--surface);stroke-width:1.5"/>'})});
  }
  g+='<line class="axis" x1="'+L+'" x2="'+(W-Rr)+'" y1="'+y(0)+'" y2="'+y(0)+'"/>';
  for(let i=0;i<n;i++){
    let h='<div class="h">'+esc(cfg.fullLabels?cfg.fullLabels[i]:cfg.labels[i])+'</div>';
    (stacked?cfg.series.slice().reverse():cfg.series).forEach(s=>{if(ns>1&&!s.values[i]&&mode==="stacked")return;h+='<div class="r"><span><span class="sw" style="background:'+s.color+'"></span> '+esc(s.name)+'</span><b>'+vf(s.values[i])+'</b></div>'});
    if(ns>1&&!cfg.noTotal)h+=sourceData.text_28+vf(cfg.series.reduce((a,s)=>a+s.values[i],0))+'</b></div>';
    g+='<rect class="hit" x="'+(L+step*i)+'" y="'+T+'" width="'+step+'" height="'+ih+'" data-tip="'+esc(h)+'"/>';
  }
  host.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(cfg.aria||"Chart")+'">'+g+'</svg>';
}


const kpi=(l,v,d)=>'<div class="tile"><div class="k">'+esc(l)+'</div><div class="v">'+v+'</div><div class="s">'+(d||"&nbsp;")+'</div></div>';
const unavailable=(def,d)=>'<div class="chv"><p class="sub chdef">'+def+sourceData.text_29;

let DATA=null;try{DATA=JSON.parse($("churn-data").textContent)}catch(e){}
const ST={group:"app",co:"cmp",mm:"n"};
try{const v=JSON.parse(localStorage.getItem("ch_filters")||"null");if(v){if(["app","platform","country"].indexOf(v.group)>=0)ST.group=v.group;if(["cmp","z","p","all"].indexOf(v.co)>=0)ST.co=v.co}}catch(e){}
const save=()=>{try{localStorage.setItem("ch_filters",JSON.stringify({group:ST.group,co:ST.co}))}catch(e){}};
$("c-group").addEventListener("change",e=>{ST.group=e.target.value;save();render()});
$("c-co").addEventListener("change",e=>{ST.co=e.target.value;save();render()});
const DEF=sourceData.text_30;
const GN={US:"United States",GB:"United Kingdom",CA:"Canada",AU:"Australia",FR:"France",DE:"Germany"};
const gname=k=>GN[k]||k;
const mlab=m=>MON[+m.slice(5,7)-1]+" "+m.slice(2,4);
const mfull=m=>MON[+m.slice(5,7)-1]+" "+m.slice(0,4);
const pf=v=>v==null?"–":v.toFixed(1)+"%";
const rate=(i,n)=>n?100*i/n:0;
const SER={z:{name:"No cashout yet",color:"var(--s2)"},p:{name:"Has cashed out",color:"var(--s3)"},all:{name:"All users",color:"var(--s1)"}};
const sel=()=>ST.co==="cmp"?["z","p"]:[ST.co];
const num=(g,k)=>k==="all"?[g.z[0]+g.p[0],g.z[1]+g.p[1]]:g[k];
const lg=l=>'<div class="legend">'+l.map(s=>'<span><i class="sw" style="background:'+s.color+'"></i>'+esc(s.name)+'</span>').join("")+'</div>';
const tbl=(cols,rows)=>'<table><tr>'+cols.map(c=>'<th>'+c+'</th>').join("")+'</tr>'+rows+'</table>';
const ev=(host,L,n,w)=>Math.max(1,Math.ceil(w/((Math.max(260,host.clientWidth||600)-L-8)/n)));
const rough='<span class="badge" title="Fewer users than the minimum for a solid number">rough</span>';

 
function paint(host,id,kinds,multi,def,o){
  const mode=chartMode(id,multi,kinds,def);
  if(mode==="table"){host.innerHTML='<div class="tablewrap scroll">'+o.table()+'</div>';return}
  if(mode==="donut"){donut(host,o.donut());return}
  if(!o.cfg)return;barChart(host,o.cfg(mode,host));if(o.after)o.after(host,mode)}
 
function fade(host,mode){const svg=host.querySelector("svg");if(!svg)return;
  if(mode==="bar"||mode==="stacked"){const ps=svg.querySelectorAll("path");const p=ps[ps.length-1];if(p)p.style.fillOpacity=".45"}
  else if(mode==="line"){const cs=svg.querySelectorAll("circle");const c=cs[cs.length-1];if(c){c.style.fill="var(--surface)";c.style.stroke="var(--s1)";c.style.strokeWidth="2.5"}}}
function donut(host,d){
  const items=d.items.filter(x=>x.value>0),tot=items.reduce((a,x)=>a+x.value,0);
  if(!tot){host.innerHTML='<div class="empty">Nothing to show.</div>';return}
  const R=92,r=56,c=100;let a0=-Math.PI/2,g="";
  const P=(rad,a)=>(c+rad*Math.cos(a)).toFixed(2)+" "+(c+rad*Math.sin(a)).toFixed(2);
  items.forEach(x=>{const f=Math.min(x.value/tot,.9999),a1=a0+f*2*Math.PI,lg_=f>.5?1:0;
    const tp='<div class="h">'+esc(x.label)+'</div><div class="r"><span>'+esc(d.unit)+'</span><b>'+fmt(x.value)+'</b></div><div class="r"><span>Share</span><b>'+(100*x.value/tot).toFixed(1)+'%</b></div>';
    g+='<path d="M'+P(R,a0)+'A'+R+' '+R+' 0 '+lg_+' 1 '+P(R,a1)+'L'+P(r,a1)+'A'+r+' '+r+' 0 '+lg_+' 0 '+P(r,a0)+'Z" style="fill:'+x.color+';stroke:var(--surface);stroke-width:2" data-tip="'+esc(tp)+'"/>';a0=a1});
  g+='<text x="100" y="98" text-anchor="middle" style="font-size:20px;font-weight:700;fill:var(--fg)">'+fmt(tot)+'</text><text x="100" y="115" text-anchor="middle">'+esc(d.unit)+'</text>';
  host.innerHTML='<div class="chdonut"><svg viewBox="0 0 200 200" role="img" aria-label="Donut chart">'+g+'</svg><div class="dl">'+
    items.map(x=>'<span><i class="sw" style="background:'+x.color+'"></i>'+esc(x.label)+' <b>'+fmt(x.value)+'</b> <span class="pc">('+(100*x.value/tot).toFixed(1)+'%)</span></span>').join("")+'</div></div>'}
 
function hbar(host,items,o){
  const W=Math.max(300,host.clientWidth||600),rowH=30,barH=16,padL=W<460?100:124,padR=W<460?104:136,T=4,H=T+items.length*rowH+4,iw=W-padL-padR,mx=o.max||Math.max.apply(null,items.map(x=>x.v))||1;
  let g='<line class="axis" x1="'+padL+'" x2="'+padL+'" y1="'+T+'" y2="'+(H-4)+'"/>';
  items.forEach((x,i)=>{const y=T+i*rowH,by=y+(rowH-barH)/2,w=Math.max(3,iw*x.v/mx),r=Math.min(4,w,barH/2);
    g+='<rect class="hit" x="0" y="'+y+'" width="'+W+'" height="'+rowH+'" data-tip="'+esc(x.tip)+'"/>'+
      '<text class="nm" x="'+(padL-8)+'" y="'+(by+barH/2+4)+'" text-anchor="end">'+esc(x.label)+(x.rough?"*":"")+'</text>'+
      '<path d="M'+padL+' '+by+'h'+(w-r)+'a'+r+' '+r+' 0 0 1 '+r+' '+r+'v'+(barH-2*r)+'a'+r+' '+r+' 0 0 1 -'+r+' '+r+'H'+padL+'z" style="fill:'+x.color+';fill-opacity:'+(x.rough?.55:1)+'"/>'+
      '<text class="val" x="'+(padL+w+6)+'" y="'+(by+barH/2+4)+'">'+esc(x.text)+'</text>'});
  host.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(o.aria||"Bar chart")+'">'+g+'</svg>'}

function view(el){
  if(!DATA){el.innerHTML=unavailable(DEF,null);return}
  const su=DATA.signups,pcR=DATA.post_cashout,IN=DATA.inactive,MT=DATA.methods,RB=IN.rough_below||200,RM=MT.rough_below||100;
   
  const full=su.filter(r=>!r.partial),part=su.find(r=>r.partial),lastF=full[full.length-1],prevF=full[full.length-2],firstF=full[0];
  const dim=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).getUTCDate();
  const perDay=r=>r.partial?r.n/(+r.through.slice(8)):r.n/dim(r.m);
  const chg=(a,b)=>{const v=(a/b-1)*100;return(v>=0?"+":"−")+Math.abs(v).toFixed(1)+"%"};
   
  const A=IN.groups.app,tz=A.reduce((a,g)=>[a[0]+g.z[0],a[1]+g.z[1]],[0,0]),tp=A.reduce((a,g)=>[a[0]+g.p[0],a[1]+g.p[1]],[0,0]);
  const tn=tz[0]+tp[0],ti=tz[1]+tp[1];
  const rows=IN.groups[ST.group]||IN.groups.app,ks=sel();
  const GT={app:"app",platform:"platform at sign-up",country:"country"}[ST.group];
  const COT={cmp:"compare no cashout yet with has cashed out",z:"users with no cashout yet (cashouts = 0)",p:"users who have cashed out (cashouts > 0)",all:"all users"}[ST.co];
  const gl=g=>gname(g.k);
   
  const ML=MT.rows.concat([MT.other]).filter(x=>x.t>0||x.i>0);
  const mcol=(x,i)=>x===MT.other?"var(--sother)":"var(--s"+(i+1)+")";
  const mmode=chartMode("ch-m",false,["bar","donut","table"],"bar");
  const cap=(t)=>'<p class="chcap">'+t+'</p>';
  const cardHead=(h,sw)=>'<div class="charthead"><h2>'+h+'</h2><div class="ctl">'+sw+'</div></div>';
  el.innerHTML='<div class="chv">'+
    '<p class="sub chdef">'+DEF+'</p>'+
    '<div class="chmeta"><span>Data as of <b>'+fmtDay(DATA.asof)+', '+DATA.asof.slice(0,4)+' ET</b>. Sign-up counts run through <b>'+fmtDay(part?part.through:lastF.m+"-"+dim(lastF.m))+' ET</b>. Inactive users: sign-ups '+fmtDay(IN.window.from)+' to '+fmtDay(IN.window.to)+', activity checked against '+fmtDay(IN.cutoff)+'. This tab does not use the date filter.</span></div>'+
    '<div class="chnote"><b>Read this first</b><ul>'+
      sourceData.text_31+
      sourceData.text_32+fmtDay(IN.cutoff)+', 30 days before the data was pulled.</li>'+
      sourceData.text_33+
      sourceData.text_34+

    '<h2 class="chh">New sign-ups per month</h2>'+
    '<div class="chkpis">'+kpi("Sign-ups in "+mfull(lastF.m),fmt(lastF.n),prevF?chg(lastF.n,prevF.n)+" vs "+mfull(prevF.m):"")+
      (part?kpi("Sign-ups in "+mfull(part.m)+" so far",fmt(part.n),"to "+fmtDay(part.through)+" · "+fmt(perDay(part))+" a day, "+fmt(perDay(lastF))+" a day in "+MON[+lastF.m.slice(5,7)-1]):"")+
      kpi(mfull(lastF.m)+" vs "+mfull(firstF.m),chg(lastF.n,firstF.n),fmt(firstF.n)+" to "+fmt(lastF.n)+" a month")+'</div>'+
    '<section class="panel chcard">'+cardHead("Sign-ups, all apps",chartSwitch("ch-su",false,["bar","line","area","table"]))+
      cap('New users per month, ET. '+(part?'The last month is partial (to '+fmtDay(part.through)+'), so it is drawn lighter and marked *. ':'')+'Counts include any fraud accounts and cannot be split by app.')+'<div class="chart" id="ch-su"></div></section>'+

    '<h2 class="chh">Inactive after cashing out</h2>'+
    '<section class="panel chcard">'+cardHead("Cashed-out users with no activity in the next 30 days",chartSwitch("ch-pc",false,["bar","line","area","table"]))+
      cap(sourceData.text_35)+'<div class="chart" id="ch-pc"></div></section>'+

    '<h2 class="chh">Inactive users, recent sign-ups</h2>'+
    '<div class="chkpis">'+kpi("Users sampled",fmt(tn),"sign-ups "+fmtDay(IN.window.from)+" to "+fmtDay(IN.window.to))+
      kpi("Inactive, all users",pf(rate(ti,tn)),fmt(ti)+" of "+fmt(tn))+
      kpi("Inactive, no cashout yet",pf(rate(tz[1],tz[0])),fmt(tz[1])+" of "+fmt(tz[0]))+
      kpi("Inactive, has cashed out",pf(rate(tp[1],tp[0])),fmt(tp[1])+" of "+fmt(tp[0]))+
      kpi("Inactive users who never cashed out",pf(rate(tz[1],ti)),fmt(tz[1])+" of "+fmt(ti)+" inactive")+'</div>'+
    '<p class="cap">Showing grouped by <b>'+GT+'</b>, <b>'+COT+'</b>. Change this with the Group by and Cashouts menus at the top.</p>'+
    '<section class="panel chcard">'+cardHead("Share of users who are inactive, by "+GT,chartSwitch("ch-rate",ks.length>1,["bar","table"]))+
      cap('Percent of sampled users in each group. * = fewer than '+RB+' users sampled, treat as rough.')+lg(ks.map(k=>SER[k]))+'<div class="chart" id="ch-rate"></div></section>'+
    '<section class="panel chcard">'+cardHead("Number of inactive users in the sample, by "+GT,chartSwitch("ch-cnt",ks.length>1,["bar","stacked","donut","table"],"stacked"))+
      cap(sourceData.text_36)+lg(ks.map(k=>SER[k]))+'<div class="chart" id="ch-cnt"></div></section>'+

    '<h2 class="chh">Cashout method before going inactive</h2>'+
    '<div class="chkpis">'+kpi("Inactive among users who cashed out",pf(rate(MT.inactive_total,MT.users_total)),fmt(MT.inactive_total)+" of "+fmt(MT.users_total)+" sampled")+
      kpi("Used more than one method",pf(MT.switched.inactive),"of inactive users, vs "+pf(MT.switched.active)+" of active users")+
      kpi("Average cashouts, inactive users",String(MT.avg_cashouts),"Sent cashouts per user")+'</div>'+
    '<section class="panel chcard">'+cardHead("Method of the last Sent cashout, inactive users",
      (mmode==="bar"?'<div class="seg" role="group" aria-label="Measure"><button type="button" data-mm="n" aria-pressed="'+(ST.mm==="n")+'">Inactive users</button><button type="button" data-mm="rate" aria-pressed="'+(ST.mm==="rate")+'">Inactive rate</button></div>':'')+chartSwitch("ch-m",false,["bar","donut","table"]))+
      cap((ST.mm==="rate"&&mmode==="bar"?'Share of everyone who last cashed out with this method who is now inactive. ':'Number of inactive users whose last Sent cashout used this method. ')+'* = fewer than '+RM+' users sampled, treat as rough.')+'<div class="chart" id="ch-m"></div></section>'+
  '</div>';
  el.querySelectorAll("[data-mm]").forEach(b=>b.addEventListener("click",()=>{ST.mm=b.dataset.mm;render()}));
  wireSwitches(el);

  const draw=()=>{
    paint($("ch-su"),"ch-su",["bar","line","area","table"],false,"bar",{
      cfg:(mode,h)=>({mode,height:260,L:58,every:ev(h,58,su.length,36),labels:su.map(r=>mlab(r.m)+(r.partial?"*":"")),fullLabels:su.map(r=>mfull(r.m)+(r.partial?" (partial, to "+fmtDay(r.through)+")":"")),
        series:[{name:"New sign-ups",color:"var(--s1)",values:su.map(r=>r.n)}],aria:"New sign-ups per month"}),
      after:(h,m)=>{if(part)fade(h,m)},
      table:()=>tbl(["Month (ET)","New sign-ups","Per day","Change in per-day pace"],su.map((r,i)=>'<tr><td>'+mfull(r.m)+(r.partial?' <span class="badge">partial, to '+fmtDay(r.through)+'</span>':'')+'</td><td><b>'+fmt(r.n)+'</b></td><td>'+fmt(perDay(r))+'</td><td>'+(i?chg(perDay(r),perDay(su[i-1])):"–")+'</td></tr>').join(""))});
    paint($("ch-pc"),"ch-pc",["bar","line","area","table"],false,"bar",{
      cfg:(mode,h)=>({mode,height:240,L:40,every:ev(h,40,pcR.length,60),labels:pcR.map(r=>(r.lab||mlab(r.m))+(r.unreliable?"*":"")),fullLabels:pcR.map(r=>(r.lab||mfull(r.m))+": "+fmt(r.s)+" users sampled"+(r.unreliable?" (unverified)":"")),
        series:[{name:"Inactive after cashout",color:"var(--s1)",values:pcR.map(r=>rate(r.i,r.s))}],valFmt:pf,aria:"Share of cashed-out users inactive within 30 days, by month"}),
      after:(h,m)=>{if(pcR.length&&pcR[pcR.length-1].unreliable)fade(h,m)},
      table:()=>tbl(["Month of cashout","Users sampled","Inactive","Inactive %"],pcR.map(r=>'<tr><td>'+(r.lab||mfull(r.m))+(r.unreliable?' <span class="badge">unverified</span>':'')+'</td><td>'+fmt(r.s)+'</td><td>'+fmt(r.i)+'</td><td><b>'+pf(rate(r.i,r.s))+'</b></td></tr>').join(""))});
    paint($("ch-rate"),"ch-rate",["bar","table"],ks.length>1,"bar",{
      cfg:(mode,h)=>({mode,height:260,L:40,every:1,maxv:100,labels:rows.map(g=>g.k+(ks.some(k=>num(g,k)[0]<RB)?"*":"")),
        fullLabels:rows.map(g=>gl(g)+" · "+ks.map(k=>SER[k].name.toLowerCase()+": "+fmt(num(g,k)[0])+" sampled"+(num(g,k)[0]<RB?" (rough)":"")).join(", ")),
        series:ks.map(k=>({name:SER[k].name,color:SER[k].color,values:rows.map(g=>rate(num(g,k)[1],num(g,k)[0]))})),valFmt:pf,noTotal:true,aria:"Inactive rate by "+GT}),
      table:()=>{const cell=(g,k)=>{const [n,i]=num(g,k);return'<td><b>'+pf(n?rate(i,n):null)+'</b><span class="chsub">'+fmt(i)+' of '+fmt(n)+(n<RB?' '+rough:'')+'</span></td>'};
        return tbl([GT.charAt(0).toUpperCase()+GT.slice(1),"No cashout yet","Has cashed out","All users"],rows.map(g=>'<tr><td>'+esc(gl(g))+(GN[g.k]?' <span class="pc">'+g.k+'</span>':'')+'</td>'+cell(g,"z")+cell(g,"p")+cell(g,"all")+'</tr>').join("")+
          '<tr class="chtot"><td>All</td>'+['z','p','all'].map(k=>{const n=rows.reduce((a,g)=>a+num(g,k)[0],0),i=rows.reduce((a,g)=>a+num(g,k)[1],0);return'<td><b>'+pf(rate(i,n))+'</b><span class="chsub">'+fmt(i)+' of '+fmt(n)+'</span></td>'}).join("")+'</tr>')}});
    paint($("ch-cnt"),"ch-cnt",["bar","stacked","donut","table"],ks.length>1,"stacked",{
      cfg:mode=>({mode,height:260,L:46,every:1,labels:rows.map(g=>g.k),fullLabels:rows.map(gl),
        series:ks.map(k=>({name:SER[k].name,color:SER[k].color,values:rows.map(g=>num(g,k)[1])})),aria:"Inactive users by "+GT}),
      donut:()=>({unit:"inactive users",items:rows.map((g,i)=>({label:gl(g),value:ks.reduce((a,k)=>a+num(g,k)[1],0),color:"var(--s"+(i+1)+")"}))}),
      table:()=>{const tot=rows.reduce((a,g)=>a+ks.reduce((b,k)=>b+num(g,k)[1],0),0);
        return tbl([GT.charAt(0).toUpperCase()+GT.slice(1)].concat(ks.map(k=>SER[k].name)).concat(ks.length>1?["Total inactive"]:[]).concat(["Share of inactive"]),
          rows.map(g=>{const t=ks.reduce((a,k)=>a+num(g,k)[1],0);return'<tr><td>'+esc(gl(g))+'</td>'+ks.map(k=>'<td>'+fmt(num(g,k)[1])+'</td>').join("")+(ks.length>1?'<td><b>'+fmt(t)+'</b></td>':'')+'<td>'+(tot?(100*t/tot).toFixed(1)+'%':'–')+'</td></tr>'}).join(""))}});
    paint($("ch-m"),"ch-m",["bar","donut","table"],false,"bar",{
      table:()=>tbl(["Last cashout method","Inactive users","Share of inactive","Users who used it","Inactive rate"],ML.map(x=>'<tr><td>'+esc(x.n)+(x.t<RM?' '+rough:'')+'</td><td><b>'+fmt(x.i)+'</b></td><td>'+(100*x.i/MT.inactive_total).toFixed(1)+'%</td><td>'+fmt(x.t)+'</td><td>'+pf(rate(x.i,x.t))+'</td></tr>').join("")),
      donut:()=>({unit:"inactive users",items:ML.map((x,i)=>({label:x.n,value:x.i,color:mcol(x,i)}))})});
    if(mmode==="bar"){const byRate=ST.mm==="rate";
      hbar($("ch-m"),ML.map((x,i)=>{const sh=100*x.i/MT.inactive_total,rt=rate(x.i,x.t);return{label:x.n,rough:x.t<RM,color:mcol(x,i),v:byRate?rt:x.i,
        text:byRate?pf(rt)+" of "+fmt(x.t):fmt(x.i)+" ("+sh.toFixed(1)+"%)",
        tip:'<div class="h">'+esc(x.n)+'</div><div class="r"><span>Inactive users</span><b>'+fmt(x.i)+'</b></div><div class="r"><span>Share of inactive</span><b>'+sh.toFixed(1)+'%</b></div><div class="r"><span>Used it last</span><b>'+fmt(x.t)+'</b></div><div class="r"><span>Inactive rate</span><b>'+pf(rt)+'</b></div>'+(x.t<RM?'<div>Rough: few users</div>':'')}}),
        {max:byRate?100:Math.max.apply(null,ML.map(x=>x.i)),aria:"Cashout method of inactive users"})}
  };
  el._draw=draw;draw();
}
function sync(){$("c-group").value=ST.group;$("c-co").value=ST.co}
$("c-reset").addEventListener("click",()=>{reset();sync();render()});
function show(el){const a=$("chasof");if(a&&DATA)a.textContent=fmtDay(DATA.asof)+", "+DATA.asof.slice(0,4);sync();view(el)}
let rt;addEventListener("resize",()=>{clearTimeout(rt);rt=setTimeout(()=>{const el=$("view-churn"),p=$("pane-churn");if(el&&p&&!p.hidden&&el._draw)el._draw()},150)});
function reset(){ST.group="app";ST.co="cmp";ST.mm="n";save()}
return{view:view,show:show,sync:sync,reset:reset};
})();
 

 
function render() {
  hideTip();
  const isRecon = st.tab === "recons", isChurn = st.tab === "churn";
  $("filters").hidden = isRecon || isChurn;
  ["volume", "productivity", "recons", "skips", "churn"].forEach(t => { $("pane-" + t).hidden = st.tab !== t; $("tab-" + t).setAttribute("aria-selected", String(st.tab === t)); });
  document.querySelectorAll(".asof").forEach(e => e.textContent = stampET(D.asof));
  document.querySelectorAll(".rasof").forEach(e => e.textContent = stampET(D.reconAsof || D.asof));
  if (!isRecon && !isChurn) {
    const a = st.start, b = st.end, n = diff(a, b) + 1;
    $("rangeLabel").innerHTML = (a === b ? fmtDY(a) : fmtD(a) + " to " + fmtDY(b)) + `<small>${n} ${n === 1 ? "day" : "days"}, US Eastern time</small>`;
    $("from").value = a; $("to").value = b;
    document.querySelectorAll("[data-q]").forEach(x => { const r = quickRange(x.dataset.q); x.setAttribute("aria-pressed", String(r[0] === a && r[1] === b)); });
    const nt = $("rangeNote");
    if (!span()) { nt.hidden = false; nt.textContent = "No data for these dates. The data covers " + fmtDY(MIN) + " to " + fmtDY(MAX) + ". Pick a date inside that range."; }
    else if (a < MIN || b > MAX) { nt.hidden = false; nt.textContent = "Showing " + fmtDY(days[span()[0]]) + " to " + fmtDY(days[span()[1]]) + ". The data covers " + fmtDY(MIN) + " to " + fmtDY(MAX) + "."; }
    else nt.hidden = true;
  }
  if (st.tab === "volume") renderVolume(); else if (st.tab === "productivity") renderProductivity(); else if (st.tab === "recons") renderRecons(); else if (st.tab === "churn") CH.show($("view-churn")); else renderSkips();
}
document.querySelectorAll(".tab").forEach(b => b.onclick = () => { st.tab = b.dataset.tab; try { history.replaceState(null, "", "#" + st.tab); } catch (e) { location.hash = st.tab; } render(); });
window.addEventListener("hashchange", () => { st.tab = tabFromHash(); render(); });
document.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { const r = quickRange(b.dataset.q); setRange(r[0], r[1]); });
document.querySelectorAll("[data-rq]").forEach(b => b.onclick = () => { st.rm = b.dataset.rq; render(); });
$("prev").onclick = () => setRange(addDays(st.start, -7), addDays(st.end, -7));
$("next").onclick = () => setRange(addDays(st.start, 7), addDays(st.end, 7));
$("from").onchange = e => { if (e.target.value) setRange(e.target.value, st.end < e.target.value ? e.target.value : st.end); };
$("to").onchange = e => { if (e.target.value) setRange(st.start > e.target.value ? e.target.value : st.start, e.target.value); };
render();

}
