"use strict";
/* Unit-Tests für das 3a-Ziel in app/static/plan.js (gestaffelter Bezug, Alter, Einzahlungen bis zum Arbeitsende).
   Läuft mit Node ohne Browser: plan.js wird mit kleinen Platzhaltern für die DOM- und App-Funktionen geladen,
   das Datum ist fest (13.12.2026), damit die Jahreswerte (3a-Maximum 2026/2027) stabil sind.
   Aufruf: node tests/plan_3a.js */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");

const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...a) { super(...(a.length ? a : [2026, 11, 13, 12])); }
  static now() { return new RealDate(2026, 11, 13, 12).getTime(); }
}
const ctx = {
  Date: FixedDate, Math, Number, String, Object, Array, Set, Map, JSON, isFinite, Infinity, console,
  L: (de) => de, $: () => null, api: async () => ({}), toast: () => {}, num: (v) => String(v), money: (v) => String(v),
  esc: (s) => String(s), amt: (v) => String(v), pct: (v) => String(v), dateCH: (d) => d, state: { hide: false, pid: 1 },
  HIDDEN: "•••", LANG: "de", LOCALE: "de-CH",
};
vm.createContext(ctx);
// const/let auf oberster Ebene sind keine Eigenschaften des Kontexts -> für den Test herausreichen
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app", "static", "plan.js"), "utf8")
  + "\n;globalThis.T = { plan, PLAN_DEFAULTS, isExample, fieldOk, get CHV() { return CHV; } };", ctx);
const X = ctx.T;

let n = 0;
const near = (a, b, tol, msg) => { n++; assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} statt ${b}`); };
const eq = (a, b, msg) => { n++; assert.deepStrictEqual(a, b, msg); };
const sum = (a) => a.reduce((x, y) => x + y, 0);

function profile(age, extra = {}) {
  X.plan.P = { ...X.PLAN_DEFAULTS, age, ret: 4, pk: true, cfg3a: {}, yearVals: {}, ...extra };
  X.plan.ageSet = age !== "";
  ctx.setYearValues();
}
const run = (accs, cfg = {}) => { X.plan.P.cfg3a = { 1: cfg }; return ctx.a3Plan(1, accs); };
const acc = (name, value, dep_year = 0) => ({ name, value, dep_year, net: value, gain: 0 });

// --- Jahreswerte: 3a-Maximum 2026 / 2027 und eigene Eingabe
profile(40);
eq(X.CHV.year, 2026, "Jahr fest");
eq(ctx.a3Limit(X.plan.P), 7258, "Maximum 2026 mit PK");
eq(ctx.a3LimitYear(X.plan.P, 2027), 7373, "Maximum 2027 mit PK");
eq(ctx.a3LimitYear(X.plan.P, 2035), 7373, "spätere Jahre: letzter bekannter Wert");
eq(ctx.a3LimitYear({ pk: false, earned: 300000 }, 2027), 36864, "Maximum 2027 ohne PK");
profile(40, { yearVals: { 2026: { a3Small: 8000 } } });
eq(ctx.a3Limit(X.plan.P), 8000, "eigenes Maximum überschreibt den amtlichen Wert");

// --- Ohne Alter: keine Prognose, aber Bezugsreihenfolge
profile("");
let p = run([acc("A", 10000), acc("B", 20000)]);
eq(p.T, null, "ohne Alter keine Prognose");
eq(p.slots.map((x) => x.name), ["B", "A", "Neues Konto 3", "Neues Konto 4", "Neues Konto 5"], "grösstes Konto zuerst");
eq(p.slots.map((x) => x.w), [60, 61, 62, 63, 64], "Bezug 60–64, vor dem PK-Kapitalbezug mit 65");

// --- Verschiedene Alter mit realer Rendite 0: Summe beim Bezug = heutiges Guthaben + alle Einzahlungen
for (const age of [35, 50, 59]) {
  profile(age, { ret: 0 });
  const accs = [acc("Gross", 40000, 7258), acc("Klein", 3000)];
  p = run(accs);
  const years = 64 - age;                                  // Einzahlungsjahre: Alter heute bis 63 (letzter Bezug 64)
  const paid = 0 + 7373 * (years - 1);                     // 2026 ausgeschöpft, danach je 7'373 (2027 ff.)
  near(sum(p.fin), 43000 + paid, 1, `Alter ${age}: alle Einzahlungen verplant`);
  eq(p.restYear, 0, `Alter ${age}: Maximum 2026 erreicht`);
  // Ziel: alle Konten, die nicht schon zu gross sind, haben beim Bezug denselben Betrag
  const rest = p.fin.filter((_, i) => !p.over.includes(i) && !p.under.includes(i));
  assert.ok(rest.length > 0, `Alter ${age}: mindestens ein Konto erreicht das Ziel`);
  for (const v of rest) near(v, p.T, Math.max(1, p.T * 0.005), `Alter ${age}: gleich gross beim Bezug`);
  for (const i of p.over) assert.ok(p.fin[i] > p.T, `Alter ${age}: zu grosses Konto liegt über dem Ziel`);
  for (const i of p.under) assert.ok(p.slots[i].w < 64, `Alter ${age}: nur früh bezogene Konten bleiben darunter`);
  console.log(`  Alter ${age}: Bezug mit ${p.slots.map((x) => x.w).join("/")} -> ${p.fin.map((v) => Math.round(v)).join(" / ")}`);
}
// Alter 59 im Detail: «Klein» (Bezug 61) und die neuen Konten (62–64) teilen sich 4 Einzahlungsjahre gleichmässig
profile(59, { ret: 0 });
p = run([acc("Gross", 40000, 7258), acc("Klein", 3000)]);
eq(p.over, [0], "Alter 59: Gross ist zu gross");
eq(p.under, [], "Alter 59: die übrigen Konten erreichen alle dasselbe Ziel");
near(p.T, (3000 + 7373 * 4) / 4, 1, "Alter 59: Ziel = (Guthaben + Einzahlungen 2027–2030) / 4");

// --- Alter 35 mit Rendite: Wachstum je Konto bis zu seinem Bezug, alle gleich gross
profile(35);
p = run([acc("A", 20000), acc("B", 15000)]);
near(p.base[0], 20000 * Math.pow(1.04, 25), 0.01, "Alter 35: Konto A wächst 25 Jahre bis 60");
near(p.base[1], 15000 * Math.pow(1.04, 26), 0.01, "Alter 35: Konto B wächst 26 Jahre bis 61");
eq(p.over, [], "Alter 35: genug Zeit, alle Konten gleich gross");
for (const v of p.fin) near(v, p.T, p.T * 0.005, "Alter 35: Bezugswert = Ziel");
near(sum(p.first), 7258, 0.5, "Alter 35: Empfehlung verteilt das ganze Maximum 2026");
near(p.first[0], 7258, 0.5, "Alter 35: Einzahlung 2026 an das Konto mit dem frühesten Bezug, dem noch etwas fehlt");

// --- Alter 50: grosses Konto ist zu gross, Einzahlungen gehen an das früheste offene Konto
profile(50);
p = run([acc("A", 60000), acc("B", 5000, 2000)]);
eq(p.over, [0], "Alter 50: Konto A ist schon zu gross");
near(p.first[1], 7258 - 2000, 0.5, "Alter 50: Rest 2026 geht an B (Bezug mit 61)");
near(p.fin[1], p.T, p.T * 0.005, "Alter 50: B erreicht das Ziel");

// --- Alter 59: nur noch 5 Einzahlungsjahre; spätere Konten bekommen die letzten Jahre
profile(59, { ret: 0 });
p = run([acc("A", 30000), acc("B", 30000), acc("C", 30000), acc("D", 30000), acc("E", 0)]);
near(sum(p.fin), 120000 + 7258 + 7373 * 4, 1, "Alter 59: fünf Einzahlungsjahre (59–63)");
assert.ok(Math.min(...p.fin) >= 30000 - 1, "Alter 59: das leere Konto wird zuerst auf die Grösse der anderen gebracht"); n++;
console.log(`  Alter 59, vier gleiche Konten + leeres: ${p.fin.map((v) => Math.round(v)).join(" / ")}`);
eq(p.done, false, "Alter 59: Bezug noch nicht begonnen");

// --- Alter 62: Bezug hat begonnen, nur noch offene Konten (Bezug 63, 64) bekommen Geld
profile(62, { ret: 0 });
p = run([acc("A", 50000), acc("B", 40000), acc("C", 30000), acc("D", 20000), acc("E", 10000)]);
eq(p.done, true, "Alter 62: Bezug hat begonnen");
for (const i of [0, 1, 2]) eq(p.first[i], 0, `Alter 62: Konto mit Bezug ${p.slots[i].w} bekommt nichts mehr`);
near(sum(p.fin), 150000 + 7258 + 7373, 1, "Alter 62: zwei Einzahlungsjahre (62, 63)");

// --- Alter 64 und 65: keine Einzahlungen mehr (alle Konten bezogen bzw. Arbeitsende)
profile(64, { ret: 0 });
p = run([acc("A", 10000)]);
near(sum(p.fin), 10000, 0.01, "Alter 64: letzter Bezug, keine Einzahlungen mehr");
profile(65, { ret: 0 });
p = run([acc("A", 10000)]);
near(sum(p.fin), 10000, 0.01, "Alter 65: keine Einzahlungen mehr");

// --- Weniger Konten: Bezüge enden früher, Einzahlungen nur bis zum letzten Bezug
profile(40, { ret: 0 });
p = run([acc("A", 1000)], { goalN: 3 });
eq(p.slots.map((x) => x.w), [60, 61, 62], "3 Konten: Bezug 60, 61, 62");
near(sum(p.fin), 1000 + 7258 + 7373 * 21, 1, "3 Konten: Einzahlungen 40–61");

// --- Eigene Einstellungen: 3 Konten, erster Bezug 61, Arbeiten bis 63
profile(45, { ret: 0 });
p = run([acc("A", 1000)], { goalN: 3, goalAge: 61, workEnd: 63 });
eq(p.slots.map((x) => x.w), [61, 62, 63], "3 Konten: Bezug 61, 62, 63");
near(sum(p.fin), 1000 + 7258 + 7373 * 17, 1, "Arbeiten bis 63: 18 Einzahlungsjahre (45–62)");

// --- Einzahlungen dieses Jahres auf ein inzwischen saldiertes Konto zählen zum Jahresmaximum (pro Person)
profile(40, { ret: 0 });
X.plan.P.cfg3a = {};
p = ctx.a3Plan(1, [acc("A", 1000, 2000)], 2000 + 5000);
eq(p.restYear, 7258 - 7000, "saldiertes Konto: Einzahlungen 2026 zählen mit");
near(sum(p.first), 258, 0.01, "saldiertes Konto: Empfehlung nur bis zum Maximum");
p = ctx.a3Plan(1, [acc("A", 1000, 2000)]);
eq(p.restYear, 7258 - 2000, "ohne Angabe: Summe der offenen Konten");

// --- FIRE: 3a bis 60 gesperrt, vorher muss das freie Vermögen allein reichen
const fire = { ret: 0, save: 0, a3full: false, ahv: 0, pkRente: 0, spend: 20000 };
profile(55, { ...fire, wealthFree: 60000, wealth3a: 2000000 });
let f = ctx.simulate(55);
eq([f.ok, f.broke, f.locked], [false, 57, true], "freies Geld geht vor 60 aus, 3a hilft noch nicht");
near(f.left, 2000000, 0.01, "gesperrte 3a bleibt erhalten");
profile(60, { ...fire, wealthFree: 60000, wealth3a: 2000000 });
eq(ctx.simulate(60).ok, true, "ab 60 zählt die 3a mit");
profile(55, { ...fire, wealthFree: 2000000, wealth3a: 60000 });
eq(ctx.simulate(55).ok, true, "genug freies Vermögen: 3a-Sperre egal");
profile(60, { ...fire, wealthFree: 30000, wealth3a: 0 });
eq([ctx.simulate(60).ok, ctx.simulate(60).locked], [false, false], "ohne 3a: normal aufgebraucht");

// --- Fristen: 3a-Frist bleibt bis zur Gutschrift am 31. Dezember stehen
const dl = (m, d) => ctx.nextDeadlines(new RealDate(2026, m - 1, d, 12)).find((x) => x.m === 12);
eq([dl(12, 20).days, dl(12, 20).dt.getDate()], [0, 20], "empfohlener Tag");
eq([dl(12, 21).days, dl(12, 21).dt.getDate(), dl(12, 21).dt.getFullYear()], [10, 31, 2026], "danach bis Jahresende");
eq(dl(12, 31).days, 0, "31. Dezember: heute");
eq(ctx.nextDeadlines(new RealDate(2026, 11, 26, 12))[0].m, 12, "steht zuoberst");
eq(dl(1, 1).dt.getDate(), 20, "im neuen Jahr wieder der 20. Dezember");

// --- Eingaben: Beträge lesen, Grenzen, Beispielwerte
for (const [t, v] of [["85'000", 85000], ["85’000", 85000], ["85 000", 85000], ["85.000", 85000], ["1,234,567", 1234567], ["1234,50", 1234.5], ["12.5", 12.5], ["", ""], ["-5", -5]])
  eq(ctx.parseAmt(t), v, `Betrag «${t}»`);
eq(["abc", "1-2", "12.3.4"].map((t) => Number.isNaN(ctx.parseAmt(t))), [true, true, true], "unlesbare Beträge");
eq([200, "", 15, 16, 94, NaN].map((v) => X.fieldOk("age", v)), [false, false, false, true, true, false], "Alter: Grenzen und Pflicht");
eq([X.fieldOk("swr", 0), X.fieldOk("ret", 400), X.fieldOk("income", -1), X.fieldOk("income", "")], [false, false, false, true], "übrige Grenzen");
profile(35);
eq([X.isExample("age"), X.isExample("income"), X.isExample("swr")], [true, true, false], "Vorgaben sind Beispielwerte");
ctx.setOwn("age"); X.plan.P.income = 90000;
eq([X.isExample("age"), X.isExample("income"), X.isExample("spend")], [false, false, true], "bestätigt oder geändert: eigene Werte");

console.log(`3a-Ziel, FIRE und Eingaben (plan.js): ${n} Prüfungen OK`);
