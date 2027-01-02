// Betrag beim Bearbeiten mitrechnen und unpassende Beträge erkennen (app/static/app.js).
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "app", "static", "app.js"), "utf8");
const cut = src.slice(src.indexOf("let txTotalTyped"), src.indexOf("function showTx()"));
const form = {};
const $ = () => ({ elements: form });
const { txRecalc, totalOff, typed } = new Function("$", "txTrade",
  cut + "return { txRecalc, totalOff, typed: (v) => { txTotalTyped = v; } };")($, () => ["buy", "sell"].includes(form.type.value));
const fill = (type, quantity, price, fee, total) => {
  for (const [k, v] of Object.entries({ type, quantity, price, fee, total })) form[k] = { value: v };
  typed(false); txRecalc(); return String(form.total.value);
};
assert.strictEqual(fill("buy", "20", "100", "0", "1000"), "2000");
assert.strictEqual(fill("buy", "10", "100", "5", "1000"), "1005");
assert.strictEqual(fill("sell", "10", "100", "5", "1000"), "995");
assert.strictEqual(fill("buy", "20", "100", "0", ""), "");            // leer: rechnet der Server
assert.strictEqual(fill("buy", "20", "0", "0", "50"), "50");          // ohne Kurs nichts überschreiben
assert.strictEqual(fill("dividend", "2", "3", "0", "9"), "9");
form.total = { value: "123" }; form.type = { value: "buy" }; typed(true); txRecalc();
assert.strictEqual(form.total.value, "123");                          // selbst eingetippt

const t = (quantity, price, total, fee = 0, type = "buy") => totalOff({ type, quantity, price, total, fee });
assert(t(20, 100, 1000));
assert(!t(10, 100, 1000));
assert(!t(10, 100, 1005, 5));
assert(!t(10, 100, 995, 5, "sell"));
assert(!t(1, 40, 40, 1.5));          // Gebühr nicht im Betrag
assert(!t(2, 3.5, 700));             // Option (Faktor 100)
assert(!t(1000, 98, 980));           // Obligation (Kurs in Prozent)
assert(!t(10, 0, 0));
console.log("BETRAG-TEST OK");
