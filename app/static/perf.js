"use strict";
/* Rendite-Berechnungen ohne DOM (auch von tests/perf_calc.js mit Node geprüft): zeitgewichtete Rendite, XIRR,
   Vergleichsindex mit denselben Geldflüssen und Erträge pro Monat/Jahr.
   Grundlage ist der Verlauf [Datum, Wert, investiert, Geldfluss]: Geldfluss = Geld, das an diesem Tag von aussen
   hinein (positiv) bzw. hinaus (negativ) geflossen ist. Zeitgewichtet: Tagesrenditen ohne Ein- und Auszahlungen
   verkettet (wie bei Fonds). XIRR: Jahreszins, mit dem alle Geldflüsse und der heutige Wert aufgehen. */
const dayNum = (iso) => Math.round(Date.parse(iso + "T00:00:00Z") / 864e5);
function benchLookup(b) {
  if (!b || !b.values || !b.values.some((v) => v > 0)) return null;
  const s0 = dayNum(b.start);
  return (iso) => { const v = b.values[dayNum(iso) - s0]; return v > 0 ? v : null; };
}
function xirr(cfs) {
  if (cfs.length < 2 || !cfs.some((c) => c[1] > 0) || !cfs.some((c) => c[1] < 0)) return null;
  const d0 = cfs[0][0];
  const npv = (r) => cfs.reduce((a, [d, v]) => a + v / Math.pow(1 + r, (d - d0) / 365), 0);
  let lo = -0.99, hi = 1, flo = npv(lo), fhi = npv(hi);
  while (isFinite(fhi) && flo * fhi > 0 && hi < 1e6) { hi *= 10; fhi = npv(hi); }
  if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return null;
  for (let k = 0; k < 200 && hi - lo > 1e-10; k++) {
    const mid = (lo + hi) / 2, f = npv(mid);
    if (isFinite(f) && (f > 0) === (flo > 0)) { lo = mid; flo = f; } else hi = mid;
  }
  return (lo + hi) / 2;
}
const annualize = (r, days) => (r == null || days < 365 ? null : Math.pow(1 + r, 365 / days) - 1);
function perfOf(h, bench) {
  const n = h.length;
  if (n < 2) return null;
  const P = benchLookup(bench);
  const daily = h.map((p, i) => {
    const V = p[1], F = p[3] || 0, Vp = i ? h[i - 1][1] : 0, den = Vp + F;
    const r = den > 1 ? (V - Vp - F) / den : 0;
    return isFinite(r) ? r : 0;
  });
  const first = h[0][0], last = h[n - 1][0], days = dayNum(last) - dayNum(first);
  const twr = daily.reduce((a, r) => a * (1 + r), 1) - 1;
  const cfs = [];
  for (const p of h) if (p[3]) cfs.push([dayNum(p[0]), -p[3]]);
  cfs.push([dayNum(last), h[n - 1][1]]);
  const mwr = xirr(cfs);
  // Index: dieselben Geldflüsse an denselben Tagen in den Index (ab dem ersten Indexkurs mit dem damaligen Wert)
  let line = null, units = null, bFrom = null;
  if (P) {
    line = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      const px = P(h[i][0]);
      if (!px) continue;
      if (units == null) { if (!(h[i][1] > 0)) continue; units = h[i][1] / px; bFrom = i; }
      else units = Math.max(0, units + (h[i][3] || 0) / px);
      line[i] = units * px;
    }
    if (bFrom == null) line = null;
  }
  const bRet = (a, b) => { const pa = P && P(a), pb = P && P(b); return pa && pb ? pb / pa - 1 : null; };
  // Jahre: Wert am Jahresende gegen das Vorjahresende, ohne Ein- und Auszahlungen
  const years = [];
  let cur = null;
  for (let i = 0; i < n; i++) {
    const y = h[i][0].slice(0, 4);
    if (!cur || cur.y !== y) { cur = { y, i0: i, start: i ? h[i - 1][1] : 0, flow: 0, g: 1, from: h[i][0] }; years.push(cur); }
    cur.flow += h[i][3] || 0; cur.g *= 1 + daily[i]; cur.end = h[i][1]; cur.to = h[i][0];
  }
  for (const yr of years) {
    yr.gain = yr.end - yr.start - yr.flow; yr.twr = yr.g - 1;
    yr.partialStart = yr.from > yr.y + "-01-01" && yr.i0 === 0;
    yr.partialEnd = yr.to < yr.y + "-12-31";
    yr.bench = bRet(yr.i0 ? h[yr.i0 - 1][0] : yr.from, yr.to);
  }
  const bTot = bFrom != null ? bRet(h[bFrom][0], last) : null;
  const bDays = bFrom != null ? dayNum(last) - dayNum(h[bFrom][0]) : 0;
  // Geldgewichtet (XIRR) mit denselben Geldflüssen: eigenes Portfolio und Index ab dem ersten Indexkurs – das ist
  // derselbe Vergleich wie «heute hättest du …» (Wert gegen Indexlinie), nur als Jahresrendite
  let bMwr = null, ownMwr = null;
  if (line) {
    const cf = [[dayNum(h[bFrom][0]), -h[bFrom][1]]];
    for (let i = bFrom + 1; i < n; i++) if (h[i][3]) cf.push([dayNum(h[i][0]), -h[i][3]]);
    bMwr = xirr([...cf, [dayNum(last), line[n - 1]]]);
    ownMwr = xirr([...cf, [dayNum(last), h[n - 1][1]]]);
  }
  return { daily, days, first, twr, twrPa: annualize(twr, days), mwr, mwrTot: mwr == null ? null : Math.pow(1 + mwr, days / 365) - 1,
    line, bTot, bPa: annualize(bTot, bDays), bDays, bMwr, ownMwr, years, P };
}
/* Zeitgewichtete Rendite eines Ausschnitts. Beginnt er am ersten Tag des Verlaufs, zählt dieser Tag mit
   (Gebühren und Kursbewegung des ersten Kaufs) – sonst ergäbe «Max» etwas anderes als die Rendite seit Beginn. */
function rangeTwr(h, daily, from, to) {
  let g = 1;
  h.forEach((p, i) => { if ((p[0] > from || (i === 0 && p[0] === from)) && p[0] <= to) g *= 1 + daily[i]; });
  return g - 1;
}
/* Gewinn desselben Ausschnitts in Franken: Wertveränderung ohne Ein- und Auszahlungen (Tage wie bei rangeTwr) */
function rangeGain(h, from, to) {
  let g = 0;
  h.forEach((p, i) => { if ((p[0] > from || (i === 0 && p[0] === from)) && p[0] <= to) g += p[1] - (i ? h[i - 1][1] : 0) - (p[3] || 0); });
  return g;
}
function incomeBuckets(inc, g, now = new Date()) {
  if (!inc.length) return [];
  const map = new Map();
  for (const [m, d, i] of inc) { const k = g === "Y" ? m.slice(0, 4) : m; const e = map.get(k) || [0, 0]; e[0] += d; e[1] += i; map.set(k, e); }
  const keys = [];
  if (g === "Y") for (let y = +inc[0][0].slice(0, 4); y <= now.getFullYear(); y++) keys.push(String(y));
  else {
    let y = now.getFullYear(), mo = now.getMonth() + 1;
    const first = inc[0][0];
    for (let k = 0; k < 24; k++) {
      const key = `${y}-${String(mo).padStart(2, "0")}`;
      if (key < first) break;
      keys.unshift(key);
      if (--mo === 0) { mo = 12; y--; }
    }
  }
  return keys.map((k) => [k, ...(map.get(k) || [0, 0])]);
}

/* Monatliche Sparrate eines Topfs: fehlender Betrag durch die vollen Monate bis zum Zieldatum (mindestens 1), auf
   ganze Beträge aufgerundet. null = nichts anzuzeigen (ausgeschaltet, kein Ziel/Datum oder Ziel erreicht). */
function potRate(p, today) {
  if (p.show_rate === false || !p.target || !p.target_date) return null;
  const open = Math.round((p.target - p.amount) * 100) / 100;
  if (open <= 0) return null;
  if (p.target_date <= today) return { overdue: true };
  const [y, m, d] = today.split("-").map(Number), [ty, tm, td] = p.target_date.split("-").map(Number);
  const months = Math.max(1, (ty - y) * 12 + tm - m - (td < d ? 1 : 0));
  return { months, monthly: Math.ceil(open / months) };
}
