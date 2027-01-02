# Änderungen

Neue Versionen oben. Den Abschnitt einer Version beim Veröffentlichen auf GitHub als Release-Notizen einfügen
(siehe README → «Neue Version veröffentlichen»).

## 1.14.0

### Neu
- **Sparrate pro Topf:** Mit Sparziel und neuem Feld *Ziel erreichen bis* zeigt der Topf, wie viel pro Monat nötig ist.
  Beim Bearbeiten eines Topfs lässt sich die Anzeige ausschalten. Über den Töpfen steht die Summe aller angezeigten Raten.
- **Jahresabschluss für die Steuererklärung** (Knopf *Steuern*): Bestände, Steuerwerte, Erträge und Quellensteuer per
  31.12. als Ausfüllhilfe fürs Wertschriftenverzeichnis, mit CSV-Export und Druck. Pro Portfolio bzw. 3a-Konto
  festlegen, wem es gehört (ich, Partner:in, gemeinsam 50/50); Positionen und Spartöpfe lassen sich abwählen.
- **Kursliste der ESTV:** Die vollständige Liste (ZIP von ictax.admin.ch) hochladen, dann kommen Steuerwerte und
  Erträge, auch von thesaurierenden Fonds, aus der amtlichen Liste.
- **Zeitreise in der Wertentwicklung:** Beim Überfahren gleitet der Punkt der Kurve entlang, alles danach verblasst, und
  der Gewinn bis zu diesem Tag erscheint als grüne oder rote Fläche. Wert, Gewinn und investiertes Geld rollen oben in der
  Karte mit, statt in einem Fenster neben der Maus zu springen.
- **Zeitraum messen:** Mit gedrückter Maustaste ziehen (am Handy zwei Finger) zeigt Gewinn und Rendite zwischen zwei
  Tagen, ohne Ein- und Auszahlungen. Mit der Tastatur: Pfeiltasten für den Tag, mit Umschalttaste für den Zeitraum.
- **Rückgängig:** Nach dem Löschen von Transaktionen und nach einem Import steht zehn Sekunden lang ein Knopf
  *Rückgängig* in der Meldung.

### Verbessert
- **Import:** Der Dialog nennt das Zielportfolio und lässt es umstellen, auch aus *Gesamt* heraus. Passt die Datei nicht
  dazu (z.B. ein Kontoauszug im Depot), schlägt er das passende vor. Bei unbekannten Formaten erscheint die Vorschau
  sofort und passt sich der Spaltenzuordnung an; die Zuordnung wird für den nächsten Export derselben Art gemerkt.
- **Transaktion erfassen:** Unvollständige Angaben (fehlende Menge, Datum in der Zukunft) werden direkt am Feld
  gemeldet, ein Verkauf über dem Bestand fragt nach. Angefangene Eingaben gehen mit Esc nicht mehr verloren.
- **Gesamt:** Sobald weitere Posten erfasst sind (z.B. Pensionskasse, Hypothek), ist das *Nettovermögen* die Hauptzahl
  oben, darunter steht die Zusammensetzung.
- **Sparkonten und Säule 3a:** Töpfe bzw. 3a-Konten stehen direkt unter den Kennzahlen. Sparkonten zeigen Guthaben und
  Zinsen statt Rendite, Index und leerer Börsen-Spalten.
- **Klarere Zahlen:** *Erträge netto* enthält nur noch Dividenden und Zinsen nach Steuern und Kontogebühren, realisierte
  Kursgewinne stehen separat. Spalten sind unter *Was bedeuten die Spalten?* erklärt, auch am Handy.
- **Leeres Portfolio:** Zuerst Depot, Säule 3a oder Sparkonto wählen. Der Titel oben führt zum Dashboard, umbenannt wird
  er unter *Einstellungen → Allgemein*.
- **Handy:** Leiste unten mit *Übersicht*, *Vorsorge*, *Steuern* und *Importieren*, einzeilige Kopfzeile mit kurzem
  Kursstand, grössere Tippflächen, Säule-3a-Konten als Karten statt als breite Tabelle.
- **Bedienung:** Portfolios löscht man nur noch unter *Einstellungen → Allgemein → Portfolios*, das leicht zu treffende ✕
  in den Reitern ist weg. Reiter lassen sich mit den Pfeiltasten bedienen, Feldrahmen, Schalter und Fokus sind
  deutlicher zu sehen.
- **Laden und Fehler:** Beim Wechsel des Portfolios bleiben keine Zahlen des vorherigen stehen. Klappt das Laden nicht,
  steht der Grund im Dashboard, mit *Erneut versuchen*.

### Behoben
- **Kleinigkeiten:** Der Jahresabschluss weist auf fehlende Devisenkurse hin, hochgeladene Kurslisten werden beim
  Löschen eines Benutzers und bei *Neu beginnen* mitgelöscht, drei Fehlermeldungen gibt es nun auch auf Englisch.
- **Eigener CSV-Export:** Beim Wiedereinlesen werden Sparkonten, Fonds ohne ISIN sowie von Hand erfasste und
  bearbeitete Buchungen als vorhanden erkannt statt doppelt angelegt.
- **Fonds ohne ISIN:** Bearbeiten und Erfassen behalten die Schreibweise, statt eine zweite Position in
  Grossbuchstaben anzulegen.
- **IBKR-Import:** Reverse Split und neue ISIN verändern den Einstandswert nicht mehr. Wer so einen Auszug früher
  importiert hat, lädt ihn nochmals hoch: die falschen Buchungen werden ersetzt.
- **Transaktion bearbeiten:** Wer Menge, Kurs oder Gebühr ändert, speichert nicht mehr den alten Betrag. Käufe und
  Verkäufe, deren Betrag nicht zu Menge × Kurs passt, sind unter *Transaktionen* mit ⚠ markiert.
- **Vorsorge → Übersicht:** Die Steuerkarte blieb leer, seit es den Jahresabschluss gibt.
- **IBKR, Quellensteuer:** Eine Rückbuchung (z.B. −15, +15, −10) wurde als weitere Belastung gezählt, die Erträge
  waren dadurch zu tief. Wer den betroffenen Kontoauszug erneut importiert, bekommt falsch gespeicherte Buchungen
  berichtigt. In unklaren Fällen ändert der Import nichts Bestehendes, sondern weist in der Vorschau darauf hin.
- **Manueller Kurs:** Unter dem *Gesamtwert* stand jeden Tag der ganze Gewinn seit Kauf als Veränderung von «heute».
- **Tippfehler beim Jahr** (z.B. 0025 statt 2025) wird abgelehnt; solche Buchungen bremsten das Dashboard und konnten
  die Kursaktualisierung blockieren. Bereits gespeicherte werden übersprungen und als Hinweis gemeldet.
- **Import:** Beträge wie «100.-», «1'234.--» und «50.00-» werden gelesen. Ist ein Betrag im Kontoauszug unlesbar, steht
  die Zeile bei den übersprungenen, statt ohne Hinweis zu fehlen.
- **CSV-Export:** Die neue Spalte *Konto* enthält das 3a-Konto, und der Wiederimport ordnet die Buchungen danach zu.
  Stornierte Dividenden behalten beim Wiederimport ihr Vorzeichen.

*English:* New: savings pots with a goal and a target date show the monthly amount needed (can be switched off per pot), plus the total of all shown rates. New: year-end tax statement (holdings, tax values, income as of 31 December) with ownership per portfolio or pillar 3a account (me, partner, joint 50/50), deselectable holdings and pots, and import of the Swiss Federal Tax Administration's price list. New: hovering the performance chart glides along the curve with rolling figures; drag (or use two fingers) to
measure gain and return between two days. New: undo after deleting transactions and after an import. Improved: the import
names its target portfolio and lets you change it, previews unknown formats immediately and remembers the column mapping;
incomplete transactions are flagged at the field and selling more than you hold asks first; switching portfolios never
leaves the previous figures on screen, and loading errors come with a retry button; net worth is the main figure in
“Total” once other items exist; pots and pillar 3a accounts come right after the key figures, savings accounts show
interest instead of returns; “Net income” no longer contains realised price gains; empty portfolios start with choosing
their type; phones get a bottom navigation bar, larger touch targets and pillar 3a accounts as cards; portfolios are
deleted in the settings only, and tabs, field borders and focus are easier to use and see. Fixed: the tax card in the pension
overview was empty; reversed IBKR withholding tax was counted as another charge (re-import the statement to repair stored
bookings); a manual price no longer shows the whole gain as today's change; year typos such as 0025 are rejected;
amounts like “100.-” and “50.00-” are read and unreadable ones reported; the CSV export includes the pillar 3a account
and cancelled dividends keep their sign when re-imported.

## 1.13.0

### Neu
- **Update-Kanal im Dashboard umstellen (Proxmox):** *Einstellungen → Updates* zeigt den Kanal und wechselt per Knopf
  zwischen *Releases* (nur veröffentlichte, signierte Versionen) und *main* (jede Änderung sofort, ohne automatische
  Signaturprüfung). Nur für Administratoren, mit Rückfrage.

## 1.12.0

### Neu
- **Signaturprüfung für Updates automatisch (Proxmox, Kanal `release`):** Der Release-Workflow signiert jede Version,
  `install.sh` übernimmt den öffentlichen Schlüssel aus `release_signers`, und der Update-Dienst installiert danach nur
  noch gültig signierte Versionen. Im Container ist nichts einzurichten; geprüft wird ab dem Update nach
  1.12.0 (README → «Signierte Updates»). Eine eigene Liste `allowed_signers` hat weiterhin Vorrang.

### Verbessert
- Die Signaturprüfung kontrolliert auch, ob die Signatur zu genau dieser Version und diesem Commit gehört.
- **Rendite verständlicher:** Die Karte *Rendite & Erträge* stellt *Deine Rendite pro Jahr* in den Vordergrund. Die
  zeitgewichtete Rendite heisst jetzt *Rendite der Anlagen*, und *Warum unterscheiden sich die Prozentzahlen?* erklärt
  alle Werte mit den Zahlen des Portfolios.
- **Spartipps & Vorsorge** öffnet sich über den beschrifteten Knopf *Vorsorge* statt über die Glühbirne.
- **Transaktionen** zeigen bei Fonds den Namen statt nur der ISIN; die Suche findet beides.
- **Handy-Ansicht:** Positionen und Transaktionen erscheinen als Liste mit Name, Wert und Gewinn statt als breite
  Tabelle; die übrigen Zahlen einer Position stehen beim Antippen. Die Kennzahlen oben sind kompakter, der Verlauf
  rückt nach oben.
- **Spartipps & Vorsorge aufgeräumt:** Vier Reiter (*Übersicht*, *FIRE & Pension*, *Tipps*, *Profil*) statt einer langen
  Seite. Grafiken statt Tabellen: Ring für die Säule 3a, Zeitstrahl für die Fristen, Balken für Steuern und Ersparnis,
  Diagramm für den Gemeindevergleich. Details, seltene Angaben und Steuerfuss-Daten sind eingeklappt, von den Tipps
  erscheinen zuerst die sechs mit der grössten Wirkung.
- **FIRE & Pension auf einen Blick:** Oben steht die Antwort, ob das Geld beim gewählten Ausstiegsalter reicht. Das Alter
  lässt sich mit einem Regler verschieben, der Vermögensverlauf passt sich sofort an. Direkt darunter steht, was nicht
  eingerechnet ist.
- **Beispielwerte sind gekennzeichnet:** Solange im Profil Vorgaben stehen (z.B. Einkommen, Alter, Ausgaben), sagt
  *Spartipps & Vorsorge* das und schreibt «Beispiel» statt «Bei dir». *Stimmen so* übernimmt sie als eigene Werte.
- **Profil:** Beträge mit Tausendertrennung (85'000), Hinweis direkt am Feld bei unmöglichen Werten, Anzeige
  *Gespeichert* bzw. eine bleibende Meldung mit *Erneut speichern*. Fachbegriffe sind kurz erklärt.
- **Einstellungen speichern automatisch:** *Allgemein*, Widget-Gültigkeit und automatische Sicherungen brauchen keinen
  Knopf *Speichern* mehr; der Stand steht oben in der Karte. Beim Verlassen der Seite geht nichts mehr verloren.
  Benutzername und Passwort werden weiterhin von Hand gespeichert.
- **Rückfrage vor dem Verlust:** Weniger Sicherungen behalten, Widget-Zugänge widerrufen oder verkürzen und alle anderen
  Geräte abmelden fragt jetzt nach und nennt die Folgen.
- **Einstellungen aufgeräumt:** Passwort für Zwei-Faktor und Wiederherstellungscode erst nach dem Klick, Widget-Anleitung
  in drei Schritten, zuerst die drei neusten Sicherungen, am Handy ohne seitliches Wischen. Das Zahnrad öffnet den
  zuletzt benutzten Reiter, auf ein Update weist ein Knopf im Kopf hin.
- **Vergleichsindex:** Direkt am Feld steht, ob es für den Ticker Kurse gibt.
- **Tipps:** Abgehakte Tipps bleiben bis zum nächsten Wechsel an ihrem Platz und lassen sich so gleich zurücknehmen.

### Behoben
- **FIRE-Rechnung:** Vor 60 zählte das gesperrte Säule-3a-Guthaben mit. Das früheste Ausstiegsalter konnte dadurch zu
  tief ausfallen. Jetzt muss bis 60 das freie Vermögen allein reichen.
- **3a-Frist:** Vom 21. bis 31. Dezember zeigte die Fristenliste schon das nächste Jahr. Jetzt steht die Frist bis zum
  31. Dezember zuoberst.
- Beim Abhaken eines Tipps und beim Wechsel der Gemeinde geht der Tastaturfokus nicht mehr verloren.
- **Steuerfüsse:** Der automatische Abruf schlug mit «Unerwartetes Format der Steuerfuss-Daten» fehl, weil das
  Statistische Amt eine Spalte umbenannt hat.
- Gemeinden, die für ein neues Steuerjahr noch keinen Steuerfuss beschlossen haben, bleiben mit dem letzten
  bekannten Stand wählbar. Vorgewählt ist das laufende Jahr.
- **Lesbarkeit:** Graue, rote und orange Texte haben mehr Kontrast und erreichen im hellen Design den empfohlenen
  Wert von 4,5 : 1 (WCAG AA). Im dunklen Design sind graue Texte etwas heller. Kürzel der Positionen, Etiketten
  (*3a*, *Spar*), Links und rote Knöpfe sind in beiden Designs besser lesbar.
- Minuszeichen sehen überall gleich aus, kleine Knöpfe (Portfolio schliessen, Schalter) sind leichter zu treffen.
- **Rendite im Zeitraum:** Bei *Max* fehlte der erste Tag (z.B. Gebühren des ersten Kaufs), darum wich die Zahl von der
  Rendite seit Beginn in der Karte *Rendite & Erträge* ab. Beide stimmen jetzt überein.
- **Tastatur und Screenreader:** Positionen und alle Datei-Uploads sind per Tastatur bedienbar, Meldungen am unteren
  Rand werden vorgelesen.
- **Handy:** Transaktionen lassen sich jetzt auch am Handy von Hand erfassen; *Bearbeiten* und *Löschen* sind sichtbar.

## 1.11.0

### Neu
- **Rendite p.a.:** Neue Karte *Rendite & Erträge* in jedem Portfolio und im Reiter *Gesamt* mit der zeitgewichteten
  Rendite (ohne Einfluss von Ein- und Auszahlungen, vergleichbar mit Fonds) und deiner persönlichen, geldgewichteten
  Rendite (XIRR), dazu Gewinn und Rendite pro Kalenderjahr. Über dem Verlauf steht die Rendite des gewählten
  Zeitraums (1M … Max).
- **Vergleichsindex:** Unter *Einstellungen → Allgemein* lässt sich ein Yahoo-Ticker (z.B. `VT`, `URTH`, `CHSPI.SW`)
  wählen. Der Verlauf zeigt dann, was dieselben Ein- und Auszahlungen in diesem Index ergeben hätten (in
  Basiswährung), die Rendite-Karte die Index-Rendite pro Jahr und insgesamt sowie den Vergleich «heute X statt Y»
  mit der geldgewichteten Rendite (XIRR) von Index und Portfolio; Sparkonten im Vergleich werden erwähnt.
- **Erträge im Zeitverlauf:** Dividenden und Zinsen pro Monat (letzte 24 Monate) oder pro Jahr als Säulen, nach
  Quellen- bzw. Verrechnungssteuer, mit Summe der letzten 12 Monate.
- **Nettovermögen:** Im Reiter *Gesamt* lassen sich Vermögen ausserhalb der Portfolios (Pensionskasse, Immobilie,
  Konto, Fahrzeug) und Schulden (Hypothek, Kredit) mit Stand und Datum erfassen; neue Stände ergänzen den Verlauf.
  Mit nur einem Portfolio erscheint der Reiter *Gesamt*, sobald ein Posten erfasst ist (*Einstellungen → Allgemein*).
- **Automatische Sicherungen:** Das Dashboard sichert täglich (einstellbar: wöchentlich oder aus) in den Datenordner
  und behält die neuesten 14 (einstellbar 1–365). Unter *Einstellungen → Daten* lassen sie sich herunterladen,
  direkt wiederherstellen oder löschen; *Jetzt sichern* legt sofort eine an. Vor jeder Wiederherstellung wird der
  bisherige Stand gesichert. Sicherungen weiterer Benutzer liegen getrennt und werden mit dem Benutzer bzw. beim
  lokalen «Neu beginnen» gelöscht.
- **Kursaktualisierung wählbar und sparsamer:** Unter *Einstellungen → Allgemein* lässt sich das Intervall wählen
  (alle 15 oder 30 Minuten, jede Stunde, alle 4 Stunden; Standard weiterhin 4 Stunden bzw. `FD_PRICE_TTL`). Bisher
  vergingen effektiv 4 bis 6 Stunden, weil der Hintergrunddienst nur alle 2 Stunden prüfte; jetzt prüft er alle
  2 Minuten. Aktien, ETFs und Indizes werden nur während der Börsenzeiten und einmal nach Börsenschluss abgefragt,
  Fonds mit Tageskurs höchstens zweimal täglich, Krypto und Devisen immer im Intervall. Zwischen den Abfragen liegt
  eine kurze Pause; antwortet Yahoo mit «429 Too Many Requests», pausiert die automatische Aktualisierung 10 Minuten
  (bei Wiederholung doppelt so lang, höchstens 3 Stunden). Ein offenes Dashboard lädt die Anzeige alle 5 Minuten nach,
  solange nichts bearbeitet wird.
- **Gültigkeit des Widget-Zugangs selbst wählen:** Unter *Einstellungen → iPhone-Widget* lässt sich einstellen, wie
  lange ein Widget-Zugang gilt – eine beliebige Anzahl Tage (1–3650, Standard weiterhin 30) oder unbegrenzt. Die
  Einstellung gilt pro Benutzer und auch für bereits angemeldete Widgets (gerechnet ab ihrer Anmeldung). Ein
  unbegrenzter Zugang bleibt gültig, bis er widerrufen, das Passwort geändert oder «Alle anderen Geräte abmelden»
  gewählt wird. Neu `POST /api/widget/days`.
- **Widget-Skript:** übernimmt die aktuelle Gültigkeit bei jedem Abruf vom Dashboard und zeigt «unbegrenzt gültig».
  Wer das Skript aus 1.10.0 nutzt, kopiert es am besten neu – das alte Skript meldet sich sonst nach den
  ursprünglichen 30 Tagen von sich aus ab.
- **Finpension Invest (freies Vermögen):** Der Transaktionsreport (`transaktions_report.csv`) wird automatisch
  erkannt. Käufe und Verkäufe in Fondswährung mit Stempel- und Börsengebühren, Dividenden und Depot- bzw.
  Vermögensverwaltungsgebühren werden übernommen. Fonds aus dem Finpension-Angebot erhalten ihre ISIN, damit der
  Kurs automatisch gefunden wird; unbekannte Fonds behalten ihren Namen, der Kurs wird dann per Namenssuche nur
  übernommen, wenn er zum eigenen Kaufkurs passt. Devisentausch und Einzahlungen werden übersprungen (im Kaufkurs
  enthalten bzw. ein normales Depot rechnet mit Käufen). Beispiel in `beispiel-csv/finpension_invest.csv`.
- **Spalten-Zuordnung:** erkennt weitere übliche Spaltennamen anderer Broker (z.B. *Transaktionen*, *Produkt*,
  *Gesamt*, *Kosten* bzw. *Transaktionskosten*) und schlägt sie vor.

### Sicherheit und Korrekturen (Security-Review)
- **Registrierung ist standardmässig aus.** Wer weitere Konten anlegen will, schaltet sie unter *Einstellungen →
  Benutzer* ein. Das gilt auch für bestehende Installationen, in denen der Schalter nie betätigt wurde; bestehende
  Konten bleiben.
- Anfragen an Adressen ausserhalb von `/api/` werden nicht mehr eingelesen: Ohne Anmeldung liess sich sonst der
  Arbeitsspeicher füllen.
- `install.sh` liest den Einrichtungscode mit den Rechten des Dienstes statt als root.
- Schreiben in ein inzwischen gelöschtes Portfolio meldet einen Fehler, statt still das erste zu verwenden.
- CSV-Export: Texte, die mit `=`, `+`, `-` oder `@` beginnen, führt Excel nicht mehr als Formel aus.
- Beim schnellen Portfolio-Wechsel erscheinen keine Daten des vorherigen Portfolios mehr.
- Datumsvorgabe beim Erfassen in Ortszeit (kurz nach Mitternacht stand bisher gestern).
- *Einstellungen → Updates* weist darauf hin, wenn ohne Signaturprüfung installiert wird.

### Behoben (Code- und Logik-Review)
- **CSV-Export wieder importierbar:** Zinsen, Gebühren, Einzahlungen, Auszahlungen und Transfers aus dem eigenen
  CSV-Export wurden beim erneuten Import übersprungen. Sie werden jetzt erkannt (Transfers mit Vorzeichen);
  Dividenden und Quellensteuer ohne Betrag werden mit «Betrag fehlt» übersprungen statt als 0 gespeichert.
- **Zahlen mit mehreren Tausendertrennzeichen** ohne Dezimalstellen (z.B. «1,234,567» oder «1.234.567») wurden beim
  Import nicht gelesen und die Zeile fiel weg.
- **NaN/Infinity in Anfragen** wird abgelehnt: Ein so gespeichertes Profil liess die Ansicht «Spartipps & Vorsorge»
  danach dauerhaft mit einem Fehler scheitern.
- **Wiederherstellung:** Unbrauchbare Kurse in einer Sicherungsdatei (Text, unmögliches Datum, unendlich) werden
  übersprungen, statt später jede Auswertung abbrechen zu lassen.
- **Portfolio löschen** mit einer unbekannten ID legt kein zweites leeres «Hauptportfolio» mehr an, sondern meldet
  «Portfolio nicht gefunden».
- Ein Passwort, das nicht als Text ankommt, ergibt eine klare Fehlermeldung statt eines Serverfehlers.
- Wird ein Benutzer gelöscht, während seine Kurse aktualisiert werden, legt die Aktualisierung keine leere
  Datenbank mehr an.

### Technisch
- Neue Tabellen `networth_items` und `networth_values` (nur additiv, auch in der Sicherung); der Verlauf in
  `/api/summary` hat eine 4. Spalte (Geldfluss des Tages), dazu `income` und `benchmark`. Neue Endpunkte
  `/api/networth…` und `/api/backups…`; Rendite-Berechnung im Browser in `app/static/perf.js`.
- Tests: `tests/networth_backup.py` (Index, Erträge, Nettovermögen, Sicherungen) und `tests/perf_calc.js`
  (zeitgewichtete Rendite, XIRR, Index, Erträge), beide auch in GitHub Actions.
- Neue Einstellung `price_interval` (Minuten, leer = `FD_PRICE_TTL`); Handelszeiten merkt sich der Server aus den
  Yahoo-Metadaten im Speicher (keine Datenbank-Änderung). Tests für Börsenzeiten und 429-Pause in `tests/calc_unit.py`.
- «unbegrenzt» beim Widget wird als Ablaufdatum 31.12.9999 gespeichert. Ein Rollback auf 1.10.0 mit
  derselben Datenbank bleibt möglich.

## 1.10.0

### Neu
- **iPhone-Widget (Scriptable):** Gesamtwert, investiertes Geld, Gewinn, letzte Tagesänderung, Verlauf der letzten
  12 Monate und die Portfolios als Home-Screen-Widget (klein, mittel, gross; auf dem iPad auch extragross).
  Das Skript gibt es unter *Einstellungen → iPhone-Widget* zum Kopieren oder Herunterladen; in der App Scriptable
  einfügen und einmal starten, um sich anzumelden (Passwort und ggf. Zwei-Faktor-Code).
- **Widget-Zugang:** Das Dashboard gibt dem Widget ein eigenes Token, das nur die Kennzahlen lesen darf
  (`/api/widget/summary`, keine Buchungen, keine anderen Schnittstellen), im iOS-Schlüsselbund liegt und nach
  30 Tagen abläuft. Zugänge lassen sich in den Einstellungen einzeln oder alle widerrufen; Passwortwechsel und
  «Alle anderen Geräte abmelden» melden auch Widgets ab. Anmeldungen und Widerrufe stehen im Anmeldeprotokoll.
- **Reiter «Gesamt»:** Ab zwei Portfolios zeigt ein eigener Reiter alle Portfolios zusammen – Gesamtwert, investiertes
  Geld, Gewinn, Erträge und Verlauf. Mit einem Schalter pro Portfolio lässt es sich aus der Gesamtzahl ausblenden;
  die Zahlen rechnen sich sofort neu. Die Auswahl wird gespeichert und gilt auch für das iPhone-Widget.
  Bei Sparkonten lassen sich zusätzlich einzelne Töpfe ausblenden (z.B. Geld, das Eltern bei dir parkieren): Ihr
  Betrag zählt dann weder zum Wert noch zum eingezahlten Geld, der Gewinn bleibt gleich.
- **Einstellungen mit Reitern:** Statt einer langen Seite gliedern sich die Einstellungen in *Allgemein*,
  *Sicherheit*, *Benutzer* (nur Administrator), *iPhone-Widget*, *Daten* und *Updates*. Auf dem Handy lässt sich die
  Reiterleiste seitlich wischen. Der zuletzt geöffnete Reiter bleibt in der Sitzung erhalten; ein Punkt markiert ein
  verfügbares Update bzw. einen fehlenden Wiederherstellungscode, und das Zahnrad öffnet bei einem Update direkt den
  Reiter *Updates*.
- Neue Tabelle `widget_tokens` (nur additiv, Rollback auf 1.9.3 mit derselben Datenbank möglich). Die Auswahl der
  ausgeblendeten Portfolios und Töpfe liegt als Einstellungen `overview_hidden` und `overview_hidden_pots` in der
  bestehenden Tabelle `settings`.

### Behoben (Codereview)
- **Widget abmelden:** *Abmelden* und *Neu anmelden* im Scriptable-Skript widerrufen den bisherigen Zugang jetzt auch
  im Dashboard (neu `POST /api/widget/logout` mit dem eigenen Token); vorher blieb er bis zum Ablauf nach 30 Tagen
  gültig.
- **3a-Empfehlung:** Einzahlungen des laufenden Jahres auf ein inzwischen saldiertes Konto (z.B. vor einem
  Anbieterwechsel) zählen wieder zum Jahresmaximum. Die Karte im Dashboard empfahl sonst mehr, als noch erlaubt ist
  (die Ansicht «Spartipps & Vorsorge» rechnete schon richtig).
- **Import:** Zwei ZIP-Reports mit gleich benannter Datei (z.B. `transactions.csv` zweier Konten) werden nicht mehr
  zu einem Konto zusammengelegt; die zweite Datei heisst im Import-Dialog «transactions (2).csv».
- **Import:** Beträge mit typografischem Minus (−12.50) werden als negativ erkannt.
- Anfragen mit JSON, das kein Objekt ist (z.B. eine Liste), ergeben «Ungültige Anfrage» (400) statt eines
  Serverfehlers (500).

### Tests
- `tests/widget_api.py`: Widget-Anmeldung, Kennzahlen, ausgeblendete Portfolios (`/api/overview`), Trennung der
  Benutzer, Widerruf, Abmeldung beim Passwortwechsel, Abmelden im Skript, JSON-Liste statt Objekt.
- `tests/plan_3a.js`: Jahresmaximum mit Einzahlungen auf ein saldiertes Konto.
- `tests/calc_unit.py`: typografisches Minus, gleich benannte Dateien in zwei ZIPs.

*English:* New: iPhone widget for the Scriptable app (total value, money invested, gain, last day, 12-month history,
portfolios). It signs in once and gets its own read-only token that expires after 30 days and can be revoked under
*Settings → iPhone widget*. New *Total* tab combining all portfolios, with a switch per portfolio to leave it out of
the total, and per savings pot (also applies to the widget). Fixed: signing out in the widget script now revokes its access on the
dashboard; the 3a card counts this year's contributions to closed accounts towards the annual maximum; two ZIP
reports with the same file name stay two accounts; a typographic minus sign is read as negative.

## 1.9.3

### Behoben
- **3a-Bezüge vor 65:** Bei 5 Konten plante die 3a-Karte die Bezüge mit 60, 61, 62, 63 und 65. Mit 65 kommt aber meist
  der Kapitalbezug aus der Pensionskasse, und Kapitalbezüge im selben Steuerjahr werden zusammengerechnet – die
  Progression wäre dort am höchsten. Jetzt wird ein Konto pro Jahr ab dem ersten Bezug geplant (60–64); eingezahlt wird
  bis zum Arbeitsende, höchstens bis zum letzten 3a-Bezug. Tests entsprechend angepasst.

*English:* Fixed: with 5 accounts the 3a withdrawals are now planned at 60–64 instead of 60–63 and 65, so none falls
into the year of the pension fund lump sum at 65 (lump sums of one year are taxed together).

## 1.9.2

### Behoben
- **3a-Ziel bei kurzer Restzeit:** Konnten früh bezogene Konten das gemeinsame Ziel nicht mehr erreichen (z.B. ab 59
  nur noch wenige Einzahlungsjahre bis zum Bezug), blieben die übrigen Einzahlungen bis 65 in der Prognose unverteilt.
  Jetzt bekommen solche Konten so viel wie möglich, die später bezogenen Konten den Rest; die Karte nennt Konten, die
  das Ziel nicht mehr erreichen.

### Tests
- Neue Unit-Tests für das 3a-Ziel mit verschiedenen Altern (35, 50, 59, 62, 65), eigenen Einstellungen und dem
  3a-Maximum 2026/2027 (`node tests/plan_3a.js`, läuft auch in GitHub Actions).

*English:* Fixed: when early-withdrawn 3a accounts can no longer reach the common target, the remaining contributions
until 65 are now planned for the later accounts. New unit tests for the 3a goal at different ages.

## 1.9.1

### Verbessert
- **3a-Konto beim Import für alle Anbieter:** Nicht nur Finpension – jeder Report gilt als ganzes Konto: jede CSV-Datei,
  jedes ZIP mit Belegen bzw. alle zusammen gewählten PDF-Belege (z.B. VIAC). Erkannt wird das Konto an bereits
  vorhandenen Buchungen, sonst fragt der Import nach. Bei neuen Belegen ist das bisherige Konto desselben Anbieters
  vorgeschlagen, wenn es vor dem Report endet.
- **3a-Karte:** Konten mit Fonds ohne aktuellen Kurs (bewertet zum letzten Kauf-/Verkaufskurs) sind beim Wert
  markiert.

*English:* Improved: every pillar 3a report counts as one whole account for all providers (each CSV, each ZIP or all
PDF statements selected together, e.g. VIAC); the import recognises the account or asks.

## 1.9.0

### Neu
- **3a-Konto beim Import erkennen:** Ein Finpension-Report enthält immer ein ganzes Konto. Der Import ordnet ihn dem
  Konto zu, bei dem seine Buchungen schon stehen; sonst fragt er nach (bestehendes Konto oder neuer Name, Vorschlag
  «Finpension 1», «Finpension 2» …). Mehrere Reports auf einmal gehen auch. Vor dem Update importierte Buchungen
  werden durch erneutes Hochladen der Reports dem Konto zugeordnet, ohne Duplikate.

### Behoben
- **Saldierte 3a-Konten** (z.B. VIAC nach dem Übertrag zu Finpension) erschienen als aktives Konto mit Wert 0 und
  negativem «Eingezahlt» und bekamen Einzahlungen zugeteilt. Sie zählen nicht mehr als Konto und stehen mit Übertrag und
  Gewinn bis zum Übertrag unter der Tabelle. Beim empfangenden Konto ist der Übertrag als «davon Übertrag» ausgewiesen.

*English:* New: a Finpension report (always one whole account) is assigned to its 3a account when importing; if the
account cannot be recognised, the import asks. Re-uploading reports assigns bookings imported before the update.
Fixed: closed 3a accounts (e.g. VIAC after the transfer to Finpension) no longer appear as active accounts.

## 1.8.0

### Neu
- **Mehrere Säule-3a-Konten:** Innerhalb eines 3a-Portfolios lassen sich Konten unterscheiden (z.B. Finpension 1–5).
  Den Kontonamen beim Import angeben, über *Konto zuweisen* (ausgewählte Transaktionen) oder beim Bearbeiten setzen;
  ohne Namen gilt die Quelle als Konto. Ein erneuter Import einer früher ohne Namen importierten Datei ordnet die
  Buchungen dem Konto zu, statt sie doppelt anzulegen; gleiche Buchungen in zwei Konten gelten nicht als Duplikat.
- **Karte «Säule-3a-Konten»** im Dashboard: Wert, Eingezahlt, Gewinn und Anteil je Konto und das Ziel «5 Konten, die
  beim gestaffelten Bezug ab 60 gleich gross sind» (Einzahlungen bis 65, alles anpassbar) mit Bezugsalter, Zielbetrag,
  Prognose und Fortschritt je Konto und Empfehlung, wie die nächste Einzahlung verteilt werden soll.
  *Spartipps & Vorsorge* zeigt die Anzahl Konten gegenüber dem Ziel.
- **3a-Maximum selbst eintragen** (unter *Ziel anpassen* oder im Profil), falls sich der Betrag vor dem nächsten Update ändert.

### Verbessert
- **Werte 2027 hinterlegt:** 3a-Maximum 7'373 CHF (mit PK) bzw. 36'864 CHF (ohne PK), AHV-Maximalrente 2'560 CHF/Monat,
  AHV-Beiträge Nichterwerbstätige 541 bis 27'050 CHF. Prognosen (3a-Ziel, FIRE-Rechner) rechnen für künftige Jahre
  mit dem jeweils hinterlegten 3a-Maximum.

*English:* New: a pillar 3a portfolio can hold several accounts (e.g. Finpension 1–5) – set the account name when
importing, via *Assign account* or when editing. A new “Pillar 3a accounts” card shows value, paid in, gain and share
per account and the goal of 5 accounts that are equally large at staggered withdrawal from 60 (contributions until
65, adjustable) with withdrawal ages, target amount, forecast, progress per account and how to split the next
contribution. The 3a maximum can be entered manually. 2027 values added (3a maximum CHF 7,373 / 36,864, maximum AHV pension
CHF 2,560/month); forecasts use the stored 3a maximum of each future year.

## 1.7.0

### Neu
- **Performance seit Kauf** in der Transaktionsliste: Die neue Spalte *Seit Kauf* zeigt für jeden Kauf in Prozent und
  darunter als Betrag, wie viel die gekaufte Menge heute mehr oder weniger wert ist als der bezahlte Betrag inkl.
  Gebühren – in Basiswährung, also mit Wechselkurseffekt. Ohne aktuellen Kurs (nur Kurs des letzten Kaufs bekannt) bleibt die Spalte leer.
- **Töpfe sortieren:** Die Kacheln der Töpfe lassen sich mit der Maus an eine andere Stelle ziehen; die Reihenfolge
  wird gespeichert. Jeder Topf behält dabei seine Farbe, «Nicht zugeteilt» bleibt am Schluss.
- **Einkaufsbetrag bei den Positionen:** Die neue Spalte *Investiert* zeigt pro Position den investierten Betrag
  inkl. Gebühren ohne Gewinn oder Verlust (in Basiswährung), bei Sparkonten die Einzahlungen minus Auszahlungen.

### Verbessert
- **Positionen und Transaktionen:** Lange Listen scrollen in einem eigenen Bereich, die Spaltenüberschriften (Datum, Typ, Menge,
  Kurs …) bleiben dabei oben sichtbar.

*English:* New: the transaction list shows each purchase's performance since buying (*Since buy*) in percent and as an
amount, based on today's value versus the amount paid incl. fees, in the base currency. Pot tiles can be reordered by
dragging them with the mouse. The holdings table shows the purchase amount per position
(*Invested*, incl. fees, without gain or loss). Long position and transaction lists scroll in their own area with the column headers staying visible.

## 1.6.1

### Behoben
- **Eigene Transaktionslisten** (z.B. mit Spalten Typ, Asset, Betrag) wurden fälschlich als Kontoauszug auf ein Konto
  «Sparkonto» gebucht – sie gehen wieder zur Spalten-Zuordnung.
- **Buchungsart im Kontoauszug:** «Mietzins» oder «Hypothekarzins» sind normale Auszahlungen statt Gebühren; ein
  positiver «Zinsabschluss inkl. Verrechnungssteuer» zählt als Zins statt als Steuer.
- **Töpfe bei Konten in Fremdwährung:** Das verfügbare Guthaben wird beim Verschieben in Basiswährung geprüft – gleich
  wie in der Anzeige.
- **Sparkonto und gleichnamige Aktie** (z.B. Konto «UBS» und UBS-Aktie in einem anderen Portfolio) teilen sich nicht
  mehr Ticker und Anlageklasse: Das Konto heisst dann «UBS (Konto)». Erneute Importe erkennen Duplikate weiterhin.
- **Konto umbenannt** (alle Buchungen bearbeitet): Die Topf-Zuteilungen wandern mit. Aus Töpfen eines Kontos ohne
  Buchungen lässt sich das Geld wieder entnehmen.
- **Gleicher Kontoauszug unter anderem Kontonamen:** Die Vorschau warnt, dass die Buchungen schon bei einem Konto
  stehen, und bietet an, sie diesem Konto zuzuordnen – statt sie doppelt zu zählen.
- **Verschiebung rückgängig machen** ist nicht mehr möglich, wenn danach mehr in Töpfen läge als auf dem Konto.
- Töpfe lassen sich nur noch in einem bestehenden Sparkonto-Portfolio anlegen und ändern.

*English:* Fixed: custom transaction lists were imported as a bank statement; rent and mortgage interest were booked
as fees; pots of foreign-currency accounts were checked in the wrong currency; a savings account and a share with the
same name (e.g. UBS) shared ticker and class; pot allocations got lost when an account was renamed; re-importing a
statement under another account name doubled it (now a warning); undoing a pot transfer could over-allocate an
account; pots could end up in a non-savings portfolio.

## 1.6.0

### Neu
- **Kontoauszüge weiterer Schweizer Banken:** Der Sparkonto-Import erkennt jetzt neben Will Be auch **ZKB, UBS**
  (deutsches und neueres englisches Format), **PostFinance, Raiffeisen, Migros Bank, Valiant, Neon, Yuh, BCV, BEKB und
  BancaStato** – inkl. Vorspann-Zeilen, getrennter Belastung/Gutschrift oder Betrag mit Vorzeichen, Spalten auf
  Deutsch, Französisch, Italienisch oder Englisch, Fortsetzungs- und Detailzeilen (Sammelaufträge). Andere Banken mit
  ähnlichen Spalten funktionieren meist ebenfalls. Der Name der Bank wird als Kontoname vorgeschlagen.
- Kontoführungsgebühren werden als Gebühr, die **Verrechnungssteuer** als Steuer erkannt und vom Zinsgewinn abgezogen.
- Beispieldateien mit erfundenen Werten für jede Bank (`beispiel-csv/sparkonto_*.csv`).

*English:* New: the savings account import now also recognises statements from ZKB, UBS (German and newer English
format), PostFinance, Raiffeisen, Migros Bank, Valiant, Neon, Yuh, BCV, BEKB and BancaStato (preamble lines,
separate debit/credit or signed amounts, DE/FR/IT/EN columns); other banks with similar columns usually work too.
Account fees and withholding tax on interest are recognised.

## 1.5.0

### Neu
- **Sparkonten mit Töpfen:** Neue Portfolio-Art *Sparkonten mit Töpfen*. Kontoauszüge als CSV (z.B. Will Be) werden
  automatisch erkannt und importiert – Gutschriften als Einzahlungen, Zahlungen als Auszahlungen, Abschlüsse als
  Zinsen; Name und Adresse aus dem Buchungstext werden nicht gespeichert. Mehrere Sparkonten pro Portfolio (Name des
  Kontos im Import-Dialog). Wertentwicklung wie bei der Säule 3a: Gesamtwert, selbst einbezahlt, Gewinn seit Beginn
  (= Zinsen) und Verlauf; jedes Konto ist eine Position mit seinem Zins.
- **Töpfe:** Das Guthaben der Sparkonten lässt sich auf Töpfe wie «Notgroschen» oder «Ferien» verteilen, optional mit
  Sparziel und Fortschritt. Geld kann von jedem Konto in Töpfe, zwischen Töpfen und zurück verschoben werden;
  Verschiebungen sind rückgängig zu machen. Töpfe sind in der Sicherung enthalten.

### Verbessert
- Manuell erfasste Transaktionen in Sparkonto-Portfolios behalten die Schreibweise des Kontonamens und werden einem
  bestehenden Konto gleichen Namens zugeordnet.

*English:* New: portfolio type *Savings accounts with pots*. Bank statements as CSV (e.g. Will Be) are detected and
imported automatically (credits → deposits, payments → withdrawals, account closings → interest), several accounts per
portfolio, performance including interest like pillar 3a. The balance can be split into pots (e.g. emergency fund,
holidays) with optional savings goals; money can be moved from any account into pots, between pots and back, and
transfers can be undone. Pots are included in backups.

## 1.4.0

### Neu
- **Wunschanzahl pro Position:** Position anklicken und eintragen, wie viele Einheiten du gerne hättest (z.B. 1 BTC).
  Der Dialog zeigt schon beim Tippen, wie viel fehlt und was das zum aktuellen Kurs kostet. In den *Positionen*
  erscheint die Spalte *Bis Ziel* mit fehlendem Betrag, fehlender Menge und Fortschrittsbalken, darunter die Kosten bis
  zu allen Zielen (ohne Gebühren). Ziele gelten pro Portfolio und sind in der Sicherung enthalten.

*English:* New: target quantity per holding – click a holding and enter how many units you would like to own. The
dialog shows the missing quantity and its cost at the current price; the holdings table gets a *To target* column with
progress and the total cost to reach all targets (excluding fees). Targets apply per portfolio and are included in
backups.

## 1.3.4

### Behoben
- **Tagesveränderung unter dem Gesamtwert (v.a. Säule 3a):** Die Zahl unter *Gesamtwert* blieb bei Portfolios mit
  Fonds praktisch immer bei «CHF 0.00 (0 %) heute». Verglichen wurde der Wert von heute mit dem von gestern – Fonds
  haben aber nur einen Kurs pro Handelstag, der oft erst verzögert erscheint, sodass beide Tage denselben Kurs hatten.
  Jetzt wird wie in der Spalte *24h* der letzte Kurs mit dem des vorherigen Handelstags verglichen; die Zahl heisst
  entsprechend «zum Vortag». Ein- und Auszahlungen zählen nicht mit.

*English:* Fixed: the change below *Total value* stayed at “0.00 (0 %)” for portfolios with funds (e.g. pillar 3a),
because fund prices are only published once per trading day and often late. It now compares the latest price with the
previous trading day's price, like the *24h* column, and is labelled “vs. previous day”.

## 1.3.3

### Behoben
- **Übersicht bleibt nicht mehr leer bei ungültigen Zahlen:** Ein manueller Kurs wie «inf» oder extrem grosse Mengen
  bzw. Kurse liessen die ganze Übersicht mit einem Fehler leer. Solche Werte werden jetzt abgelehnt; bereits
  gespeicherte unbrauchbare manuelle Kurse werden ignoriert.
- **Import: Beträge mit Währungscode** wie «EUR 12.50», «12.50 EUR» oder «SEK 100» wurden als leer gelesen (nur
  «CHF 50.00» funktionierte). Jetzt werden sie korrekt erkannt.
- **Statusfenster (Programm/Python):** Wird *Neu beginnen* bestätigt, während das Dashboard startet oder aktualisiert
  wird, erscheint jetzt ein Hinweis, statt dass scheinbar nichts passiert.
- **Anmeldung:** Die Antwortzeit verrät nicht mehr, ob ein Benutzername existiert (auch beim Wiederherstellungscode).
- **Kleinigkeiten:** Löschen einer Transaktion meldet Datenbankfehler verständlich; eine beschädigte Sicherungsdatei
  ergibt die übliche Meldung statt eines internen Fehlers; der Nachrichten-Zwischenspeicher wächst nicht mehr endlos.

*English:* Fixed: invalid numbers (e.g. a manual price of “inf” or huge quantities) no longer leave the overview empty;
imported amounts with a currency code such as “EUR 12.50” are read correctly; the status window explains when “Start
over” is not possible right now; login response times no longer reveal whether a user name exists; minor robustness
fixes for deleting transactions, damaged backup files and the news cache.

## 1.3.2

### Verbessert
- **Animationen im Dashboard:** Beim Öffnen des Dashboards (und beim Wechsel des Portfolios) zeichnet sich die
  *Wertentwicklung* von links nach rechts. Gewinn/Verlust zählt hoch; positive Renditen steigen von unten, negative
  fallen von oben ein (auch in den Spalten *24h* und *G/V* der Positionen). Der Unterstrich der Portfolio-Tabs gleitet
  zum gewählten Portfolio. Bei «Bewegung reduzieren» im Betriebssystem werden die Werte nur sanft eingeblendet.

*English:* Improved: the dashboard animates on opening – the performance chart draws from left to right, gains/losses
count up and slide in by direction, and the portfolio tab underline slides to the selected tab. With “reduce motion”
enabled, values only fade in.

## 1.3.1

### Behoben
- **Spalte 24h zeigte bei Aktien und ETFs vor Handelsbeginn 0 %:** Der Live-Kurs von Yahoo wurde mit dem heutigen
  Datum gespeichert, obwohl die Börse (z.B. in den USA bis 15:30 Uhr Schweizer Zeit) noch geschlossen war. Er gilt
  jetzt für den Handelstag, zu dem er gehört. Vor Handelsbeginn und am Wochenende zeigt die Spalte also die
  Veränderung des letzten Handelstags, statt 0 %. Falsch gespeicherte Kurse werden bei der nächsten
  Kursaktualisierung ersetzt. Kleinste Rundungsdifferenzen erscheinen nicht mehr als «▼ −0 %».

*English:* Fixed: the *24h* column showed 0 % for stocks and ETFs before the market opened (and at weekends); it now
shows the change on the last trading day. Prices stored with the wrong date are replaced on the next price refresh.

## 1.3.0

### Neu
- **Mehrere Benutzer:** Auf der Anmeldeseite gibt es *Neues Konto erstellen*. Jeder Benutzer erhält ein eigenes
  Dashboard mit eigenen Portfolios, Transaktionen, Einstellungen und eigener Anmeldung (Passwort, Zwei-Faktor,
  Wiederherstellungscode) und sieht nur seine Daten. Technisch hat jeder weitere Benutzer eine eigene Datenbank
  (`users/u<Nummer>.db`); die bisherige `finance.db` bleibt unverändert die des Administrators.
- **Benutzerverwaltung:** Der Administrator (Benutzer aus der Ersteinrichtung) sieht unter *Einstellungen → Benutzer*
  alle Benutzer, kann sie löschen und die Registrierung ausschalten. Updates installiert nur der Administrator.
- *Passwort vergessen?* fragt zusätzlich nach dem Benutzernamen.

*English:* Several users can now share one installation: *Create a new account* on the sign-in page gives each user
their own dashboard (own database, portfolios, settings and sign-in). The administrator manages users and sign-up under
*Settings → Users*.

## 1.2.1

### Verbessert
- **Updates zeigen die Versionsnummer:** Unter *Einstellungen → Updates* steht bei der installierten Version jetzt
  «Version 1.2.0» statt nur der Commit-Nachricht, und der Status lautet z.B. «Version 1.2.1 verfügbar · 3 Änderungen»
  statt «3 neue Versionen verfügbar». Änderungen ohne neue Versionsnummer (z.B. nur Dokumentation) erscheinen als
  «neue Änderungen». Die Liste der einzelnen Änderungen bleibt darunter sichtbar.

*English:* *Settings → Updates* now shows the version number (e.g. “Version 1.2.1 available · 3 changes”) instead of
counting every change as a new version.

## 1.2.0

### Neu
- **Kursveränderung der letzten 24 Stunden:** Die Positionstabelle hat eine neue Spalte *24h*. Sie zeigt für jede
  Position mit Live-Kurs die Veränderung gegenüber dem Vortag in Prozent (z.B. ▼ −1.25 %), grün bei Gewinn, rot bei
  Verlust, gerechnet in der Kurswährung. Bei manuellen Kursen, Positionen ohne Ticker, geschlossenen Positionen und
  veralteten Kursen (älter als 3 Tage) bleibt das Feld leer.

*English:* The holdings table has a new *24h* column showing each position's price change versus the previous day in
percent (in the quote currency); empty for manual prices, positions without a ticker, closed positions and stale prices.

## 1.1.5

### Verbessert
- *Neu beginnen – alle Daten löschen* im Statusfenster bestätigst du jetzt mit `ENTFERNEN`, ohne Umlaut, also auf
  jeder Tastatur leicht zu tippen. `LÖSCHEN`, `LOESCHEN` und `DELETE` werden ebenfalls angenommen, Gross- und
  Kleinschreibung spielt keine Rolle.

*English:* “Start over” in the status window is now confirmed by typing `DELETE` (German: `ENTFERNEN`, no umlaut).

## 1.1.4

### Behoben
- **«Neu beginnen» im Statusfenster (lokaler Betrieb):** Wurde während eines Updates oder Neustarts bestätigt, konnte
  die Überwachung des Dashboards abbrechen oder die Daten erst später, beim nächsten Neustart, gelöscht werden. Jetzt
  ist «Neu beginnen» nur möglich, solange das Dashboard normal läuft. Dabei wird auch das Serverprotokoll gelöscht.
- **Statusfenster unter Linux:** Der Dialog «Passwort vergessen …» ist jetzt zuverlässig modal (bisher Fehler
  «grab failed», und der Dialog liess sich mehrfach öffnen).
- **ZIP-Import:** Doppelte Dateien im Archiv zählen nicht mehr zur Grenze von 500 MB.

*English:* «Start over» in the status window is only possible while the dashboard is running normally (previously a
click during an update or restart could stop the supervision or delete the data later) and also deletes the server
log; the «Forgot password …» dialog is reliably modal on Linux; duplicate files in a ZIP no longer count toward the
500 MB limit.

## 1.1.3

### Geändert (Sicherheit)
- **Lokaler Betrieb (Programm/Python): Schutz vor DNS-Rebinding.** Das Dashboard beantwortet nur noch Anfragen an
  `127.0.0.1` bzw. `localhost`. Bisher hätte eine bösartige Webseite in der kurzen Zeit vor der Ersteinrichtung (die
  lokal keinen Einrichtungscode braucht) über einen auf 127.0.0.1 zeigenden Domainnamen das Passwort festlegen können.
- **Anfragen ohne Anmeldung** (Anmeldung, Einrichtung, Wiederherstellung) dürfen höchstens 64 KB gross sein, und eine
  negative Längenangabe wird abgewiesen. Bisher hätte jemand im Netzwerk damit den Speicher des Servers füllen können.
- **ZIP-Import:** Entpackt höchstens 500 MB insgesamt (Schutz vor ZIP-Bomben).
- **Statische Dateien:** strengere Pfadprüfung (nur innerhalb von `app/static`).
- **Anzeige:** Typ und Währung von Transaktionen werden immer maskiert, auch wenn sie aus einer manipulierten
  Sicherungsdatei stammen.
- **Proxmox-Installation:** Der Programmcode unter `/opt/finance-dashboard` gehört jetzt root und ist für den Dienst
  nur lesbar. So kann auch ein übernommenes Dashboard keinen Code ablegen, den root später ausführt.

*English:* The local dashboard now only answers requests for `127.0.0.1`/`localhost` (DNS rebinding protection);
unauthenticated requests are limited to 64 KB; ZIP imports are capped at 500 MB unpacked; stricter static path check;
transaction type/currency always escaped; on Proxmox the program code is owned by root.

## 1.1.2

### Geändert (Sicherheit)
- **Passwort vergessen im lokalen Betrieb (Programm/Python):** Das Statusfenster setzte die Anmeldung bisher ohne
  Nachweis zurück. Wer an einem entsperrten Computer sass, konnte so das Dashboard mit eigenem Passwort öffnen.
  Jetzt bietet *Passwort vergessen …* im Statusfenster nur noch zwei Wege:
  - *Mit Wiederherstellungscode …*: öffnet im Browser das Formular, ein neues Passwort gibt es nur mit dem Code.
  - *Neu beginnen – alle Daten löschen …*: ohne Code. Nach Bestätigung durch Eintippen von `LÖSCHEN` werden alle
    Portfolios, Transaktionen und Einstellungen endgültig gelöscht, danach startet ein leeres Dashboard.

**Tipp:** Unter *Einstellungen → Wiederherstellungscode* prüfen, ob ein Code vorhanden ist, und ihn sicher
aufbewahren. Wirksamen Schutz bei Zugang zum Computer bieten Bildschirmsperre, Computer-Passwort und
Laufwerksverschlüsselung (BitLocker/FileVault).

*English:* “Forgot password” in the status window now requires the recovery code; without it, the only option is to
start over, which deletes all data.

## 1.1.1

### Behoben
- **Windows: «GitHub nicht erreichbar: Das Zertifikat konnte nicht geprüft werden»**, vor allem auf frisch
  eingerichteten PCs. Python kennt nur die Stammzertifikate, die beim Start im Windows-Speicher liegen. Windows lädt
  fehlende aber erst bei Bedarf nach. Das Dashboard überlässt die Prüfung in diesem Fall jetzt Windows selbst, wie
  Edge oder Chrome: Windows prüft Kette, Servername und Gültigkeit und lädt fehlende Zertifikate dabei selbst nach.
  Kein Öffnen von Edge, kein Neustart und kein PowerShell-Umweg mehr nötig. Ungültige Zertifikate werden weiterhin
  abgelehnt. Gilt auch für Kurse, News und Steuerfüsse.

**Update unter Windows, falls die Zertifikatsmeldung gerade erscheint:** das Programm von hier herunterladen und den
Programmordner ersetzen (die Daten bleiben erhalten). Ab 1.1.1 laufen Updates wieder direkt im Dashboard.

*English:* Windows: certificate errors (“GitHub not reachable”) are fixed for good – the check is handed to Windows
itself, which fetches missing root certificates automatically.

## 1.1.0

### Neu
- **Einrichtungscode für die Ersteinrichtung** (Server und Docker): Solange noch kein Passwort festgelegt ist,
  verlangt das Dashboard einen einmaligen Code. So kann niemand im Netzwerk eine frische Installation vor dir
  übernehmen. Der Code steht am Ende der Ausgabe von `install.sh`, im Protokoll (`journalctl -u finance-dashboard`
  bzw. `docker logs finance-dashboard`) und in `setup-code.txt` im Datenordner. Bestehende Installationen und der
  lokale Betrieb (Programm/`start.*`) sind nicht betroffen.
- **Signierte Updates (optional, Proxmox):** Mit der Datei `/etc/finance-dashboard/allowed_signers` installiert der
  Update-Dienst nur Versionen, die mit deinem eigenen SSH-Schlüssel signiert sind. Ein fremder Push auf GitHub
  kann so keinen Code mehr als root im Container ausführen. *Einstellungen → Updates* zeigt das Ergebnis an.
  Anleitung im README unter «Signierte Updates».

### Verbessert
- Interner Umbau: Der Server ist in fachliche Module aufgeteilt (Anmeldung, Datenbank, Kurse, News, Berechnung …),
  Endpunkte laufen über Routing-Tabellen, und Datenbankverbindungen werden nach jeder Abfrage geschlossen.
- Neue automatische Tests für Berechnung, Zahlen- und Datumsformate, Login-Sperre, Einrichtungscode und
  Signaturprüfung.

### Behoben
- **Ungültiges Datum legte das Dashboard lahm:** Eine Transaktion mit einem Datum wie «17.11.2026» oder «2024-13-45»
  (manuell erfasst oder importiert) führte dazu, dass Übersicht und Kursaktualisierung aller Portfolios
  abbrachen. Datum und Zahlen werden jetzt beim Erfassen, Bearbeiten und Importieren geprüft. Bereits gespeicherte
  ungültige Einträge werden übersprungen und in der Übersicht gemeldet.
- **Unendliche Zahlen** (z.B. «1e999» in einer CSV) machten die Antwort des Servers für den Browser unlesbar.
  Sie werden jetzt abgewiesen.
- **Login-Sperre:** Parallele Anfragen konnten die Grenze von 5 Fehlversuchen in 15 Minuten umgehen. Versuche werden
  jetzt atomar gezählt, und es laufen höchstens zwei Passwortprüfungen gleichzeitig.
- **Verkauf ohne erfassten Kauf** (z.B. IBKR-Auszug ab einem späteren Datum): Der Erlös fehlte im realisierten
  Gewinn. Er wird jetzt mitgezählt, mit einem Hinweis in der Übersicht.
- **Sicherung wiederherstellen:** Die Basiswährung der Sicherung gilt sofort, nicht erst nach einem Neustart.
  Fehlerhafte Zeilen in der Sicherungsdatei werden übersprungen.
- Das Datum in der Transaktionsliste wird jetzt immer escapt.

*English:* New one-time setup code protects the first-run setup on servers and Docker; optional signature check
for updates on Proxmox (only releases signed with your own SSH key are installed). Internal restructuring of the
server into modules. Fixes a dashboard outage caused by invalid dates, rejects infinite numbers, makes the login
lockout race-free, counts proceeds of sales without a recorded purchase, and applies the backup's base currency
immediately.

## 1.0.4

### Behoben
- Windows: «GitHub nicht erreichbar: Das Zertifikat konnte nicht geprüft werden» trotz automatischer Ergänzung.
  Windows ergänzte das fehlende Stammzertifikat zwar, das Dashboard las seine Zertifikatsliste aber erst beim
  nächsten Programmstart neu ein. Jetzt geschieht das sofort. Zusätzlich werden die von Windows automatisch
  nachgeladenen Stammzertifikate (Speicher «Drittanbieter-Stammzertifizierungsstellen») direkt berücksichtigt.
  Das betrifft auch Kurse, News und Steuerfüsse.

**Update unter Windows, falls die Zertifikatsmeldung erscheint:** einmal https://api.github.com in Edge öffnen,
das Dashboard über das Statusfenster *Beenden* und neu starten, dann *Einstellungen → Updates → Jetzt
aktualisieren*. Ab 1.0.4 ist das nicht mehr nötig.

*English:* Windows: fixes “certificate could not be verified” right after Windows added a missing root certificate.

## 1.0.3

### Neu
- **Zwei-Faktor-Anmeldung per QR-Code einrichten:** QR-Code mit der Authenticator-App scannen, statt den Schlüssel
  abzutippen (eigener Generator, ohne Fremdbibliothek). Schlüssel zum Eintippen und Handy-Link bleiben.

### Behoben
- Anmeldung mit einem Benutzernamen mit Umlauten (z.B. «Jürg») schlug mit einer Fehlermeldung fehl.
- Programm und Python-Variante: Nach einem erfolgreichen Update erschien kurz «Der letzte Lauf wurde unterbrochen»,
  weil die neue Version schon antwortete, bevor das Ergebnis eingetragen war. Jetzt erscheint «Update installiert».
- Bei 1.0.2 fehlte die Mac-App, weil GitHub keinen Mac-Rechner zum Bauen bereitstellte. Mit 1.0.3 wird sie wieder
  angeboten.

**Update:** *Einstellungen → Updates → Jetzt aktualisieren*. Wer noch 1.0.1 hat, erhält dabei auch alle Neuerungen
von 1.0.2 (Wiederherstellungscode, Zwei-Faktor, Anmeldeprotokoll) – bitte danach unter
*Einstellungen → Wiederherstellungscode* einen Code erzeugen.

*English:* Two-factor setup via QR code; fixes sign-in with non-ASCII usernames and a wrong “interrupted” message
right after a successful update; the macOS app is available again.

## 1.0.2

### Neu
- **Passwort vergessen ohne Befehle:** Bei der Einrichtung erhältst du einmalig einen Wiederherstellungscode. Mit ihm
  setzt du auf der Anmeldeseite unter *Passwort vergessen?* ein neues Passwort. Bestehende Installationen erzeugen
  den Code unter *Einstellungen → Wiederherstellungscode*. Im lokalen Betrieb geht es zusätzlich über
  *Passwort zurücksetzen …* im Statusfenster.
- **Zwei-Faktor-Anmeldung (optional)** mit einer Authenticator-App (6-stelliger Code), einzuschalten unter
  *Einstellungen → Zwei-Faktor-Anmeldung*.
- **Anmeldeprotokoll** unter *Einstellungen → Sitzungen*: letzte Anmeldung, Fehlversuche der letzten 30 Tage und
  die letzten Ereignisse mit Zeit und Adresse.
- **Server (Proxmox/LXC):** automatische Debian-Sicherheitsupdates und eine deutlich strengere Abschottung des
  Dienstes.

### Verbessert
- Auch falsche Passwörter in den Einstellungen zählen zur Sperre nach 5 Fehlversuchen.
- Handy: Kopfzeile mit Titel in einer Zeile und Knöpfen darunter; das Logo wird nicht mehr gequetscht.

**Update:** *Einstellungen → Updates → Jetzt aktualisieren*. Danach unter *Einstellungen → Wiederherstellungscode*
einen Code erzeugen und sicher aufbewahren.

*English:* Password recovery code (no commands needed), optional two-factor sign-in, sign-in log, automatic
security updates and stronger service hardening on servers, improved header on phones.

## 1.0.1

### Neu
- Statusfenster «Finanz-Dashboard – Läuft auf diesem Computer» mit *Im Browser öffnen* und *Beenden*: Man sieht
  jederzeit in der Taskleiste bzw. im Dock, dass das Dashboard noch läuft, auch wenn der Browser geschlossen ist.
  Für das Programm (.exe/.app) und die Python-Variante; Sprache folgt der Einstellung im Dashboard.

### Behoben
- Windows: «GitHub nicht erreichbar: CERTIFICATE_VERIFY_FAILED» bei der Update-Prüfung. Fehlt im
  Windows-Zertifikatsspeicher ein Stammzertifikat, lässt das Dashboard Windows es jetzt automatisch ergänzen und
  versucht es erneut. Das gilt auch für Kurse, News und Steuerfüsse.
- Nach «Dashboard beenden» nennt die Seite das passende Programm zum erneuten Öffnen (`FinanzDashboard.exe`,
  `FinanzDashboard.app` bzw. das Startskript) statt aller drei Startskripte.

**Update:** *Einstellungen → Updates → Jetzt aktualisieren*. Erscheint unter Windows noch die Zertifikatsmeldung,
öffne einmal https://api.github.com in Edge und klicke danach auf *Nach Updates suchen*.

*English:* New status window showing that the dashboard is running (with “Open in browser” and “Quit”);
fixes the certificate error on Windows when checking for updates.

## 1.0.0

Erste öffentliche Version des selbst gehosteten Portfolio-Dashboards für Relai, Interactive Brokers,
Finpension und VIAC – mit Live-Kursen, mehreren Portfolios, Spartipps & Vorsorge (Kanton Zürich)
und zweisprachiger Oberfläche (Deutsch/Englisch).

### Herunterladen

| Du hast … | So geht's |
|---|---|
| Windows | `FinanzDashboard-1.0.0-windows-x64.zip` entpacken, `FinanzDashboard.exe` starten |
| Mac mit Apple-Chip (M1 oder neuer) | `FinanzDashboard-1.0.0-macos-arm64.zip` entpacken, `FinanzDashboard.app` mit *Rechtsklick → Öffnen* starten |
| Python 3.10+ (Windows, Mac, Linux) | *Source code (zip)* entpacken, `start.bat` / `start.command` / `start.sh` starten |
| NAS, Raspberry Pi, Docker | [`docker-compose.yml`](https://github.com/Kevegl/finance-dashboard/blob/main/docker-compose.yml), Image `ghcr.io/kevegl/finance-dashboard:1.0.0` |
| Proxmox / Linux-Server | Anleitung im [README](https://github.com/Kevegl/finance-dashboard#installation-auf-proxmox-lxc) |

Beim ersten Start warnen Windows bzw. macOS, weil das Programm nicht kostenpflichtig signiert ist (siehe README).
Deine Daten bleiben auf deinem Gerät. Spätere Updates installierst du per Klick unter *Einstellungen → Updates*.

### Neu
- Lokaler Betrieb ohne Server: Start per Doppelklick, Daten im Benutzerprofil, «Dashboard beenden»
- Eigenständiges Programm für Windows und macOS, ohne Python-Installation
- Selbst-Update über GitHub Releases mit Startprüfung und automatischer Rückkehr zur vorherigen Version
- Docker-Image für amd64 und arm64 inkl. PDF-Import
- Update-Kanal «Releases» für neue Proxmox-Installationen

*English:* First public release. Download the Windows or macOS program above, or use the Python variant
(Source code + start script), Docker or the Proxmox installer – see the README for details.
