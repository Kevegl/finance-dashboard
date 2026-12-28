"use strict";
/* Spartipps & Vorsorge: Steuer-Schätzung, 3a-Stand, FIRE-/Pensionsrechner, Fristen und Tipp-Katalog.
   Alles wird im Browser gerechnet, gespeichert wird nur das Profil (POST /api/plan).
   Kantonsdaten stehen in CANTONS – weitere Kantone lassen sich dort ergänzen.
   Alle Tarife sind Näherungen (ohne Gewähr) und ersetzen keine Steuerberatung. */

/* Jahreswerte. Pro Jahr genügt die AHV-Maximalrente (CHF/Monat): die 3a-Maximalbeträge sind gesetzlich daran
   gekoppelt (24 % bzw. 120 % der jährlichen Maximalrente). Neue Jahre hier ergänzen (kommt per Update);
   fehlt ein Jahr, gelten die Werte des letzten bekannten Jahres oder die vom Benutzer eingetragene Maximalrente. */
const YEAR_VALUES = {
  2026: { ahvMonth: 2520, a3Small: 7258, a3Big: 36288, ahvNe: [[350000, 530], [8850000, 26500]] },
  // 2027 (BSV): Beiträge Nichterwerbstätige 541 bis 27'050 CHF; Vermögensgrenzen vorläufig wie 2026
  2027: { ahvMonth: 2560, a3Small: 7373, a3Big: 36864, ahvNe: [[350000, 541], [8850000, 27050]] },
};
const CH_FIXED = {
  refAge: 65,           // AHV-Referenzalter
  a3From: 60,           // 3a-Bezug frühestens 5 Jahre vor dem Referenzalter
};
const curYear = () => new Date().getFullYear();
let CHV = null;          // Werte des laufenden Jahres, gesetzt durch setYearValues()
function setYearValues() {
  const y = curYear(), known = Object.keys(YEAR_VALUES).map(Number).sort((a, b) => a - b);
  const baseYear = known.filter((k) => k <= y).pop() || known[0], base = YEAR_VALUES[baseYear];
  const own = plan.P && ((plan.P.yearVals || {})[y] || {}).ahvMonth;
  let v, src;
  if (YEAR_VALUES[y]) { v = YEAR_VALUES[y]; src = "official"; }
  else if (own > 0) {   // aus der eingetragenen AHV-Maximalrente ableiten
    const f = own / base.ahvMonth;
    v = { ahvMonth: own, a3Small: Math.round(own * 12 * 0.24), a3Big: Math.round(own * 12 * 1.2),
      ahvNe: base.ahvNe.map(([w, c]) => [w, Math.round(c * f)]) };
    src = "user";
  } else { v = base; src = "fallback"; }
  // eigener 3a-Maximalbetrag (Einstellung), z.B. wenn für ein neues Jahr noch kein Update da ist
  const ov = (plan.P && (plan.P.yearVals || {})[y]) || {};
  const a3own = {};
  for (const k of ["a3Small", "a3Big"]) if (ov[k] > 0) a3own[k] = ov[k];
  if (Object.keys(a3own).length) v = { ...v, ...a3own };
  CHV = { ...CH_FIXED, ...v, ahvMax: v.ahvMonth * 12, year: y, baseYear, src, a3own: Object.keys(a3own).length > 0 };
  FED = FED_BY_YEAR[Object.keys(FED_BY_YEAR).map(Number).filter((k) => k <= y).pop() || 2026];
  CHV.fedYear = Object.keys(FED_BY_YEAR).map(Number).filter((k) => k <= y).pop() || 2026;
}
/* 3a-Maximum des laufenden Jahres ohne eigene Eingabe (amtlich, aus der AHV-Rente abgeleitet oder letztes bekanntes Jahr) */
function a3Official(key) {
  const P = plan.P, y = curYear(), saved = ((P.yearVals || {})[y] || {})[key];
  if (saved != null) delete P.yearVals[y][key];
  setYearValues();
  const v = CHV[key];
  if (saved != null) P.yearVals[y][key] = saved;
  setYearValues();
  return v;
}
function setA3Max(key, val) {
  const y = curYear(), cur = { ...((plan.P.yearVals || {})[y] || {}) };
  if (val > 0) cur[key] = Math.round(val); else delete cur[key];
  if (Object.keys(cur).length) plan.P.yearVals[y] = cur; else delete plan.P.yearVals[y];
}
function cantonRate(c = canton()) {
  const ys = Object.keys(c.rates).map(Number).sort((a, b) => a - b);
  return c.rates[ys.filter((k) => k <= curYear()).pop() || ys[0]];
}

/* Direkte Bundessteuer 2026 (ESTV-Tabelle, Formular 58c): [ab Einkommen, Steuer an dieser Stelle, je weitere 100 CHF].
   Restbeträge unter 100 CHF fallen weg; darüber hinaus höchstens 11.5 % des Einkommens. */
const FED_BY_YEAR = { 2026: {
  single: [[15200, 0, 0.77], [33200, 138.60, 0.88], [43500, 229.20, 2.64], [58000, 612.00, 2.97], [76200, 1152.50, 5.94],
    [82100, 1502.95, 6.6], [108900, 3271.75, 8.8], [141500, 6140.55, 11], [185100, 10936.55, 13.2]],
  married: [[29700, 0, 1], [53400, 237, 2], [61300, 395, 3], [79100, 929, 4], [94900, 1561, 5], [108700, 2251, 6],
    [120600, 2965, 7], [130500, 3658, 8], [138400, 4290, 9], [144300, 4821, 10], [148300, 5221, 11], [150400, 5452, 12],
    [152400, 5692, 13]],
  flat: 11.5,
  child: 263,           // Elterntarif: Abzug vom Steuerbetrag pro Kind
} };
let FED = FED_BY_YEAR[2026];

/* Kantone: Tarif der einfachen Staatssteuer als [Stufenbreite, Satz in %] */
const CANTONS = {
  ZH: {
    name: ["Zürich", "Zurich"],
    rates: { 2026: 95, 2027: 95 },   // Staatssteuerfuss nach Jahr
    muni: 119,          // Vorgabe: Stadt Zürich
    muniRange: [70, 130],
    single: [[6700, 0], [4700, 2], [4700, 3], [7600, 4], [9300, 5], [10700, 6], [12400, 7], [17000, 8],
      [33600, 9], [33200, 10], [52700, 11], [68400, 12], [Infinity, 13]],
    married: [[13500, 0], [6300, 2], [8000, 3], [9700, 4], [11000, 5], [14000, 6], [16300, 7], [18400, 8],
      [22400, 9], [33600, 10], [48500, 11], [117500, 12], [Infinity, 13]],
  },
};

const PLAN_DEFAULTS = {
  canton: "ZH", civil: "single", kids: 0, income: 85000, muni: 119, church: 0, marg: "",
  age: 35, pk: true, earned: 100000, buyIn: 0, buyYears: 3,
  spend: 60000, save: 20000, a3full: true, ret: 4, swr: 3.5, fireAge: 55, ahv: 28000, pkRente: 18000,
  wealthFree: "", wealth3a: "", pf3a: "cmp", cfg3a: {}, yearVals: {}, gemeinde: "", gemVar: 0, konf: "none", taxYear: "", done: {}, cat: "all", hideDone: false,
};

const plan = { openTips: new Set(), sec: "next", P: null, dash: null, rates: {}, muni: {}, saveT: null, loading: false, open3a: new Set(), muniLoaded: false,
  ageSet: false, keepTips: new Set(), saveState: "", saveErr: "", saveN: 0, openDet: new Set(), allTips: false, chartRO: null };

/* ---------- Hilfen ---------- */
const chf = (v) => (state.hide ? `CHF ${HIDDEN}` : money(Math.round(v || 0), "CHF", { dec: 0 }));
const pctS = (v, d = 1) => `${num(v, d)} %`;
const nv = (v, d = 0) => { const x = Number(v); return v === "" || v == null || !isFinite(x) ? d : x; };
/* Erlaubte Bereiche der Zahlenfelder; ohne Eintrag in REQUIRED darf ein Feld leer sein */
const LIMITS = { kids: [0, 15], income: [0, 1e8], muni: [0, 300], church: [0, 50], marg: [0, 60], age: [16, 94], spend: [0, 1e8], save: [0, 1e8],
  earned: [0, 1e8], ahv: [0, 1e6], pkRente: [0, 1e7], buyIn: [0, 1e8], buyYears: [1, 10], ret: [-10, 15], swr: [0.5, 10], wealthFree: [0, 1e10], wealth3a: [0, 1e9] };
const REQUIRED = new Set(["age", "muni", "buyYears", "ret", "swr"]);
/* Betrag lesen: 85'000, 85 000, 85.000 und 1234,50; leer = "", unlesbar = NaN */
function parseAmt(txt) {
  let t = String(txt).replace(/[\s'’‘`]/g, "").replace(/−/g, "-");
  if (t === "") return "";
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, "");
  return /^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(t) ? Number(t.replace(",", ".")) : NaN;
}
const fmtAmt = (v) => (v === "" || v == null || !isFinite(Number(v)) ? "" : num(Number(v), 2));
const readField = (el) => (el.classList.contains("amt") ? parseAmt(el.value) : el.validity.badInput ? NaN : el.value === "" ? "" : Number(el.value));
const fieldOk = (k, v) => (v === "" || v == null ? !REQUIRED.has(k) : !LIMITS[k] || (Number(v) >= LIMITS[k][0] && Number(v) <= LIMITS[k][1]));
function limitMsg(k) {
  const [a, b] = LIMITS[k];
  return L(`Bitte einen Wert von ${num(a, 1)} bis ${num(b, 0)} eingeben.`, `Please enter a value from ${num(a, 1)} to ${num(b, 0)}.`);
}
/* Vorgaben, die noch nicht als eigene Angabe bestätigt sind (plan.P.own), gelten als Beispielwerte */
const EXAMPLES = { income: ["Einkommen", "income"], muni: ["Gemeindesteuerfuss", "municipal rate"], age: ["Alter", "age"], spend: ["Ausgaben", "expenses"],
  save: ["Sparen", "savings"], ahv: ["AHV-Rente", "AHV pension"], pkRente: ["PK-Rente", "pension fund annuity"] };
const EX_SEC = { next: ["income", "muni"], fire: ["age", "spend", "save", "ahv", "pkRente"], tips: ["income", "muni", "spend", "save"], profile: Object.keys(EXAMPLES) };
const isExample = (k) => !!EXAMPLES[k] && !(plan.P.own || {})[k] && plan.P[k] === PLAN_DEFAULTS[k] && !(k === "muni" && muniVariants());
function setOwn(...keys) {
  plan.P.own = { ...(plan.P.own || {}) };
  for (const k of keys) if (EXAMPLES[k]) plan.P.own[k] = true;
  if (keys.includes("age")) plan.ageSet = plan.P.age !== "";
}
/* Neu zeichnen, ohne den Tastaturfokus zu verlieren: dasselbe Element danach wieder fokussieren */
function focusSel(a) {
  if (a.id) return `#${CSS.escape(a.id)}`;
  const at = (el, n) => `[data-${n}="${CSS.escape(el.dataset[n])}"]`;
  if (a.dataset.c3) return `${at(a.closest("[data-cfg]"), "cfg")} ${at(a, "c3")}`;
  for (const n of ["k", "done", "cat", "pf3a"]) if (a.dataset[n] != null) return at(a, n);
  if (a.tagName === "SUMMARY") for (const n of ["det", "tip", "cfg"]) if (a.parentElement.dataset[n] != null) return `${at(a.parentElement, n)} > summary`;
  return "";
}
function keepFocus(draw) {
  const a = document.activeElement, sel = a && a.closest && a.closest("#planView") ? focusSel(a) : "";
  draw();
  if (!sel || a.isConnected) return;
  const el = document.querySelector(`#planView ${sel}`);
  if (el) el.focus({ preventScroll: true });
}
function canton() { return CANTONS[plan.P.canton] || CANTONS.ZH; }

/* ---------- Steuern ---------- */
function cantonSimple(inc, married) {
  let tax = 0, rest = Math.max(0, inc);
  for (const [w, r] of canton()[married ? "married" : "single"]) {
    const part = Math.min(rest, w);
    tax += part * r / 100; rest -= part;
    if (rest <= 0) break;
  }
  return tax;
}
function fedTax(inc, married, kids) {
  inc = Math.floor(Math.max(0, inc) / 100) * 100;
  let tax = 0;
  for (const [from, base, per100] of FED[married ? "married" : "single"]) if (inc >= from) tax = base + (inc - from) * per100 / 100;
  tax = Math.min(tax, inc * FED.flat / 100);
  return Math.max(0, tax - kids * FED.child);
}
/* Gemeindesteuerfüsse: gewähltes Steuerjahr, sonst das laufende bzw. letzte davor. Gemeinden, die für das Jahr
   noch nichts beschlossen haben, gelten mit dem letzten bekannten Stand (carried). */
const KONF = [["none", "Keine / andere", "None / other"], ["ref", "Reformiert", "Reformed"], ["kath", "Römisch-katholisch", "Roman Catholic"], ["christkath", "Christkatholisch", "Christ Catholic"]];
function muniTable() {
  const t = (plan.rates || {})[plan.P.canton] || {}, years = Object.keys(t).sort();
  if (!years.length) return null;
  const year = years.includes(String(plan.P.taxYear)) ? String(plan.P.taxYear)
    : years.filter((y) => Number(y) <= curYear()).pop() || years[years.length - 1];
  const rows = Object.assign({}, ...years.filter((y) => y <= year).map((y) => t[y]));
  return { year, years, rows, carried: Object.keys(rows).filter((n) => !t[year][n]).length };
}
function muniVariants(name = plan.P.gemeinde) { const t = muniTable(); return (t && name && t.rows[name]) || null; }
/* Gemeinde- und Kirchensteuerfuss: aus der Tabelle, falls eine Gemeinde gewählt ist, sonst aus dem Profil */
function rates(P = plan.P, name = P.gemeinde, variant = P.gemVar) {
  const vs = muniVariants(name);
  if (vs) {
    const v = vs[Math.min(Math.max(0, nv(variant)), vs.length - 1)], k = KONF.findIndex((x) => x[0] === P.konf);
    const base = v[0], withC = k > 0 && v[k] != null ? v[k] : base;
    return { muni: base, church: Math.max(0, withC - base), csv: true };
  }
  return { muni: nv(P.muni, canton().muni), church: nv(P.church), csv: false };
}
/* Verheiratete und Alleinerziehende rechnen mit dem Verheiratetentarif */
function taxes(inc, P = plan.P, r = rates(P)) {
  const married = P.civil !== "single";
  const simple = cantonSimple(inc, married);
  const cant = simple * (cantonRate() + r.muni + r.church) / 100;
  const fed = fedTax(inc, married, nv(P.kids));
  return { simple, cant, fed, total: cant + fed };
}
function marginal(inc) {
  if (plan.P.marg !== "" && isFinite(Number(plan.P.marg))) return Number(plan.P.marg) / 100;
  return Math.max(0, (taxes(inc).total - taxes(Math.max(0, inc - 1000)).total) / 1000);
}
/* Ersparnis eines Abzugs: mit eigenem Grenzsteuersatz (falls gesetzt) linear, sonst exakt über den Tarif */
function saving(inc, ded, own = true) {
  ded = Math.min(ded, inc);
  if (ded <= 0) return 0;
  if (own && plan.P.marg !== "" && isFinite(Number(plan.P.marg))) return ded * Number(plan.P.marg) / 100;
  return taxes(inc).total - taxes(inc - ded).total;
}
function a3Limit(P = plan.P, v = CHV) {
  return P.pk ? v.a3Small : Math.min(v.a3Big, Math.max(0, nv(P.earned)) * 0.2);
}
/* 3a-Maximum eines künftigen Jahres: hinterlegter Wert des Jahres bzw. des letzten bekannten Jahres, mindestens CHV */
function a3LimitYear(P, y) {
  const k = Object.keys(YEAR_VALUES).map(Number).filter((x) => x <= y).sort((a, b) => a - b).pop();
  const v = k && k > CHV.year ? YEAR_VALUES[k] : CHV;
  return a3Limit(P, v);
}

/* ---------- FIRE / Pensionierung ---------- */
function ahvNonEmployed(w) {
  const [[w0, c0], [w1, c1]] = CHV.ahvNe;
  if (w <= w0) return c0;
  return Math.min(c1, c0 + (w - w0) * (c1 - c0) / (w1 - w0));
}
function wealthNow() {
  const P = plan.P, d = plan.dash || {};
  return {
    free: P.wealthFree !== "" ? nv(P.wealthFree) : (d.free || 0),
    p3: P.wealth3a !== "" ? nv(P.wealth3a) : sel3a().reduce((a, x) => a + x.value, 0),
  };
}
/* Einstellungen pro 3a-Konto (z.B. Partner/in), Vorgabe aus dem Profil */
function cfg3a(id) {
  const c = (plan.P.cfg3a || {})[id] || {};
  return { pk: c.pk ?? plan.P.pk, earned: c.earned ?? plan.P.earned, income: c.income ?? "" };
}
function save3aFor(id, ded) {
  const cf = cfg3a(id);
  return cf.income === "" ? saving(nv(plan.P.income), ded) : saving(nv(cf.income), ded, false);
}
/* Gewählte 3a-Portfolios: eines oder (Vergleich) alle */
function sel3a() {
  const list = (plan.dash && plan.dash.pf3a) || [];
  const one = list.find((x) => String(x.id) === String(plan.P.pf3a));
  return one ? [one] : list;
}
/* Jahresweise Simulation in heutiger Kaufkraft (reale Rendite), Steuern vereinfacht ignoriert.
   Die 3a ist bis 60 gesperrt: Vorher muss das freie Vermögen allein reichen (locked = daran scheitert es). */
function simulate(fireAge) {
  const P = plan.P, r = nv(P.ret) / 100, a0 = Math.round(nv(P.age, 35));
  let { free, p3 } = wealthNow();
  const marks = {}, ahvCost = [];
  for (let age = a0; age <= 95; age++) {
    marks[age] = free + p3;
    if (age < fireAge) {
      free = free * (1 + r) + nv(P.save);
      p3 = p3 * (1 + r) + (P.a3full && age < CHV.refAge ? a3LimitYear(P, CHV.year + age - a0) : 0);
      continue;
    }
    p3 *= 1 + r;
    if (age >= CHV.a3From && p3 > 0) { free += p3; p3 = 0; }
    let need = nv(P.spend);
    if (age >= CHV.refAge) need -= nv(P.ahv) + nv(P.pkRente);
    else { const c = ahvNonEmployed(free + p3); need += c; ahvCost.push(c); }
    free = free * (1 + r) - need;
    if (free < 0) return { ok: false, broke: age, locked: p3 > 0, left: p3, marks, ahvCost };
  }
  return { ok: true, marks, ahvCost, end: free + p3 };
}
function earliestFire() {
  const a0 = Math.round(nv(plan.P.age, 35));
  for (let fa = a0; fa <= Math.max(70, a0); fa++) if (simulate(fa).ok) return fa;
  return null;
}

/* ---------- Fristen ---------- */
const DEADLINES = [
  { m: 11, d: 30, de: "Krankenkasse: Grundversicherung kündigen oder Franchise senken", en: "Health insurance: cancel basic cover or lower the deductible",
    tde: "Die Kündigung muss bis 30. November bei der Kasse eingetroffen sein (eingeschrieben). Prämien auf priminfo.admin.ch vergleichen. Eine höhere Franchise kann noch bis 31. Dezember gewählt werden.",
    ten: "The notice must reach the insurer by 30 November (registered mail). Compare premiums on priminfo.admin.ch. A higher deductible can still be chosen until 31 December." },
  { m: 12, d: 20, last: 31, de: "Säule 3a einzahlen, PK-Einkauf, Spenden", en: "Pay into pillar 3a, pension fund buy-in, donations",
    tde: "Massgebend ist die Gutschrift bis 31. Dezember – Banken empfehlen Zahlungen bis etwa 20. Dezember. Viele Pensionskassen haben für Einkäufe einen Stichtag Mitte Dezember.",
    ten: "What counts is the credit by 31 December – banks recommend paying by about 20 December. Many pension funds have a mid-December cut-off for buy-ins.",
    lde: "Letzte Tage: Säule 3a einzahlen, Spenden", len: "Last days: pay into pillar 3a, donations",
    ltde: "Massgebend ist die Gutschrift bis 31. Dezember. Sofort überweisen und an Wochenenden und Feiertage denken. Für PK-Einkäufe direkt bei der Pensionskasse nachfragen, ob es noch reicht.",
    lten: "What counts is the credit by 31 December. Transfer right away and allow for weekends and public holidays. For buy-ins, ask your pension fund directly whether there is still time." },
  { m: 2, d: 15, de: "Steuerunterlagen sammeln", en: "Collect tax documents",
    tde: "Lohnausweis, 3a- und PK-Einkaufsbescheinigungen, Steuerauszüge der Broker (z.B. IBKR-Jahresauszug), Krypto-Bestand per 31.12. (ESTV-Kursliste) und Belege für Weiterbildung, Spenden und Krankheitskosten.",
    ten: "Salary certificate, pillar 3a and buy-in certificates, broker tax statements (e.g. IBKR annual statement), crypto holdings as of 31 Dec (ESTV price list) and receipts for training, donations and medical costs." },
  { m: 3, d: 31, canton: "ZH", de: "Steuererklärung Kanton Zürich einreichen", en: "File the Canton of Zurich tax return",
    tde: "Frist 31. März. Eine Fristerstreckung lässt sich online beim Kantonalen Steueramt beantragen (bis 30. September kostenlos).",
    ten: "Due 31 March. An extension can be requested online from the cantonal tax office (free of charge until 30 September)." },
  { m: 9, d: 30, de: "Zusatzversicherungen prüfen · provisorische Steuern", en: "Review supplementary insurance · provisional taxes",
    tde: "Zusatzversicherungen haben oft eine Kündigungsfrist von 3 Monaten auf Ende Jahr. Im Kanton Zürich ist die provisorische Steuerrechnung am 30. September fällig – frühere Zahlungen werden verzinst.",
    ten: "Supplementary insurance often has a 3-month notice period to year end. In the Canton of Zurich the provisional tax bill is due on 30 September – earlier payments earn interest." },
];
function nextDeadlines(today = new Date()) {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return DEADLINES.filter((x) => !x.canton || x.canton === plan.P.canton).map((x) => {
    let dt = new Date(t0.getFullYear(), x.m - 1, x.d);
    let txt = {};
    if (dt < t0) {   // empfohlener Tag vorbei, aber die eigentliche Frist (last) läuft noch
      const end = x.last && new Date(t0.getFullYear(), x.m - 1, x.last);
      if (end && end >= t0) { dt = end; txt = { de: x.lde, en: x.len, tde: x.ltde, ten: x.lten }; }
      else dt = new Date(t0.getFullYear() + 1, x.m - 1, x.d);
    }
    return { ...x, ...txt, dt, days: Math.round((dt - t0) / 864e5) };
  }).sort((a, b) => a.dt - b.dt);
}

/* ---------- Tipp-Katalog ---------- */
const TIP_CATS = [
  ["all", "Alle", "All"], ["tax", "Steuern", "Taxes"], ["pension", "Vorsorge", "Pension"], ["invest", "Anlegen", "Investing"],
  ["life", "Alltag", "Everyday"], ["fire", "FIRE", "FIRE"], ["retire", "Pensionierung", "Retirement"], ["future", "Zukunft", "Outlook"],
];
/* impact: 3 = gross, 2 = mittel, 1 = klein; calc(c) liefert einen persönlichen Satz aus dem Profil.
   yearly: jedes Jahr neu zu erledigen (Häkchen gilt nur für das Jahr); until: Tipp bis zu diesem Jahr anzeigen,
   danach muss der Text überarbeitet werden. Platzhalter {a3s} {a3b} {ne0} {ne1} {y} = Werte des laufenden Jahres. */
const TIPS = [
  { id: "3a-max", ex: ["income", "muni"], yearly: true, cat: "tax", impact: 3,
    de: ["Säule 3a jedes Jahr voll einzahlen", "Einzahlungen sind vom Einkommen abziehbar: {a3s} CHF mit Pensionskasse, ohne PK 20 % des Erwerbseinkommens (max. {a3b} CHF). Das Guthaben ist bis zum Bezug von Einkommens- und Vermögenssteuer befreit."],
    en: ["Max out pillar 3a every year", "Contributions are deductible: CHF {a3s} with a pension fund, without one 20 % of earned income (max. CHF {a3b}). The balance is free of income and wealth tax until withdrawal."],
    calc: (c) => c.inc > 0 && L(`Bei dir: ${chf(c.a3)} einzahlen spart ca. ${chf(c.save3a)} Steuern pro Jahr.`, `For you: paying in ${chf(c.a3)} saves about ${chf(c.save3a)} in tax per year.`) },
  { id: "3a-back", ex: ["income", "muni"], yearly: true, cat: "tax", impact: 3,
    de: ["3a-Lücken nachzahlen (seit 2026 möglich)", "Seit 2026 lassen sich verpasste 3a-Beiträge für bis zu 10 Jahre nachzahlen – erstmals für Lücken ab 2025. Pro Jahr ist eine Nachzahlung bis zum kleinen 3a-Maximum möglich, zusätzlich zum laufenden Beitrag, der zuerst voll einbezahlt sein muss. Voraussetzung: AHV-pflichtiges Erwerbseinkommen im Lückenjahr und im Einzahlungsjahr. Die Nachzahlung ist voll abziehbar."],
    en: ["Catch up on pillar 3a gaps (possible since 2026)", "Since 2026, missed 3a contributions can be paid in retroactively for up to 10 years – starting with gaps from 2025. One catch-up payment per year up to the small 3a maximum is allowed on top of the regular contribution, which must be paid in full first. Requires AHV-liable earned income in the gap year and the payment year. The catch-up is fully deductible."],
    calc: (c) => c.inc > 0 && L(`Bei dir: eine Nachzahlung von ${chf(CHV.a3Small)} spart zusätzlich ca. ${chf(c.saveBack)}.`, `For you: a catch-up of ${chf(CHV.a3Small)} saves about ${chf(c.saveBack)} more.`) },
  { id: "pk-buy", ex: ["income", "muni"], yearly: true, cat: "tax", impact: 3,
    de: ["Pensionskassen-Einkauf gestaffelt planen", "Einkäufe in die PK sind voll abziehbar. Wegen der Progression lohnt es sich, grosse Einkäufe auf mehrere Jahre mit hohem Einkommen zu verteilen. Achtung: Nach einem Einkauf ist 3 Jahre lang kein Kapitalbezug möglich, WEF-Vorbezüge müssen zuerst zurückbezahlt werden. Deckungsgrad und Verzinsung der Kasse prüfen."],
    en: ["Plan pension fund buy-ins in stages", "Buy-ins are fully deductible. Because of progression, large buy-ins are best spread over several high-income years. Note: no lump-sum withdrawal for 3 years after a buy-in, and home-ownership withdrawals must be repaid first. Check the fund's funding ratio and interest rate."],
    calc: (c) => c.buy > 0 && c.inc > 0 && L(`Bei dir: ${chf(c.buy)} auf einmal spart ca. ${chf(c.buyOnce)}, verteilt auf ${c.years} Jahre ca. ${chf(c.buySplit)}.`, `For you: ${chf(c.buy)} at once saves about ${chf(c.buyOnce)}, spread over ${c.years} years about ${chf(c.buySplit)}.`) },
  { id: "deductions", yearly: true, cat: "tax", impact: 2,
    de: ["Alle Abzüge ausschöpfen", "Effektive Berufskosten statt Pauschale, wenn höher (Arbeitsweg, auswärtige Verpflegung, Homeoffice nur mit Auflagen). Weiterbildungskosten, Kinderdrittbetreuung, Krankheits- und Zahnarztkosten über dem Selbstbehalt von 5 % des Nettoeinkommens, Schuldzinsen und Liegenschaftsunterhalt. Belege über das Jahr sammeln."],
    en: ["Use every deduction", "Actual work expenses instead of the flat rate when higher (commute, meals away from home). Further training, third-party childcare, medical and dental costs above 5 % of net income, debt interest and property maintenance. Collect receipts throughout the year."] },
  { id: "donations", yearly: true, cat: "tax", impact: 1,
    de: ["Spenden bündeln", "Spenden an steuerbefreite gemeinnützige Organisationen sind bis 20 % des Nettoeinkommens abziehbar (ab 100 CHF pro Jahr). Wer regelmässig spendet, kann mehrere Jahresbeträge in einem Jahr zusammenfassen."],
    en: ["Bundle donations", "Donations to tax-exempt charities are deductible up to 20 % of net income (from CHF 100 per year). Regular donors can combine several years' worth into one year."] },
  { id: "withholding", yearly: true, cat: "tax", impact: 2,
    de: ["Verrechnungs- und Quellensteuern zurückholen", "Die 35 % Verrechnungssteuer auf Schweizer Dividenden und Zinsen gibt es über das Wertschriftenverzeichnis zurück – alle Konten und Depots deklarieren. Bei US-Aktien im IBKR-Depot das Formular W-8BEN ausfüllen (15 % statt 30 % US-Quellensteuer); die 15 % lassen sich über das Formular DA-1 anrechnen."],
    en: ["Reclaim withholding taxes", "The 35 % Swiss withholding tax on dividends and interest is refunded via the securities list – declare all accounts. For US shares at IBKR file the W-8BEN form (15 % instead of 30 % US withholding); the 15 % can be credited using form DA-1."] },
  { id: "accumulating", cat: "tax", impact: 1,
    de: ["Thesaurierend spart keine Steuern", "In der Schweiz werden auch reinvestierte Erträge thesaurierender Fonds und ETFs als Einkommen besteuert. Entscheidend ist die Ertragsrendite, nicht die Ausschüttungsart. Private Kapitalgewinne sind dagegen steuerfrei."],
    en: ["Accumulating funds don't save tax", "In Switzerland reinvested income of accumulating funds and ETFs is taxed as income too. What matters is the income yield, not the distribution type. Private capital gains, on the other hand, are tax-free."] },
  { id: "pro-trader", cat: "tax", impact: 2,
    de: ["Nicht als gewerbsmässiger Wertschriftenhändler gelten", "Kapitalgewinne bleiben steuerfrei, solange du privat anlegst. Risikofaktoren: Haltedauer unter 6 Monaten, Jahresvolumen über dem Fünffachen des Depots, Kapitalgewinne über 50 % des Einkommens, Fremdfinanzierung oder Derivate über Absicherung hinaus. Langfristiges Buy-and-Hold ist unproblematisch."],
    en: ["Avoid being classed as a professional trader", "Capital gains stay tax-free as long as you invest privately. Risk factors: holding periods under 6 months, annual volume above five times the portfolio, gains above 50 % of income, leverage or derivatives beyond hedging. Long-term buy-and-hold is fine."] },
  { id: "crypto", yearly: true, cat: "tax", impact: 1,
    de: ["Krypto richtig deklarieren", "Bitcoin gehört ins Wertschriftenverzeichnis und unterliegt der Vermögenssteuer zum ESTV-Jahresendkurs. Private Kursgewinne sind steuerfrei, Staking- oder Mining-Erträge dagegen Einkommen. Kaufbelege (z.B. Relai-Export) aufbewahren."],
    en: ["Declare crypto correctly", "Bitcoin belongs in the securities list and is subject to wealth tax at the ESTV year-end rate. Private price gains are tax-free, staking or mining income is taxable. Keep purchase records (e.g. the Relai export)."] },
  { id: "zh-muni", ex: ["income"], cat: "tax", impact: 2, canton: "ZH",
    de: ["Wohngemeinde zählt", "Die Gemeindesteuerfüsse im Kanton Zürich reichen von rund 70 % bis 130 % der einfachen Staatssteuer. Bei einem Umzug lohnt sich ein Vergleich – auch Kirchensteuer, Mieten und Pendelkosten einbeziehen. Mit der hochgeladenen Steuerfuss-Tabelle vergleicht das Dashboard alle Gemeinden."],
    en: ["Your municipality matters", "Municipal tax rates in the Canton of Zurich range from about 70 % to 130 % of the simple cantonal tax. Compare when you move – including church tax, rents and commuting costs. With the uploaded rate table the dashboard compares all municipalities."],
    calc: (c) => c.inc > 0 && L(`Bei dir: 10 Prozentpunkte Gemeindesteuerfuss entsprechen ca. ${chf(c.muni10)} pro Jahr.`, `For you: 10 percentage points of municipal rate equal about ${chf(c.muni10)} per year.`) },
  { id: "zh-prepay", yearly: true, cat: "tax", impact: 1, canton: "ZH",
    de: ["Steuern im Kanton Zürich früh bezahlen", "Vorauszahlungen vor dem Fälligkeitstermin (30. September) werden mit einem Vergütungszins belohnt, verspätete Zahlungen kosten Verzugszins. Wer Liquidität hat, zahlt die provisorische Rechnung früh."],
    en: ["Pay Canton of Zurich taxes early", "Payments before the due date (30 September) earn interest, late payments cost default interest. If you have the cash, pay the provisional bill early."] },
  { id: "wealth-tax", cat: "tax", impact: 1, canton: "ZH",
    de: ["Vermögenssteuer im Blick", "Im Kanton Zürich ist Vermögen bis rund 80'000 CHF (Verheiratete etwa das Doppelte) steuerfrei. Guthaben in Säule 3a, Pensionskasse und Freizügigkeit sind von der Vermögenssteuer befreit – ein weiterer Grund, sie zu füllen."],
    en: ["Keep wealth tax in mind", "In the Canton of Zurich wealth up to about CHF 80,000 (roughly double for married couples) is tax-free. Balances in pillar 3a, pension fund and vested benefits are exempt from wealth tax – another reason to fill them."] },

  { id: "3a-accounts", cat: "pension", impact: 3,
    de: ["Mehrere 3a-Konten führen", "Ein 3a-Konto kann nur als Ganzes bezogen werden. Mit bis zu fünf Konten (z.B. bei Finpension oder VIAC) lassen sich die Bezüge ab 60 auf mehrere Steuerjahre verteilen und die Progression brechen. Neue Einzahlungen jeweils auf ein neues Konto lenken, bis fünf erreicht sind."],
    en: ["Hold several 3a accounts", "A 3a account can only be withdrawn in full. With up to five accounts (e.g. at Finpension or VIAC) withdrawals from age 60 can be spread over several tax years, breaking the progression. Direct new contributions to a new account until you have five."] },
  { id: "3a-invest", cat: "pension", impact: 3,
    de: ["3a in Wertschriften statt auf dem Zinskonto", "Bei einem Anlagehorizont von über 10 Jahren bringt eine 3a-Lösung mit hohem Aktienanteil und tiefen Kosten (TER unter 0.5 %) erfahrungsgemäss deutlich mehr als ein 3a-Zinskonto. Kurz vor dem Bezug schrittweise Risiko reduzieren."],
    en: ["Invest pillar 3a in securities", "With a horizon of more than 10 years, a low-cost 3a solution with a high equity share (TER under 0.5 %) has historically returned far more than a 3a savings account. Reduce risk gradually shortly before withdrawal."] },
  { id: "ik", cat: "pension", impact: 2,
    de: ["AHV-Kontoauszug bestellen", "Den individuellen Kontoauszug (IK) gratis bei der Ausgleichskasse bzw. auf ahv-iv.ch bestellen. Beitragslücken lassen sich nur 5 Jahre rückwirkend schliessen – jedes fehlende Jahr kürzt die AHV-Rente lebenslang um etwa 1/44."],
    en: ["Order your AHV account statement", "Order the individual account statement (IK) free of charge from your compensation office or via ahv-iv.ch. Contribution gaps can only be closed 5 years back – each missing year cuts the AHV pension by about 1/44 for life."] },
  { id: "pk-cert", yearly: true, cat: "pension", impact: 2,
    de: ["Vorsorgeausweis lesen", "Jährlich prüfen: Altersguthaben, Verzinsung, Umwandlungssatz (überobligatorisch oft deutlich unter 6.8 %), Einkaufspotenzial, Risikoleistungen und ob ein Kapitalbezug möglich ist und bis wann er angemeldet werden muss."],
    en: ["Read your pension certificate", "Check yearly: retirement assets, interest, conversion rate (often well below 6.8 % for extra-mandatory parts), buy-in potential, risk benefits and whether and by when a lump sum must be requested."] },
  { id: "vested", cat: "pension", impact: 2,
    de: ["Freizügigkeitsgeld clever parkieren", "Bei Stellenlücke, Weltreise, Selbstständigkeit oder FIRE das PK-Guthaben auf zwei Freizügigkeitsstiftungen aufteilen (später gestaffelter Bezug) und bei langem Horizont in Wertschriften anlegen. Vergessene Guthaben findet die Zentralstelle 2. Säule."],
    en: ["Park vested benefits wisely", "On a career break, sabbatical, self-employment or FIRE, split your pension assets across two vested-benefits foundations (staggered withdrawal later) and invest them in securities for long horizons. The Central Office 2nd Pillar finds forgotten balances."] },
  { id: "risk", cat: "pension", impact: 2,
    de: ["Risiken vor Rendite absichern", "Vor dem Optimieren prüfen: Erwerbsunfähigkeit und Todesfall (Partner/Kinder) ausreichend gedeckt? Im Konkubinat Begünstigung in PK und 3a schriftlich melden und ein Testament aufsetzen – sonst geht der Partner leer aus."],
    en: ["Cover risks before chasing returns", "Before optimising, check: are disability and death (partner/children) adequately covered? Unmarried couples should register the partner as beneficiary for pension fund and 3a and write a will – otherwise the partner gets nothing."] },

  { id: "costs", cat: "invest", impact: 3,
    de: ["Kosten sind die sicherste Rendite", "Ein Prozent jährliche Gebühren kostet über 30 Jahre rund einen Viertel des Endvermögens. Breite Index-ETFs mit tiefer TER, ein günstiger Broker und günstiger Währungswechsel (bei IBKR direkt im Konto) wirken garantiert."],
    en: ["Costs are the surest return", "One percent in annual fees costs roughly a quarter of the final wealth over 30 years. Broad index ETFs with low TER, a cheap broker and cheap currency conversion (directly in the IBKR account) pay off for certain."],
    calc: (c) => c.wealth > 0 && L(`Bei deinem Vermögen von ${chf(c.wealth)}: 0.5 % weniger Kosten sind ca. ${chf(c.wealth * 0.005)} pro Jahr.`, `With your wealth of ${chf(c.wealth)}: 0.5 % lower costs are about ${chf(c.wealth * 0.005)} per year.`) },
  { id: "stamp", cat: "invest", impact: 1,
    de: ["Stempelabgabe und Depotgebühren vermeiden", "Ausländische Broker wie IBKR erheben keine Schweizer Umsatzabgabe und keine Depotgebühr. Bei Schweizer Banken auf Pauschalen und Depotgebühren achten."],
    en: ["Avoid stamp duty and custody fees", "Foreign brokers such as IBKR charge no Swiss stamp duty and no custody fee. With Swiss banks watch out for flat and custody fees."] },
  { id: "emergency", ex: ["spend"], cat: "invest", impact: 2,
    de: ["Notgroschen zuerst", "Drei bis sechs Monatsausgaben liquide halten (z.B. Sparkonto mit gutem Zins oder Geldmarktfonds). So musst du in einem Börsencrash nicht verkaufen."],
    en: ["Emergency fund first", "Keep three to six months of expenses liquid (e.g. a savings account with a decent rate or a money-market fund). That way you never have to sell in a crash."],
    calc: (c) => c.spend > 0 && L(`Bei dir: ${chf(c.spend / 4)} bis ${chf(c.spend / 2)}.`, `For you: ${chf(c.spend / 4)} to ${chf(c.spend / 2)}.`) },
  { id: "diversify", cat: "invest", impact: 2,
    de: ["Breit streuen, jährlich rebalancieren", "Weltweit diversifizieren statt Einzeltitel, den Schweiz-Anteil bewusst wählen und den Krypto-Anteil auf ein Mass begrenzen, dessen Totalverlust du verkraften würdest. Einmal pro Jahr zur Zielaufteilung zurückkehren."],
    en: ["Diversify broadly, rebalance yearly", "Diversify globally rather than picking single stocks, choose the Swiss share deliberately and cap crypto at a level whose total loss you could bear. Return to the target allocation once a year."] },
  { id: "us-etf", cat: "invest", impact: 1,
    de: ["ETF-Domizil beachten", "Irische ETFs verlieren 15 % US-Quellensteuer auf Fondsebene, die nicht zurückgeholt werden kann. US-domizilierte ETFs (z.B. via IBKR) erlauben die Anrechnung über DA-1, haben aber ein US-Erbschaftssteuerrisiko; das Abkommen Schweiz–USA mildert dieses. Erst ab grösseren Beträgen relevant."],
    en: ["Mind the ETF domicile", "Irish ETFs lose 15 % US withholding tax at fund level that can't be reclaimed. US-domiciled ETFs (e.g. via IBKR) allow crediting via DA-1 but carry US estate tax risk, mitigated by the Swiss–US treaty. Only relevant for larger amounts."] },

  { id: "health", yearly: true, cat: "life", impact: 3,
    de: ["Krankenkasse jedes Jahr optimieren", "Grundversicherung ist überall identisch – nur der Preis unterscheidet sich. Hausarzt- oder Telmed-Modelle sparen oft 10–20 %. Die höchste Franchise (2'500 CHF) lohnt sich meist, wenn deine jährlichen Gesundheitskosten unter etwa 2'000 CHF liegen – die Differenz dann als Reserve beiseitelegen."],
    en: ["Optimise health insurance every year", "Basic cover is identical everywhere – only the price differs. GP or telemedicine models often save 10–20 %. The highest deductible (CHF 2,500) usually pays off if your annual health costs are below about CHF 2,000 – set the difference aside as a reserve."] },
  { id: "accident", cat: "life", impact: 1,
    de: ["Unfalldeckung ausschliessen", "Wer mindestens 8 Stunden pro Woche beim gleichen Arbeitgeber angestellt ist, ist über UVG gegen Unfall versichert. Die Unfalldeckung in der Krankenkasse lässt sich dann ausschliessen – das spart einige Prozent Prämie."],
    en: ["Exclude accident cover", "Employees working at least 8 hours a week for one employer are covered by UVG accident insurance. The accident cover in the health insurance can then be excluded – saving a few percent of premium."] },
  { id: "insurance", yearly: true, cat: "life", impact: 1,
    de: ["Versicherungen entrümpeln", "Doppelte Deckungen suchen (Reise-, Annullierungs- und Mietwagenschutz über Kreditkarte, Privathaftpflicht im Haushalt), Hausrat-Summe an den echten Wert anpassen und Kombi-Rabatte vergleichen."],
    en: ["Declutter insurance", "Look for duplicate cover (travel, cancellation and rental car cover via credit card, liability within the household), match contents cover to actual value and compare bundle discounts."] },
  { id: "pay-first", ex: ["income", "save"], cat: "life", impact: 2,
    de: ["Zuerst dich selbst bezahlen", "Am Lohntag automatisch per Dauerauftrag sparen und investieren (3a, ETF-Sparplan), statt am Monatsende den Rest. Die Sparquote ist der wichtigste Hebel für jedes Ziel."],
    en: ["Pay yourself first", "Save and invest automatically on payday by standing order (3a, ETF savings plan) instead of saving what's left at the end of the month. The savings rate is the biggest lever for any goal."],
    calc: (c) => c.inc > 0 && c.saveRate > 0 && L(`Deine Sparquote laut Profil: ca. ${pctS(c.saveRate, 0)} des steuerbaren Einkommens.`, `Your savings rate per profile: about ${pctS(c.saveRate, 0)} of taxable income.`) },
  { id: "fx-cards", cat: "life", impact: 1,
    de: ["Fremdwährungsgebühren vermeiden", "Viele Schweizer Karten schlagen 1.5–2.5 % auf Fremdwährungszahlungen. Für Ferien und Online-Einkäufe eine Karte ohne oder mit tiefem Aufschlag nutzen."],
    en: ["Avoid foreign-currency fees", "Many Swiss cards add 1.5–2.5 % on foreign-currency payments. Use a card with no or low markup for travel and online shopping."] },

  { id: "fire-number", ex: ["spend"], cat: "fire", impact: 3,
    de: ["Deine FIRE-Zahl", "Benötigtes Vermögen = jährliche Ausgaben ÷ Entnahmerate. Die bekannte 4-%-Regel stammt aus US-Daten für 30 Jahre; für sehr frühe Pensionierungen und CHF-Anleger sind 3–3.5 % vorsichtiger."],
    en: ["Your FIRE number", "Required wealth = annual expenses ÷ withdrawal rate. The well-known 4 % rule comes from 30-year US data; for very early retirement and CHF investors 3–3.5 % is more cautious."],
    calc: (c) => c.spend > 0 && L(`Bei dir: ${chf(c.fireNum)} bei ${pctS(c.swr)} Entnahme.`, `For you: ${chf(c.fireNum)} at ${pctS(c.swr)} withdrawal.`) },
  { id: "fire-ahv", cat: "fire", impact: 3,
    de: ["AHV-Beiträge als Nichterwerbstätige zahlen", "Wer vor 65 aufhört zu arbeiten, bleibt bis zum Referenzalter beitragspflichtig – berechnet nach Vermögen ({y} von rund {ne0} bis {ne1} CHF pro Jahr). Selbst bei der Ausgleichskasse anmelden, sonst drohen Lücken und Nachforderungen. Verheiratete sind befreit, wenn der Partner mindestens den doppelten Mindestbeitrag einzahlt."],
    en: ["Pay AHV contributions as non-employed", "Anyone who stops working before 65 must keep paying contributions until reference age – based on wealth ({y} from about CHF {ne0} to {ne1} a year). Register with the compensation office yourself, or gaps and back claims follow. Married people are exempt if the partner pays at least twice the minimum."],
    calc: (c) => c.wealth > 0 && L(`Bei deinem heutigen Vermögen ca. ${chf(ahvNonEmployed(c.wealth))} pro Jahr (Näherung).`, `With your current wealth about ${chf(ahvNonEmployed(c.wealth))} per year (estimate).`) },
  { id: "fire-bridge", cat: "fire", impact: 3,
    de: ["Brücke bis 60 bzw. 65 planen", "3a ist frühestens 5 Jahre vor dem Referenzalter beziehbar, die PK je nach Reglement ab 58, die AHV ab 63 (mit Kürzung). Bis dahin muss freies Vermögen reichen. Dafür eignen sich Anlagen mit tiefer Ausschüttung: Kursgewinne sind steuerfrei, Dividenden und Zinsen nicht."],
    en: ["Plan the bridge to 60 or 65", "Pillar 3a can be withdrawn at the earliest 5 years before reference age, the pension fund from 58 depending on its rules, AHV from 63 (reduced). Until then free assets must suffice. Low-distribution investments suit this: price gains are tax-free, dividends and interest are not."] },
  { id: "fire-sequence", cat: "fire", impact: 2,
    de: ["Gegen schlechte Startjahre absichern", "Ein Crash in den ersten Jahren nach dem Ausstieg schadet am meisten. Puffer von 1–2 Jahresausgaben in Cash oder Obligationen halten und Ausgaben in schlechten Jahren flexibel senken."],
    en: ["Guard against bad first years", "A crash in the first years after quitting hurts most. Hold a buffer of 1–2 years of expenses in cash or bonds and cut spending flexibly in bad years."] },
  { id: "fire-part", cat: "fire", impact: 2,
    de: ["Teilzeit und Coast-FIRE", "Coast-FIRE heisst: Es ist genug angelegt, damit das Vermögen ohne weiteres Sparen bis zur Pensionierung reicht. Du musst nur noch deine laufenden Ausgaben verdienen. Wer reduziert, verliert oft überproportional PK-Sparen (Koordinationsabzug). Bei Teilzeit nach einer PK fragen, die den Abzug anteilig kürzt, und Lücken mit 3a und Einkäufen schliessen."],
    en: ["Part-time and Coast FIRE", "Coast FIRE means you have invested enough that your wealth will grow to what you need by retirement without further saving. You only have to earn your current expenses. Reducing hours often cuts pension savings disproportionately (coordination deduction). When working part-time ask for a pension fund that reduces the deduction proportionally and close gaps with 3a and buy-ins."] },
  { id: "fire-ipv", cat: "fire", impact: 1,
    de: ["Prämienverbilligung prüfen", "Nach dem Ausstieg ist das steuerbare Einkommen oft tief. Ob ein Anspruch auf Prämienverbilligung besteht, hängt im Kanton auch vom Vermögen ab – einmal prüfen lohnt sich."],
    en: ["Check premium subsidies", "After quitting, taxable income is often low. Whether you qualify for health premium subsidies also depends on wealth in your canton – worth a check."] },

  { id: "stagger", cat: "retire", impact: 3,
    de: ["Kapitalbezüge staffeln", "Kapitalleistungen aus PK, 3a und Freizügigkeit werden getrennt vom Einkommen, aber progressiv besteuert – und alle Bezüge eines Jahres (auch die des Ehepartners) zusammengezählt. Bezüge auf mehrere Jahre zwischen 60 und 70 verteilen spart oft fünfstellige Beträge."],
    en: ["Stagger lump-sum withdrawals", "Lump sums from pension fund, 3a and vested benefits are taxed separately from income but progressively – and all withdrawals in one year (including your spouse's) are added up. Spreading them over several years between 60 and 70 often saves five-figure amounts."] },
  { id: "lump-annuity", cat: "retire", impact: 3,
    de: ["Rente, Kapital oder Mischung", "Die Rente sichert lebenslang ab (Langlebigkeit) und ist als Einkommen voll steuerbar. Kapital ist flexibel und vererbbar, trägt aber Anlage- und Langlebigkeitsrisiko. Eine Mischung ist oft sinnvoll. Die Anmeldefrist für den Kapitalbezug steht im PK-Reglement (oft 1–3 Jahre vorher)."],
    en: ["Annuity, lump sum or a mix", "The annuity insures you for life (longevity) and is fully taxable as income. A lump sum is flexible and inheritable but carries investment and longevity risk. A mix often makes sense. The deadline to request a lump sum is in the fund's rules (often 1–3 years ahead)."] },
  { id: "ahv-flex", cat: "retire", impact: 2,
    de: ["AHV flexibel beziehen", "Bezug zwischen 63 und 70 möglich: Vorbezug kürzt die Rente lebenslang (6.8 % pro Jahr), Aufschub erhöht sie (5.2 % nach einem bis 31.5 % nach fünf Jahren). Wer nach 65 arbeitet, hat einen Freibetrag von 16'800 CHF und kann bis 70 weiter in die Säule 3a einzahlen. Rente 3–6 Monate vorher anmelden."],
    en: ["Draw AHV flexibly", "Possible between 63 and 70: drawing early cuts the pension for life (6.8 % per year), deferring raises it (5.2 % after one to 31.5 % after five years). Working past 65 gives an allowance of CHF 16,800 and allows 3a contributions until 70. Register 3–6 months ahead."] },
  { id: "mortgage-old", cat: "retire", impact: 1,
    de: ["Hypothek vor der Pensionierung prüfen", "Banken rechnen die Tragbarkeit im Alter mit dem tieferen Renteneinkommen. Amortisation und Verlängerung frühzeitig, noch mit Erwerbseinkommen, planen."],
    en: ["Review the mortgage before retiring", "Banks assess affordability in retirement against the lower pension income. Plan amortisation and renewal early, while still earning."] },
  { id: "move-retire", cat: "retire", impact: 1,
    de: ["Wohnort im Alter vergleichen", "Kapitalbezugs- und Vermögenssteuer unterscheiden sich zwischen Kantonen und Gemeinden stark. Massgebend ist der Wohnsitz im Zeitpunkt des Bezugs."],
    en: ["Compare where to live in retirement", "Lump-sum and wealth taxes differ widely between cantons and municipalities. What counts is your residence at the time of withdrawal."] },

  { id: "imputed-rent", until: 2028, cat: "future", impact: 2,
    de: ["Eigenmietwert fällt weg", "Das Stimmvolk hat am 28. September 2025 die Abschaffung des Eigenmietwerts angenommen; das Inkrafttreten ist noch festzulegen (frühestens 2028). Danach sind Schuldzinsen und Unterhaltskosten selbst bewohnter Liegenschaften nicht mehr abziehbar – grössere Renovationen eher vorziehen und die Amortisationsstrategie neu beurteilen."],
    en: ["Imputed rental value is going", "Voters approved abolishing the imputed rental value on 28 September 2025; the effective date is still to be set (2028 at the earliest). Afterwards, mortgage interest and maintenance on owner-occupied homes are no longer deductible – consider bringing larger renovations forward and rethink amortisation."] },
  { id: "individual", until: 2030, cat: "future", impact: 1,
    de: ["Individualbesteuerung kommt", "Am 8. März 2026 wurde die Individualbesteuerung angenommen; der Zeitpunkt der Umsetzung ist noch offen. Doppelverdiener-Ehepaare dürften entlastet, Einverdiener-Haushalte eher belastet werden. Bei der Aufteilung von Arbeitspensen langfristig mitdenken."],
    en: ["Individual taxation is coming", "Individual taxation was approved on 8 March 2026; the implementation date is still open. Dual-income couples should benefit, single-earner households may pay more. Factor this into long-term work-split decisions."] },
  { id: "ahv13", until: 2027, cat: "future", impact: 1,
    de: ["13. AHV-Rente ab Dezember 2026", "Die 13. AHV-Rente wird ab 2026 jeweils im Dezember ausbezahlt (ein Zwölftel der Jahresrente zusätzlich). Die Finanzierung ist politisch noch umstritten."],
    en: ["13th AHV pension from December 2026", "The 13th AHV pension is paid out every December from 2026 (an extra twelfth of the annual pension). Its financing is still politically disputed."] },
  { id: "pk-rates", cat: "future", impact: 2,
    de: ["Sinkende Umwandlungssätze einplanen", "Nach dem Nein zur BVG-Reform 2024 senken viele Kassen den überobligatorischen Umwandlungssatz weiter. Die erwartete PK-Rente lieber vorsichtig ansetzen und die private Vorsorge stärken."],
    en: ["Expect falling conversion rates", "After the BVG reform was rejected in 2024, many funds keep lowering the extra-mandatory conversion rate. Be conservative with the expected pension and strengthen private savings."] },
  { id: "lump-tax", cat: "future", impact: 1,
    de: ["Politik rund um Kapitalbezüge verfolgen", "Eine höhere Besteuerung von Kapitalbezügen aus der Vorsorge wird im Bund immer wieder diskutiert. Wer in den nächsten Jahren bezieht, sollte die Entwicklung verfolgen und flexibel bleiben."],
    en: ["Follow the politics of lump sums", "Higher taxation of pension lump sums keeps coming up at federal level. Anyone withdrawing in the coming years should follow developments and stay flexible."] },
  { id: "women65", until: 2028, cat: "future", impact: 1,
    de: ["Referenzalter Frauen", "Mit der AHV 21 steigt das Referenzalter der Frauen schrittweise auf 65 (Jahrgänge 1961–1963 als Übergang, mit Rentenzuschlag). Für Paare beeinflusst das die Planung von Bezügen und Brücke."],
    en: ["Women's reference age", "Under AHV 21 the women's reference age rises gradually to 65 (birth years 1961–1963 transitional, with a pension supplement). For couples this affects the timing of withdrawals and the bridge."] },
];

/* ---------- Daten laden & speichern ---------- */
async function loadPlan() {
  if (plan.loading) return;
  plan.loading = true;
  try {
    await loadPlanProfile();
    if (!plan.muniLoaded) { await loadMuni(); plan.muniLoaded = true; }
    renderPlan();
    plan.dash = await loadPlanDash();
    renderPlanResults();
  } catch (e) { toast(e.message); }
  plan.loading = false;
}
/* Profil (auch vom Dashboard für die 3a-Ziele gebraucht) */
async function loadPlanProfile() {
  if (plan.P) return;
  const saved = await api("/api/plan").catch(() => ({}));
  if (plan.P) return;
  plan.P = { ...PLAN_DEFAULTS, ...saved, own: { ...(saved.own || {}) }, done: { ...(saved.done || {}) }, cfg3a: { ...(saved.cfg3a || {}) }, yearVals: { ...(saved.yearVals || {}) } };
  // Mit «own» gespeicherte Profile unterscheiden die Vorgabe vom eigenen Alter, ältere nicht
  plan.ageSet = saved.age != null && saved.age !== "" && !(saved.own && isExample("age"));
}
/* Steuerfüsse: gespeicherte Tabellen + Herkunft; beim Kanton nachfragen, wenn nichts da oder älter als ein Tag */
function setMuni(st) { plan.muni = st || {}; plan.rates = plan.muni.rates || {}; }
async function loadMuni() {
  setMuni(await api("/api/muni-rates").catch(() => ({})));
  const c = plan.P.canton, m = ((plan.muni.meta || {})[c]) || {};
  if (plan.muni.auto && (plan.muni.sources || []).includes(c) && Date.now() / 1000 - (m.checked || 0) > 86400)
    setMuni(await api("/api/muni-rates/refresh", { method: "POST", body: { canton: c } }).catch(() => plan.muni));
}
/* Vermögen aus allen Portfolios und 3a-Einzahlungen im laufenden Jahr */
async function loadPlanDash() {
  const pfs = await api("/api/portfolios");
  const year = String(new Date().getFullYear());
  const out = { free: 0, pf3a: [], base: "CHF", count: pfs.length };
  await Promise.all(pfs.map(async (p) => {
    const s = await api(`/api/summary?p=${p.id}`).catch(() => null);
    if (!s) return;
    out.base = s.base;
    const v = s.kpis.value || 0;
    if (p.kind === "3a") {
      const x = { id: p.id, name: p.name, sort: pfs.indexOf(p), value: v, dep: 0, acc: s.accounts3a || [] };
      const txs = await api(`/api/transactions?p=${p.id}`).catch(() => []);
      for (const t of txs) if (t.type === "deposit" && (t.date || "").startsWith(year))
        x.dep += Math.abs(t.total || (t.quantity || 0) * (t.price || 0));
      out.pf3a.push(x);
    } else out.free += v;
  }));
  out.pf3a.sort((a, b) => a.sort - b.sort);
  return out;
}
function savePlan() {
  clearTimeout(plan.saveT);
  plan.saveT = setTimeout(pushPlan, 700);
  plan.saveState = "busy"; showSaved();
}
async function pushPlan() {
  const n = ++plan.saveN;
  clearTimeout(plan.saveT); plan.saveT = null;
  let err = null;
  try { await api("/api/plan", { method: "POST", body: plan.P }); } catch (e) { err = e; }
  if (n !== plan.saveN || plan.saveT) return;   // inzwischen weiter geändert: Der spätere Stand zählt
  plan.saveState = err ? "err" : "ok"; plan.saveErr = err ? err.message : "";
  showSaved();
  if (err) toast(L("Nicht gespeichert: ", "Not saved: ") + err.message, 6000);
}
function showSaved() {
  const el = $("#plSaved"), box = $("#plSaveErr");
  if (!el || !box) return;
  const st = plan.saveState;
  el.textContent = st === "ok" ? L("Gespeichert ✓", "Saved ✓") : st === "err" ? L("Nicht gespeichert", "Not saved") : st === "busy" ? L("Speichern …", "Saving …") : L("wird automatisch gespeichert", "saved automatically");
  el.classList.toggle("err", st === "err");
  if (st === "busy") return;   // Fehlerhinweis bleibt stehen, bis ein Versuch gelingt
  box.hidden = st !== "err";
  $("p", box).textContent = L(`Deine letzten Änderungen sind nicht gespeichert: ${plan.saveErr}`, `Your latest changes are not saved: ${plan.saveErr}`);
}
/* Hinweis über den Ergebnissen, solange sie auf Beispielwerten beruhen */
function renderExample() {
  const box = $("#plExample");
  if (!box) return;
  const ks = EX_SEC[plan.sec].filter(isExample), val = (k) => (k === "age" ? plan.P[k] : k === "muni" ? pctS(plan.P[k], 0) : chf(plan.P[k]));
  box.hidden = !ks.length;
  if (!ks.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<p><b>${L("Noch mit Beispielwerten gerechnet:", "Still based on example values:")}</b> ${ks.map((k) => `<span>${L(...EXAMPLES[k])} ${val(k)}</span>`).join(", ")}</p>
    <div>${plan.sec === "profile" ? "" : `<button type="button" class="btn small" data-goto="profile">${L("Eigene Werte eingeben", "Enter your values")}</button>`}
    <button type="button" class="btn ghost small" id="plExampleOk">${L("Stimmen so", "These are correct")}</button></div>`;
  $("#plExampleOk").onclick = () => {
    setOwn(...ks); savePlan(); renderPlan();
    const t = $(`#plTab-${plan.sec}`); if (t) t.focus({ preventScroll: true });
  };
}

/* ---------- Darstellung ---------- */
function field(k, label, opts = {}) {
  const v = plan.P[k];
  const hint = opts.hint ? `<span class="hint">${opts.hint}</span>` : "";
  if (opts.select) return `<label class="field">${label}<select data-k="${k}">${opts.select.map(([val, t]) =>
    `<option value="${val}" ${String(v) === String(val) ? "selected" : ""}>${t}</option>`).join("")}</select>${hint}</label>`;
  if (opts.check) return `<label class="check full"><input type="checkbox" data-k="${k}" ${v ? "checked" : ""}> <span>${label}</span></label>`;
  const bad = !fieldOk(k, v);   // z.B. ein früher gespeicherter unmöglicher Wert
  return `<label class="field"><span>${label}${isExample(k) ? ` <small class="plan-ex-tag">${L("Beispielwert", "example value")}</small>` : ""}</span>
    <input ${opts.amt ? `type="text" autocomplete="off"` : `type="number" step="any"`} inputmode="${k === "ret" ? "text" : "decimal"}" data-k="${k}" value="${esc(opts.amt ? fmtAmt(v) : v)}"
    ${opts.ph != null ? `placeholder="${esc(opts.ph)}"` : ""} class="${opts.amt ? "amt" : ""}" ${bad ? `aria-invalid="true"` : ""}>
    <span class="err" role="alert">${bad ? limitMsg(k) : ""}</span>${hint}</label>`;
}
function fieldError(el, msg) {
  const box = $(".err", el.closest(".field"));
  if (box && box.textContent !== msg) box.textContent = msg;
  if (msg) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
}
/* Hinweis, wenn für das laufende Jahr noch keine amtlichen Werte hinterlegt sind */
function yearBanner() {
  const y = CHV.year, fedOld = CHV.fedYear < y;
  if (CHV.src === "official" && !fedOld) return "";
  const own = CHV.src === "user";
  return `<div class="banner plan-year">
    <p>${own ? L(`<b>Werte ${y} aus deiner Eingabe:</b> AHV-Maximalrente ${num(CHV.ahvMonth, 0)} CHF/Monat → 3a-Maximum ${num(CHV.a3Small, 0)} / ${num(CHV.a3Big, 0)} CHF.`,
        `<b>${y} values from your input:</b> maximum AHV pension CHF ${num(CHV.ahvMonth, 0)}/month → 3a maximum CHF ${num(CHV.a3Small, 0)} / ${num(CHV.a3Big, 0)}.`)
      : CHV.src === "fallback" ? L(`<b>Für ${y} sind noch keine amtlichen Werte hinterlegt</b> – es gelten die Werte ${CHV.baseYear} (3a-Maximum ${num(CHV.a3Small, 0)} CHF). Trage die neue AHV-Maximalrente ein, dann werden die 3a-Maximalbeträge daraus berechnet.`,
        `<b>No official values for ${y} yet</b> – ${CHV.baseYear} values apply (3a maximum CHF ${num(CHV.a3Small, 0)}). Enter the new maximum AHV pension and the 3a maximums are derived from it.`) : ""}
      ${fedOld ? L(` Die Bundessteuer rechnet noch mit dem Tarif ${CHV.fedYear}.`, ` Federal tax still uses the ${CHV.fedYear} tariff.`) : ""}
      ${L("Die amtlichen Werte kommen mit einem Update des Dashboards.", "Official values arrive with a dashboard update.")}</p>
    ${CHV.src !== "official" ? `<form class="plan-year-form" id="plYearForm">
      <label class="field">${L(`AHV-Maximalrente ${y} (CHF pro Monat)`, `Maximum AHV pension ${y} (CHF per month)`)}<input type="number" name="m" min="1000" max="10000" step="1" value="${own ? CHV.ahvMonth : ""}" placeholder="${num(YEAR_VALUES[CHV.baseYear].ahvMonth, 0)}"></label>
      <button class="btn primary small" type="submit">${L("Übernehmen", "Apply")}</button>
      ${own ? `<button class="btn ghost small" type="button" id="plYearReset">${L("Zurücksetzen", "Reset")}</button>` : ""}
      <span class="hint">${L("Steht in der Medienmitteilung des Bundesrats zur Rentenanpassung oder auf ahv-iv.ch.", "Published in the Federal Council's press release on pension adjustments or on ahv-iv.ch.")}</span>
    </form>` : ""}</div>`;
}

/* Gemeinde aus hochgeladener Steuerfuss-Tabelle oder manuelle Steuerfüsse (Herkunft der Daten: muniData) */
function muniFields(c) {
  const P = plan.P, t = muniTable(), vs = muniVariants(), r = rates();
  let h = "";
  if (t) {
    h += `<label class="field">${L("Wohngemeinde", "Municipality")}<select data-k="gemeinde">
      <option value="">${L("– manuell eingeben –", "– enter manually –")}</option>
      ${Object.keys(t.rows).sort((a, b) => a.localeCompare(b, "de")).map((n) => `<option ${n === P.gemeinde ? "selected" : ""}>${esc(n)}</option>`).join("")}
      </select><span class="hint">${vs ? L(`Steuerfuss ${num(r.muni, 0)} %${r.church ? ` + Kirche ${num(r.church, 0)} %` : ""} (${t.year})`, `Rate ${num(r.muni, 0)} %${r.church ? ` + church ${num(r.church, 0)} %` : ""} (${t.year})`) : L(`Tabelle ${t.year} mit ${Object.keys(t.rows).length} Gemeinden`, `${t.year} table with ${Object.keys(t.rows).length} municipalities`)}</span></label>`;
    if (vs) {
      h += field("konf", L("Konfession (Kirchensteuer)", "Denomination (church tax)"), { select: KONF.map(([k, de, en]) => [k, L(de, en)]) });
      if (vs.length > 1) h += field("gemVar", L("Steuerfuss im Gemeindegebiet", "Rate within municipality"), {
        select: vs.map((v, i) => [i, L(`Variante ${i + 1}: ${num(v[0], 0)} %`, `Variant ${i + 1}: ${num(v[0], 0)} %`)]),
        hint: L("je nach Schul- oder Kirchgemeinde – siehe Steuerrechnung", "depends on school or parish district – see tax bill") });
    }
  }
  if (!vs) h += field("muni", L("Gemeindesteuerfuss (%)", "Municipal tax rate (%)"), { hint: L(`Stadt Zürich: ${c.muni} %`, `City of Zurich: ${c.muni} %`) })
    + field("church", L("Kirchensteuerfuss (%)", "Church tax rate (%)"), { hint: L("0 = keine Kirchensteuer", "0 = no church tax") });
  return h;
}
/* Steuerjahr, automatischer Abruf und CSV-Upload der Steuerfüsse */
function muniData() {
  const P = plan.P, t = muniTable();
  let h = "";
  if (t && t.years.length > 1) h += field("taxYear", L("Steuerjahr der Steuerfüsse", "Tax year of the rates"), { select: t.years.map((y) => [y, y]) });
  if (t && t.carried) h += `<p class="hint">${L(`Für ${t.year} haben ${t.carried} Gemeinden noch keinen Steuerfuss gemeldet – für sie gilt der letzte bekannte Stand.`, `${t.carried} municipalities have not reported a ${t.year} rate yet – their last known rate applies.`)}</p>`;
  const all = (plan.rates || {})[P.canton] || {}, cm = ((plan.muni || {}).meta || {})[P.canton] || {}, ym = cm.years || {};
  const auto = (plan.muni.sources || []).includes(P.canton), fmtD = (ts) => new Date(ts * 1000).toLocaleDateString(LOCALE);
  const newest = Object.keys(all).sort().pop();
  h += `<div class="plan-upload">
    ${auto ? `<span class="hint">${L("Quelle: Statistisches Amt des Kantons Zürich (offene Daten)", "Source: Statistical Office of the Canton of Zurich (open data)")}${cm.checked ? L(` · zuletzt geprüft ${fmtD(cm.checked)}`, ` · last checked ${fmtD(cm.checked)}`) : ""}</span>
      <button type="button" class="btn ghost small" id="plMuniRefresh">${L("Jetzt prüfen", "Check now")}</button>
      <label class="check"><input type="checkbox" id="plMuniAuto" ${plan.muni.auto ? "checked" : ""}> <span>${L("automatisch aktualisieren", "update automatically")}</span></label>` : ""}
    ${cm.error ? `<p class="err">${L("Letzter Abruf fehlgeschlagen: ", "Last fetch failed: ")}${esc(cm.error)}</p>` : ""}
    <div class="plan-years">${Object.keys(all).sort().map((y) => {
      const i = ym[y] || {}, tag = i.src === "auto" ? L(`automatisch${i.refresh ? `, Stand ${esc(i.refresh)}` : ""}${i.flag ? `, ${esc(i.flag)}` : ""}`, `automatic${i.refresh ? `, as of ${esc(i.refresh)}` : ""}${i.flag ? `, ${esc(i.flag)}` : ""}`) : L("hochgeladen", "uploaded");
      return `<span class="active-chip" title="${tag}">${y} <small>${tag}</small><button type="button" class="plan-x" data-delyear="${y}" title="${L("Tabelle löschen", "Delete table")}" aria-label="${L("Tabelle löschen", "Delete table")} ${y}">✕</button></span>`;
    }).join("")}</div>
    ${newest && Number(newest) < curYear() ? `<p class="hint">${L(`Die Steuerfüsse ${curYear()} sind noch nicht publiziert (meist im Frühling) – bis dahin gelten jene von ${newest}.`, `The ${curYear()} tax rates are not published yet (usually in spring) – until then the ${newest} rates apply.`)}</p>` : ""}
    <input type="file" class="file-input" id="plMuniFile" accept=".csv,text/csv">
    <label class="btn ghost small" for="plMuniFile">${L("CSV manuell hochladen …", "Upload CSV manually …")}</label>
    <span class="hint">${auto ? L("Hochgeladene Tabellen werden vom automatischen Abruf nicht überschrieben.", "Uploaded tables are not overwritten by the automatic fetch.")
      : L("CSV der Gemeindesteuerfüsse des Kantons hochladen. Das Jahr wird aus dem Dateinamen gelesen.", "Upload the canton's municipal tax rate CSV. The year is read from the file name.")}</span></div>`;
  return h;
}

/* CSV der Gemeindesteuerfüsse (Kanton Zürich, Semikolon) einlesen */
function parseCsvLine(line, sep) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}
function parseMuniCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error(L("Die Datei ist leer.", "The file is empty."));
  const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ";" : ",";
  const head = parseCsvLine(lines[0], sep).map((h) => h.toLowerCase());
  const iName = head.findIndex((h) => h === "gemeinde" || h.startsWith("gemeinde"));
  const col = (kind, n) => head.findIndex((h) => h.startsWith(`${n}.`) && h.includes("gesamtsteuerfuss") && (
    kind === "none" ? h.includes("ohne kirche") : kind === "christkath" ? h.includes("christkath") : kind === "kath" ? h.includes("kath.") && !h.includes("christkath") : h.includes("ref.")));
  const cols = KONF.map(([k]) => [1, 2, 3].map((n) => col(k, n)));
  if (iName < 0 || cols[0][0] < 0) throw new Error(L("Spalten „Gemeinde“ und „1. Gesamtsteuerfuss ohne Kirche“ nicht gefunden.", "Columns “Gemeinde” and “1. Gesamtsteuerfuss ohne Kirche” not found."));
  const numv = (x) => { const v = parseFloat(String(x || "").replace(",", ".")); return isFinite(v) ? v : null; };
  const rows = {};
  for (const line of lines.slice(1)) {
    const f = parseCsvLine(line, sep), name = f[iName];
    if (!name) continue;
    const vals = cols.map((cs) => cs.map((i) => (i >= 0 ? numv(f[i]) : null)));
    if (vals[0][0] == null) continue;
    const n = Math.max(...vals.map((v) => (v[2] != null ? 3 : v[1] != null ? 2 : 1)));
    const vs = Array.from({ length: n }, (_, j) => vals.map((v) => (v[j] != null ? v[j] : v[0])));
    rows[name] = vs.filter((v, j) => vs.findIndex((w) => w.join() === v.join()) === j);   // identische Varianten nur einmal
  }
  if (!Object.keys(rows).length) throw new Error(L("Keine Steuerfüsse gefunden", "No tax rates found"));
  return rows;
}
async function uploadMuniCsv(file) {
  const buf = await file.arrayBuffer();
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { text = new TextDecoder("windows-1252").decode(buf); }
  const rows = parseMuniCsv(text);
  const year = (file.name.match(/20\d\d/) || [String(new Date().getFullYear())])[0];
  await api("/api/muni-rates", { method: "POST", body: { canton: plan.P.canton, year, rates: rows } });
  setMuni(await api("/api/muni-rates"));
  plan.P.taxYear = year;
  if (!plan.P.gemeinde) {   // bisherigen Gemeindesteuerfuss einer Gemeinde zuordnen, wenn eindeutig
    const hit = Object.keys(rows).filter((n) => rows[n][0][0] === nv(plan.P.muni, -1));
    if (hit.length === 1) plan.P.gemeinde = hit[0];
  }
  savePlan(); renderPlan();
  toast(L(`Steuerfüsse ${year} gespeichert (${Object.keys(rows).length} Gemeinden)`, `Tax rates ${year} saved (${Object.keys(rows).length} municipalities)`));
}

/* 3a-Maximalbetrag des laufenden Jahres selbst eintragen (leer = amtlicher Wert) */
function a3MaxField() {
  const y = CHV.year, own = (plan.P.yearVals || {})[y] || {}, key = plan.P.pk ? "a3Small" : "a3Big";
  return `<label class="field">${plan.P.pk ? L(`3a-Maximum ${y} mit PK (CHF)`, `3a maximum ${y} with pension fund (CHF)`) : L(`3a-Maximum ${y} ohne PK (CHF)`, `3a maximum ${y} without pension fund (CHF)`)}
    <input type="text" autocomplete="off" inputmode="decimal" class="amt" id="plA3Max" data-key="${key}" value="${own[key] > 0 ? fmtAmt(own[key]) : ""}" placeholder="${num(a3Official(key), 0)}">
    <span class="hint">${L("leer = amtlicher Wert; eintragen, wenn sich der Betrag ändert und noch kein Update da ist", "empty = official value; enter it if the amount changes before an update arrives")}</span></label>`;
}
/* Reiter der Ansicht: immer nur ein Thema auf einmal */
const PLAN_SECS = [["next", "Übersicht", "Overview"], ["fire", "FIRE & Pension", "FIRE & pension"], ["tips", "Tipps", "Tips"], ["profile", "Profil", "Profile"]];
function showPlanSec(k) {
  const old = plan.sec;
  plan.sec = PLAN_SECS.some((x) => x[0] === k) ? k : "next";
  renderExample();
  if (plan.sec !== old && plan.keepTips.size) { plan.keepTips.clear(); renderTips(); }
  for (const el of document.querySelectorAll("#planView [data-psec]")) el.hidden = el.dataset.psec !== plan.sec;
  for (const b of document.querySelectorAll("#planTabs [data-sec]")) {
    const on = b.dataset.sec === plan.sec;
    b.classList.toggle("on", on); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
    if (on && b.offsetWidth) b.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
/* Aufklappbare Details; der Zustand bleibt beim Neuzeichnen erhalten (plan.openDet) */
function more(key, label, body) {
  return `<details class="plan-more" data-det="${key}" ${plan.openDet.has(key) ? "open" : ""}><summary>${label}${CHEVRON}</summary><div class="plan-more-body">${body}</div></details>`;
}
/* Ring: Anteil 0–100 % mit Text in der Mitte */
function ring(p, label) {
  const v = Math.max(0, Math.min(100, p || 0));
  return `<div class="plan-ring" role="img" aria-label="${label}: ${pctS(v, 0)}"><svg viewBox="0 0 100 100" aria-hidden="true">
    <circle class="trk" cx="50" cy="50" r="42"/>${v > 0 ? `<circle class="val" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="${v.toFixed(1)} 100" transform="rotate(-90 50 50)"/>` : ""}</svg>
    <b>${pctS(v, 0)}</b></div>`;
}
/* Ein Ganzes in Teilen: Balken plus Legende. parts: [Name, Wert, CSS-Farbe] */
function splitBar(parts, unit = "") {
  const ps = parts.filter((x) => x[1] > 0);
  return `<div class="plan-split" aria-hidden="true">${ps.map(([, v, col]) => `<i style="flex-grow:${Math.round(v)};background:var(${col})"></i>`).join("")}</div>
    <ul class="plan-key">${ps.map(([n, v, col]) => `<li><i style="background:var(${col})"></i><span>${n}</span><b>${chf(v)}${unit}</b></li>`).join("")}</ul>`;
}
/* Waagrechte Balken mit gemeinsamer Skala. rows: [Name, Wert] */
function barList(rows) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return `<ul class="plan-bars">${rows.map(([n, v]) => `<li><span>${n}</span><b>${chf(v)}</b><i style="width:${(Math.max(0, v) / max * 100).toFixed(1)}%"></i></li>`).join("")}</ul>`;
}
function renderPlan() { keepFocus(drawPlan); }
function drawPlan() {
  const root = $("#planView");
  if (!root || !plan.P) return;
  setYearValues();
  const P = plan.P, c = canton();
  root.innerHTML = `
  <div class="settings-head">
    <button class="btn ghost" id="planBack">${L("← Zurück zum Dashboard", "← Back to dashboard")}</button>
    <div>
      <h2>${L("Spartipps & Vorsorge", "Savings tips & retirement")}</h2>
      <p class="hint">${L(`Steuern, Vorsorge, FIRE und Pensionierung · Kanton ${c.name[0]} · Werte ${CHV.src === "official" ? CHV.year : CHV.baseYear}`, `Taxes, pensions, FIRE and retirement · Canton of ${c.name[1]} · values ${CHV.src === "official" ? CHV.year : CHV.baseYear}`)}</p>
    </div>
  </div>
  ${yearBanner()}
  <div class="banner plan-hintbar plan-save-err" id="plSaveErr" role="alert" hidden><p></p><div><button type="button" class="btn small" id="plSaveRetry">${L("Erneut speichern", "Save again")}</button></div></div>

  <div class="set-tabs plan-tabs" id="planTabs" role="tablist" aria-label="${L("Bereiche", "Sections")}">${PLAN_SECS.map(([k, de, en]) =>
    `<button type="button" class="set-tab" role="tab" id="plTab-${k}" aria-controls="plSec-${k}" data-sec="${k}">${esc(L(de, en))}</button>`).join("")}</div>

  <div class="banner plan-hintbar" id="plExample" hidden></div>
  <section class="plan-grid" data-psec="next" id="plSec-next" role="tabpanel" aria-labelledby="plTab-next">
    <article class="card"><div class="card-head"><h2>${L("Säule 3a dieses Jahr", "Pillar 3a this year")}</h2></div><div id="plA3"></div></article>
    <article class="card"><div class="card-head"><h2>${L("Nächste Fristen", "Upcoming deadlines")}</h2></div><div id="plDeadlines"></div></article>
    <article class="card"><div class="card-head"><h2>${L("Deine Steuern", "Your taxes")}</h2></div><div id="plTax"></div></article>
    <article class="card"><div class="card-head"><h2>${L("Deine Gemeinde im Vergleich", "Your municipality compared")}</h2></div><div id="plMuni"></div></article>
  </section>

  <section class="plan-col" data-psec="fire" id="plSec-fire" role="tabpanel" aria-labelledby="plTab-fire">
    <article class="card">
      <div class="plan-empty" id="plFireEmpty" hidden><p class="hint"></p><button type="button" class="btn ghost small" data-goto="profile">${L("Zum Profil", "Go to profile")}</button></div>
      <div id="plFire">
        <div id="plFireTop" aria-live="polite"></div>
        <label class="plan-slider"><span>${L("Aufhören zu arbeiten mit", "Stop working at")}</span><output id="plFireAgeOut"></output>
          <input type="range" id="plFireAge" step="1"></label>
        <div class="plan-chart" id="plFireChart"></div>
      </div>
    </article>
    <div class="plan-tiles" id="plFireTiles"></div>
    <article class="card" id="plFireMore"></article>
  </section>

  <article class="card" data-psec="tips" id="plSec-tips" role="tabpanel" aria-labelledby="plTab-tips">
    <div class="card-head">
      <div><h2>${L("Tipps & Tricks", "Tips & tricks")}</h2><p class="hint" id="plTipCount"></p></div>
      <label class="check"><input type="checkbox" id="plHideDone" ${P.hideDone ? "checked" : ""}> <span>${L("Erledigte ausblenden", "Hide done")}</span></label>
    </div>
    <div class="plan-chips" id="plCats" role="group" aria-label="${L("Kategorien", "Categories")}"></div>
    <div class="plan-tips" id="plTips"></div>
  </article>

  <article class="card" data-psec="profile" id="plSec-profile" role="tabpanel" aria-labelledby="plTab-profile">
    <div class="card-head"><h2>${L("Dein Profil", "Your profile")}</h2><span class="hint" id="plSaved" role="status"></span></div>
    <form id="planForm" novalidate>
      <div class="plan-forms">
      <div class="plan-form"><h3>${L("Steuern", "Taxes")}</h3>
        ${field("civil", L("Zivilstand", "Marital status"), { select: [["single", L("Alleinstehend", "Single")], ["married", L("Verheiratet", "Married")], ["parent", L("Alleinerziehend", "Single parent")]] })}
        ${field("kids", L("Kinder", "Children"))}
        ${field("income", L("Steuerbares Einkommen (CHF)", "Taxable income (CHF)"), { amt: true, hint: L("steht auf der letzten Steuerrechnung", "see your last tax bill") })}
        ${muniFields(c)}
      </div>
      <div class="plan-form"><h3>${L("Heute", "Today")}</h3>
        ${field("age", L("Alter", "Age"))}
        ${field("spend", L("Ausgaben pro Jahr (CHF)", "Expenses per year (CHF)"), { amt: true })}
        ${field("save", L("Sparen pro Jahr ohne 3a (CHF)", "Savings per year excl. 3a (CHF)"), { amt: true })}
        ${P.pk ? "" : field("earned", L("Erwerbseinkommen (CHF)", "Earned income (CHF)"), { amt: true, hint: L("3a-Maximum = 20 % davon", "3a maximum = 20 % of it") })}
        ${field("pk", L("In einer Pensionskasse versichert", "Insured in a pension fund"), { check: true })}
        ${field("a3full", L("Bis zum Ausstieg jedes Jahr 3a voll einzahlen", "Max out 3a every year until quitting"), { check: true })}
      </div>
      <div class="plan-form"><h3>${L("Renten ab 65", "Pensions from 65")}</h3>
        ${field("ahv", L("AHV-Rente pro Jahr (CHF)", "AHV pension per year (CHF)"), { amt: true, hint: L(`Maximum Einzelperson ca. ${num(CHV.ahvMax, 0)}`, `Maximum single about ${num(CHV.ahvMax, 0)}`) })}
        ${field("pkRente", L("PK-Rente pro Jahr (CHF)", "Pension fund annuity per year (CHF)"), { amt: true, hint: L("laut Vorsorgeausweis; bei frühem Ausstieg tiefer", "per pension certificate; lower if you quit early") })}
      </div>
      </div>
      ${more("pf-more", L("Weitere Angaben", "More settings"), `<div class="plan-forms">
        <div class="plan-form"><h3>${L("Steuern & 3a", "Taxes & 3a")}</h3>
          <label class="field">${L("Kanton", "Canton")}<select data-k="canton">${Object.entries(CANTONS).map(([k, x]) =>
            `<option value="${k}" ${k === P.canton ? "selected" : ""}>${L(x.name[0], x.name[1])}</option>`).join("")}
            <option disabled>${L("weitere folgen …", "more to come …")}</option></select></label>
          ${field("marg", L("Eigener Grenzsteuersatz (%)", "Own marginal tax rate (%)"), { ph: L("automatisch", "automatic"), hint: L("Steuer auf die nächsten 100 Franken Einkommen; optional, überschreibt die Schätzung", "tax on the next 100 francs of income; optional, overrides the estimate") })}
          ${a3MaxField()}
        </div>
        <div class="plan-form"><h3>${L("PK-Einkauf", "Pension fund buy-in")}</h3>
          ${field("buyIn", L("Geplanter PK-Einkauf (CHF)", "Planned pension buy-in (CHF)"), { amt: true })}
          ${field("buyYears", L("Einkauf verteilt auf Jahre", "Buy-in spread over years"))}
        </div>
        <div class="plan-form"><h3>${L("Annahmen für FIRE", "FIRE assumptions")}</h3>
          ${field("ret", L("Erwartete Rendite real (% p.a.)", "Expected real return (% p.a.)"), { hint: L("nach Teuerung und Kosten", "after inflation and costs") })}
          ${field("swr", L("Entnahmerate (%)", "Withdrawal rate (%)"), { hint: L("Anteil des Vermögens, den du pro Jahr verbrauchst; 3–3.5 % gilt als vorsichtig", "share of your wealth you spend per year; 3–3.5 % is considered cautious") })}
          ${field("wealthFree", L("Freies Vermögen (CHF)", "Free assets (CHF)"), { amt: true, ph: L("aus Dashboard", "from dashboard"), hint: L("leer = Summe der normalen Portfolios", "empty = sum of standard portfolios") })}
          ${field("wealth3a", L("Säule-3a-Guthaben (CHF)", "Pillar 3a balance (CHF)"), { amt: true, ph: L("aus Dashboard", "from dashboard"), hint: L("leer = gewähltes 3a-Portfolio (beim Vergleich die Summe)", "empty = selected 3a portfolio (sum when comparing)") })}
        </div></div>`)}
      ${more("pf-muni", L("Steuerfuss-Daten", "Tax rate data"), `<div class="plan-form">${muniData()}</div>`)}
    </form>
  </article>
  <p class="hint plan-note">${L("Alle Berechnungen sind vereinfachte Näherungen und ersetzen keine Steuer- oder Anlageberatung.",
    "All calculations are simplified estimates and are no substitute for tax or investment advice.")}</p>`;
  root.classList.toggle("hide-amts", !!state.hide);
  if (!root.dataset.det) {   // «toggle» steigt nicht auf, darum in der Capture-Phase
    root.dataset.det = "1";
    root.addEventListener("toggle", (e) => { const k = e.target.dataset && e.target.dataset.det; if (k) plan.openDet[e.target.open ? "add" : "delete"](k); }, true);
    root.addEventListener("click", (e) => { const b = e.target.closest("[data-goto]"); if (b) { showPlanSec(b.dataset.goto); window.scrollTo(0, 0); } });
  }
  showPlanSec(plan.sec);
  const tabs = [...root.querySelectorAll("#planTabs [data-sec]")];
  tabs.forEach((b, i) => {
    b.onclick = () => showPlanSec(b.dataset.sec);
    b.onkeydown = (e) => {
      const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      const t = tabs[(j + tabs.length) % tabs.length];
      showPlanSec(t.dataset.sec); t.focus();
    };
  });
  showSaved();
  $("#plSaveRetry").onclick = () => { plan.saveState = "busy"; showSaved(); pushPlan(); };
  $("#planBack").onclick = () => { location.hash = ""; };
  root.querySelectorAll("[data-k]").forEach((el) => {
    el.addEventListener(el.tagName === "SELECT" || el.type === "checkbox" ? "change" : "input", () => {
      const k = el.dataset.k;
      if (el.tagName === "INPUT" && el.type !== "checkbox") {
        const v = readField(el);
        if (!fieldOk(k, v)) return;   // Meldung erst beim Verlassen des Feldes, nicht während des Tippens
        fieldError(el, "");
        const tag = $(".plan-ex-tag", el.closest(".field")); if (tag) tag.remove();
        plan.P[k] = v; setOwn(k);
      } else plan.P[k] = el.type === "checkbox" ? el.checked : el.value;
      if (["canton", "gemeinde", "taxYear", "konf", "gemVar", "pk"].includes(k)) { if (k === "gemeinde") plan.P.gemVar = 0; renderPlan(); }
      renderPlanResults(); savePlan();
    });
    if (el.tagName === "INPUT" && el.type !== "checkbox") el.addEventListener("change", () => {
      const k = el.dataset.k, v = readField(el);
      if (fieldOk(k, v)) { if (el.classList.contains("amt")) el.value = fmtAmt(v); return; }
      const used = plan.P[k];
      fieldError(el, limitMsg(k) + (fieldOk(k, used) && used !== "" ? L(` Gerechnet wird weiter mit ${num(used, 2)}.`, ` Still calculating with ${num(used, 2)}.`) : ""));
    });
  });
  const yf = $("#plYearForm");
  if (yf) {
    yf.onsubmit = (e) => {
      e.preventDefault();
      const m = Number(yf.elements.m.value);
      if (!(m >= 1000 && m <= 10000)) { toast(L("Bitte eine Monatsrente zwischen 1'000 und 10'000 CHF eingeben.", "Please enter a monthly pension between CHF 1,000 and 10,000.")); return; }
      plan.P.yearVals[curYear()] = { ...(plan.P.yearVals[curYear()] || {}), ahvMonth: m }; savePlan(); renderPlan();
    };
    const rs = $("#plYearReset");
    if (rs) rs.onclick = () => {
      const cur = { ...(plan.P.yearVals[curYear()] || {}) }; delete cur.ahvMonth;
      if (Object.keys(cur).length) plan.P.yearVals[curYear()] = cur; else delete plan.P.yearVals[curYear()];
      savePlan(); renderPlan();
    };
  }
  const mr = $("#plMuniRefresh");
  if (mr) mr.onclick = async () => {
    mr.disabled = true;
    try {
      setMuni(await api("/api/muni-rates/refresh", { method: "POST", body: { canton: plan.P.canton, force: true } }));
      const y = Object.keys(plan.rates[plan.P.canton] || {}).sort().pop();
      renderPlan(); toast(L(`Steuerfüsse aktuell (neuestes Jahr: ${y || "–"})`, `Tax rates up to date (latest year: ${y || "–"})`));
    } catch (ex) { toast(ex.message, 6000); setMuni(await api("/api/muni-rates").catch(() => plan.muni)); renderPlan(); }
  };
  const ma = $("#plMuniAuto");
  if (ma) ma.onchange = async () => { try { setMuni(await api("/api/muni-rates/auto", { method: "POST", body: { enabled: ma.checked } })); } catch (ex) { toast(ex.message); } };
  $("#plMuniFile").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (f) try { await uploadMuniCsv(f); } catch (ex) { toast(ex.message, 6000); }
  };
  root.querySelectorAll("[data-delyear]").forEach((b) => (b.onclick = async () => {
    const y = b.dataset.delyear;
    if (!(await confirmDialog(L(`Steuerfüsse ${y} löschen?`, `Delete tax rates ${y}?`), L("Die hochgeladene Tabelle wird entfernt. Du kannst sie jederzeit neu hochladen.", "The uploaded table is removed. You can upload it again at any time."), L("Löschen", "Delete")))) return;
    try { await api("/api/muni-rates", { method: "POST", body: { canton: plan.P.canton, year: y, delete: true } }); setMuni(await api("/api/muni-rates")); renderPlan(); }
    catch (ex) { toast(ex.message); }
  }));
  const mx = $("#plA3Max");
  if (mx) mx.onchange = () => {
    const raw = parseAmt(mx.value), v = raw === "" ? null : raw;
    if (v != null && !(v >= 1000 && v <= 100000)) { toast(L("Bitte einen Betrag zwischen 1'000 und 100'000 CHF eingeben.", "Please enter an amount between CHF 1,000 and 100,000.")); return; }
    setA3Max(mx.dataset.key, v); savePlan(); renderPlan();
  };
  $("#plFireAge").oninput = (e) => { plan.P.fireAge = Number(e.target.value); renderFire(planCtx()); savePlan(); };
  // zeichnet auch, wenn der Reiter erst sichtbar wird
  if (plan.chartRO) plan.chartRO.disconnect();
  plan.chartRO = new ResizeObserver(() => drawFireChart());
  plan.chartRO.observe($("#plFireChart"));
  $("#plHideDone").onchange = (e) => { plan.P.hideDone = e.target.checked; plan.keepTips.clear(); renderTips(); savePlan(); };
  renderPlanResults();
}

function planCtx() {
  const P = plan.P, inc = Math.max(0, nv(P.income)), a3 = a3Limit();
  const buy = Math.max(0, nv(P.buyIn)), years = Math.max(1, Math.min(10, Math.round(nv(P.buyYears, 1))));
  const r = rates(), t = taxes(inc, P, r), w = wealthNow();
  const muni10 = t.simple * 0.10;
  return {
    inc, a3, t, r, buy, years, muni10, spend: nv(P.spend), swr: nv(P.swr, 3.5),
    marg: marginal(inc), save3a: saving(inc, a3), saveBack: saving(Math.max(0, inc - a3), CHV.a3Small),
    buyOnce: saving(inc, buy), buySplit: saving(inc, buy / years) * years,
    wealth: w.free + w.p3, w, fireNum: nv(P.spend) / (nv(P.swr, 3.5) / 100 || 0.035),
    saveRate: inc ? (nv(P.save) + (P.a3full ? a3 : 0)) / inc * 100 : 0,
  };
}

function renderPlanResults() { keepFocus(drawPlanResults); }
function drawPlanResults() {
  if (!$("#plTax")) return;
  setYearValues();
  const c = planCtx();
  renderExample(); render3aYear(); renderDeadlines(); renderTax(c); renderMuni(c); renderFire(c); renderTips(c);
}

function render3aYear() {
  const d = plan.dash, box = $("#plA3"), list = (d && d.pf3a) || [];
  if (list.length) {
    const year = new Date().getFullYear(), cmp = list.length > 1 && sel3a().length > 1;
    const tabs = list.length > 1 ? `<div class="plan-chips plan-a3-tabs" role="group" aria-label="${L("3a-Portfolio wählen", "Choose 3a portfolio")}">
      ${[["cmp", L("Vergleich", "Compare")], ...list.map((x) => [String(x.id), esc(x.name)])].map(([k, t]) => {
        const on = k === "cmp" ? cmp : !cmp && String(sel3a()[0].id) === k;
        return `<button type="button" data-pf3a="${k}" class="${on ? "on" : ""}" aria-pressed="${on}">${t}</button>`;
      }).join("")}</div>` : "";
    const row = (x) => {
      const cf = cfg3a(x.id), lim = a3Limit(cf), pct = lim ? Math.min(100, x.dep / lim * 100) : 0;
      const rest = Math.max(0, lim - x.dep), over = x.dep - lim, open = plan.open3a.has(String(x.id));
      return `<div class="plan-a3"><div class="plan-ringrow">${ring(pct, `${esc(x.name)} ${year}`)}
        <div><span class="plan-lbl">${esc(x.name)}</span>
        <p class="plan-big">${rest > 0 ? L(`Noch ${chf(rest)} möglich`, `${chf(rest)} still possible`) : over > 1 ? L(`${chf(over)} zu viel`, `${chf(over)} too much`) : L("Maximum erreicht ✓", "Maximum reached ✓")}</p>
        <p class="hint">${L(`${chf(x.dep)} von ${chf(lim)} einbezahlt`, `${chf(x.dep)} of ${chf(lim)} paid in`)}</p>
        ${rest > 0 ? `<p class="plan-win">${L(`Spart ca. ${chf(save3aFor(x.id, rest))} Steuern`, `Saves about ${chf(save3aFor(x.id, rest))} in tax`)}</p>`
          : over > 1 ? `<p class="hint">${L("Einzahlungen prüfen – Nachzahlung oder Fondswechsel als Einzahlung erfasst?", "Check deposits – catch-up or fund switch recorded as deposit?")}</p>` : ""}</div></div>
        <details class="plan-a3-cfg" data-cfg="${x.id}" ${open ? "open" : ""}><summary>${L("Einstellungen für dieses Konto", "Settings for this account")}</summary>
          <div class="plan-form">
            <label class="check full"><input type="checkbox" data-c3="pk" ${cf.pk ? "checked" : ""}> <span>${L("Inhaber/in ist in einer Pensionskasse versichert", "Holder is insured in a pension fund")}</span></label>
            <label class="field">${L("Erwerbseinkommen (CHF)", "Earned income (CHF)")}<input type="text" autocomplete="off" inputmode="decimal" class="amt" data-c3="earned" value="${fmtAmt(cf.earned)}" ${cf.pk ? "disabled" : ""}><span class="hint">${L("ohne PK: 3a-Maximum = 20 %", "no pension fund: 3a max = 20 %")}</span></label>
            <label class="field">${L("Steuerbares Einkommen (CHF)", "Taxable income (CHF)")}<input type="text" autocomplete="off" inputmode="decimal" class="amt" data-c3="income" value="${fmtAmt(cf.income)}" placeholder="${L("aus Profil", "from profile")}"><span class="hint">${L("Verheiratete: leer lassen (gemeinsame Veranlagung)", "Married: leave empty (joint assessment)")}</span></label>
          </div></details></div>`;
    };
    box.innerHTML = tabs + sel3a().map(row).join("");
    box.querySelectorAll("details[data-cfg]").forEach((dt) => {
      const id = dt.dataset.cfg;
      dt.ontoggle = () => { if (dt.open) plan.open3a.add(id); else plan.open3a.delete(id); };
      dt.querySelectorAll("[data-c3]").forEach((el) => (el.onchange = () => {
        const cur = { ...(plan.P.cfg3a[id] || {}) }, k = el.dataset.c3;
        const v = el.type === "checkbox" ? el.checked : parseAmt(el.value);
        if (el.type !== "checkbox" && !fieldOk(k, v)) { toast(limitMsg(k)); return; }
        cur[k] = v;
        if (k === "income" && cur.income === "") delete cur.income;
        plan.P.cfg3a[id] = cur; renderPlanResults(); savePlan();
      }));
    });
    box.querySelectorAll("[data-pf3a]").forEach((b) => (b.onclick = () => { plan.P.pf3a = b.dataset.pf3a; renderPlanResults(); savePlan(); }));
  } else box.innerHTML = d ? `<p class="hint plan-a3">${L("Lege ein Portfolio vom Typ „Säule 3a“ an und importiere die Einzahlungen, dann siehst du hier, wie viel du dieses Jahr noch einzahlen kannst.",
    "Create a portfolio of type “Pillar 3a” and import the deposits to see how much you can still pay in this year.")}</p>` : "";
}

/* Fristen: Zeitstrahl der nächsten 12 Monate, darunter die nächsten zwei; die Erklärung steht beim Aufklappen */
function renderDeadlines() {
  const list = nextDeadlines(), now = new Date();
  const inDays = (x) => (x.days === 0 ? L("heute", "today") : x.days === 1 ? L("morgen", "tomorrow") : L(`in ${x.days} Tagen`, `in ${x.days} days`));
  const pos = (d) => Math.min(100, d / 366 * 100).toFixed(1);
  const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() + 1 + i, 1));
  const row = (x) => `<details class="plan-dl ${x.days <= 30 ? "soon" : ""}" data-det="dl-${x.m}-${x.d}" ${plan.openDet.has(`dl-${x.m}-${x.d}`) ? "open" : ""}><summary>
    <span class="plan-dl-date"><b>${x.dt.getDate()}.</b><small>${x.dt.toLocaleDateString(LOCALE, { month: "short" })}</small></span>
    <span><b>${L(x.de, x.en)}</b><small class="plan-days">${inDays(x)}</small></span>${CHEVRON}</summary><p class="hint">${L(x.tde, x.ten)}</p></details>`;
  $("#plDeadlines").innerHTML = `<div class="plan-line" aria-hidden="true"><div class="plan-line-bar">
      ${list.map((x, i) => `<i class="${i === 0 ? "first" : ""}" style="left:${pos(x.days)}%" title="${esc(L(x.de, x.en))} · ${inDays(x)}"></i>`).join("")}</div>
      <div class="plan-line-m">${months.map((m) => `<span style="left:${pos((m - now) / 864e5)}%">${m.toLocaleDateString(LOCALE, { month: "narrow" })}</span>`).join("")}</div></div>
    ${list.slice(0, 2).map(row).join("")}
    ${more("dl-all", L(`${list.length - 2} weitere Fristen`, `${list.length - 2} more deadlines`), list.slice(2).map(row).join(""))}`;
}

function renderTax(c) {
  const box = $("#plTax");
  if (!c.inc) { box.innerHTML = `<p class="hint">${L("Gib im Profil dein steuerbares Einkommen ein.", "Enter your taxable income in the profile.")}</p>
    <button type="button" class="btn ghost small" data-goto="profile">${L("Zum Profil", "Go to profile")}</button>`; return; }
  const own = plan.P.marg !== "" && isFinite(Number(plan.P.marg));
  const rows = [
    [L("3a voll einzahlen", "Max out pillar 3a"), c.save3a],
    [L("3a-Lücke nachzahlen", "Catch up a 3a gap"), c.saveBack],
  ];
  if (c.buy > 0) {
    rows.push([L(`PK-Einkauf ${chf(c.buy)} auf einmal`, `Buy-in ${chf(c.buy)} at once`), c.buyOnce]);
    if (c.years > 1) rows.push([L(`… verteilt auf ${c.years} Jahre`, `… spread over ${c.years} years`), c.buySplit]);
  }
  const line = (l, v) => `<tr><td>${l}</td><td class="num">${v}</td></tr>`;
  box.innerHTML = `<p class="plan-big">${chf(c.t.total)} <small>${L(`pro Jahr · ${pctS(c.t.total / c.inc * 100)} des Einkommens`, `per year · ${pctS(c.t.total / c.inc * 100)} of income`)}</small></p>
    ${splitBar([[L("Kanton & Gemeinde", "Canton & municipality"), c.t.cant, "--s1"], [L("Bund", "Federal"), c.t.fed, "--s2"]])}
    <h3 class="plan-sub">${L("So viel kannst du sparen", "How much you can save")}</h3>
    ${barList(rows)}
    ${more("tax", L("Wie wird gerechnet?", "How is this calculated?"), `<table class="table plan-table"><tbody>
      ${line(L("Grenzsteuersatz (Steuer auf zusätzliches Einkommen)", "Marginal tax rate (tax on additional income)") + (own ? L(" (eigener Wert)", " (own value)") : ""), pctS(c.marg * 100))}
      ${line(L("Steuerfuss Kanton + Gemeinde", "Canton + municipal tax rate") + (c.r.church ? L(" + Kirche", " + church") : ""), `${num(cantonRate() + c.r.muni + c.r.church, 0)} %`)}
      ${line(L("3a-Einzahlung", "3a contribution"), chf(c.a3))}
      ${line(L("3a-Nachzahlung für ein Lückenjahr", "3a catch-up for one gap year"), chf(CHV.a3Small))}
      </tbody></table>
      <p class="hint">${L(`Bundessteuer nach amtlichem Tarif ${CHV.fedYear}, Staatssteuer vereinfacht; ohne Vermögens- und Personalsteuer. Abweichungen von einigen Prozent sind möglich.`,
        `Federal tax per the official ${CHV.fedYear} tariff, cantonal tax simplified; excludes wealth and poll tax. Deviations of a few percent are possible.`)}</p>`)}`;
}

/* Gemeindevergleich (gleiche Konfession, jeweils erster Steuerfuss): wie viele Gemeinden haben welchen Steuerfuss? */
function renderMuni(c) {
  const box = $("#plMuni"), t = muniTable();
  if (!t) { box.innerHTML = `<p class="hint">${L("Für den Vergleich braucht es die Steuerfüsse aller Gemeinden (Profil → Steuerfuss-Daten).", "The comparison needs the tax rates of all municipalities (profile → tax rate data).")}</p>
    <button type="button" class="btn ghost small" data-goto="profile">${L("Zum Profil", "Go to profile")}</button>`; return; }
  const list = Object.keys(t.rows).map((n) => { const r = rates(plan.P, n, 0); return { n, total: r.muni + r.church }; })
    .sort((a, b) => a.total - b.total || a.n.localeCompare(b.n, "de"));
  const mine = c.r.muni + c.r.church, unit = c.t.simple / 100, rank = list.filter((x) => x.total < mine).length + 1;
  const diff = (x) => (mine - x.total) * unit, B = 5, low = list[0], high = list[list.length - 1];
  const b0 = Math.floor(Math.min(low.total, mine) / B), b1 = Math.floor(Math.max(high.total, mine) / B);
  const bins = Array.from({ length: b1 - b0 + 1 }, (_, i) => ({ from: (b0 + i) * B, n: 0, me: Math.floor(mine / B) === b0 + i }));
  for (const x of list) bins[Math.floor(x.total / B) - b0].n++;
  const top = Math.max(...bins.map((b) => b.n));
  const name = plan.P.gemeinde && c.r.csv ? esc(plan.P.gemeinde) : L("Dein Steuerfuss", "Your rate");
  const tip = (b) => L(`${b.from}–${b.from + B - 1} %: ${b.n} Gemeinden`, `${b.from}–${b.from + B - 1} %: ${b.n} municipalities`);
  box.innerHTML = `<p class="plan-big">${num(mine, 0)} % <small>${name} · ${L(`Platz ${rank} von ${list.length}`, `rank ${rank} of ${list.length}`)}</small></p>
    <div class="plan-hist" role="img" aria-label="${L(`Verteilung der Steuerfüsse, ${name} liegt auf Platz ${rank} von ${list.length}, 1 ist am günstigsten`, `Distribution of tax rates, ${name} ranks ${rank} of ${list.length}, 1 is cheapest`)}">
      ${bins.map((b) => `<div class="${b.me ? "me" : ""}" title="${tip(b)}">${b.me ? `<span>${L("Du", "You")}</span>` : ""}<i style="height:${(b.n / top * 100).toFixed(1)}%"></i></div>`).join("")}</div>
    <div class="plan-ends"><span>${L("günstig", "cheap")} · ${num(low.total, 0)} %</span><span>${num(high.total, 0)} % · ${L("teuer", "expensive")}</span></div>
    ${diff(low) > 1 && c.inc ? `<p class="plan-win">${L(`In ${esc(low.n)} wären es ${chf(diff(low))} weniger pro Jahr`, `In ${esc(low.n)} it would be ${chf(diff(low))} less per year`)}</p>` : ""}
    ${more("muni", L("Günstigste und teuerste Gemeinden", "Cheapest and most expensive"), `<table class="table plan-table"><tbody>${[...list.slice(0, 3), high].map((x) => `<tr><td>${esc(x.n)} <span class="hint">${num(x.total, 0)} %</span></td>
      <td class="num ${diff(x) > 0 ? "up" : diff(x) < 0 ? "down" : ""}">${diff(x) > 0 ? L(`${chf(diff(x))} weniger`, `${chf(diff(x))} less`) : diff(x) < 0 ? L(`${chf(-diff(x))} mehr`, `${chf(-diff(x))} more`) : "–"}</td></tr>`).join("")}</tbody></table>
      <p class="hint">${L(`Steuerjahr ${t.year}. Balken: Anzahl Gemeinden je 5 Steuerprozente.`, `Tax year ${t.year}. Bars: number of municipalities per 5 percentage points.`)}</p>`)}`;
}

/* FIRE & Pensionierung: eine Antwort, ein Regler, ein Verlauf – der Rest steht unter «Alle Zahlen» */
function fireAges() {
  const a0 = Math.round(nv(plan.P.age, 35));
  return { a0, fa: Math.max(a0, Math.round(nv(plan.P.fireAge, 65))) };
}
function renderFire(c) {
  const P = plan.P, { a0, fa } = fireAges(), ref = CHV.refAge;
  const bad = ["age", "spend", "save", "ahv", "pkRente", "ret", "swr"].some((k) => !fieldOk(k, P[k])), show = !!c.spend && !bad;
  $("#plFireEmpty").hidden = show;
  $("#plFireEmpty p").textContent = bad ? L("Im Profil steht ein unmöglicher Wert. Bitte korrigiere das markierte Feld.", "The profile contains an impossible value. Please correct the marked field.")
    : L("Gib im Profil deine jährlichen Ausgaben ein.", "Enter your annual expenses in the profile.");
  for (const id of ["#plFire", "#plFireTiles", "#plFireMore"]) $(id).hidden = !show;
  if (!show) return;
  const sim = simulate(fa), early = earliestFire(), sl = $("#plFireAge"), ex = EX_SEC.fire.some(isExample);
  sl.min = a0; sl.max = Math.max(70, fa); sl.value = fa;
  $("#plFireAgeOut").textContent = fa;
  sl.setAttribute("aria-valuetext", L(`${fa} Jahre`, `${fa} years`));
  $("#plFireTop").innerHTML = `<div class="plan-verdict ${sim.ok ? "ok" : "no"}"><span aria-hidden="true">${sim.ok ? "✓" : "✕"}</span><div>
      <h2>${sim.ok ? (ex ? L(`Beispiel: Mit ${fa} würde es reichen`, `Example: stopping at ${fa} would work`) : L(`Ja, mit ${fa} reicht es voraussichtlich`, `Yes, stopping at ${fa} will probably work`))
        : ex ? L(`Beispiel: Mit ${fa} würde es nicht reichen`, `Example: stopping at ${fa} would not be enough`) : L(`Mit ${fa} reicht es noch nicht`, `Stopping at ${fa} is not enough yet`)}</h2>
      <p>${sim.ok ? L("Das Geld reicht bis mindestens 95. ", "The money lasts to at least 95. ")
          + (fa < ref ? L("Nicht eingerechnet: Steuern auf Erträge und Bezüge, tiefere Renten durch den frühen Ausstieg.", "Not included: taxes on returns and withdrawals, lower pensions from stopping early.")
            : L("Nicht eingerechnet: Steuern auf Erträge und Bezüge.", "Not included: taxes on returns and withdrawals."))
        : (sim.locked ? L(`Das freie Vermögen wäre mit ${sim.broke} aufgebraucht, die Säule 3a ist erst ab ${CHV.a3From} verfügbar. `, `Your free assets would run out at ${sim.broke}, but pillar 3a is only available from ${CHV.a3From}. `)
            : L(`Das Geld wäre mit ${sim.broke} aufgebraucht. `, `The money would run out at ${sim.broke}. `))
          + (early != null ? L(`Frühestens klappt es mit ${early}.`, `The earliest age that works is ${early}.`) : L("Weniger ausgeben oder mehr sparen hilft.", "Spending less or saving more helps."))}</p></div></div>`;
  drawFireChart();

  const prog = c.fireNum ? Math.min(100, c.wealth / c.fireNum * 100) : 0;
  const ahv = nv(P.ahv), pk = nv(P.pkRente), gap = Math.max(0, c.spend - ahv - pk), from = Math.max(fa, ref);
  $("#plFireTiles").innerHTML = `
    <article class="card"><h3>${L("So weit bist du", "How far you are")}</h3>
      <div class="plan-ringrow">${ring(prog, L("Fortschritt zur FIRE-Zahl", "Progress to FIRE number"))}<div>
        <p class="plan-big">${chf(c.wealth)}</p><p class="hint">${L(`von ${chf(c.fireNum)} – so viel brauchst du, um allein vom Vermögen zu leben (FIRE-Zahl).`, `of ${chf(c.fireNum)} – what you need to live off your wealth alone (FIRE number).`)}</p></div></div>
      <p class="hint">${L("Für den Ausstieg oben zählen zusätzlich dein künftiges Sparen und die Renten.", "The answer above also counts your future savings and your pensions.")}
        ${P.wealthFree === "" ? L("Gezählt sind deine Portfolios; weitere Posten aus «Gesamt» (z.B. Immobilie, Hypothek) zählen hier nicht mit.",
          "This counts your portfolios; other items from “Total” (e.g. property, mortgage) are not included.") : ""}</p></article>
    <article class="card"><h3>${L("Frühestens aufhören", "Earliest exit")}</h3>
      <p class="plan-hero">${early != null ? L(`mit ${early}`, `at ${early}`) : a0 < 70 ? L("nach 70", "after 70") : L("reicht nicht", "not enough")}</p>
      ${a0 < 70 ? `<div class="plan-scale" aria-hidden="true"><i style="width:${early != null && early > a0 ? ((early - a0) / Math.max(1, 70 - a0) * 100).toFixed(1) : early != null ? 0 : 100}%"></i></div>
      <div class="plan-ends"><span>${L("heute", "today")} ${a0}</span><span>70</span></div>` : ""}
      <p class="hint">${early == null ? "" : early > a0 ? L(`in ${early - a0} Jahren`, `in ${early - a0} years`) : L("schon heute möglich", "possible today")}</p></article>
    <article class="card"><h3>${L(`Wovon du ab ${from} lebst`, `What you live on from ${from}`)}</h3>
      <p class="plan-big">${chf(c.spend / 12)} <small>${L("Ausgaben pro Monat", "expenses per month")}</small></p>
      ${splitBar([["AHV", ahv / 12, "--s1"], [L("Pensionskasse", "Pension fund"), pk / 12, "--s2"], [L("aus deinem Vermögen", "from your wealth"), gap / 12, "--s3"]])}
      ${gap ? "" : `<p class="hint">${L("Die Renten decken deine Ausgaben.", "Your pensions cover your expenses.")}</p>`}</article>`;

  const sim65 = simulate(Math.max(a0, ref)), avg = sim.ahvCost.length ? sim.ahvCost.reduce((a, b) => a + b, 0) / sim.ahvCost.length : 0;
  const ages = [...new Set([a0, fa, 60, 65, 75, 85, 95])].filter((x) => x >= a0 && x <= 95).sort((a, b) => a - b);
  const line = (l, v) => `<tr><td>${l}</td><td class="num">${v}</td></tr>`;
  $("#plFireMore").innerHTML = `<p class="hint plan-basis">${L("Gerechnet mit", "Based on")}: ${[L(`Ausgaben ${chf(c.spend)}`, `expenses ${chf(c.spend)}`), L(`Sparen ${chf(nv(P.save))}`, `savings ${chf(nv(P.save))}`) + (P.a3full ? " + 3a" : ""),
      L(`${pctS(nv(P.ret))} Rendite`, `${pctS(nv(P.ret))} return`)].join(" · ")} <button type="button" class="btn ghost small" data-goto="profile">${L("Anpassen", "Adjust")}</button></p>
    ${more("fire", L("Alle Zahlen", "All figures"), `<table class="table plan-table"><tbody>
      ${ages.map((a) => line(L(`Vermögen mit ${a}`, `Wealth at ${a}`), sim.marks[a] == null ? (sim.locked ? L("reicht nicht", "not enough") : L("aufgebraucht", "depleted")) : chf(sim.marks[a]))).join("")}
      ${line(L("Normale Pensionierung mit 65", "Regular retirement at 65"), sim65.ok ? L("reicht bis 95 ✓", "lasts to 95 ✓") : L(`aufgebraucht mit ${sim65.broke}`, `depleted at ${sim65.broke}`))}
      ${fa < ref ? line(L(`AHV-Beiträge ohne Erwerb, ${ref - fa} Jahre`, `AHV contributions while not employed, ${ref - fa} years`), L(`ca. ${chf(avg)}/J.`, `≈ ${chf(avg)}/yr`)) : ""}
      ${line(L("Rentenlücke ab 65", "Pension gap from 65"), chf(gap) + L("/J.", "/yr"))}
      ${line(L("Dafür nötiges Kapital mit 65", "Capital needed at 65 for that"), chf(gap / (c.swr / 100 || 0.035)))}
      </tbody></table>
      <p class="hint">${L("In heutiger Kaufkraft. Vereinfacht: 3a-Bezug mit 60; Steuern auf Erträge und Bezüge sowie AHV-Kürzungen durch Beitragslücken sind nicht berücksichtigt.",
        "In today's purchasing power. Simplified: 3a withdrawn at 60; taxes on returns and withdrawals and AHV reductions from contribution gaps are not included.")}</p>`)}`;
}
/* Vermögen nach Alter mit den Phasen Sparen, Überbrücken und Rente */
function drawFireChart() {
  const el = $("#plFireChart");
  if (el && el.firstChild) $("#tip").hidden = true;   // beim Neuzeichnen oder Reiterwechsel kommt kein «pointerleave»
  if (!el || !el.clientWidth || $("#plFire").hidden) return;
  const { a0, fa } = fireAges(), sim = simulate(fa), ref = CHV.refAge, END = 95;
  const data = [];
  // Scheitert es an der gesperrten 3a, endet die Linie dort: Dieses Guthaben ist ja noch da
  for (let a = a0; a <= (sim.locked ? sim.broke : END); a++) data.push([a, sim.marks[a] ?? 0]);
  const W = el.clientWidth, H = 260, m = { l: 58, r: 14, t: 30, b: 26 };
  const ticks = niceTicks(0, Math.max(1, ...data.map((p) => p[1])), 3), y1 = ticks[ticks.length - 1];
  const X = (a) => m.l + (a - a0) / Math.max(1, END - a0) * (W - m.l - m.r), Y = (v) => m.t + (1 - v / y1) * (H - m.t - m.b);
  // Das Geld geht im Laufe des Jahres «broke» aus: Null in der Mitte dieses Lebensjahres einzeichnen
  const zero = sim.ok ? null : Math.min(END, sim.broke + 0.5);
  const zeroV = sim.locked ? sim.left : 0;
  const pts = zero == null ? data : sim.locked ? [...data, [zero, zeroV]] : [...data.filter((p) => p[0] < zero), [zero, 0], [END, 0]];
  const path = pts.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
  const phases = [[a0, fa, L("Sparen", "Saving")], [fa, Math.max(fa, ref), L("Überbrücken", "Bridge"), L("Brücke", "Bridge")], [Math.max(fa, ref), END, L("Rente", "Pension")]].filter((p) => p[1] > p[0]);
  // Namen der Phasen: schmale Phase zuletzt, mit Kurzform und etwas Überstand, solange nichts überlappt
  const names = [];
  for (const i of phases.map((_, j) => j).sort((x, y) => (phases[y][1] - phases[y][0]) - (phases[x][1] - phases[x][0]))) {
    const [a, b, ...ts] = phases[i], w = X(b) - X(a), mid = (X(a) + X(b)) / 2;
    const t = ts.find((n) => { const h = n.length * 3.5; return h * 2 <= w + 14 && names.every((o) => mid + h + 4 < o.x - o.h || mid - h - 4 > o.x + o.h); });
    if (t) names.push({ t, x: mid, h: t.length * 3.5 });
  }
  // wichtige Alter zuerst, dann auffüllen, solange Platz ist
  const xt = [];
  for (const a of [fa, a0, END, ref, 85, 75, 55, 45]) if (a >= a0 && a <= END && xt.every((b) => Math.abs(X(a) - X(b)) > 30)) xt.push(a);
  const phaseAt = (a) => (phases.find((p) => a < p[1]) || phases[phases.length - 1] || [0, 0, ""])[2];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${L(`Vermögen nach Alter bei Ausstieg mit ${fa}`, `Wealth by age when stopping at ${fa}`)}">
    ${phases.map(([a, b], i) => `<rect class="ph${i % 2 ? " alt" : ""}" x="${X(a)}" y="0" width="${X(b) - X(a)}" height="${H - m.b}"/>`).join("")}
    ${names.map((n) => `<text class="ph-t" x="${n.x}" y="18" text-anchor="middle">${n.t}</text>`).join("")}
    ${ticks.map((t) => `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/>${state.hide ? "" : `<text class="ax" x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end">${compact(t)}</text>`}`).join("")}
    <path class="ar" d="${path}L${X(pts[pts.length - 1][0])},${Y(0)}L${X(a0)},${Y(0)}Z"/><path class="ln" d="${path}"/>
    <line class="ex" x1="${X(fa)}" x2="${X(fa)}" y1="${m.t - 4}" y2="${H - m.b}"/><circle class="pt" cx="${X(fa)}" cy="${Y(sim.marks[fa] ?? 0)}" r="5"/>
    ${sim.ok ? "" : `<circle class="pt bad" cx="${X(zero)}" cy="${Y(zeroV)}" r="5"/>`}
    ${xt.map((a) => `<text class="ax${a === fa ? " me" : ""}" x="${X(a)}" y="${H - 7}" text-anchor="${a === END ? "end" : "middle"}">${a}</text>`).join("")}
    <g class="hv" style="display:none"><line class="gl hx" y1="${m.t}" y2="${H - m.b}"/><circle class="pt" r="5"/></g>
    <rect class="hit" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/></svg>`;
  const g = $(".hv", el), hit = $(".hit", el), tip = $("#tip");
  const move = (ev) => {
    const box = el.getBoundingClientRect(), k = (ev.clientX - box.left - m.l) / (W - m.l - m.r);
    const [a, v] = data[Math.max(0, Math.min(data.length - 1, Math.round(k * (END - a0))))];
    g.style.display = "";
    $("line", g).setAttribute("x1", X(a)); $("line", g).setAttribute("x2", X(a));
    $("circle", g).setAttribute("cx", X(a)); $("circle", g).setAttribute("cy", Y(v));
    tip.innerHTML = `<div class="d">${L("Alter", "Age")} ${a} · ${phaseAt(a)}</div><div class="r"><span>${L("Vermögen", "Wealth")}</span><b>${chf(v)}</b></div>`;
    tip.hidden = false;
    const sx = box.left + X(a), tw = tip.offsetWidth;
    tip.style.left = `${sx + 16 + tw > window.innerWidth ? Math.max(8, sx - tw - 16) : sx + 16}px`;
    tip.style.top = `${Math.max(8, ev.clientY - 40)}px`;
  };
  hit.onpointermove = hit.onpointerdown = move;
  hit.onpointerleave = () => { g.style.display = "none"; tip.hidden = true; };
}

const CHEVRON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const TIPS_SHOWN = 6;
function renderTips(c) { keepFocus(() => drawTips(c)); }
function drawTips(c = planCtx()) {
  const P = plan.P, cats = $("#plCats");
  if (!cats) return;
  const y = curYear(), list = TIPS.filter((t) => (!t.canton || t.canton === P.canton) && (!t.until || y <= t.until));
  const isDone = (t) => { const v = P.done[t.id]; return !!v && (!t.yearly || (v === true ? 2026 : v) === y); };
  const fill = (txt) => txt.replace(/\{(a3s|a3b|ne0|ne1|y)\}/g, (_, k) => ({ a3s: num(CHV.a3Small, 0), a3b: num(CHV.a3Big, 0),
    ne0: num(CHV.ahvNe[0][1], 0), ne1: num(CHV.ahvNe[1][1], 0), y: String(y) })[k]);
  const counts = {}; for (const t of list) counts[t.cat] = (counts[t.cat] || 0) + 1;
  cats.innerHTML = TIP_CATS.map(([k, de, en]) => `<button type="button" data-cat="${k}" class="${P.cat === k ? "on" : ""}" aria-pressed="${P.cat === k}">${L(de, en)}<small>${k === "all" ? list.length : counts[k] || 0}</small></button>`).join("");
  cats.querySelectorAll("button").forEach((b) => (b.onclick = () => { P.cat = b.dataset.cat; plan.allTips = false; plan.keepTips.clear(); renderTips(); savePlan(); }));
  const doneN = list.filter(isDone).length;
  $("#plTipCount").textContent = L(`${doneN} von ${list.length} erledigt · grösste Wirkung zuerst`, `${doneN} of ${list.length} done · biggest impact first`);
  // Eben Abgehaktes bleibt bis zum nächsten Wechsel an seinem Platz, so lässt es sich gleich zurücknehmen
  const moved = (t) => isDone(t) !== plan.keepTips.has(t.id);
  const hits = list.filter((t) => (P.cat === "all" || t.cat === P.cat) && !(P.hideDone && moved(t)))
    .sort((a, b) => (moved(a) - moved(b)) || b.impact - a.impact);
  const shown = plan.allTips ? hits : hits.slice(0, TIPS_SHOWN);
  const catName = (k) => { const x = TIP_CATS.find((y) => y[0] === k); return L(x[1], x[2]); };
  const imp = (n) => [L("klein", "small"), L("mittel", "medium"), L("gross", "high")][n - 1];
  $("#plTips").innerHTML = shown.length ? shown.map((t) => {
    const [title, text0] = LANG === "en" ? t.en : t.de, text = fill(text0), extra = t.calc ? t.calc(c) : "", done = isDone(t);
    const doneLbl = t.yearly ? L(`Erledigt ${y}`, `Done ${y}`) : L("Erledigt", "Done");
    return `<article class="plan-tip ${done ? "done" : ""}">
      <label class="plan-tip-check" title="${doneLbl}"><input type="checkbox" data-done="${t.id}" ${done ? "checked" : ""} aria-label="${doneLbl}: ${esc(title)}"></label>
      <div class="plan-tip-body"><details data-tip="${t.id}" ${plan.openTips.has(t.id) ? "open" : ""}><summary><b>${esc(title)}</b>${CHEVRON}</summary>
        <p>${esc(text)}</p></details>
        ${extra ? `<p class="plan-tip-own">${(t.ex || []).some(isExample) ? extra.replace(/^(Bei dir|For you): */, "").replace(/^/, L("Beispiel: ", "Example: ")) : extra}</p>` : ""}
        <div class="plan-tip-tags"><span class="plan-imp" role="img" aria-label="${L("Wirkung", "Impact")}: ${imp(t.impact)}" title="${L("Wirkung", "Impact")}: ${imp(t.impact)}">${[1, 2, 3].map((n) => `<i class="${n <= t.impact ? "on" : ""}"></i>`).join("")}</span>
        <span>${catName(t.cat)}${t.yearly ? ` · ${L("jährlich", "yearly")}` : ""}${t.canton ? ` · ${t.canton}` : ""}</span></div></div></article>`;
  }).join("") : `<p class="hint">${L("Alles erledigt in dieser Kategorie 🎉", "All done in this category 🎉")}</p>`;
  if (hits.length > TIPS_SHOWN) {
    $("#plTips").insertAdjacentHTML("beforeend", `<button type="button" class="btn ghost" id="plTipsAll">${plan.allTips ? L("Weniger anzeigen", "Show fewer") : L(`Alle ${hits.length} Tipps anzeigen`, `Show all ${hits.length} tips`)}</button>`);
    $("#plTipsAll").onclick = () => { plan.allTips = !plan.allTips; renderTips(); };
  }
  $("#plTips").querySelectorAll("[data-tip]").forEach((el) => (el.ontoggle = () => { plan.openTips[el.open ? "add" : "delete"](el.dataset.tip); }));
  $("#plTips").querySelectorAll("[data-done]").forEach((el) => (el.onchange = () => {
    const t = TIPS.find((x) => x.id === el.dataset.done);
    if (el.checked) P.done[t.id] = t.yearly ? y : true; else delete P.done[t.id];
    plan.keepTips[plan.keepTips.has(t.id) ? "delete" : "add"](t.id);
    renderTips(); savePlan();
  }));
}

/* ---------- Säule 3a: mehrere Konten, Ziel «N gleich grosse Konten beim gestaffelten Bezug» ----------
   3a-Konten lassen sich ab 60 einzeln beziehen, eines pro Jahr – das bricht die Progression der Kapitalbezugssteuer.
   Ziel: Jedes Konto hat bei seinem Bezug etwa gleich viel. Das grösste Konto wird zuerst bezogen (60, 61 … 64 bei
   5 Konten) – alle vor dem Referenzalter 65, damit kein 3a-Bezug ins selbe Steuerjahr fällt wie ein Kapitalbezug aus
   der Pensionskasse (Bezüge eines Jahres werden zusammengerechnet). Später bezogene Konten wachsen länger und bekommen
   länger Einzahlungen, dürfen heute also kleiner sein.
   Rechnung in heutiger Kaufkraft (reale Rendite aus dem Profil), jedes Jahr das 3a-Maximum bis zum Arbeitsende bzw.
   bis zum letzten 3a-Bezug (danach ist kein 3a-Konto mehr offen).
   Gesucht ist der höchste gemeinsame Bezugswert T, den alle Konten erreichen können; die Einzahlungen gehen jeweils
   an das offene Konto mit dem frühesten Bezug, dem noch Geld bis T fehlt. Umschichten zwischen Konten geht nicht.
   Einstellungen pro 3a-Portfolio in plan.P.cfg3a[id]: goalN, goalAge (erster Bezug), workEnd, age. */
const A3_GOAL = { n: 5, age: 60, work: 65 };
function a3Goal(pid) {
  const c = ((plan.P && plan.P.cfg3a) || {})[pid] || {};
  const age = c.age ?? (plan.P ? plan.P.age : null);
  return { n: Math.max(1, Math.round(nv(c.goalN, A3_GOAL.n))), age: Math.round(nv(c.goalAge, A3_GOAL.age)),
    work: Math.round(nv(c.workEnd, A3_GOAL.work)),
    now: age === "" || age == null ? null : Math.round(nv(age)), ageKnown: c.age != null || plan.ageSet };
}
/* Bezugsalter je Konto (Index nach Bezugsreihenfolge) */
function a3WithdrawAges(g, m) {
  return Array.from({ length: m }, (_, i) => g.age + i);
}
/* Einzahlungen bis zum Arbeitsende, höchstens bis zum letzten 3a-Bezug */
const a3PayEnd = (g, W) => Math.min(g.work, Math.max(...W));
/* paid: Einzahlungen des laufenden Jahres über alle Konten der Person (auch saldierte, z.B. vor einem
   Anbieterwechsel) – das 3a-Maximum gilt pro Person, nicht pro Konto. Standard: Summe der übergebenen Konten. */
function a3Plan(pid, accounts, paid) {
  const g = a3Goal(pid), r = nv(plan.P.ret) / 100, cf = cfg3a(pid), lim = a3Limit(cf), y0 = CHV.year;
  const limNext = a3LimitYear(cf, y0 + 1);
  // grösstes Konto zuerst beziehen, neue (leere) Konten zuletzt
  const slots = accounts.map((a) => ({ name: a.name, value: Math.max(0, a.value), acc: a })).sort((a, b) => b.value - a.value);
  for (let i = slots.length; i < g.n; i++) slots.push({ name: L(`Neues Konto ${i + 1}`, `New account ${i + 1}`), value: 0, isNew: true });
  const m = slots.length, W = a3WithdrawAges(g, m);
  slots.forEach((x, i) => (x.w = W[i]));
  const total = slots.reduce((a, x) => a + x.value, 0);
  const paidYear = paid ?? accounts.reduce((a, x) => a + (x.dep_year || 0), 0), restYear = Math.max(0, lim - paidYear);
  const out = { g, lim, limNext, restYear, nextYear: restYear <= 0, slots, total, first: slots.map(() => 0), T: null };
  if (g.now == null || !g.ageKnown) return out;
  const a0 = g.now, grow = (yrs) => Math.pow(1 + r, Math.max(0, yrs));
  const base = slots.map((x) => x.value * grow(x.w - a0));
  // Einzahlungen je Jahr t (Alter a0 + t) bis zum Arbeitsende; im laufenden Jahr nur der Rest bis zum Maximum
  const C = [];
  for (let t = 0; a0 + t < a3PayEnd(g, W); t++) C.push(t === 0 ? restYear : a3LimitYear(cf, y0 + t));
  const order = slots.map((_, i) => i).sort((a, b) => W[a] - W[b]);
  // Einzahlungen nach Ziel je Konto verteilen: frühester Bezug zuerst; was übrig bleibt, ans zuletzt bezogene Konto
  const run = (tg) => {
    const need = base.map((b, i) => Math.max(0, tg[i] - b)), fin = base.slice(), first = slots.map(() => 0);
    C.forEach((c, t) => {
      let rest = c;
      for (const i of order) {
        if (rest <= 0) break;
        if (a0 + t >= W[i] || need[i] <= 1e-6) continue;
        const f = grow(W[i] - a0 - t), x = Math.min(rest, need[i] / f);
        need[i] -= x * f; fin[i] += x * f; rest -= x;
        if (t === 0) first[i] += x;
      }
      const last = order.filter((i) => a0 + t < W[i]).pop();
      if (rest > 1e-6 && last != null) { fin[last] += rest * grow(W[last] - a0 - t); if (t === 0) first[last] += rest; }
    });
    return { ok: need.every((d, i) => d <= Math.max(1, tg[i] * 1e-6)), fin, first };
  };
  // Höchstes gemeinsames Ziel T. Können die früh bezogenen Konten T nicht erreichen (zu wenig Einzahlungsjahre bis
  // zu ihrem Bezug), werden sie dort festgehalten und T für die übrigen Konten weiter erhöht (max-min-gerecht).
  const fixed = slots.map(() => null), hiAll = Math.max(...base) + C.reduce((a, c) => a + c, 0) * grow(Math.max(...W) - a0) + 1;
  const tgt = (T) => slots.map((_, i) => fixed[i] ?? T);
  let T = Math.min(...base);
  for (let round = 0; round < m; round++) {
    let lo = T, hi = hiAll;
    for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (run(tgt(mid)).ok) lo = mid; else hi = mid; }
    T = lo;
    const free = order.filter((i) => fixed[i] == null && base[i] < T);
    const d = Math.max(1, T * 0.002);
    // kleinste Gruppe der frühesten Bezüge, die bei T bleiben muss, damit die übrigen mehr bekommen können
    let frozen = null;
    for (let k = 1; k < free.length && !frozen; k++) {
      const t = tgt(T + d);
      free.slice(0, k).forEach((i) => (t[i] = T));
      if (run(t).ok) frozen = free.slice(0, k);
    }
    if (!frozen) break;
    frozen.forEach((i) => (fixed[i] = T));
  }
  const best = run(tgt(T));
  return { ...out, T, fin: best.fin, base, first: best.first, done: W[0] <= a0,
    over: slots.map((x, i) => i).filter((i) => best.fin[i] > T * 1.03),
    under: slots.map((x, i) => i).filter((i) => best.fin[i] < T * 0.97) };
}

/* Karte im Dashboard eines 3a-Portfolios */
function render3aAccounts(s) {
  const card = $("#a3Card");
  if (!card) return;
  const all = s.accounts3a || [], accs = all.filter((a) => !a.closed), closed = all.filter((a) => a.closed);
  card.hidden = s.kind !== "3a" || !s.kpis.count || !all.length;
  if (card.hidden) return;
  if (!plan.P) {   // Profil (Alter, Rendite, PK) nachladen, dann neu zeichnen
    $("#a3Acc").innerHTML = `<p class="hint">${L("Wird berechnet…", "Calculating…")}</p>`;
    loadPlanProfile().then(() => { if (state.summary === s) render3aAccounts(s); });
    return;
  }
  setYearValues();
  const paid = all.reduce((a, x) => a + (x.dep_year || 0), 0);   // inkl. saldierter Konten (gleiches Jahresmaximum)
  const pid = state.pid, p = a3Plan(pid, accs, paid), g = p.g, year = new Date().getFullYear();
  const total = accs.reduce((a, x) => a + x.value, 0);
  const n = accs.length, missing = Math.max(0, g.n - n), fmt = (v) => amt(v, null, { dec: 0 });
  const payEnd = a3PayEnd(g, p.slots.map((x) => x.w));
  $("#a3Hint").textContent = L(`Ziel: ${g.n} Konten, die beim gestaffelten Bezug ab ${g.age} gleich gross sind · Einzahlungen bis ${payEnd}`,
    `Goal: ${g.n} accounts of equal size at staggered withdrawal from ${g.age} · contributions until ${payEnd}`);
  const recs = p.slots.map((x, i) => ({ x, v: p.first[i] })).filter((o) => o.v >= 1).sort((a, b) => b.v - a.v);
  const recTxt = recs.map((o) => `${fmt(o.v)} ${L("auf", "into")} <b>${esc(o.x.name)}</b>${o.x.isNew ? ` (${L("eröffnen", "open")})` : ""}`).join(", ");
  let status;
  if (p.T == null) status = L(`Trage dein Alter unter „Ziel anpassen“ ein, dann rechne ich aus, wie gross die Konten beim Bezug werden und wohin du einzahlen solltest.`,
    `Enter your age under “Adjust goal” to see how large the accounts will be at withdrawal and where to pay in.`);
  else if (p.done) status = L(`Der Bezug hat begonnen – ein Konto pro Jahr beziehen.`, `Withdrawals have started – withdraw one account per year.`);
  else if (!p.over.length && !p.under.length) status = `<span class="up">✓</span> ${L(`So sind alle Konten beim Bezug etwa gleich gross: je ca. <b>${fmt(p.T)}</b> (heutige Kaufkraft).`,
    `This way all accounts are about equal at withdrawal: about <b>${fmt(p.T)}</b> each (today's purchasing power).`)}`;
  else if (!p.over.length) status = L(`${p.under.map((i) => `<b>${esc(p.slots[i].name)}</b>`).join(", ")} ${p.under.length === 1 ? "erreicht" : "erreichen"} bis zum Bezug nur ca. ${p.under.map((i) => fmt(p.fin[i])).join(" / ")} – bis dahin bleiben zu wenige Einzahlungsjahre. Die übrigen Konten erreichen je ca. <b>${fmt(p.T)}</b>.`,
    `${p.under.map((i) => `<b>${esc(p.slots[i].name)}</b>`).join(", ")} only ${p.under.length === 1 ? "reaches" : "reach"} about ${p.under.map((i) => fmt(p.fin[i])).join(" / ")} by withdrawal – too few contribution years left. The other accounts reach about <b>${fmt(p.T)}</b> each.`);
  else status = L(`${p.over.map((i) => `<b>${esc(p.slots[i].name)}</b>`).join(", ")} ${p.over.length === 1 ? "ist" : "sind"} schon grösser als nötig (beim Bezug ca. ${p.over.map((i) => fmt(p.fin[i])).join(" / ")}) – dort nicht mehr einzahlen. Die übrigen Konten erreichen je ca. <b>${fmt(p.T)}</b>.`,
    `${p.over.map((i) => `<b>${esc(p.slots[i].name)}</b>`).join(", ")} ${p.over.length === 1 ? "is" : "are"} already larger than needed (about ${p.over.map((i) => fmt(p.fin[i])).join(" / ")} at withdrawal) – stop paying in there. The other accounts reach about <b>${fmt(p.T)}</b> each.`);
  const when = p.nextYear ? L(`Maximum ${year} erreicht – Einzahlung ${year + 1}`, `${year} maximum reached – contribution ${year + 1}`)
    : L(`Noch ${fmt(p.restYear)} einzahlbar ${year}`, `${fmt(p.restYear)} still possible in ${year}`);
  // Ist das laufende Jahr ausgeschöpft, zeigt die Empfehlung die Verteilung des nächsten Jahres
  let firstAlloc = p.first;
  if (p.T != null && p.nextYear && g.now + 1 < g.work) {
    const q = a3Plan(pid, accs.map((a) => ({ ...a, dep_year: 0 })));   // Vereinfachung: Verteilung wie bei vollem Jahr
    firstAlloc = q.first.map((v) => v * p.limNext / Math.max(1, q.lim));
  }
  const recs2 = p.slots.map((x, i) => ({ x, v: firstAlloc[i] })).filter((o) => o.v >= 1).sort((a, b) => b.v - a.v);
  const recTxt2 = recs2.map((o) => `${fmt(o.v)} ${L("auf", "into")} <b>${esc(o.x.name)}</b>${o.x.isNew ? ` (${L("eröffnen", "open")})` : ""}`).join(", ");
  const chips = `<div class="summary a3-sum">
      <span class="chip"><b>${n}</b> ${L(`von ${g.n} Konten`, `of ${g.n} accounts`)}</span>
      ${missing ? `<span class="chip">${L(`${missing} ${missing === 1 ? "Konto fehlt" : "Konten fehlen"}`, `${missing} ${missing === 1 ? "account" : "accounts"} missing`)}</span>` : ""}
      <span class="chip">${L("Bezug", "Withdrawals")} <b>${p.slots.map((x) => x.w).join(", ")}</b></span>
      ${p.T != null && !p.done ? `<span class="chip">${L("Ziel je Konto beim Bezug", "Target per account at withdrawal")} <b>${fmt(p.T)}</b></span>` : ""}
    </div>
    <p class="a3-status">${status}</p>
    ${(p.nextYear ? recTxt2 : recTxt) ? `<p class="a3-rec">${when}: ${p.nextYear ? recTxt2 : recTxt}.</p>` : ""}`;
  const recLbl = p.nextYear ? L(`Einzahlung ${year + 1}`, `Contribution ${year + 1}`) : L(`Einzahlung ${year}`, `Contribution ${year}`);
  const rows = p.slots.map((x, i) => {
    const a = x.acc, v = p.nextYear ? firstAlloc[i] : p.first[i], rec = v >= 1 ? fmt(v) : "–";
    const pr = p.T ? Math.min(100, p.base[i] / p.T * 100) : 0;
    const prog = p.T != null ? `<div class="pot-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pr)}" aria-label="${esc(L("Ohne weitere Einzahlungen erreicht", "Reached without further contributions"))}"><i style="width:${pr.toFixed(1)}%;background:var(--accent)"></i></div>
        <small class="src-tag">${L(`${num(pr, 0)} % gesichert · Prognose ${fmt(p.fin[i])}`, `${num(pr, 0)} % secured · forecast ${fmt(p.fin[i])}`)}</small>` : "–";
    const head = x.isNew ? `<span class="t"><b>${esc(x.name)}</b><small>${L("noch nicht eröffnet", "not opened yet")}</small></span>`
      : `<span class="t"><b title="${esc(a.name)}">${esc(a.name)}</b><small>${esc(a.named ? a.sources.join(", ") : L("Konto nach Quelle", "account by source"))}</small></span>`;
    const lb = { v: L("Wert", "Value"), n: L("Eingezahlt", "Paid in"), g: L("G/V", "P/L"), s: L("Anteil", "Share"), w: L("Bezug mit", "Withdraw at"), r: recLbl };
    const end = `<td class="num" data-l="${lb.w}">${x.w}</td><td class="a3-prog">${prog}</td><td class="num" data-l="${lb.r}">${rec}</td></tr>`;
    if (x.isNew) return `<tr class="a3-new"><td>${head}</td><td class="num a3-none">–</td><td class="num a3-none">–</td><td class="num a3-none">–</td><td class="num a3-none">–</td>${end}`;
    const gcls = a.gain > 0 ? "up" : a.gain < 0 ? "down" : "";
    return `<tr><td>${head}</td>
      <td class="num" data-l="${lb.v}"><span>${fmt(a.value)}${a.no_live && a.no_live.length ? `<div class="src-tag" title="${esc(L(`Ohne aktuellen Kurs, bewertet zum letzten Kauf-/Verkaufskurs: ${a.no_live.join(", ")}. Kurs-Ticker oder manuellen Kurs bei der Position eintragen.`, `No current price, valued at the last buy/sell price: ${a.no_live.join(", ")}. Enter a price ticker or manual price on the position.`))}">${L("Kurs vom letzten Kauf", "price of last buy")}</div>` : ""}</span></td><td class="num" data-l="${lb.n}"><span>${fmt(a.net)}${a.transfer_in >= 1 ? `<div class="src-tag" title="${esc(L("Von einem anderen 3a-Konto übertragen (z.B. Anbieterwechsel), zählt als eingezahlt", "Transferred from another 3a account (e.g. change of provider), counts as paid in"))}">${L("davon Übertrag", "incl. transfer")} ${fmt(a.transfer_in)}</div>` : ""}</span></td>
      <td class="num ${gcls}" data-l="${lb.g}"><span>${a.gain > 0 ? "+" : a.gain < 0 ? "−" : ""}${fmt(Math.abs(a.gain))}<div class="src-tag">${pct(a.gain_pct)}</div></span></td>
      <td class="num" data-l="${lb.s}">${num(total > 0 ? a.value / total * 100 : 0, 1)} %</td>${end}`;
  }).join("");
  const limTxt = `${year} ${fmt(p.lim)}${p.limNext !== p.lim ? `, ${L("ab", "from")} ${year + 1} ${fmt(p.limNext)}` : ""}`;
  $("#a3Acc").innerHTML = chips + `<div class="table-wrap"><table class="table a3-table"><thead><tr>
      <th>${L("Konto", "Account")}</th><th class="num">${L("Wert", "Value")}</th><th class="num">${L("Eingezahlt", "Paid in")}</th>
      <th class="num">${L("G/V", "Gain")}</th><th class="num">${L("Anteil", "Share")}</th>
      <th class="num">${L("Bezug mit", "Withdraw at")}</th>
      <th title="${esc(L("Anteil des Ziels, den das heutige Guthaben bis zum Bezug ohne weitere Einzahlungen erreicht", "Share of the target that today's balance reaches by withdrawal without further contributions"))}">${L("Fortschritt zum Ziel", "Progress to target")}</th>
      <th class="num">${recLbl}</th>
    </tr></thead><tbody>${rows}</tbody></table></div>
    ${closed.length ? `<p class="hint a3-closed">${L("Saldiert (zählen nicht als Konto):", "Closed (not counted as accounts):")} ${closed.map((a) =>
      L(`<b>${esc(a.name)}</b> – ${fmt(a.transfer_out)} übertragen bzw. bezogen bis ${dateCH(a.last)}, Gewinn bis dahin ${a.gain > 0 ? "+" : a.gain < 0 ? "−" : ""}${fmt(Math.abs(a.gain))}`,
        `<b>${esc(a.name)}</b> – ${fmt(a.transfer_out)} transferred or withdrawn by ${dateCH(a.last)}, gain until then ${a.gain > 0 ? "+" : a.gain < 0 ? "−" : ""}${fmt(Math.abs(a.gain))}`)).join(" · ")}</p>` : ""}
    <p class="hint">${L(`Prognose in heutiger Kaufkraft: ${num(nv(plan.P.ret), 1)} % reale Rendite, bis ${payEnd} jedes Jahr das 3a-Maximum (${limTxt}) – Rendite unter „Spartipps & Vorsorge“, Maximum und Alter unter „Ziel anpassen“. Das grösste Konto wird zuerst bezogen, eines pro Jahr${Math.max(...p.slots.map((x) => x.w)) < 65 ? " und alle vor 65 – so fällt kein 3a-Bezug ins Jahr eines Kapitalbezugs aus der Pensionskasse" : ""}. Einzahlungen gehen an das Konto mit dem frühesten Bezug, dem noch etwas fehlt; umschichten zwischen 3a-Konten ist nicht möglich.${n < 2 ? " Mehrere Konten: beim Import den Kontonamen angeben oder Transaktionen auswählen und „Konto zuweisen“." : ""}`,
      `Forecast in today's purchasing power: ${num(nv(plan.P.ret), 1)} % real return, the 3a maximum every year until ${payEnd} (${limTxt}) – return under “Savings tips & retirement”, maximum and age under “Adjust goal”. The largest account is withdrawn first, one per year${Math.max(...p.slots.map((x) => x.w)) < 65 ? " and all before 65 – so no 3a withdrawal falls into the year of a pension fund lump sum" : ""}. Contributions go to the account with the earliest withdrawal that still falls short; money cannot be moved between 3a accounts.${n < 2 ? " Several accounts: enter the account name when importing, or select transactions and use “Assign account”." : ""}`)}</p>`;
}
function openA3Goal() {
  if (!plan.P) return;
  setYearValues();
  const g = a3Goal(state.pid), cf = cfg3a(state.pid), own = (plan.P.yearVals || {})[CHV.year] || {};
  $("#a3gN").value = g.n; $("#a3gAge").value = g.age; $("#a3gWork").value = g.work;
  $("#a3gNow").value = g.ageKnown && g.now != null ? g.now : "";
  const key = cf.pk ? "a3Small" : "a3Big";
  $("#a3gMaxLbl").textContent = cf.pk ? L(`3a-Maximum ${CHV.year} mit Pensionskasse (CHF)`, `3a maximum ${CHV.year} with pension fund (CHF)`)
    : L(`3a-Maximum ${CHV.year} ohne Pensionskasse (CHF)`, `3a maximum ${CHV.year} without pension fund (CHF)`);
  $("#a3gMax").value = own[key] > 0 ? own[key] : "";
  $("#a3gMax").placeholder = num(a3Official(key), 0);
  $("#a3gMax").dataset.key = key;
  $("#dlgA3Goal").showModal();
}
async function saveA3Goal() {
  const n = Math.round(Number($("#a3gN").value)), age = Math.round(Number($("#a3gAge").value)), raw = $("#a3gNow").value;
  const work = Math.round(Number($("#a3gWork").value)), mx = $("#a3gMax").value.trim();
  const now = raw === "" ? null : Math.round(Number(raw)), max = mx === "" ? null : Number(mx);
  if (!(n >= 1 && n <= 10) || !(age >= 59 && age <= 70) || !(work >= 18 && work <= 70) || (now != null && !(now >= 16 && now <= 75))
    || (max != null && !(max >= 1000 && max <= 100000))) {
    toast(L("Bitte gültige Werte eingeben (1–10 Konten, erster Bezug 59–70, Arbeitsende bis 70, Maximum 1'000–100'000 CHF).",
      "Please enter valid values (1–10 accounts, first withdrawal 59–70, work until at most 70, maximum CHF 1,000–100,000).")); return;
  }
  const id = String(state.pid), cur = { ...(plan.P.cfg3a[id] || {}), goalN: n, goalAge: age, workEnd: work };
  // Alter: Profil, sofern dieses 3a-Portfolio kein eigenes (z.B. Partner/in) hat
  if (now != null) { if (cur.age != null) cur.age = now; else { plan.P.age = now; setOwn("age"); } }
  plan.P.cfg3a[id] = cur;
  setA3Max($("#a3gMax").dataset.key, max);
  clearTimeout(plan.saveT);
  try { await api("/api/plan", { method: "POST", body: plan.P }); } catch (e) { toast(e.message); return; }
  $("#dlgA3Goal").close();
  if (state.summary) render3aAccounts(state.summary);
}
if ($("#btnA3Goal")) {
  $("#btnA3Goal").onclick = () => loadPlanProfile().then(openA3Goal);
  $("#a3gSave").onclick = saveA3Goal;
}
