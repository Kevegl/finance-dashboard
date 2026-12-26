"use strict";
/* Übersetzungen Deutsch -> Englisch.
   - Statische Texte im HTML werden über das Wörterbuch EN (deutscher Text = Schlüssel) ersetzt.
   - Texte mit Formatierung tragen data-i18n-html="schlüssel" und stehen in EN_HTML.
   - Dynamische Texte im JavaScript nutzen L("deutsch", "english"). */

let LANG = "de";
let LOCALE = "de-CH";
const L = (de, en) => (LANG === "en" ? en : de);

const EN = {
  // Kopfzeile
  "Klicken zum Umbenennen": "Click to rename",
  "Kurse aktualisieren": "Refresh prices",
  "Beträge verbergen": "Hide amounts",
  "Beträge anzeigen": "Show amounts",
  "Einstellungen": "Settings",
  "Spartipps & Vorsorge": "Savings tips & retirement",
  "Hell/Dunkel": "Light/Dark",
  "Darstellung wechseln": "Toggle theme",
  "+ Transaktion": "+ Transaction",
  "CSV importieren": "Import CSV",
  "Transaktionen importieren": "Import transactions",
  "Finpension 3a (CSV)": "Finpension pillar 3a (CSV)",
  "Finpension Invest (CSV)": "Finpension Invest (CSV)",
  "Zins": "Interest",
  "Fonds mit ISIN (z.B. 3a-Vorsorgefonds): Der Ticker wird automatisch über die Yahoo-Suche gefunden.":
    "Funds with an ISIN (e.g. pillar 3a funds): the ticker is found automatically via Yahoo search.",
  "Neues Portfolio": "New portfolio",
  "Anlegen": "Create",
  "z.B. Säule 3a": "e.g. pillar 3a",
  "Art des Portfolios": "Portfolio type",
  "Normales Portfolio": "Standard portfolio",
  "Aktien, ETFs, Krypto … Gewinn = Wert minus investiertes Kapital.": "Stocks, ETFs, crypto … Gain = value minus invested capital.",
  "Säule 3a / Vorsorgekonto": "Pillar 3a / pension account",
  "Mit Einzahlungen und Kontoguthaben. Zeigt „Selbst einbezahlt“ und „Gewinn seit Beginn“ – Fondswechsel und Transfers sind neutral.":
    "With deposits and cash balance. Shows “paid in” and “gain since start” – fund switches and transfers are neutral.",
  "Einzahlung": "Deposit",
  // Sparkonten und Töpfe
  "Sparkonten mit Töpfen": "Savings accounts with pots",
  "Ein oder mehrere Sparkonten (z.B. Will Be) mit Zinsen. Das Guthaben lässt sich auf Töpfe wie „Ferien“ oder „Notgroschen“ verteilen.":
    "One or more savings accounts (e.g. Will Be) with interest. The balance can be split into pots such as “Holidays” or “Emergency fund”.",
  "Töpfe": "Pots",
  "Verteile das Guthaben deiner Sparkonten auf Töpfe – das Geld bleibt auf dem Konto.":
    "Split the balance of your savings accounts into pots – the money stays on the account.",
  "Geld verschieben": "Move money",
  "+ Topf": "+ Pot",
  "Neuer Topf": "New pot",
  "z.B. Ferien, Notgroschen, Auto": "e.g. holidays, emergency fund, car",
  "Sparziel (optional)": "Savings goal (optional)",
  "Betrag, den du in diesem Topf ansparen möchtest. Leer = kein Ziel.": "Amount you want to save in this pot. Empty = no goal.",
  "Topf löschen": "Delete pot",
  "Sparkonto": "Savings account",
  "Von": "From",
  "Nach": "To",
  "Verschieben": "Move",
  "Sparkonto – Kontoauszug einer Schweizer Bank (CSV)": "Savings account – Swiss bank statement (CSV)",
  "leer = Name der Bank": "empty = name of the bank",
  "Name des Sparkontos": "Savings account name",
  // Säule-3a-Konten und Ziel
  "Säule-3a-Konten": "Pillar 3a accounts",
  "Ziel anpassen": "Adjust goal",
  "Konto zuweisen": "Assign account",
  "Zuweisen": "Assign",
  "3a-Konto": "3a account",
  "leer = Konto nach Quelle": "empty = account by source",
  "z.B. Finpension 2": "e.g. Finpension 2",
  "Leer = Konto nach Quelle (z.B. „VIAC 3a“). Tipp: Beim Import kannst du den Kontonamen direkt angeben – bereits importierte Buchungen derselben Datei werden dann diesem Konto zugeordnet.":
    "Empty = account by source (e.g. “VIAC 3a”). Tip: you can enter the account name when importing – bookings from the same file that were already imported are then assigned to this account.",
  "Ziel für die 3a-Konten": "Goal for the 3a accounts",
  "Anzahl Konten": "Number of accounts",
  "Erster Bezug mit Alter": "First withdrawal at age",
  "Danach ein Konto pro Jahr (bei 5 Konten 60–64, vor dem Kapitalbezug aus der Pensionskasse mit 65).":
    "Then one account per year (with 5 accounts 60–64, before the pension fund lump sum at 65).",
  "Arbeiten und einzahlen bis Alter": "Work and contribute until age",
  "3a-Maximum (CHF)": "3a maximum (CHF)",
  "Leer = amtlicher Wert. Eintragen, wenn sich der Betrag ändert und noch kein Update da ist.": "Empty = official value. Enter it if the amount changes before an update arrives.",
  "Dein Alter heute": "Your age today",
  "Wird auch in „Spartipps & Vorsorge“ verwendet.": "Also used in “Savings tips & retirement”.",
  "Mehrere 3a-Konten lassen sich ab 60 gestaffelt beziehen (eines pro Jahr). Das bricht die Progression der Kapitalbezugssteuer – am meisten bringt es, wenn die Konten beim Bezug etwa gleich gross sind.":
    "Several 3a accounts can be withdrawn in stages from age 60 (one per year). This breaks the progression of the capital withdrawal tax – it helps most when the accounts are about the same size at withdrawal.",
  "Konto / Cash": "Account / cash",
  "Auszahlung": "Withdrawal",
  // Anmeldung
  "Anmelden": "Sign in",
  "Benutzername": "Username",
  "Passwort": "Password",
  "Passwort wiederholen": "Repeat password",
  "Einrichtungscode": "Setup code",
  // Dashboard
  "Neueste Nachrichten zu deinen Positionen": "Latest news on your holdings",
  "Gesamtwert": "Total value",
  "Investiert": "Invested",
  "Einkaufsbetrag: investiertes Geld inkl. Gebühren, ohne Gewinn oder Verlust": "Purchase amount: money invested incl. fees, without gain or loss",
  "Gewinn / Verlust": "Profit / Loss",
  "Erträge netto": "Net income",
  "Wertentwicklung": "Performance",
  "Wert": "Value",
  "1J": "1Y",
  "Aufteilung": "Allocation",
  "Ausgeblendete Portfolios und Töpfe zählen nicht zur Gesamtzahl.": "Hidden portfolios and pots are not counted in the total.",
  "Positionen": "Holdings",
  "Klick auf eine Position, um Kurs-Ticker, Namen oder Wunschanzahl anzupassen": "Click a holding to adjust its price ticker, name, news search term or target quantity",
  "Bis Ziel": "To target",
  "Menge": "Quantity",
  "Ø Kaufkurs": "Avg. cost",
  "Kurs": "Price",
  "G/V": "P/L",
  "Anteil": "Weight",
  "Transaktionen": "Transactions",
  "Suchen…": "Search…",
  "Transaktionen durchsuchen": "Search transactions",
  "Quelle filtern": "Filter by source",
  "Alle Quellen": "All sources",
  "Quelle löschen": "Delete source",
  "Ausgewählte löschen": "Delete selected",
  "Alle Treffer auswählen": "Select all results",
  "Datum": "Date",
  "Typ": "Type",
  "Gebühr": "Fee",
  "Betrag": "Amount",
  "Seit Kauf": "Since buy",
  "Heutiger Wert der gekauften Menge gegenüber dem bezahlten Betrag inkl. Gebühren, in % und als Betrag": "Current value of the quantity bought compared with the amount paid incl. fees, in % and as an amount",
  "Quelle": "Source",
  "Mehr anzeigen": "Show more",
  "Noch keine Daten": "No data yet",
  "Importiere deinen ersten CSV-Export von Relai, Interactive Brokers oder einem anderen Anbieter.":
    "Import your first CSV export from Relai, Interactive Brokers or another provider.",
  // Einstellungen
  "Allgemein": "General",
  "Titel des Dashboards": "Dashboard title",
  "Basiswährung": "Base currency",
  "Alle Werte, Gewinne und Summen werden in diese Währung umgerechnet.": "All values, gains and totals are converted into this currency.",
  "Sprache": "Language",
  "News-Ticker": "News ticker",
  "News-Ticker über dem Portfolio anzeigen": "Show news ticker above the portfolio",
  "Kursaktualisierung": "Price updates",
  "Während der Börsenzeiten. Abends und am Wochenende nur Krypto und Devisen, Fonds höchstens zweimal täglich.":
    "During trading hours. In the evening and at weekends only crypto and currencies, funds at most twice a day.",
  "Speichern": "Save",
  "Portfolios": "Portfolios",
  "Jedes Portfolio ist ein eigenständiges Dashboard mit eigenen Transaktionen. Zwischen den Portfolios wechselst du über die Tabs oben im Dashboard (Doppelklick auf einen Tab = umbenennen).":
    "Each portfolio is a separate dashboard with its own transactions. Switch between portfolios with the tabs at the top of the dashboard (double-click a tab to rename it).",
  "Name des neuen Portfolios, z.B. Säule 3a": "Name of the new portfolio, e.g. Pillar 3a",
  "Name des neuen Portfolios": "Name of the new portfolio",
  "+ Portfolio hinzufügen": "+ Add portfolio",
  "Konto & Passwort": "Account & password",
  "Aktuelles Passwort": "Current password",
  "Neues Passwort": "New password",
  "leer lassen = nicht ändern": "leave empty = keep current",
  "Neues Passwort wiederholen": "Repeat new password",
  "Mindestens 8 Zeichen. Nach einer Passwortänderung werden alle anderen Geräte abgemeldet.":
    "At least 8 characters. Changing the password signs out all other devices.",
  "Änderungen speichern": "Save changes",
  "Sitzungen": "Sessions",
  "Alle anderen Geräte abmelden": "Sign out all other devices",
  "iPhone-Widget (Scriptable)": "iPhone widget (Scriptable)",
  "Skript kopieren": "Copy script",
  "Skript herunterladen": "Download script",
  "Alle Widget-Zugänge widerrufen": "Revoke all widget access",
  "Gültigkeit des Widget-Zugangs": "Widget access validity",
  "Begrenzt": "Limited",
  "Unbegrenzt": "Unlimited",
  "Anzahl Tage": "Number of days",
  "Gilt auch für bereits angemeldete Widgets, gerechnet ab ihrer Anmeldung. Ein unbegrenzter Zugang bleibt gültig, bis du ihn widerrufst, das Passwort änderst oder alle anderen Geräte abmeldest.":
    "Also applies to widgets already signed in, counted from their sign-in. Unlimited access stays valid until you revoke it, change the password or sign out all other devices.",
  "Programm": "Application",
  "Dashboard beenden": "Quit dashboard",
  "Das Dashboard wurde beendet": "The dashboard has been closed",
  "Abmelden": "Sign out",
  "Passwort vergessen?": "Forgot password?",
  "Gib deinen Benutzernamen und den Wiederherstellungscode ein, den du bei der Einrichtung bzw. Registrierung erhalten hast, und lege ein neues Passwort fest. Eine Zwei-Faktor-Anmeldung wird dabei ausgeschaltet.": "Enter your username and the recovery code you received during setup or sign-up and choose a new password. Two-factor sign-in is switched off in the process.",
  "Wiederherstellungscode": "Recovery code",
  "Passwort zurücksetzen": "Reset password",
  "Zurück zur Anmeldung": "Back to sign in",
  "Neues Konto erstellen": "Create a new account",
  "Benutzer": "Users",
  "Jeder Benutzer hat sein eigenes Dashboard mit eigenen Portfolios, Transaktionen und Einstellungen und sieht nur seine Daten. Als Administrator verwaltest du hier die Benutzer; Updates installierst du im Reiter «Updates».":
    "Every user has their own dashboard with their own portfolios, transactions and settings and sees only their own data. As administrator you manage the users here; updates are installed in the “Updates” tab.",
  "Bereiche der Einstellungen": "Settings sections",
  "Sicherheit": "Security",
  "iPhone-Widget": "iPhone widget",
  "Neue Benutzer dürfen sich auf der Anmeldeseite registrieren": "New users may sign up on the sign-in page",
  "Code aus der Authenticator-App": "Code from the authenticator app",
  "Zwei-Faktor-Anmeldung": "Two-factor sign-in",
  "Einschalten": "Switch on",
  "Ausschalten": "Switch off",
  "Kopieren": "Copy",
  "Scanne den QR-Code mit deiner Authenticator-App (Konto hinzufügen → QR-Code scannen).": "Scan the QR code with your authenticator app (add account → scan QR code).",
  "Oder gib den Schlüssel von Hand ein («Schlüssel manuell eingeben», zeitbasiert):": "Or enter the key manually (“enter key manually”, time-based):",
  "QR-Code für die Authenticator-App": "QR code for the authenticator app",
  "In Authenticator-App öffnen": "Open in authenticator app",
  "(funktioniert auf dem Handy)": "(works on a phone)",
  "Code aus der App (6 Stellen)": "Code from the app (6 digits)",
  "Bestätigen und aktivieren": "Confirm and activate",
  "Neuen Code erzeugen": "Generate new code",
  "Anmeldeprotokoll": "Sign-in log",
  "Wiederherstellungscode – jetzt sicher aufbewahren": "Recovery code – store it safely now",
  "Mit diesem Code kannst du ein vergessenes Passwort zurücksetzen. Er wird nur dieses eine Mal angezeigt. Bewahre ihn getrennt vom Passwort auf (z.B. im Passwortmanager oder ausgedruckt).": "With this code you can reset a forgotten password. It is shown only this once. Keep it separate from your password (e.g. in a password manager or printed out).",
  "Ich habe den Code gespeichert": "I have saved the code",
  "Weiter": "Continue",
  "Daten": "Data",
  "Sicherung & Wiederherstellung": "Backup & restore",
  "Sicherung herunterladen": "Download backup",
  "Sicherung wiederherstellen …": "Restore backup …",
  "Export für Excel & Steuererklärung": "Export for Excel & tax return",
  "Transaktionen als CSV exportieren": "Export transactions as CSV",
  // Import
  "Schliessen": "Close",
  "Anbieter": "Provider",
  "Automatisch erkennen": "Detect automatically",
  "Anderer Anbieter – Spalten zuordnen": "Other provider – map columns",
  "CSV-Datei hierher ziehen oder klicken": "Drop a CSV file here or click",
  "Die Datei wird nur auf deinem Server verarbeitet.": "The file is processed on your own server only.",
  "CSV-, PDF- oder ZIP-Dateien hierher ziehen oder klicken": "Drop CSV, PDF or ZIP files here or click",
  "PDF-Belege (z.B. VIAC) können gesammelt oder als ZIP gewählt werden. Alles wird nur auf deinem Server verarbeitet.":
    "PDF statements (e.g. VIAC) can be selected together or as a ZIP. Everything is processed on your own server only.",
  "Abbrechen": "Cancel",
  "Importieren": "Import",
  // Position
  "Position": "Holding",
  "Kurs-Ticker (Yahoo Finance)": "Price ticker (Yahoo Finance)",
  "z.B. BTC-CHF, VWRA.L, CHSPI.SW": "e.g. BTC-CHF, VWRA.L, CHSPI.SW",
  "Börsenkürzel: .SW = SIX, .L = London, .DE = Xetra, .AS = Amsterdam, ohne Endung = USA":
    "Exchange suffix: .SW = SIX, .L = London, .DE = Xetra, .AS = Amsterdam, none = USA",
  "Manueller Kurs (optional, überschreibt Live-Kurs)": "Manual price (optional, overrides live price)",
  "News-Suchbegriff (optional)": "News search term (optional)",
  "Wunschanzahl (optional)": "Target quantity (optional)",
  "Wonach im News-Ticker gesucht wird, z.B. „Bitcoin“ oder „Vanguard Total World“. Leer = Name der Position.":
    "What the news ticker searches for, e.g. “Bitcoin” or “Vanguard Total World”. Empty = holding name.",
  "Kategorie": "Category",
  "ETF / Fonds": "ETF / Fund",
  "Aktie": "Stock",
  "Krypto": "Crypto",
  "Anleihe": "Bond",
  "Andere": "Other",
  // Transaktion
  "Transaktion erfassen": "Add transaction",
  "Zeitraum": "Period",
  "Kauf": "Buy",
  "Verkauf": "Sell",
  "Dividende": "Dividend",
  "Quellensteuer": "Withholding tax",
  "Betrag total (optional)": "Total amount (optional)",
  "Währung": "Currency",
  "Manuell": "Manual",
  "Notiz": "Note",
  // Bestätigung
  "Bist du sicher?": "Are you sure?",
  "Löschen": "Delete",
  // Updates
  "Installierte Version": "Installed version",
  "Jetzt aktualisieren": "Update now",
  "Nach Updates suchen": "Check for updates",
  "Update-Kanal": "Update channel",
  "Vorherige Version wiederherstellen": "Restore previous version",
  "Protokoll des letzten Laufs": "Log of the last run",
  // Rendite & Erträge, Vergleichsindex
  "Rendite & Erträge": "Returns & income",
  "Warum unterscheiden sich die Prozentzahlen?": "Why do the percentages differ?",
  "Vorsorge": "Retirement",
  "Pro Jahr": "Per year",
  "Jahr": "Year",
  "Gewinn": "Gain",
  "Rendite": "Return",
  "Wertveränderung ohne Ein- und Auszahlungen": "Change in value excluding deposits and withdrawals",
  "Zeitgewichtete Rendite im Jahr": "Time-weighted return in the year",
  "Erträge": "Income",
  "Monate": "Months",
  "Jahre": "Years",
  "Dividenden": "Dividends",
  "Zinsen": "Interest",
  "Vergleichsindex (Yahoo-Ticker)": "Benchmark (Yahoo ticker)",
  "z.B. VT": "e.g. VT",
  "Im Verlauf und bei der Rendite pro Jahr erscheint dieser Index zum Vergleich – als hättest du dieselben Beträge an denselben Tagen in ihn investiert. Leer = kein Vergleich.":
    "This index appears in the chart and the yearly returns for comparison – as if you had invested the same amounts on the same days in it. Empty = no comparison.",
  "SMI (CHF, ohne Dividenden)": "SMI (CHF, without dividends)",
  "S&P 500 (USD, ohne Dividenden)": "S&P 500 (USD, without dividends)",
  // Nettovermögen
  "Nettovermögen": "Net worth",
  "Portfolios plus Vermögen ausserhalb (z.B. Pensionskasse, Immobilie) minus Schulden (z.B. Hypothek). Die Beträge trägst du selbst ein.":
    "Portfolios plus assets outside them (e.g. pension fund, property) minus debts (e.g. mortgage). You enter the amounts yourself.",
  "+ Posten": "+ Item",
  "Neuer Posten": "New item",
  "Kategorie": "Category",
  "z.B. Pensionskasse, Wohnung, Hypothek": "e.g. pension fund, flat, mortgage",
  "Vermögen": "Assets",
  "Schulden": "Debts",
  "Pensionskasse / Freizügigkeit": "Pension fund / vested benefits",
  "Immobilie": "Property",
  "Bargeld / weiteres Konto": "Cash / other account",
  "Fahrzeug": "Vehicle",
  "Sonstiges Vermögen": "Other assets",
  "Hypothek": "Mortgage",
  "Kredit / Darlehen": "Loan",
  "Sonstige Schulden": "Other debts",
  "Schulden als positiven Betrag eintragen.": "Enter debts as a positive amount.",
  "Stand per": "As of",
  "Posten löschen": "Delete item",
  "Vermögen ausserhalb der Portfolios (Pensionskasse, Immobilie) und Schulden (Hypothek) erscheinen im Reiter «Gesamt» als Nettovermögen.":
    "Assets outside the portfolios (pension fund, property) and debts (mortgage) appear as net worth in the “Total” tab.",
  "Nettovermögen: Posten erfassen …": "Net worth: add item …",
  // Automatische Sicherungen
  "Automatische Sicherungen": "Automatic backups",
  "Das Dashboard legt regelmässig eine Sicherung im Datenordner ab und behält die neuesten. Vor jeder Wiederherstellung sichert es zusätzlich den bisherigen Stand.":
    "The dashboard regularly stores a backup in the data folder and keeps the newest ones. Before every restore it also saves the current state.",
  "Rhythmus": "Frequency",
  "Täglich": "Daily",
  "Wöchentlich": "Weekly",
  "Aus": "Off",
  "Behalten": "Keep",
  "Anzahl automatischer Sicherungen": "Number of automatic backups",
  "Jetzt sichern": "Back up now",
  // Einstellungen: Zugang und Widget
  "Neuen Code erzeugen …": "Generate new code …",
  "Zugang": "Access",
  "Zeigt Gesamtwert, investiertes Geld, Gewinn, Verlauf und Portfolios auf dem Home-Screen.": "Shows total value, money invested, gain, history and portfolios on the Home Screen.",
  "Der Zugang darf nur diese Zahlen lesen. Das iPhone muss das Dashboard erreichen (WLAN oder VPN).": "The access can only read these figures. The iPhone must reach the dashboard (Wi-Fi or VPN).",
};

const EN_HTML = {
  widgetSteps: "<li>Install the free <b>Scriptable</b> app on the iPhone.</li><li>Copy the script here and paste it into Scriptable as a new script.</li><li>Run the script once and sign in. Then add the widget to the Home Screen.</li>",
  authSetupHint: "<code>install.sh</code> shows the setup code at the end. It is also in the dashboard's log (<code>journalctl -u finance-dashboard</code> or <code>docker logs</code>) and in the file <code>setup-code.txt</code> in the data folder.",
  recNoCode: "No code any more? When running locally (program/Python) the only option is to start over: in the status window choose “Forgot password …” → “Start over” – this deletes all data. On a server or in Docker, run <code>python3 server.py --reset-password</code> (on the server).",
  updUnavailable: "Updates via the dashboard are only available if it was installed with <code>git clone</code>. See the README for instructions.",
  updDocker: "In Docker the dashboard is updated with a new image: <code>docker compose pull &amp;&amp; docker compose up -d</code> (or automatically with Watchtower). Your data in the volume is kept.",
  updHint: "The dashboard checks for a new version automatically every day. Nothing is installed until you click “Update now”. Your data stays unchanged; if the dashboard does not start after the update, the previous version is restored automatically.",
  backupInfo: "The backup contains <b>all portfolios</b>, transactions, ticker settings and the stored price history – but not your password. Keep the file safe, it contains your financial data.",
  restoreInfo: "Restoring <b>replaces all current data</b>; the current state is backed up first. After a reinstall: set up your login, then choose the backup here.",
  exportInfo: "Exports the transactions of the <b>currently open portfolio</b> as a CSV table, e.g. for Excel or your tax return. The file can be read back via “Import”, but it does not replace a backup.",
};

/* Fehlermeldungen des Servers */
const EN_ERR = {
  "Ungültige Daten": "Invalid data",
  "Ungültige Auswahl": "Invalid selection",
  "Ungültige Anzahl Tage für den Widget-Zugang.": "Invalid number of days for the widget access.",
  "Daten zu gross": "Data too large",
  "Keine Steuerfüsse gefunden": "No tax rates found",
  "Unerwartetes Format der Steuerfuss-Daten": "Unexpected format of the tax rate data",
  "Unbekannte Aktion": "Unknown action",
  "Der Update-Kanal lässt sich nur bei der Proxmox-Installation umstellen.": "The update channel can only be changed on the Proxmox installation.",
  "Für den Kanal «Releases» gibt es noch keine Version (Tag v…) auf GitHub.": "There is no version (tag v…) on GitHub yet for the “Releases” channel.",
  "Updates über das Dashboard sind bei dieser Installation nicht verfügbar.": "Updates via the dashboard are not available for this installation.",
  "Der letzte Lauf wurde unterbrochen.": "The last run was interrupted.",
  "Es läuft bereits ein Update-Vorgang.": "An update is already running.",
  "Im Docker-Betrieb wird über ein neues Image aktualisiert (docker compose pull).": "In Docker, updates come as a new image (docker compose pull).",
  "Auf GitHub wurden keine Versionen gefunden.": "No versions were found on GitHub.",
  "GitHub hat die Anfrage begrenzt – bitte später erneut versuchen.": "GitHub rate-limited the request – please try again later.",
  "Download zu gross.": "Download too large.",
  "Ungültiger Pfad im Archiv.": "Invalid path in the archive.",
  "Das heruntergeladene Archiv ist beschädigt.": "The downloaded archive is damaged.",
  "Das Archiv enthält kein gültiges Dashboard.": "The archive does not contain a valid dashboard.",
  "Die gespeicherte vorherige Version ist nicht mehr vorhanden.": "The stored previous version no longer exists.",
  "Die neue Version ist unvollständig.": "The new version is incomplete.",
  "Die neue Version startet nicht. Die vorherige Version wurde wiederhergestellt.": "The new version does not start. The previous version was restored.",
  "Für den Kanal «Releases» gibt es noch keine Version (Tag v…) auf GitHub.": "There is no version (tag v…) on GitHub for the “Releases” channel yet.",
  "Es ist keine vorherige Version gespeichert.": "No previous version is stored.",
  "Im Repository gibt es lokale Änderungen – Update abgebrochen (git status im Container).": "The repository has local changes – update cancelled (run git status in the container).",
  "Der lokale Stand weicht von GitHub ab (eigene Commits) – Update abgebrochen.": "The local state differs from GitHub (own commits) – update cancelled.",
  "Keine PDF- oder CSV-Dateien gefunden": "No PDF or CSV files found",
  "PDF-Import nicht verfügbar: pdftotext fehlt (install.sh erneut ausführen)": "PDF import unavailable: pdftotext missing (run install.sh again)",
  "Der Code aus der Authenticator-App ist falsch.": "The code from the authenticator app is wrong.",
  "Der Wiederherstellungscode ist falsch.": "The recovery code is wrong.",
  "Die Zwei-Faktor-Anmeldung ist bereits eingeschaltet.": "Two-factor sign-in is already switched on.",
  "Benutzername oder Passwort falsch.": "Wrong username or password.",
  "Benutzername oder Wiederherstellungscode falsch.": "Wrong username or recovery code.",
  "Dieser Benutzername ist bereits vergeben.": "This username is already taken.",
  "Der Benutzername muss 1 bis 40 Zeichen lang sein.": "The username must be 1 to 40 characters long.",
  "Das Dashboard ist noch nicht eingerichtet.": "The dashboard has not been set up yet.",
  "Die Registrierung ist ausgeschaltet.": "Sign-up is switched off.",
  "Zu viele neue Konten – bitte später erneut versuchen.": "Too many new accounts – please try again later.",
  "Das darf nur der Administrator.": "Only the administrator may do this.",
  "Der Administrator kann nicht gelöscht werden.": "The administrator cannot be deleted.",
  "Benutzer nicht gefunden.": "User not found.",
  "Das Dashboard ist bereits eingerichtet.": "The dashboard is already set up.",
  "Das aktuelle Passwort ist falsch.": "The current password is wrong.",
  "Fremde Herkunft": "Request from foreign origin",
  "Nur JSON erlaubt": "Only JSON allowed",
  "Nur GET erlaubt": "Only GET allowed",
  "Transaktion nicht gefunden": "Transaction not found",
  "Zu viele Fehlversuche – bitte 15 Minuten warten.": "Too many failed attempts – please wait 15 minutes.",
  "nicht gefunden": "not found",
  "Bitte eine Asset-Spalte zuordnen oder ein festes Asset angeben.": "Please map an asset column or enter a fixed asset.",
  "Bitte mindestens Datum und Menge (oder Betrag) zuordnen.": "Please map at least date and quantity (or amount).",
  "Die Datei enthält keine Daten.": "The file contains no data.",
  "IBKR Flex-Query: Spalten Symbol, TradeDate, Quantity, TradePrice werden benötigt.": "IBKR Flex Query: columns Symbol, TradeDate, Quantity, TradePrice are required.",
  "Keine Transaktionen im IBKR-Kontoauszug gefunden.": "No transactions found in the IBKR statement.",
  "Relai-Format nicht erkannt (Spalten 'Date' und 'BTC Amount' fehlen).": "Relai format not recognised (columns 'Date' and 'BTC Amount' missing).",
  "Asset fehlt": "Asset missing",
  "Das ist keine gültige Sicherungsdatei des Finanz-Dashboards.": "This is not a valid backup file of the finance dashboard.",
  "Datei zu gross (max. 100 MB)": "File too large (max. 100 MB)",
  "Anfrage zu gross": "Request too large",
  "Ungültige Anfrage": "Invalid request",
  "Unbekannter Hostname – bitte über http://127.0.0.1 öffnen.": "Unknown host name – please open via http://127.0.0.1.",
  "Die Dateien sind entpackt zu gross (max. 500 MB).": "The files are too large when unpacked (max. 500 MB).",
  "Die Sicherung enthält keine Portfolios.": "The backup contains no portfolios.",
  "Keine Transaktionen ausgewählt": "No transactions selected",
  "Leere Datei": "Empty file",
  "Name fehlt": "Name missing",
  "Unbekannte Währung": "Unknown currency",
  "Ungültiger Typ": "Invalid type",
  "Ungültiges Datum": "Invalid date",
  "Ungültige Zahl": "Invalid number",
  "Ungültiger Portfolio-Typ": "Invalid portfolio type",
  "Topf nicht gefunden": "Pot not found",
  "Ungültige Reihenfolge": "Invalid order",
  "Zu viele Töpfe": "Too many pots",
  "Quelle und Ziel sind gleich": "Source and destination are the same",
  "Ungültiger Betrag": "Invalid amount",
  "Konto nicht gefunden": "Account not found",
  "Nicht genug Guthaben in der Quelle": "Not enough money in the source",
  "Verschiebung nicht gefunden": "Transfer not found",
  "Rückgängig nicht möglich: Das Geld wurde bereits weiter verschoben.": "Cannot undo: the money has already been moved on.",
  "Rückgängig nicht möglich: Auf dem Konto liegt nicht mehr genug Guthaben.": "Cannot undo: the account no longer has enough balance.",
  "Kein Sparkonto-Portfolio": "Not a savings portfolio",
  "Portfolio nicht gefunden": "Portfolio not found",
  "Ungültiger Ticker für den Vergleichsindex": "Invalid ticker for the benchmark",
  "Ungültiges Intervall für die Kursaktualisierung": "Invalid price refresh interval",
  "Ungültige Kategorie": "Invalid category",
  "Posten nicht gefunden": "Item not found",
  "Stand nicht gefunden": "Balance not found",
  "Der letzte Stand kann nicht gelöscht werden – lösche stattdessen den Posten.": "The last balance cannot be deleted – delete the item instead.",
  "Ungültiger Rhythmus für Sicherungen": "Invalid backup frequency",
  "Anzahl Sicherungen: 1 bis 365": "Number of backups: 1 to 365",
  "Sicherung nicht gefunden": "Backup not found",
  "Kontoauszug nicht erkannt (Spalten 'Buchungsdatum', 'Buchungstext' und 'Betrag' fehlen).":
    "Bank statement not recognised (columns 'Buchungsdatum', 'Buchungstext' and 'Betrag' missing).",
  "Der Einrichtungscode ist falsch.": "The setup code is wrong.",
  "nicht signiert": "not signed",
  "Schlüssel nicht in allowed_signers": "key not in allowed_signers",
  "Schlüssel nicht erlaubt": "key not allowed",
  "Signatur gehört zu einer anderen Version": "signature belongs to a different version",
  "Zu viele gleichzeitige Anmeldeversuche – bitte kurz warten.": "Too many simultaneous sign-in attempts – please wait a moment.",
  "Das Passwort muss mindestens 8 Zeichen lang sein.": "The password must be at least 8 characters long.",
};
const EN_ERR_RX = [
  [/^Steuerfüsse konnten nicht geladen werden: /, "Tax rates could not be loaded: "],
  [/^Zeile (\d+): Betrag unlesbar$/, "Row $1: unreadable amount"],
  [/^Zeile (\d+): Datum unlesbar$/, "Row $1: unreadable date"],
  [/^Zeile (\d+): unvollständig$/, "Row $1: incomplete"],
  [/^Zeile (\d+): geplante Buchung übersprungen$/, "Row $1: scheduled booking skipped"],
  [/^Zeile (\d+): (.*) übersprungen \(kein Kauf\/Verkauf\)$/, "Row $1: $2 skipped (not a buy/sell)"],
  [/^Zeile (\d+): '(.*)' \(Wallet-Bewegung\) übersprungen$/, "Row $1: '$2' (wallet transfer) skipped"],
  [/^Devisentausch (.*) übersprungen$/, "Currency exchange $1 skipped"],
  [/^(\d+) Devisentausch-Buchungen übersprungen \(im Kaufkurs enthalten\)$/, "$1 currency exchange bookings skipped (included in the purchase price)"],
  [/^(\d+) Ein-\/Auszahlungen übersprungen \(das Depot rechnet mit Käufen und Verkäufen\)$/, "$1 deposits/withdrawals skipped (the portfolio is based on buys and sells)"],
  [/^Vesting (\S+) (\S+) \(bereits bei Zuteilung gezählt\)$/, "Vesting $1 $2 (already counted at award)"],
  [/^Zeile (\d+): Devisentausch übersprungen$/, "Row $1: currency exchange skipped"],
  [/^Zeile (\d+): Typ '(.*)' übersprungen$/, "Row $1: type '$2' skipped"],
  [/^Zeile (\d+): Menge fehlt$/, "Row $1: quantity missing"],
  [/^Zeile (\d+): Betrag fehlt$/, "Row $1: amount missing"],
  [/^Fehler (\d+)$/, "Error $1"],
  [/^GitHub antwortet mit Fehler (\d+)\.$/, "GitHub responded with error $1."],
  [/^GitHub nicht erreichbar: Das Zertifikat wurde auch von der Windows-Zertifikatsprüfung nicht anerkannt\. Bitte Datum\/Uhrzeit des Computers und die Internetverbindung prüfen \(z\.B\. Firmen-Proxy, Virenschutz\)\.(.*)$/, "GitHub not reachable: the certificate was not accepted by the Windows certificate check either. Please check the computer's date/time and the internet connection (e.g. company proxy, antivirus).$1"],
  [/^Download fehlgeschlagen: Das Zertifikat wurde auch von der Windows-Zertifikatsprüfung nicht anerkannt\. Bitte Datum\/Uhrzeit des Computers und die Internetverbindung prüfen \(z\.B\. Firmen-Proxy, Virenschutz\)\.(.*)$/, "Download failed: the certificate was not accepted by the Windows certificate check either. Please check the computer's date/time and the internet connection (e.g. company proxy, antivirus).$1"],
  [/^GitHub nicht erreichbar: (.*)$/, "GitHub not reachable: $1"],
  [/^Signaturprüfung fehlgeschlagen \((.*)\) – Update abgebrochen\. Erlaubte Schlüssel: (.*)$/, "Signature check failed ($1) – update cancelled. Allowed keys: $2"],
  [/^Download fehlgeschlagen \(Fehler (\d+)\)\.$/, "Download failed (error $1)."],
  [/^Download fehlgeschlagen: (.*)$/, "Download failed: $1"],
  [/^Zeile (\d+): (.*) \(Ein-\/Auszahlung\) übersprungen$/, "Row $1: $2 (deposit/withdrawal) skipped"],
  [/^(.*): (.*) \(Ein-\/Auszahlung\) übersprungen$/, "$1: $2 (deposit/withdrawal) skipped"],
  [/^(.*): kein Text im PDF \(gescannt\?\)$/, "$1: no text in PDF (scanned?)"],
  [/^(.*): Datum unlesbar$/, "$1: unreadable date"],
  [/^(.*): ungültige Zahl$/, "$1: invalid number"],
  [/^(.*): Anbieter nicht erkannt \(unterstützt: VIAC\)$/, "$1: provider not recognised (supported: VIAC)"],
  [/^(.*): Belegart nicht erkannt$/, "$1: document type not recognised"],
  [/^(.*): Datum nicht gefunden$/, "$1: date not found"],
  [/^(.*): (Börsenabrechnung|Ausschüttung|Zinsbeleg|Gebührenbeleg) nicht lesbar$/, "$1: $2 not readable"],
  [/^(.*): Börsenabrechnung ohne Betrag$/, "$1: trade confirmation without amount"],
  [/^(.*): Börsenabrechnung über CHF 0\.00 übersprungen$/, "$1: trade confirmation of CHF 0.00 skipped"],
  [/^(.*): Kontosaldierung ohne Zins\/Gebühr übersprungen$/, "$1: account closing without interest/fee skipped"],
  [/^(.*): Format nicht erkannt – CSV einzeln importieren und Spalten zuordnen$/, "$1: format not recognised – import the CSV on its own and map the columns"],
  [/^(.*): (Datei unlesbar|ZIP-Datei beschädigt)$/, "$1: file unreadable"],
  [/^Zu viele Dateien \(max\. (\d+)\)$/, "Too many files (max. $1)"],
];
function trErr(msg) {
  if (LANG !== "en" || !msg) return msg;
  if (EN_ERR[msg]) return EN_ERR[msg];
  for (const [rx, rep] of EN_ERR_RX) if (rx.test(msg)) return msg.replace(rx, rep);
  return msg;
}

/* Statische Texte im DOM übersetzen (und beim Zurückwechseln wiederherstellen) */
const ORIG_TEXT = new WeakMap();
const I18N_ATTRS = ["placeholder", "title", "aria-label", "label"];
function translateDom(root = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement?.closest("script, style, [data-i18n-skip]")) continue;
    if (!ORIG_TEXT.has(n)) {
      const key = n.nodeValue.trim();
      if (!key || !(key in EN)) continue;
      ORIG_TEXT.set(n, n.nodeValue);
    }
    const orig = ORIG_TEXT.get(n), key = orig.trim();
    n.nodeValue = LANG === "en" ? orig.replace(key, EN[key]) : orig;
  }
  for (const el of root.querySelectorAll("[placeholder], [title], [aria-label], optgroup[label]")) {
    for (const a of I18N_ATTRS) {
      const store = "i18n" + a.replace(/-./g, (m) => m[1].toUpperCase());
      if (!(store in el.dataset)) {
        const v = el.getAttribute(a);
        if (v == null || !(v in EN)) continue;
        el.dataset[store] = v;
      }
      el.setAttribute(a, LANG === "en" ? EN[el.dataset[store]] : el.dataset[store]);
    }
  }
  for (const el of root.querySelectorAll("[data-i18n-html]")) {
    if (!("i18nOrig" in el.dataset)) el.dataset.i18nOrig = el.innerHTML;
    el.innerHTML = LANG === "en" ? EN_HTML[el.dataset.i18nHtml] : el.dataset.i18nOrig;
  }
}

function setLang(lang) {
  LANG = lang === "en" ? "en" : "de";
  LOCALE = LANG === "en" ? "en-CH" : "de-CH";
  document.documentElement.lang = LANG;
  try { localStorage.setItem("fd-lang", LANG); } catch {}
  translateDom();
}
try { if (localStorage.getItem("fd-lang") === "en") setLang("en"); } catch {}
