// Finanz-Dashboard – iPhone-Widget für die App «Scriptable» (https://scriptable.app)
// Zeigt Gesamtwert, investiertes Geld, Gewinn, letzte Tagesänderung, Verlauf (12 Monate) und die Portfolios.
//
// Einrichten:
//  1. Dieses Skript in Scriptable als neues Skript einfügen und einmal in der App starten.
//  2. Adresse des Dashboards, Benutzername, Passwort (und ggf. den Code der Authenticator-App) eingeben.
//     Das Dashboard gibt dafür einen eigenen Widget-Zugang aus: Er darf nur die Kennzahlen lesen, liegt im
//     iOS-Schlüsselbund und gilt so lange, wie im Dashboard eingestellt (Standard 30 Tage, auch unbegrenzt möglich).
//     Ist er abgelaufen, das Skript erneut starten und neu anmelden.
//  3. Auf dem Home-Screen ein Scriptable-Widget (klein, mittel oder gross) hinzufügen und dieses Skript wählen.
// Das iPhone muss das Dashboard erreichen (zu Hause im WLAN oder unterwegs per VPN).
// Widget-Zugänge lassen sich im Dashboard unter Einstellungen → iPhone-Widget widerrufen.

const DEFAULT_SERVER = "";                  // wird beim Kopieren aus dem Dashboard ausgefüllt
const KEY = "finance-dashboard-widget";     // Eintrag im iOS-Schlüsselbund
const CACHE = "finance-dashboard-widget.json";
const REFRESH_MIN = 30;

const EN = (Device.language() || "").startsWith("en");
const L = (de, en) => (EN ? en : de);
const LOCALE = EN ? "en-GB" : "de-CH";

const C = {
  bg: Color.dynamic(new Color("#F5F7FB"), new Color("#141A26")),
  ink: Color.dynamic(new Color("#121A2B"), new Color("#EEF2FA")),
  gray: Color.dynamic(new Color("#4A5468"), new Color("#A9B3C6")),
  up: Color.dynamic(new Color("#1E7B34"), new Color("#5BD98A")),
  down: Color.dynamic(new Color("#B42318"), new Color("#FF8A80")),
  line: new Color("#3B6FE0"),
  invest: new Color("#8A93A6"),
};

// ---------- Speicher ----------
function loadCfg() {
  try { return Keychain.contains(KEY) ? JSON.parse(Keychain.get(KEY)) : null; } catch (e) { return null; }
}
function saveCfg(cfg) { Keychain.set(KEY, JSON.stringify(cfg)); }
function clearToken(cfg) { if (cfg) { delete cfg.token; delete cfg.expires; saveCfg(cfg); } }
// Abmelden: Zugang auch im Dashboard widerrufen (sonst bliebe das Token bis zum Ablauf gültig)
async function revoke(cfg) {
  if (!cfg || !cfg.token || !cfg.server) return;
  try { await call(cfg, "/api/widget/logout", {}); } catch (e) { /* offline: bleibt bis zum Ablauf bzw. Widerruf im Dashboard */ }
}
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.documentsDirectory(), CACHE);
function readCache() { try { return fm.fileExists(cachePath) ? JSON.parse(fm.readString(cachePath)) : null; } catch (e) { return null; } }
function writeCache(d) { try { fm.writeString(cachePath, JSON.stringify(d)); } catch (e) { /* egal */ } }

// ---------- Netzwerk ----------
async function call(cfg, path, body) {
  const req = new Request(cfg.server.replace(/\/+$/, "") + path);
  req.timeoutInterval = 15;
  if (cfg.insecure) req.allowInsecureRequest = true;
  // Scriptable übernimmt Header nur bei einer Zuweisung des ganzen Objekts (req.headers[...] = … geht verloren)
  const headers = { Accept: "application/json" };
  if (body) {
    req.method = "POST";
    headers["Content-Type"] = "application/json";
    req.body = JSON.stringify(body);
  }
  if (cfg.token && !path.endsWith("/login")) headers.Authorization = "Bearer " + cfg.token;
  req.headers = headers;
  let data = null;
  try { data = await req.loadJSON(); } catch (e) {
    if (!req.response || !req.response.statusCode) throw e;          // keine Verbindung / Zertifikat
  }
  return { status: req.response.statusCode, data: data || {} };
}

// ---------- Anmeldung (nur in der App) ----------
async function ask(title, message, fields, ok) {
  const a = new Alert();
  a.title = title;
  a.message = message || "";
  for (const f of fields) f.secure ? a.addSecureTextField(f.placeholder, f.value || "") : a.addTextField(f.placeholder, f.value || "");
  a.addAction(ok);
  a.addCancelAction(L("Abbrechen", "Cancel"));
  const i = await a.presentAlert();
  if (i === -1) return null;
  return fields.map((_, n) => a.textFieldValue(n).trim());
}
async function info(title, message) {
  const a = new Alert(); a.title = title; a.message = message; a.addAction("OK"); await a.presentAlert();
}
async function login(old) {
  const r = await ask(L("Finanz-Dashboard verbinden", "Connect finance dashboard"),
    L("Adresse des Dashboards (wie im Browser), Benutzername und Passwort. Das Passwort wird nicht gespeichert.",
      "Dashboard address (as in the browser), username and password. The password is not stored."),
    [{ placeholder: "https://…", value: (old && old.server) || DEFAULT_SERVER },
     { placeholder: L("Benutzername", "Username"), value: (old && old.user) || "" },
     { placeholder: L("Passwort", "Password"), secure: true }], L("Anmelden", "Sign in"));
  if (!r) return null;
  let [server, user, password] = r;
  if (!/^https?:\/\//i.test(server)) server = "https://" + server;
  server = server.replace(/\/+$/, "");
  const cfg = { server, user, insecure: !!(old && old.insecure && old.server === server) };
  const name = "Scriptable · " + Device.name();
  let res;
  try {
    res = await call(cfg, "/api/widget/login", { username: user, password, name });
  } catch (e) {
    if (cfg.insecure || !/^https:/i.test(cfg.server)) { await info(L("Keine Verbindung", "No connection"), String(e)); return null; }
    const a = new Alert();
    a.title = L("Keine sichere Verbindung", "No secure connection");
    a.message = L("Das Dashboard ist nicht erreichbar oder sein Zertifikat ist selbst signiert. Besser: das Zertifikat auf dem iPhone installieren und ihm vertrauen. Trotzdem ohne Zertifikatsprüfung verbinden?",
      "The dashboard is unreachable or its certificate is self-signed. Better: install and trust the certificate on the iPhone. Connect anyway without checking the certificate?");
    a.addDestructiveAction(L("Ohne Prüfung verbinden", "Connect without check"));
    a.addCancelAction(L("Abbrechen", "Cancel"));
    if (await a.presentAlert() === -1) return null;
    cfg.insecure = true;
    try { res = await call(cfg, "/api/widget/login", { username: user, password, name }); }
    catch (e2) { await info(L("Keine Verbindung", "No connection"), String(e2)); return null; }
  }
  if (res.status === 401 && res.data.error === "totp_required") {
    const c = await ask(L("Zwei-Faktor", "Two-factor"), L("Code aus der Authenticator-App", "Code from your authenticator app"),
      [{ placeholder: "123456" }], "OK");
    if (!c) return null;
    res = await call(cfg, "/api/widget/login", { username: user, password, name, code: c[0] });
  }
  if (res.status !== 200 || !res.data.token) {
    await info(L("Anmeldung fehlgeschlagen", "Sign-in failed"), res.data.error || ("HTTP " + res.status));
    return null;
  }
  Object.assign(cfg, { token: res.data.token, expires: res.data.expires, user: res.data.user || user });
  saveCfg(cfg);
  return cfg;
}

// ---------- Daten ----------
async function fetchSummary(cfg) {
  if (!cfg || !cfg.token) return { state: "login" };
  // Ob der Zugang noch gilt, entscheidet der Server (die Gültigkeit lässt sich im Dashboard ändern)
  try {
    const r = await call(cfg, "/api/widget/summary");
    if (r.status === 401) { clearToken(cfg); return { state: "login" }; }
    if (r.status !== 200 || !r.data.total) throw new Error("HTTP " + r.status);
    if ("valid_until" in r.data && r.data.valid_until !== cfg.expires) { cfg.expires = r.data.valid_until; saveCfg(cfg); }
    r.data.fetched = Date.now();
    writeCache(r.data);
    return { state: "ok", data: r.data, cfg };
  } catch (e) {
    const old = readCache();
    return old ? { state: "offline", data: old, cfg } : { state: "error", error: String(e) };
  }
}

// ---------- Formatierung ----------
const nf0 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const money = (v, base) => (v == null ? "–" : nf0.format(v) + " " + (base || "CHF"));
const signed = (v) => (v == null ? "–" : (v >= 0 ? "+" : "−") + nf0.format(Math.abs(v)));
const pct = (v) => (v == null ? "–" : (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + " %");
const tone = (v) => (v == null ? C.gray : v >= 0 ? C.up : C.down);
const time = (ms) => new Date(ms).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
const stamp = (ms) => {
  const d = new Date(ms), today = new Date();
  return d.toDateString() === today.toDateString() ? time(ms)
    : d.toLocaleDateString(LOCALE, { day: "numeric", month: "short" }) + " " + time(ms);
};

// ---------- Bausteine ----------
function text(stack, s, size, opt = {}) {
  const t = stack.addText(String(s));
  t.font = opt.bold ? Font.boldSystemFont(size) : opt.semibold ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = opt.color || C.ink;
  t.lineLimit = 1;
  if (opt.scale) t.minimumScaleFactor = opt.scale;
  return t;
}
function row(stack, spacing = 6) { const s = stack.addStack(); s.layoutHorizontally(); s.centerAlignContent(); s.spacing = spacing; return s; }
function col(stack, spacing = 2) { const s = stack.addStack(); s.layoutVertically(); s.spacing = spacing; return s; }

function chartImage(hist, w, h) {
  const ctx = new DrawContext();
  ctx.size = new Size(w, h);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const pts = (hist || []).filter((p) => p[1] != null);
  if (pts.length < 2) return ctx.getImage();
  const vals = pts.flatMap((p) => [p[1], p[2] == null ? p[1] : p[2]]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const x = (i) => 2 + (i / (pts.length - 1)) * (w - 4);
  const y = (v) => h - 2 - ((v - lo) / (hi - lo)) * (h - 4);
  const stroke = (k, color, width) => {
    const p = new Path();
    pts.forEach((pt, i) => { const v = pt[k] == null ? pt[1] : pt[k]; i ? p.addLine(new Point(x(i), y(v))) : p.move(new Point(x(i), y(v))); });
    ctx.addPath(p); ctx.setStrokeColor(color); ctx.setLineWidth(width); ctx.strokePath();
  };
  // Fläche unter der Wertkurve
  const area = new Path();
  area.move(new Point(x(0), h));
  pts.forEach((pt, i) => area.addLine(new Point(x(i), y(pt[1]))));
  area.addLine(new Point(x(pts.length - 1), h));
  area.closeSubpath();
  ctx.addPath(area); ctx.setFillColor(new Color("#3B6FE0", 0.16)); ctx.fillPath();
  stroke(2, C.invest, 1.5);
  stroke(1, C.line, 2.5);
  // Punkt auf dem letzten Wert
  const last = pts[pts.length - 1];
  ctx.setFillColor(C.line);
  ctx.fillEllipse(new Rect(x(pts.length - 1) - 3.5, y(last[1]) - 3.5, 7, 7));
  return ctx.getImage();
}

function legend(stack, d) {
  const r = row(stack, 10);
  const key = (color, label) => { const k = row(r, 4); const dot = k.addText("●"); dot.font = Font.systemFont(9); dot.textColor = color; text(k, label, 11, { color: C.gray }); };
  key(C.line, L("Wert", "Value"));
  key(C.invest, L("Investiert", "Invested"));
  r.addSpacer();
  text(r, L("12 Monate", "12 months"), 11, { color: C.gray });
}

function footer(stack, res) {
  const r = row(stack, 4);
  const d = res.data;
  if (res.state === "offline") { const i = r.addImage(SFSymbol.named("wifi.slash").image); i.imageSize = new Size(11, 11); i.tintColor = C.gray; }
  text(r, L("Stand ", "As of ") + stamp(d.fetched || d.generated * 1000), 11, { color: C.gray });
  const left = res.cfg && res.cfg.expires ? Math.floor((res.cfg.expires * 1000 - Date.now()) / 86400000) : 99;
  if (left < 4) { r.addSpacer(); text(r, L(`Anmeldung noch ${Math.max(left, 0)} T.`, `Sign-in ${Math.max(left, 0)} d left`), 11, { color: C.down }); }
}

function hero(stack, d, size) {
  const c = col(stack, 1);
  text(c, L("Vermögen", "Net worth"), 13, { color: C.gray, semibold: true });
  text(c, money(d.total.value, d.base), size, { bold: true, scale: 0.6 });
  text(c, signed(d.total.gain) + "  " + pct(d.total.gain_pct), 13, { color: tone(d.total.gain), semibold: true, scale: 0.7 });
}

function fact(stack, label, value, color) {
  const c = col(stack, 1);
  text(c, label, 11, { color: C.gray });
  text(c, value, 13, { color: color || C.ink, semibold: true, scale: 0.7 });
  return c;
}

function facts(stack, d) {
  const r = row(stack, 8);
  fact(r, L("Investiert", "Invested"), money(d.total.cost, d.base));
  r.addSpacer();
  fact(r, L("Gewinn", "Gain"), signed(d.total.gain), tone(d.total.gain));
  r.addSpacer();
  fact(r, L("Letzter Tag", "Last day"), d.total.day == null ? "–" : signed(d.total.day) + " (" + pct(d.total.day_pct) + ")", tone(d.total.day));
}

function portfolios(stack, d, n) {
  const c = col(stack, 5);
  for (const p of d.portfolios.slice(0, n)) {
    const r = row(c, 8);
    text(r, p.name, 13, { semibold: true, scale: 0.8 });
    r.addSpacer();
    text(r, money(p.value, d.base), 13, { scale: 0.8 });
    const g = text(r, pct(p.gain_pct), 13, { color: tone(p.gain), semibold: true });
    g.rightAlignText();
  }
  if (d.portfolios.length > n) text(c, L(`+ ${d.portfolios.length - n} weitere`, `+ ${d.portfolios.length - n} more`), 11, { color: C.gray });
}

// ---------- Widget ----------
function message(w, title, body) {
  const i = w.addImage(SFSymbol.named("chart.line.uptrend.xyaxis").image);
  i.imageSize = new Size(26, 26); i.tintColor = C.line;
  w.addSpacer(8);
  text(w, title, 15, { semibold: true });
  const t = w.addText(body); t.font = Font.systemFont(12); t.textColor = C.gray;
  w.addSpacer();
}

function build(res, family) {
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.setPadding(14, 16, 14, 16);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MIN * 60000);
  if (res.cfg && res.cfg.server) w.url = res.cfg.server;
  if (res.state === "login") {
    message(w, L("Anmelden", "Sign in"), L("Skript in Scriptable öffnen und beim Dashboard anmelden.", "Open the script in Scriptable and sign in to the dashboard."));
    return w;
  }
  if (res.state === "error") {
    message(w, L("Keine Verbindung", "No connection"), L("Dashboard nicht erreichbar (WLAN oder VPN?).", "Dashboard unreachable (Wi-Fi or VPN?)."));
    return w;
  }
  const d = res.data;
  if (family === "small") {
    hero(w, d, 24);
    w.addSpacer();
    fact(w, L("Investiert", "Invested"), money(d.total.cost, d.base));
    w.addSpacer(4);
    footer(w, res);
  } else if (family === "medium") {
    const r = row(w, 12);
    const left = col(r, 0);
    hero(left, d, 26);
    left.addSpacer();
    fact(left, L("Investiert", "Invested"), money(d.total.cost, d.base));
    const right = col(r, 4);
    right.addSpacer();
    right.addImage(chartImage(d.history, 140, 70));
    right.addSpacer();
    w.addSpacer(6);
    footer(w, res);
  } else {
    const big = family === "extraLarge";
    hero(w, d, 30);
    w.addSpacer(8);
    facts(w, d);
    w.addSpacer(8);
    w.addImage(chartImage(d.history, big ? 680 : 300, big ? 120 : 70)).centerAlignImage();
    w.addSpacer(4);
    legend(w, d);
    w.addSpacer(8);
    portfolios(w, d, big ? 8 : 4);
    w.addSpacer();
    footer(w, res);
  }
  return w;
}

async function main() {
  let cfg = loadCfg();
  if (config.runsInWidget) {
    const res = await fetchSummary(cfg);
    Script.setWidget(build(res, config.widgetFamily || "medium"));
    return Script.complete();
  }
  // In der App: anmelden bzw. Menü
  if (!cfg || !cfg.token) cfg = await login(cfg);
  if (!cfg) return Script.complete();
  const a = new Alert();
  a.title = L("Finanz-Widget", "Finance widget");
  const days = cfg.expires ? Math.max(0, Math.floor((cfg.expires * 1000 - Date.now()) / 86400000)) : null;
  a.message = days == null ? L(`Angemeldet als ${cfg.user} – unbegrenzt gültig.`, `Signed in as ${cfg.user} – valid indefinitely.`)
    : L(`Angemeldet als ${cfg.user} – noch ${days} Tage gültig.`, `Signed in as ${cfg.user} – valid for ${days} more days.`);
  a.addAction(L("Vorschau gross", "Preview large"));
  a.addAction(L("Vorschau mittel", "Preview medium"));
  a.addAction(L("Vorschau klein", "Preview small"));
  a.addAction(L("Neu anmelden", "Sign in again"));
  a.addDestructiveAction(L("Abmelden", "Sign out"));
  a.addCancelAction(L("Fertig", "Done"));
  const i = await a.presentAlert();
  if (i >= 0 && i <= 2) {
    const fam = ["large", "medium", "small"][i];
    const w = build(await fetchSummary(loadCfg()), fam);
    await (fam === "large" ? w.presentLarge() : fam === "medium" ? w.presentMedium() : w.presentSmall());
  } else if (i === 3) {
    await revoke(cfg); clearToken(cfg); await login(cfg);
  } else if (i === 4) {
    await revoke(cfg);
    Keychain.remove(KEY);
    try { fm.remove(cachePath); } catch (e) { /* egal */ }
  }
  Script.complete();
}

main();
