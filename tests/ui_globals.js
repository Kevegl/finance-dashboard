// Alle Skripte des Dashboards teilen sich einen globalen Namensraum: Gleichnamige Funktionen in zwei Dateien
// überschreiben sich ohne Fehlermeldung (so blieb die Karte «Deine Steuern» leer). Dieser Test findet sie.
//   node tests/ui_globals.js
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", "app", "static");
const files = [...fs.readFileSync(path.join(dir, "index.html"), "utf8").matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
if (files.length < 2) throw new Error("Keine Skripte in index.html gefunden");
const seen = new Map(), dup = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(dir, f), "utf8");
  for (const m of src.matchAll(/^(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (seen.has(m[1])) dup.push(`${m[1]}: ${seen.get(m[1])} und ${f}`);
    else seen.set(m[1], f);
  }
}
if (dup.length) { console.error("Doppelte globale Namen:\n  " + dup.join("\n  ")); process.exit(1); }
console.log(`✓ ${seen.size} globale Namen in ${files.length} Skripten, keine doppelt`);
