"use strict";
/* Unit-Tests für app/static/perf.js: zeitgewichtete Rendite, XIRR, Vergleichsindex mit denselben Geldflüssen,
   Rendite pro Jahr und Erträge pro Monat/Jahr. Läuft mit Node ohne Browser.
   Aufruf: node tests/perf_calc.js */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");

const ctx = { Date, Math, Number, String, Object, Array, Set, Map, JSON, isFinite, Infinity, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app", "static", "perf.js"), "utf8")
  + "\n;globalThis.T = { dayNum, xirr, annualize, perfOf, incomeBuckets, benchLookup, rangeTwr, rangeGain, potRate };", ctx);
const X = ctx.T;

let n = 0;
const near = (a, b, tol, msg) => { n++; assert.ok(a != null && Math.abs(a - b) <= tol, `${msg}: ${a} statt ${b}`); };
const eq = (a, b, msg) => { n++; assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, msg); };   // Arrays aus dem vm-Kontext
const iso = (d0, k) => new Date(Date.UTC(...d0) + k * 864e5).toISOString().slice(0, 10);

// --- Gewinn eines Ausschnitts: Einzahlungen zählen nicht, der erste Tag des Verlaufs nur, wenn er am Anfang steht
{
  const h = [["2025-01-01", 990, 1000, 1000], ["2025-01-02", 1010, 1000, 0], ["2025-01-03", 1530, 1500, 500], ["2025-01-04", 1500, 1500, 0]];
  near(X.rangeGain(h, "2025-01-01", "2025-01-04"), 0, 1e-9, "Gewinn ab dem ersten Tag = Wert − Einzahlungen");
  near(X.rangeGain(h, "2025-01-02", "2025-01-03"), 20, 1e-9, "Einzahlung ist kein Gewinn");
  near(X.rangeGain(h, "2025-01-03", "2025-01-04"), -30, 1e-9, "Verlust");
  near(X.rangeGain(h, "2025-01-03", "2025-01-03"), 0, 1e-9, "derselbe Tag");
}
// --- XIRR: einfache Fälle
near(X.xirr([[0, -1000], [365, 1100]]), 0.10, 1e-6, "XIRR 10 % in einem Jahr");
near(X.xirr([[0, -1000], [730, 1210]]), 0.10, 1e-6, "XIRR 10 % über zwei Jahre");
near(X.xirr([[0, -1000], [365, 900]]), -0.10, 1e-6, "XIRR Verlust");
{
  const r = X.xirr([[0, -1000], [182, -1000], [365, 2100]]);
  const npv = -1000 - 1000 / Math.pow(1 + r, 182 / 365) + 2100 / Math.pow(1 + r, 1);
  near(npv, 0, 1e-4, "XIRR mit zwei Einzahlungen geht auf");
}
eq(X.xirr([[0, -1000]]), null, "XIRR ohne Endwert");
eq(X.xirr([[0, 1000], [365, 1100]]), null, "XIRR ohne Einzahlung");

// --- Ausschnitt des Verlaufs: «Max» muss die Rendite seit Beginn ergeben, auch wenn der erste Tag Gebühren kostet
{
  const h = [["2025-01-01", 990, 0, 1000], ["2025-01-02", 1000, 0, 0], ["2025-01-03", 1100, 0, 0], ["2025-01-04", 1210, 0, 0]];
  const p = X.perfOf(h, null);
  near(p.daily[0], -0.01, 1e-9, "erster Tag mit Gebühren");
  near(X.rangeTwr(h, p.daily, "2025-01-01", "2025-01-04"), p.twr, 1e-12, "Max = Rendite seit Beginn");
  near(X.rangeTwr(h, p.daily, "2025-01-02", "2025-01-04"), 0.21, 1e-9, "Ausschnitt ab Schlusskurs des Starttags");
}

// --- Verlauf mit 10 % pro Jahr und regelmässigen Einzahlungen: zeitgewichtet und XIRR ≈ 10 %
const g = Math.pow(1.1, 1 / 365);
function build(days, flowAt, d0 = [2024, 0, 1]) {
  const h = [];
  let v = 0;
  for (let k = 0; k <= days; k++) {
    const f = flowAt(k);
    v = (v + f) * g;
    h.push([iso(d0, k), Math.round(v * 100) / 100, 0, f]);
  }
  return h;
}
{
  const h = build(730, (k) => (k % 30 === 0 ? 500 : 0));
  const bench = { start: h[0][0], values: h.map((_, k) => 100 * Math.pow(g, k + 1)) };
  const p = X.perfOf(h, bench);
  near(p.twrPa, 0.10, 0.002, "zeitgewichtet p.a. unabhängig von Einzahlungen");
  near(p.mwr, 0.10, 0.002, "XIRR bei gleichmässigem Wachstum");
  eq(p.days, 730, "Tage");
  near(p.line[p.line.length - 1], h[h.length - 1][1], h[h.length - 1][1] * 0.002, "Index mit gleichem Wachstum = Portfolio");
  near(p.bPa, 0.10, 0.002, "Index p.a.");
  eq(p.years.map((y) => y.y), ["2024", "2025"], "Jahre (2024 hat 366 Tage)");
  near(p.years[1].twr, 0.10, 0.002, "Rendite 2025");
  const y = p.years[1];
  near(y.gain, y.end - y.start - y.flow, 1e-6, "Gewinn = Ende − Anfang − Einzahlungen");
  near(y.bench, 0.10, 0.002, "Index 2025");
  near(p.bMwr, p.ownMwr, 0.002, "XIRR Index = XIRR Portfolio bei gleichem Wachstum");
  near(p.ownMwr, p.mwr, 0.002, "eigene XIRR ab dem ersten Indexkurs");
  eq(p.years[0].partialStart, false, "2024 beginnt am 1.1.");
  eq(p.years[1].partialEnd, false, "2025 bis 31.12.");
}
// --- Auszahlung: zeitgewichtete Rendite bleibt gleich, Wert sinkt
{
  const h = build(400, (k) => (k === 0 ? 10000 : k === 200 ? -5000 : 0));
  const p = X.perfOf(h, null);
  near(p.twrPa, 0.10, 0.002, "zeitgewichtet mit Auszahlung");
  near(p.mwr, 0.10, 0.002, "XIRR mit Auszahlung");
  eq(p.line, null, "ohne Index keine Linie");
}
// --- Kurz: unter einem Jahr nicht annualisiert
{
  const h = build(100, (k) => (k === 0 ? 1000 : 0));
  const p = X.perfOf(h, { start: h[0][0], values: [] });
  eq(p.twrPa, null, "unter einem Jahr kein p.a.");
  near(p.twr, Math.pow(g, 101) - 1, 1e-4, "Rendite seit Beginn");
  near(p.mwrTot, p.twr, 0.002, "geldgewichtet seit Beginn");
  eq(p.line, null, "Index ohne Kurse");
}
// --- Index beginnt später als das Portfolio: Start mit dem damaligen Wert
{
  const h = build(60, (k) => (k === 0 || k === 40 ? 1000 : 0));
  const values = h.map((_, k) => (k < 20 ? null : 50));          // flacher Index ab Tag 20
  const p = X.perfOf(h, { start: h[0][0], values });
  eq(p.line[10], null, "vor dem ersten Indexkurs leer");
  near(p.line[20], h[20][1], 0.01, "Start mit dem Portfoliowert");
  near(p.line[60], h[20][1] + 1000, 0.01, "flacher Index: Wert + Einzahlung");
}
// --- Index: Verkauf über den Bestand hinaus wird bei 0 gekappt
{
  const h = [["2025-01-01", 1000, 0, 1000], ["2025-01-02", 1000, 0, 0], ["2025-01-03", 0, 0, -1500]];
  const p = X.perfOf(h, { start: "2025-01-01", values: [10, 10, 10] });
  eq(p.line[2], 0, "kein negativer Indexbestand");
}
// --- Erträge pro Monat/Jahr
{
  const inc = [["2025-11", 10, 0], ["2026-01", 5, 2], ["2026-03", -1, 4]];
  const now = new Date(2026, 3, 15);
  const m = X.incomeBuckets(inc, "M", now);
  eq(m.map((r) => r[0]), ["2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04"], "Monate ab dem ersten Ertrag");
  eq(m[1], ["2025-12", 0, 0], "leerer Monat");
  eq(X.incomeBuckets(inc, "Y", now), [["2025", 10, 0], ["2026", 4, 6]], "Jahre");
  eq(X.incomeBuckets([["2020-01", 1, 0]], "M", now).length, 24, "höchstens 24 Monate");
  eq(X.incomeBuckets([], "M", now), [], "keine Erträge");
}
// --- Index liegt vorne: flacher Portfoliowert, steigender Index -> Index-XIRR höher, Linie über dem Wert
{
  const h = [];
  for (let k = 0; k <= 730; k++) h.push([iso([2024, 0, 1], k), 1000 * (1 + Math.floor(k / 365)), 0, k % 365 === 0 ? 1000 : 0]);
  const values = h.map((_, k) => 100 * Math.pow(g, k));
  const p = X.perfOf(h, { start: h[0][0], values });
  n++; assert.ok(p.line[730] > h[730][1] && p.bMwr > 0.09 && Math.abs(p.ownMwr) < 0.002, `Index vorne: ${p.bMwr} / ${p.ownMwr}`);
}
// --- Sparrate eines Topfs
{
  const p = { amount: 400, target: 1600, target_date: "2027-07-01", show_rate: true };
  eq(X.potRate(p, "2027-01-01"), { months: 6, monthly: 200 }, "Rate über 6 Monate");
  eq(X.potRate(p, "2027-01-02"), { months: 5, monthly: 240 }, "angebrochener Monat zählt nicht");
  eq(X.potRate({ ...p, target_date: "2027-01-20" }, "2027-01-01"), { months: 1, monthly: 1200 }, "mindestens 1 Monat");
  eq(X.potRate({ ...p, amount: 599.99, target_date: "2027-04-01" }, "2027-01-01"), { months: 3, monthly: 334 }, "aufgerundet");
  eq(X.potRate(p, "2027-07-01"), { overdue: true }, "Zieldatum erreicht");
  for (const x of [{ show_rate: false }, { target: null }, { target_date: null }, { amount: 1600 }])
    eq(X.potRate({ ...p, ...x }, "2027-01-01"), null, `keine Rate: ${JSON.stringify(x)}`);
}
console.log(`perf_calc: ${n} Prüfungen OK`);
