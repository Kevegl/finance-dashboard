# Finanz-Dashboard

[English](README.md) | **Deutsch**

Schlankes, selbst gehostetes Portfolio-Dashboard – lokal auf deinem Computer (Windows, macOS, Linux)
oder auf einem eigenen Server bzw. im Proxmox-Homelab.
Importiert CSV-Exporte von **Relai** (Bitcoin), **Interactive Brokers** (ETFs/Aktien) und **Finpension Invest**,
PDF-Belege von Finpension
und VIAC (Säule 3a), Kontoauszüge von **Schweizer Banken** (Sparkonten mit Töpfen) sowie beliebige andere CSVs per
Spalten-Zuordnung.

- Keine externen Python-Pakete – nur Python 3 + SQLite
- Live-Kurse und Wechselkurse über Yahoo Finance (ohne API-Key), automatisch alle 4 h
- Bewertung in Basiswährung (Standard CHF), Kostenbasis nach Durchschnittskosten-Methode
- Duplikat-Erkennung: dieselbe Datei (oder IBKR-Statement + Flex Query) kann mehrfach importiert werden
- Hell/Dunkel-Modus, funktioniert auch auf dem Handy
- Sparkonten mit Töpfen: Kontoauszüge Schweizer Banken (z.B. ZKB, UBS, PostFinance, Raiffeisen, Will Be) importieren, Zinsen verfolgen und das Guthaben auf Töpfe verteilen
- Spartipps & Vorsorge: Steuer-Schätzung, 3a-Stand, FIRE-/Pensionsrechner und Fristen (Kanton Zürich)
- Rendite p.a. (zeitgewichtet und XIRR), Vergleich mit einem Index, Erträge pro Monat/Jahr und Nettovermögen inkl. Pensionskasse und Hypothek
- Automatische tägliche Sicherungen im Datenordner
- Jahresabschluss für die Steuererklärung, auf Wunsch mit der Kursliste der ESTV

Weitere Funktionen folgen, z.B. Importe von weiteren Brokern und 3a-Anbietern. Probleme oder Wünsche bitte als
[Issue](https://github.com/Kevegl/finance-dashboard/issues) melden, siehe [Probleme & Wünsche](#probleme--wünsche).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dunkel.png">
  <img src="docs/screenshots/dashboard-hell.png" alt="Übersicht des Finanz-Dashboards mit Gesamtwert, Wertentwicklung, Aufteilung und Positionen">
</picture>

<sub>Alle Werte in den Bildern sind erfunden (Beispieldaten aus <code>beispiel-csv/</code>).</sub>

## So funktioniert's

1. **Exporte herunterladen** – bei Relai, Interactive Brokers, Finpension oder VIAC die Transaktionen als CSV
   bzw. die PDF-Belege speichern, für Sparkonten den Kontoauszug aus dem E-Banking. Bei anderen Anbietern geht jede
   CSV-Datei.
2. **Importieren** – Datei ins Dashboard ziehen. Es erkennt den Anbieter, zeigt eine Vorschau und überspringt
   Einträge, die schon vorhanden sind. Erst mit dem Klick auf *Importieren* wird etwas gespeichert.
3. **Überblick behalten** – Kurse und Wechselkurse werden automatisch aktualisiert. Oben siehst du Gesamtwert
   (mit der Veränderung zum Vortag), investiertes Geld und Gewinn, darunter die Entwicklung über die Zeit, die
   Aufteilung und alle Positionen – jeweils mit der Kursveränderung der letzten 24 Stunden in Prozent.
   Bei jeder Position steht neben dem aktuellen Wert auch der Einkaufsbetrag (*Investiert*, inkl. Gebühren).
   In der Transaktionsliste zeigt die Spalte *Seit Kauf*, wie sich jeder Kauf seither entwickelt hat – in Prozent und als Betrag (inkl. Gebühren).
   Ab zwei Portfolios fasst der Reiter *Gesamt* alle zusammen: Gesamtwert, investiertes Geld, Gewinn und Verlauf.
   Mit dem Schalter neben jedem Portfolio blendest du es aus der Gesamtzahl aus; die Zahlen rechnen sich sofort neu,
   und die Auswahl bleibt gespeichert (auch für das [iPhone-Widget](#iphone-widget-scriptable)). Bei Sparkonten hat
   zusätzlich jeder [Topf](#sparkonten-und-töpfe) einen Schalter, z.B. für Geld, das jemand bei dir parkiert: Ein
   ausgeblendeter Topf zählt weder zum Wert noch zum eingezahlten Geld, im Verlauf ab dem Datum seiner Verschiebungen.
4. **Ziele setzen** – pro Position eine [Wunschanzahl](#wunschanzahl-ziel-pro-position) eintragen und sehen, was dir
   zum aktuellen Kurs noch fehlt. Für Sparkonten gibt es [Töpfe](#sparkonten-und-töpfe) mit Sparziel.

<table>
  <tr>
    <td width="62%" valign="top"><img src="docs/screenshots/import.png" alt="Import mit automatischer Erkennung und Vorschau"></td>
    <td valign="top"><img src="docs/screenshots/handy.png" alt="Dashboard auf dem Handy im dunklen Modus"></td>
  </tr>
  <tr>
    <td><b>Import:</b> Anbieter wird erkannt, Vorschau vor dem Speichern, Duplikate werden übersprungen.</td>
    <td><b>Handy:</b> passt sich an kleine Bildschirme an, hell oder dunkel.</td>
  </tr>
</table>

**Mehrere Portfolios und Säule 3a** – jedes Konto bekommt einen eigenen Reiter. Bei 3a-Konten rechnet das
Dashboard mit den Einzahlungen: *Selbst einbezahlt* gegenüber *Gesamtwert*, inklusive Kontoguthaben.

<img src="docs/screenshots/saeule-3a.png" alt="Säule-3a-Portfolio mit Einzahlungen und Wertentwicklung">

**Sparkonten und Töpfe** – Kontoauszüge von ZKB, UBS, PostFinance, Raiffeisen, Will Be und weiteren Banken
importieren, die Zinsen als Wertentwicklung verfolgen und das Guthaben auf Töpfe wie „Notgroschen“ oder „Ferien“
verteilen – mit Sparziel und Fortschritt, auch über mehrere Konten hinweg. [Mehr dazu](#sparkonten-und-töpfe)

<img src="docs/screenshots/sparkonten.png" alt="Sparkonten-Portfolio mit Töpfen, Sparzielen und zwei Konten">

**Rendite & Nettovermögen** – zeitgewichtete Rendite und deine persönliche Rendite (XIRR) pro Jahr, Vergleich mit
einem Index wie dem Welt-ETF `VT`, Dividenden und Zinsen pro Monat sowie dein Nettovermögen inklusive Pensionskasse
und Hypothek. [Mehr dazu](#rendite-erträge-und-vergleichsindex)

<img src="docs/screenshots/rendite.png" alt="Rendite pro Jahr mit Vergleichsindex, Erträge pro Monat und Nettovermögen">

**Spartipps & Vorsorge** (Knopf *Vorsorge* oben) – Fristen der nächsten Monate, wie viel 3a-Einzahlungen und
PK-Einkäufe an Steuern sparen und wie deine Gemeinde im Vergleich steht. Der Reiter *FIRE & Pension* beantwortet eine
Frage: Mit welchem Alter kannst du aufhören zu arbeiten? Die Angaben im Profil werden nur in deinem Dashboard
gespeichert.

<img src="docs/screenshots/spartipps.png" alt="Ansicht Spartipps & Vorsorge mit 3a-Stand, Fristen, Steuern und Gemeindevergleich">

<img src="docs/screenshots/fire.png" alt="FIRE & Pension: Regler für das Ausstiegsalter und Vermögensverlauf nach Alter">

**Einstellungen → Programm und Updates** – zeigt Version und Datenordner, prüft täglich auf neue Versionen und
installiert sie per Klick. Startet eine neue Version nicht, kehrt das Dashboard automatisch zur bisherigen zurück.

<img src="docs/screenshots/einstellungen.png" width="640" alt="Einstellungen mit Programm-Infos und Update-Prüfung">

## Welche Variante passt zu mir?

| Du hast …                                   | Empfehlung                                                   | Updates                         |
|---------------------------------------------|--------------------------------------------------------------|---------------------------------|
| einen Windows-PC oder Mac, keine Technik-Lust | [**Programm** herunterladen](#programm-windows--mac)         | per Klick im Dashboard          |
| Windows, Mac oder Linux mit Python           | [**Python-Variante**](#python-variante-windows-mac-linux)    | per Klick im Dashboard          |
| ein NAS (Synology, QNAP), Raspberry Pi, Docker | [**Docker**](#docker-nas-raspberry-pi)                       | `docker compose pull`           |
| einen Proxmox-Server / Linux-Server          | [**Proxmox (LXC)**](#installation-auf-proxmox-lxc)           | per Klick im Dashboard          |

Bei den ersten beiden Varianten läuft das Dashboard nur auf deinem Computer (`http://127.0.0.1:8765`) und ist
im Netzwerk nicht erreichbar. Sie brauchen weder eine Installation noch Administratorrechte. Server und Docker
sind dafür auch vom Handy aus erreichbar, zu Hause oder per VPN.

## Programm (Windows & Mac)

1. Auf GitHub unter [**Releases**](https://github.com/Kevegl/finance-dashboard/releases/latest) die passende Datei
   herunterladen:
   - Windows: `FinanzDashboard-<version>-windows-x64.zip`
   - Mac mit Apple-Chip (M1 oder neuer): `FinanzDashboard-<version>-macos-arm64.zip`. Für ältere Intel-Macs
     die [Python-Variante](#python-variante-windows-mac-linux) verwenden.
2. Die ZIP-Datei entpacken, z.B. in *Dokumente* (Windows) bzw. in *Programme* (Mac).
3. **Starten:**
   - Windows: `FinanzDashboard.exe` doppelklicken. Beim ersten Start warnt Windows («Der Computer wurde durch
     Windows geschützt»), weil das Programm nicht kostenpflichtig signiert ist. Klicke dann auf
     *Weitere Informationen → Trotzdem ausführen*.
   - Mac: `FinanzDashboard.app` mit *Rechtsklick → Öffnen* starten. Erscheint stattdessen nur eine Warnung:
     *Systemeinstellungen → Datenschutz & Sicherheit → Dennoch öffnen*. Das ist nur beim ersten Mal nötig.
4. Der Browser öffnet sich. Beim ersten Aufruf legst du Benutzername und Passwort fest.

Solange das Dashboard läuft, zeigt ein kleines **Statusfenster** «Finanz-Dashboard – Läuft auf diesem Computer»
mit den Knöpfen *Im Browser öffnen* und *Beenden*. Es bleibt in der Taskleiste bzw. im Dock, auch wenn du den
Browser schliesst, und lässt sich minimieren. Schliesst du das Fenster, wird das Dashboard beendet. Beenden geht
auch im Dashboard unter *Einstellungen → Updates → Dashboard beenden*. Klickst du das Programm erneut an, während
es schon läuft, öffnet sich nur der Browser. Meldungen zur Fehlersuche stehen in `local/launcher.log` im
Datenordner (siehe unten).

## Python-Variante (Windows, Mac, Linux)

1. **Python 3.10 oder neuer** installieren, falls noch nicht vorhanden:
   [python.org/downloads](https://www.python.org/downloads/). Unter Windows dabei *Add python.exe to PATH* anhaken.
   Unter Linux ist Python meist schon installiert.
2. Auf GitHub unter [**Releases**](https://github.com/Kevegl/finance-dashboard/releases/latest) bei der neuesten
   Version *Source code (zip)* herunterladen und entpacken.
3. **Starten** per Doppelklick:
   - Windows: `start.bat`
   - macOS: `start.command`. Beim ersten Mal *Rechtsklick → Öffnen*, weil die Datei aus dem Internet stammt.
   - Linux: `./start.sh` im Terminal

   Es öffnen sich ein Konsolenfenster, das kleine Statusfenster (wie beim Programm, siehe oben) und der Browser.
   Unter Linux erscheint das Statusfenster nur, wenn `python3-tk` installiert ist, sonst bleibt nur die Konsole.

**Beenden:** *Beenden* im Statusfenster, *Einstellungen → Updates → Dashboard beenden* oder `Strg+C` im
Konsolenfenster.

### Daten, Updates und Passwort (Programm und Python-Variante)

**Deine Daten** liegen getrennt vom Programm im Benutzerprofil. Programm und Python-Variante benutzen
denselben Ordner, du kannst also jederzeit wechseln:

| System  | Datenordner |
|---------|-------------|
| Windows | `%LOCALAPPDATA%\FinanzDashboard` |
| macOS   | `~/Library/Application Support/FinanzDashboard` |
| Linux   | `~/.local/share/finanz-dashboard` |

Den Programm- bzw. Download-Ordner kannst du jederzeit löschen oder ersetzen, deine Daten bleiben erhalten.
Lade trotzdem ab und zu unter *Einstellungen → Daten → Sicherung* eine Sicherung herunter.
Mit der Umgebungsvariable `FD_DATA_DIR` lässt sich ein anderer Datenordner wählen, mit `FD_PORT` ein anderer Port.

**Updates:** Das Dashboard prüft einmal täglich bei GitHub, ob es eine neue Version gibt. Ein Punkt am Zahnrad
zeigt an, dass ein Update bereitliegt.
- Installiert wird nur auf Klick unter *Einstellungen → Updates*. Das Dashboard lädt die neue Version in den
  Datenordner, startet neu und prüft, ob sie läuft. Startet sie nicht, kehrt es automatisch zur bisherigen
  Version zurück. Zusätzlich gibt es den Button *Vorherige Version wiederherstellen*.
- Lädst du von Hand einen neueren Download herunter, wird automatisch dieser verwendet.

**Passwort vergessen?** Ein neues Passwort legst du mit deinem **Wiederherstellungscode** fest
(siehe [Sicherheit](#sicherheit)): auf der Anmeldeseite *Passwort vergessen?* wählen oder im **Statusfenster**
*Passwort vergessen …* → *Mit Wiederherstellungscode …*.

Ohne Wiederherstellungscode bleibt nur ein **Neubeginn**: Statusfenster → *Passwort vergessen …* → *Neu beginnen –
alle Daten löschen …* und mit `ENTFERNEN` bestätigen. Alle Portfolios, Transaktionen und Einstellungen werden endgültig
gelöscht, danach startet ein leeres Dashboard. So kann niemand, der an deinem entsperrten Computer sitzt, deine Daten
mit einem eigenen Passwort öffnen.

> Wirksamen Schutz vor Personen mit Zugang zu deinem Computer bietet dein Computer-Konto: Bildschirm sperren,
> Windows-/macOS-Passwort oder Windows Hello/Touch ID verwenden und die Laufwerksverschlüsselung (BitLocker/FileVault)
> einschalten.

## Docker (NAS, Raspberry Pi)

Fertiges Image für amd64 und arm64 (Raspberry Pi 4/5, die meisten NAS): `ghcr.io/kevegl/finance-dashboard`.
Lade [`docker-compose.yml`](docker-compose.yml) herunter und starte es:

```bash
docker compose up -d
```

Danach ist das Dashboard unter `http://<Adresse-des-Geräts>:8080` erreichbar. Auf einem Synology-NAS geht das
auch über *Container Manager → Projekt → Erstellen* mit dieser Datei. Die Daten liegen im Volume `fd-data`.
Für die Ersteinrichtung braucht es den **Einrichtungscode** aus dem Protokoll des Containers:
`docker logs finance-dashboard` (Zeile «Einrichtungscode für die Ersteinrichtung: XXXX-XXXX»).

**Updates:** Das Dashboard zeigt unter *Einstellungen → Updates* an, wenn es eine neue Version gibt. Installiert
wird mit:

```bash
docker compose pull && docker compose up -d
```

Alternativ automatisch mit [Watchtower](https://containrrr.dev/watchtower/).

Docker läuft ohne HTTPS. Mach es deshalb nur im Heimnetz oder per VPN erreichbar und richte keine
Portweiterleitung im Router ein. Passwort vergessen: auf der Anmeldeseite mit dem Wiederherstellungscode
(siehe [Sicherheit](#sicherheit)) oder, ohne Code, mit:

```bash
docker exec finance-dashboard python3 server.py --reset-password
```

## Installation auf Proxmox (LXC)

1. **Container anlegen** (auf dem Proxmox-Host, Debian-12-Template):
   ```bash
   pveam update && pveam download local debian-12-standard_12.7-1_amd64.tar.zst
   ID=120   # freie Container-ID auf deinem Proxmox-Host
   pct create $ID local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst \
     --hostname finance --cores 1 --memory 512 --rootfs local-lvm:4 \
     --net0 name=eth0,bridge=vmbr0,ip=dhcp --unprivileged 1 --features nesting=1 --start 1
   ```
   (ID, Storage und Template-Version an dein System anpassen – `pveam available | grep debian` zeigt die aktuelle Version.)

2. **Code holen** und installieren (im Container):
   ```bash
   pct enter $ID
   apt update && apt install -y git
   git clone https://github.com/Kevegl/finance-dashboard.git /root/finance-dashboard
   cd /root/finance-dashboard && bash install.sh
   ```

3. Im Browser öffnen: `https://<IP-des-Containers>:8080` (Zertifikatswarnung einmalig bestätigen)

### Einstellungen
In `/etc/finance-dashboard.env`, danach `systemctl restart finance-dashboard`:

| Variable | Bedeutung | Standard |
|---|---|---|
| `FD_PORT` | Port | `8080` |
| `FD_BASE_CCY` | Start-Basiswährung (danach in den Einstellungen änderbar) | `CHF` |
| `FD_PRICE_TTL` | Standard-Intervall der Kurs-Aktualisierung in Sekunden (pro Benutzer in den Einstellungen 15 Min. – 4 Std. wählbar) | `14400` |

**Sicherheit:** `install.sh` aktiviert automatisch **HTTPS** (selbstsigniertes Zertifikat). Beim **ersten Aufruf** legst du im Browser Benutzername und Passwort fest; dafür braucht es den **Einrichtungscode**, den `install.sh` am Ende anzeigt (auch in `/var/lib/finance-dashboard/setup-code.txt` und `journalctl -u finance-dashboard`) (gespeichert als PBKDF2-Hash, Anmeldung per sicherem Sitzungs-Cookie, 30 Tage gültig). Passwort ändern, andere Geräte abmelden und CSV-Export findest du unter **Einstellungen** (Zahnrad oben rechts). Nach 5 falschen Passwörtern wird die IP 15 Minuten gesperrt.
Passwort vergessen: auf der Anmeldeseite mit dem Wiederherstellungscode. Ohne Code im Container
`cd /opt/finance-dashboard/app && FD_DATA_DIR=/var/lib/finance-dashboard python3 server.py --reset-password`, danach
erscheint wieder die Ersteinrichtung. Weitere Schutzmassnahmen stehen unter [Sicherheit](#sicherheit).
Von aussen nur über VPN (WireGuard/Tailscale) erreichbar machen, keine Portweiterleitung im Router.

**Sicherung:** Unter *Einstellungen → Daten → Sicherung & Wiederherstellung* lädst du eine JSON-Datei mit allen Portfolios, Transaktionen, Töpfen, Ticker-Einstellungen und der Kurshistorie herunter (ohne Passwort). Nach einer Neuinstallation: Zugang einrichten → Sicherung wiederherstellen. Zusätzlich empfohlen: den Container in den Proxmox-Backup-Job aufnehmen.

**Mehrere Portfolios:** Über die Tabs oben im Dashboard (+ = neues Portfolio, Doppelklick = umbenennen). Jedes Portfolio hat eigene Transaktionen und Importe; verwalten/löschen unter *Einstellungen → Portfolios*. Beim Anlegen wählst du die Art: *Normales Portfolio* (Aktien, ETFs, Krypto), *Säule 3a / Vorsorgekonto* (rechnet mit den Einzahlungen) oder *Sparkonten mit Töpfen*.

**Update:** am einfachsten im Dashboard unter *Einstellungen → Updates* (siehe unten). Alternativ im Container: `cd /root/finance-dashboard && git pull && bash install.sh` (Daten und Einstellungen bleiben erhalten – sie liegen ausserhalb des Repos in `/var/lib/finance-dashboard` und `/etc/finance-dashboard.env`).

## Updates im Dashboard (Proxmox)

Wurde das Dashboard per `git clone` installiert, richtet `install.sh` zusätzlich einen kleinen Update-Dienst ein.
Unter *Einstellungen → Updates* siehst du dann die installierte Version, ob es eine neue gibt (mit Änderungsliste)
und kannst sie per Klick installieren. Ein Punkt am Zahnrad zeigt an, dass ein Update bereitliegt.

- **Tägliche Prüfung:** Ein systemd-Timer prüft einmal am Tag, ob es eine neue Version gibt. Installiert wird nur auf Klick.
- **Kanal:** Umstellen unter *Einstellungen → Updates* (Administrator) oder über `FD_UPDATE_CHANNEL` in
  `/etc/finance-dashboard.env`. Mit `release` gibt es nur veröffentlichte
  Versionen (Git-Tags `v1.2.3`). Das ist der Standard bei Neuinstallationen. Mit `main` ist jeder neue Commit ein
  Update. Ohne Eintrag gilt `main`, so verhalten sich bestehende Installationen wie bisher.
- **Sicherheit:** Das Dashboard läuft als eingeschränkter Benutzer und schreibt beim Klick nur eine Auftragsdatei.
  Ausgeführt wird sie vom root-Dienst `finance-dashboard-update`, der ausschliesslich `check`, `update`, `rollback` und den
  Kanalwechsel akzeptiert, nur Fast-Forward-Updates aus dem eigenen Repository holt und lokale Änderungen nie überschreibt.
- **Signaturprüfung (empfohlen):** Weil `install.sh` beim Update als root läuft, könnte ein fremder Push auf GitHub
  (gestohlenes Konto oder Token) Code im Container ausführen. Auf dem Kanal `release` installiert der
  Dienst darum nur signierte Versionen, sobald ein Schlüssel hinterlegt ist – siehe [Signierte Updates](#signierte-updates).
  Ohne Schlüssel schützt nur dein GitHub-Konto: Schalte dort die Zwei-Faktor-Anmeldung ein.
- **Automatischer Rollback:** Antwortet das Dashboard nach dem Update nicht, wird die vorherige Version wiederhergestellt.
  Zusätzlich gibt es den Button *Vorherige Version wiederherstellen*.
- Im Container von Hand: `finance-dashboard-update check | update | rollback | channel-release | channel-main`, Status in
  `/var/lib/finance-dashboard-update/status.json`, Timer: `systemctl list-timers finance-dashboard-update-check.timer`.

### Signierte Updates

Auf dem Kanal `release` läuft die Prüfung automatisch, sobald in der Datei [`release_signers`](release_signers) im
Repository ein öffentlicher Schlüssel steht:

1. **Signieren:** Beim Veröffentlichen setzt der Workflow `sign.yml` neben `v1.2.3` ein signiertes Tag `signed/v1.2.3`
   auf denselben Commit. Den privaten Schlüssel kennt nur GitHub (Secret `RELEASE_SIGNING_KEY`).
2. **Schlüssel verteilen:** `install.sh` kopiert `release_signers` nach `/etc/finance-dashboard/`. Im Container ist
   nichts einzurichten. Die erste Version mit Schlüssel wird noch ungeprüft übernommen, ab dann gilt die Prüfung.
3. **Prüfen:** Vor jeder Installation kontrolliert der Update-Dienst Schlüssel, Versionsnamen und Commit. Fehlt die
   Signatur oder passt sie nicht, zeigt *Einstellungen → Updates* «Nicht installierbar» und nichts wird ausgeführt.

**Einmalige Einrichtung** (nur für den Betreiber des Repositorys, auch bei einem eigenen Fork):

1. Auf dem eigenen Computer einen Schlüssel erzeugen und bei der Frage nach der Passphrase zweimal nur Enter drücken
   (der Workflow kann kein Passwort eingeben):

   ```bash
   ssh-keygen -t ed25519 -C "finance-dashboard release" -f finance_release
   ```

2. Auf GitHub unter *Settings → Environments* die Umgebung `release-signing` anlegen. *Required reviewers* einschalten
   und dich selbst eintragen: Dann wartet jede Signatur auf deine Freigabe. Unter *Deployment branches and tags* nur
   Tags `v*` zulassen.
3. In dieser Umgebung das Secret `RELEASE_SIGNING_KEY` mit dem ganzen Inhalt der Datei `finance_release` anlegen
   (nicht als allgemeines Repository-Secret, sonst greift die Freigabe nicht).
4. Den Inhalt von `finance_release.pub` als neue Zeile in `release_signers` eintragen und committen:

   ```
   release namespaces="git" ssh-ed25519 AAAA…dein-öffentlicher-Schlüssel… finance-dashboard release
   ```

5. Die Datei `finance_release` sicher aufbewahren (Passwortmanager) und vom Computer löschen.

Wovor das schützt: Ein gestohlenes Token oder ein fremder Push kann ohne deine Freigabe keine gültige Version
veröffentlichen. Wer dein ganzes GitHub-Konto übernimmt, kann auch die Freigabe erteilen. Darum die
Zwei-Faktor-Anmeldung einschalten oder die eigene Liste unten mit einem Schlüssel verwenden, der nie auf GitHub liegt.

**Schlüssel wechseln:** den neuen als zweite Zeile in `release_signers` ergänzen und noch ein Release mit dem alten
Schlüssel signieren. Erst danach das Secret tauschen und die alte Zeile entfernen. Wer dieses Zwischen-Release
überspringt, muss einmal von Hand aktualisieren (`git pull && bash install.sh`).

**Kanal `main`:** Die mitgelieferte Liste gilt hier nicht, weil einzelne Commits nicht signiert werden. Unter
*Einstellungen → Updates* auf den Kanal «Releases» wechseln, oder im Container:

```bash
finance-dashboard-update channel-release
```

**Eigene Schlüsselliste (strenger, optional):** Steht in `/etc/finance-dashboard/allowed_signers` ein Schlüssel, gilt nur
diese Liste, und zwar für beide Kanäle; Updates ändern sie nie. Damit lassen sich Tags auf dem eigenen Computer
signieren (`git config gpg.format ssh`, `git config user.signingkey …`, `git tag -s v1.2.3 -m "…"`). Auf dem Kanal
`main` muss der neueste Commit signiert sein. Anderer Pfad: `FD_UPDATE_SIGNERS=/pfad/zur/datei` in
`/etc/finance-dashboard.env`. Benötigt wird git 2.34 oder neuer (ab Debian 12).

Hinweis: Die Prüfung betrifft die Proxmox-Installation mit Update-Dienst. Programm, Python-Variante und Docker laden
Releases über HTTPS direkt von GitHub.

**Privates Repository** (nur bei einem eigenen, privaten Fork): Der Container braucht einen Lesezugriff, am besten einen Deploy Key:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/finance_deploy -N "" -C "finance-lxc"
printf 'Host github.com\n  IdentityFile ~/.ssh/finance_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
cat ~/.ssh/finance_deploy.pub   # auf GitHub: Repo → Settings → Deploy keys → Add (ohne Schreibzugriff)
git clone git@github.com:Kevegl/finance-dashboard.git /root/finance-dashboard
```

## CSV exportieren

**Relai:** App → *Transaktionen* → Pfeil oben rechts → Zeitraum wählen → Format *CSV*.
Käufe und Verkäufe werden übernommen; Auszahlungen in die eigene Wallet werden übersprungen (der BTC gehört dir ja weiterhin).

**Interactive Brokers** – zwei Varianten, beide werden automatisch erkannt:
- *Activity Statement*: Client Portal → Performance & Berichte → Kontoauszüge → *Aktivität* → Zeitraum wählen → Format **CSV**. Enthält auch Dividenden und die Börse (für automatische Kurs-Ticker).
- *Flex Query*: Performance & Berichte → Flex Queries → Aktivität-Flex-Query mit Sektion *Trades* (Felder u.a. Symbol, TradeDate, Quantity, TradePrice, CurrencyPrimary, IBCommission, Buy/Sell, ListingExchange) → Format CSV.

Tipp: Bei IBKR das Statement für ein ganzes Jahr bzw. seit Kontoeröffnung exportieren. Devisentausch-Trades (z.B. CHF→USD) werden übersprungen.

**Andere Anbieter** (Swissquote, PostFinance, Yuh, …): Im Import-Dialog *Anderer Anbieter* wählen und die Spalten (Datum, Asset, Menge, Kurs, Betrag …) zuordnen.

**Kontoauszug einer Bank** (Sparkonto): Im E-Banking das Konto öffnen → Kontobewegungen bzw. Umsätze → Zeitraum wählen
→ als **CSV** exportieren (bei manchen Banken heisst das Format auch *Excel/CSV*). Dann in ein Portfolio der Art
*Sparkonten mit Töpfen* importieren – siehe [Sparkonten und Töpfe](#sparkonten-und-töpfe).

## Kurse & Ticker
Beim Import wird der Yahoo-Ticker automatisch gesetzt, wenn möglich (BTC → `BTC-CHF`, IBKR mit Börse LSE → `VWRA.L`, SIX → `CHSPI.SW` …).
Fehlt ein Ticker, wird mit dem letzten Kaufkurs bewertet – ein Hinweis erscheint oben. Klick auf die Position, um den Ticker zu setzen oder einen manuellen Kurs einzutragen.
Endungen: `.SW` SIX, `.L` London, `.DE` Xetra, `.AS` Amsterdam, `.PA` Paris, ohne Endung = USA.

Die Spalte *24h* zeigt die Veränderung gegenüber dem vorherigen Schlusskurs (in Kurswährung). Vor Handelsbeginn und
am Wochenende ist das die Veränderung des letzten Handelstags. Die Zahl unter *Gesamtwert* vergleicht ebenso den
letzten Kurs mit dem des vorherigen Handelstags («zum Vortag»); Ein- und Auszahlungen zählen nicht mit. Fonds der
Säule 3a haben oft nur einen, verzögert veröffentlichten Kurs pro Handelstag.

**Automatische Aktualisierung:** Unter *Einstellungen → Allgemein* lässt sich wählen, wie oft der Server die Kurse
holt: alle 15 oder 30 Minuten, jede Stunde oder alle 4 Stunden (Standard, bzw. `FD_PRICE_TTL`). Aktien, ETFs und
Indizes werden nur während der Börsenzeiten abgefragt und einmal kurz nach Börsenschluss (Schlusskurs); abends und am
Wochenende ruhen sie. Krypto und Devisen folgen immer dem Intervall, Fonds mit einem Kurs pro Tag werden höchstens
zweimal täglich abgefragt. Bremst Yahoo mit «429 Too Many Requests», pausiert die automatische Aktualisierung
(10 Minuten, bei Wiederholung länger, höchstens 3 Stunden). Ein offenes Dashboard lädt die Anzeige alle 5 Minuten
nach. Der Knopf *Kurse aktualisieren* oben holt jederzeit sofort alle Kurse. Yahoo nennt kein offizielles Limit; mit einigen
Dutzend Tickern alle 15 Minuten bleibt man weit unter den bekannten Erfahrungswerten. Kürzer lohnt sich kaum, weil
Yahoo Kurse der SIX etwa 15 Minuten verzögert liefert.

Der Container braucht dafür Internetzugang zu `query1.finance.yahoo.com`.

## Rendite, Erträge und Vergleichsindex

Unter dem Verlauf zeigt die Karte **Rendite & Erträge** (in jedem Portfolio und im Reiter *Gesamt*):

- **Deine Rendite pro Jahr** (XIRR, geldgewichtet) – deine persönliche Jahresrendite: Sie berücksichtigt, wann du wie
  viel investiert hast. Wer vor einem Anstieg viel einzahlt, liegt hier höher als bei der Rendite der Anlagen.
- **Rendite der Anlagen pro Jahr** (zeitgewichtet) – wie sich das angelegte Geld entwickelt hat, ohne Einfluss von Ein-
  und Auszahlungen. So rechnen auch Fonds und Indizes; die Zahl ist darum direkt vergleichbar.
- **Warum unterscheiden sich die Prozentzahlen?** – erklärt die Zahlen anhand deines Portfolios.
- **Pro Jahr** – Gewinn in Franken (Wertveränderung ohne Ein- und Auszahlungen) und Rendite jedes Kalenderjahres.
- **Erträge** – Dividenden und Zinsen pro Monat (letzte 24 Monate) oder pro Jahr als Säulen, nach Quellen- bzw.
  Verrechnungssteuer, dazu die Summe der letzten 12 Monate.

Unter einem Jahr Laufzeit wird nicht auf ein Jahr hochgerechnet, sondern die Rendite seit Beginn gezeigt. Über dem
Verlauf steht zudem die zeitgewichtete Rendite des gewählten Zeitraums (1M … Max).

**Verlauf ablesen:** Beim Überfahren zeigt die Karte Wert, Gewinn und investiertes Geld des Tages. Ziehen mit gedrückter
Maustaste (am Handy zwei Finger) misst Gewinn und Rendite zwischen zwei Tagen, ohne Ein- und Auszahlungen. Mit der
Tastatur: Pfeiltasten für den Tag, zusammen mit der Umschalttaste für einen Zeitraum.

**Vergleichsindex:** Unter *Einstellungen → Allgemein* einen Yahoo-Ticker eintragen, z.B. `VT` (Vanguard Total World),
`URTH` (MSCI World) oder `CHSPI.SW` (SPI). Der Verlauf zeigt dann eine dritte Linie: was du hättest, wenn du dieselben
Beträge an denselben Tagen in diesen Index investiert (und wieder entnommen) hättest – umgerechnet in deine
Basiswährung. Die Rendite-Karte zeigt die Rendite des Index pro Jahr und insgesamt. Am besten einen thesaurierenden
bzw. breiten ETF wählen; reine Indizes wie `^SSMI` enthalten keine Dividenden. Ob es für den Ticker Kurse gibt, steht
direkt am Feld.

## Nettovermögen

Im Reiter *Gesamt* erfasst die Karte **Weitere Posten** Vermögen ausserhalb der Portfolios und Schulden; das
**Nettovermögen** steht danach als Hauptzahl oben, mit seiner Zusammensetzung: z.B. Pensionskasse (Betrag vom Vorsorgeausweis), Immobilie, ein weiteres Konto oder Fahrzeug, und als Schulden
Hypothek, Kredit oder Leasing. Die Beträge trägst du selbst ein (*+ Posten*); mit einem neuen Stand und Datum
bleibt der Verlauf erhalten, und die Liste zeigt die Veränderung seit dem letzten Stand. Ausgeblendete Portfolios und
Töpfe zählen auch hier nicht mit. Wer nur ein Portfolio hat, erfasst den ersten Posten unter
*Einstellungen → Allgemein → Portfolios*; danach erscheint der Reiter *Gesamt*.

## Jahresabschluss für die Steuererklärung

Der Knopf *Steuern* oben (oder `#/steuern`) zeigt pro Jahr eine Ausfüllhilfe fürs Wertschriftenverzeichnis: jede
Position mit Anzahl, Kurs per 31.12., Steuerwert, Ertrag A (mit Verrechnungssteuer), Ertrag B (ohne) und
ausländischer Quellensteuer, dazu die Totale, **CSV** und **Drucken**. Solange das Jahr läuft, steht *vorläufig* dabei.
Die Basiswährung muss CHF sein.

- **Wem gehört was?** Pro Portfolio *Ich*, *Partner:in* oder *Gemeinsam 50/50*, bei Säule 3a pro Konto. Oben wählst
  du, für wen die Erklärung ist (*Beide zusammen* für eine gemeinsame Erklärung).
- **Abwählen:** Positionen und Spartöpfe lassen sich aus der Erklärung nehmen, z.B. Geld, das jemand anderem gehört.
  Sie bleiben unter *Nicht enthalten* mit Grund sichtbar.
- **Säule 3a** zählt nicht zum Vermögen: Es erscheinen nur die Einzahlungen des Jahres für den Abzug.
- **Kursliste der ESTV:** Bei [ICTax](https://www.ictax.admin.ch/extern/en.html#/xml) die vollständige Liste
  (*Initial*, XML als ZIP) herunterladen und hochladen; der Link steht auch in der Ansicht. Dann kommen Steuerwerte und Erträge, auch von thesaurierenden Fonds, aus der
  amtlichen Liste; kapitalgewinnartige Ausschüttungen zählen nicht. Abgeglichen wird über die ISIN. Bei IBKR liest
  der Import sie aus dem Activity Statement; fehlt sie, trägst du sie in der Ansicht ein (oder lädst den Kontoauszug
  nochmals hoch, die Vorschau genügt). Die Liste wird im Folgejahr noch aktualisiert, neu einlesen geht jederzeit.
- **Grenzen:** eine Ausfüllhilfe, kein amtlicher Steuerauszug. Bargeld auf Brokerkonten erfasst das Dashboard bei
  normalen Portfolios nicht. Wahldividenden, noch nicht festgelegte Erträge und Titel, die in Prozent notiert sind,
  werden zum Prüfen markiert.

## Automatische Sicherungen

Das Dashboard legt **täglich** eine Sicherung im Datenordner ab (Unterordner `backups`, bei weiteren Benutzern
`users/u<Nummer>-backups`) und behält die neuesten 14. Rhythmus (täglich, wöchentlich, aus) und Anzahl stellst du unter
*Einstellungen → Daten → Automatische Sicherungen* ein; dort lassen sich die Sicherungen auch herunterladen, direkt
wiederherstellen oder löschen, und *Jetzt sichern* legt sofort eine an. Vor jeder Wiederherstellung (auch aus einer
hochgeladenen Datei) sichert das Dashboard den bisherigen Stand. Eine kleinere Anzahl löscht die ältesten automatischen
Sicherungen sofort, das Dashboard fragt vorher nach. Die Dateien sind komprimiertes JSON
(`.json.gz`) im selben Format wie *Sicherung herunterladen*. Da sie auf demselben Gerät liegen, ersetzen sie keine
Sicherung an einem anderen Ort (z.B. Proxmox-Backup des Containers oder ab und zu eine heruntergeladene Datei).

## Wunschanzahl (Ziel pro Position)
Position anklicken → *Wunschanzahl* eintragen, z.B. 1 BTC oder 100 Anteile VWRA. Schon beim Tippen zeigt der Dialog,
wie viel noch fehlt und was das zum aktuellen Kurs kostet. In der Tabelle *Positionen* erscheint dann die Spalte
*Bis Ziel* mit dem fehlenden Betrag, der fehlenden Menge und dem Fortschritt; darunter die Kosten bis zu allen Zielen.
Gebühren sind nicht eingerechnet. Das Ziel gilt pro Portfolio; Feld leeren = Ziel entfernen.

## Sparkonten und Töpfe
Für Sparkonten ein Portfolio der Art **Sparkonten mit Töpfen** anlegen (Tab *+* oder *Einstellungen → Portfolios*).

- **Import:** Den Kontoauszug im E-Banking als CSV exportieren und importieren – Bank und Spalten werden automatisch
  erkannt. Unterstützt sind **Will Be, ZKB, UBS** (deutsches und neueres englisches Format), **PostFinance,
  Raiffeisen, Migros Bank, Valiant, Neon, Yuh, BCV, BEKB und BancaStato**; andere Banken funktionieren meist auch,
  sofern die Datei Spalten wie *Datum*, *Buchungstext* und *Betrag* bzw. *Belastung*/*Gutschrift* hat (deutsch,
  französisch, italienisch oder englisch, auch mit Vorspann-Zeilen). Im Import-Dialog steht der *Name des
  Sparkontos* (leer = Name der Bank); so lassen sich mehrere Sparkonten im selben Portfolio führen. Gutschriften
  werden zu Einzahlungen, Belastungen zu Auszahlungen, Zinsabschlüsse zu Zinsen, Kontoführungsgebühren zu Gebühren
  und die Verrechnungssteuer wird abgezogen. Name und Adresse aus mehrzeiligen Buchungstexten werden nicht
  gespeichert. Einzahlungen von Hand: *+ Transaktion*, Typ *Einzahlung*, Asset = Name des Kontos.
  Beispieldateien mit erfundenen Werten: `beispiel-csv/sparkonto_*.csv`. Die Formate stammen aus öffentlichen
  Open-Source-Parsern und konnten nicht bei jeder Bank mit einem echten Export geprüft werden – falls ein Auszug
  nicht erkannt wird, bitte ein [Issue](https://github.com/Kevegl/finance-dashboard/issues) mit der Kopfzeile (ohne
  Beträge) eröffnen.
- **Wertentwicklung:** wie bei der Säule 3a – Gesamtwert, *Selbst einbezahlt*, *Gewinn seit Beginn* (= Zinsen minus
  Gebühren) und der Verlauf über die Zeit. Jedes Konto erscheint als eigene Position mit seinem Zins.
- **Töpfe:** Mit *+ Topf* z.B. „Notgroschen“, „Ferien“ oder „Auto“ anlegen, optional mit Sparziel und
  Fortschrittsbalken. Mit Sparziel und *Ziel erreichen bis* zeigt der Topf die nötige Sparrate pro Monat (fehlender
  Betrag durch die vollen Monate bis zum Datum, aufgerundet); pro Topf ausschaltbar. Über den Töpfen steht die
  Summe der angezeigten Raten. Mit *Geld verschieben* (bzw. *+ Einlegen* / *− Entnehmen* am Topf) einen Betrag eines Kontos
  aus „nicht zugeteilt“ in einen Topf, zwischen Töpfen oder zurück verschieben. Ein Topf kann Geld von mehreren Konten
  enthalten. Das Geld bleibt auf dem Konto – Kontostand und Zinsen ändern sich nicht; neue Zinsen landen bei „nicht
  zugeteilt“. Verschiebungen lassen sich rückgängig machen; ein gelöschter Topf gibt sein Geld wieder frei.
  Liegt nach einer Auszahlung mehr in den Töpfen als auf dem Konto, erscheint ein Hinweis. Eine Verschiebung lässt
  sich nicht rückgängig machen, wenn danach mehr in Töpfen läge als auf dem Konto. Die Reihenfolge der Töpfe änderst
  du, indem du eine Kachel mit der Maus an eine andere Stelle ziehst.
- **Gut zu wissen:**
  - Denselben Auszug erneut importieren ist kein Problem – Duplikate werden übersprungen. Wird er versehentlich unter
    einem anderen Kontonamen importiert, warnt die Vorschau und bietet an, die Buchungen dem bestehenden Konto
    zuzuordnen, statt sie doppelt zu zählen.
  - Heisst ein Konto gleich wie eine Aktie in einem anderen Portfolio (z.B. Konto «UBS» und UBS-Aktie), wird es als
    «UBS (Konto)» geführt, damit sich die beiden nicht Kurs und Anlageklasse teilen.
  - Wird ein Konto umbenannt (alle Buchungen bearbeitet), wandern die Topf-Zuteilungen mit. Aus Töpfen eines Kontos
    ohne Buchungen lässt sich das Geld weiterhin entnehmen.
  - Bei Konten in Fremdwährung rechnen die Töpfe in der Basiswährung, gleich wie die Anzeige.
  - Eine eigene Transaktionsliste (Spalten wie Typ, Asset, Menge) gilt nicht als Kontoauszug und geht zur
    Spalten-Zuordnung.

## Finpension Invest (freies Vermögen)

- In der Finpension-App den Transaktionsreport (`transaktions_report.csv`) exportieren und in ein normales Portfolio
  importieren – er wird automatisch erkannt (Beispiel: `beispiel-csv/finpension_invest.csv`).
- Käufe und Verkäufe bleiben in Fondswährung inkl. Stempel- und Börsengebühren; Dividenden sowie Depot- und
  Vermögensverwaltungsgebühren werden ebenfalls übernommen. Fonds aus dem Finpension-Angebot erhalten ihre ISIN,
  damit der Kurs-Ticker automatisch gefunden wird; ein unbekannter Fonds behält seinen Namen, und ein Kurs aus der
  Namenssuche wird nur übernommen, wenn er zum eigenen Kaufkurs passt.
- Devisentausch und Einzahlungen werden übersprungen: der Wechselkurs steckt bereits im Kaufkurs, und ein normales
  Portfolio rechnet mit dem, was gekauft wurde. Für ein 3a-Portfolio den Finpension-3a-Report verwenden (siehe unten).

## Säule 3a: Finpension und VIAC

- **Finpension:** Transaktionsreport als CSV exportieren und importieren (wird automatisch erkannt).
- **VIAC:** bietet keinen CSV-Export – stattdessen die PDF-Belege importieren (mehrere PDFs auf einmal oder als ZIP).
  Erkannt werden Börsenabrechnungen (Kauf/Verkauf), Ausschüttungen, Zinsen und Verwaltungsgebühren.
- Ein-/Auszahlungen und Transfers zwischen Stiftungen sind reine Geldbewegungen und werden übersprungen.
- Zinsen und Kontogebühren laufen über die Position „CASH“ und fliessen in „Erträge netto“ ein.
- Die Fonds haben meist keinen Yahoo-Kurs – bewertet wird mit dem letzten Kauf-/Verkaufskurs (bei monatlichen
  Käufen recht aktuell) oder einem manuellen Kurs (Position anklicken).
- Der PDF-Import braucht `pdftotext` (Paket `poppler-utils`, wird von install.sh installiert).
- **Mehrere 3a-Konten in einem Portfolio:** Ein Report enthält immer ein ganzes Konto – bei allen Anbietern: jede
  CSV-Datei, jedes ZIP mit Belegen bzw. alle zusammen gewählten PDF-Belege (z.B. VIAC). Der Import erkennt das Konto
  an den Buchungen, die schon bei einem Konto stehen (z.B. ein neuerer Report desselben Kontos). Ist es nicht
  erkennbar, fragt der Import nach: bestehendes Konto wählen oder neuen Namen eingeben. Vorschlag ist das einzige
  Konto desselben Anbieters, das vor dem Report endet (neue Belege), sonst ein neues Konto („Finpension 1“,
  „VIAC 1“ …). Mehrere Reports auf einmal hochladen geht auch. Wer vor dieser Version importiert hat, lädt die
  Reports einfach nochmals hoch – die vorhandenen Buchungen werden dem gewählten Konto zugeordnet, nicht doppelt
  angelegt. Einzelne Transaktionen lassen sich über *Konto zuweisen* oder beim Bearbeiten zuordnen; das Feld
  *3a-Konto* im Import ordnet alle Buchungen einem festen Konto zu.
- **Saldierte Konten** (alles an eine andere Stiftung übertragen oder bezogen, z.B. VIAC → Finpension) zählen nicht
  mehr als Konto; die Karte nennt sie mit Übertrag und Gewinn bis dahin. Ein Übertrag von einem anderen 3a-Konto
  zählt beim empfangenden Konto als eingezahlt (ausgewiesen als «davon Übertrag»).
- **Karte «Säule-3a-Konten»:** Wert, Eingezahlt, Gewinn und Anteil je Konto sowie das Ziel, dass eine bestimmte
  Anzahl Konten (Vorgabe 5) beim gestaffelten Bezug gleich gross ist – ein Konto pro Jahr ab 60 (bei 5 Konten 60–64), alle
  vor dem Kapitalbezug aus der Pensionskasse mit 65, weil Kapitalbezüge im selben Jahr zusammengerechnet werden; das
  bricht die Progression der Kapitalbezugssteuer. Eingezahlt wird bis zum Arbeitsende, höchstens bis zum letzten Bezug. Das grösste Konto wird zuerst
  bezogen; später bezogene Konten wachsen länger und bekommen länger Einzahlungen. Die Karte zeigt Bezugsalter,
  Zielbetrag je Konto, Prognose und Fortschritt je Konto, zu grosse Konten und wie die nächste Einzahlung verteilt
  werden sollte (reale Rendite aus *Spartipps & Vorsorge*, jedes Jahr das 3a-Maximum). Anzahl, erster Bezug,
  Arbeitsende, dein Alter und das 3a-Maximum lassen sich unter *Ziel anpassen* ändern.
- **3a-Maximum selbst eintragen:** unter *Ziel anpassen* oder im Profil von *Spartipps & Vorsorge*, falls sich der
  Betrag ändert, bevor ein Update mit den amtlichen Werten da ist (leer = amtlicher Wert).

## Spartipps & Vorsorge

Über den Knopf *Vorsorge* oben (oder `#/vorsorge`) öffnet sich eine eigene Ansicht mit den Reitern *Übersicht*,
*FIRE & Pension*, *Tipps* und *Profil*. Details stehen jeweils eingeklappt darunter.

- **Säule 3a und Fristen:** ein Zeitstrahl der nächsten 12 Monate (Krankenkasse 30.11., 3a/PK-Einkauf bis Jahresende,
  Steuererklärung …) und ein Ring, wie viel du dieses Jahr schon in die Säule 3a einbezahlt hast – gezählt werden die
  Einzahlungen in deinen 3a-Portfolios.
- **Deine Steuern:** Schätzung von Einkommenssteuer, Grenzsteuersatz und Ersparnis durch 3a-Einzahlung,
  3a-Nachzahlung und PK-Einkauf (einmalig vs. gestaffelt). Den Grenzsteuersatz aus der eigenen Steuerrechnung kannst du
  unter *Profil → Weitere Angaben* eintragen.
- **Gemeindesteuerfüsse:** Für den Kanton Zürich holt der Server die aktuellen Steuerfüsse automatisch (höchstens
  einmal täglich) aus den offenen Daten des Statistischen Amts (`www.web.statistik.zh.ch`, Datensatz «Steuerfüsse der
  Zürcher Gemeinden» auf opendata.swiss). Neue Jahre erscheinen, sobald der Kanton sie publiziert; im Profil lässt sich
  der Abruf auslösen oder abschalten. Alternativ die CSV manuell hochladen (das Jahr wird aus dem Dateinamen gelesen,
  hochgeladene Tabellen werden vom Abruf nicht überschrieben). Danach Wohngemeinde und
  Konfession wählen; Gemeinden mit mehreren Steuerfüssen (Schul-/Kirchgemeinden) bieten eine Variantenauswahl.
  Ein Diagramm zeigt, wo deine Gemeinde unter allen Gemeinden des Kantons liegt.
- **Mehrere 3a-Konten:** z.B. eigenes und Partner-Konto einzeln anzeigen oder vergleichen; pro Konto lassen sich
  PK-Anschluss, Erwerbseinkommen und steuerbares Einkommen festlegen.
- **FIRE & Pension:** Mit dem Regler wählst du das Alter für den Ausstieg und siehst sofort, ob dein Geld bis 95 reicht
  (die Säule 3a zählt erst ab 60),
  dazu den Vermögensverlauf (Sparen, Überbrücken, Rente), den Fortschritt zur FIRE-Zahl, das früheste Ausstiegsalter und
  wovon du im Alter lebst. AHV-Beiträge als Nichterwerbstätige und Rentenlücke stehen unter *Alle Zahlen*. Das Vermögen wird aus den Portfolios übernommen (überschreibbar).
- **Beispielwerte:** Solange im Profil noch Vorgaben stehen, sind die Ergebnisse als Beispiel gekennzeichnet. Trage deine
  Werte ein oder bestätige sie mit *Stimmen so*.
- **Tipps & Tricks:** rund 45 Tipps zu Steuern, Vorsorge, Anlegen, Alltag, FIRE, Pensionierung und anstehenden
  Gesetzesänderungen – mit persönlichen Zahlen aus dem Profil, zum Aufklappen und Abhaken; zuerst
  erscheinen die sechs mit der grössten Wirkung.

**Jahreswechsel:** 3a-Einzahlungen und Fristen beziehen sich immer auf das laufende Jahr. Jährliche Tipps
(3a, Krankenkasse, Abzüge …) sind am 1. Januar wieder offen, einmalige bleiben erledigt; befristete Tipps verschwinden
nach ihrem Gültigkeitsjahr. Amtliche Jahreswerte (AHV-Maximalrente, 3a-Maximum, Bundestarif) stehen in
`YEAR_VALUES`/`FED_BY_YEAR` in `app/static/plan.js` und kommen per Update. Fehlen sie für ein neues Jahr, gelten die
Werte des Vorjahres mit einem Hinweis – dort lässt sich die neue AHV-Maximalrente eintragen, die 3a-Maximalbeträge
(24 % bzw. 120 % der jährlichen Maximalrente) werden daraus berechnet.

Das Profil wird auf dem Server gespeichert (in der Datenbank, also auch in der Sicherung). Alle Tarife sind
Näherungen (Bundessteuer nach amtlichem Tarif 2026, Staatssteuer vereinfacht) und ersetzen keine Beratung. Weitere Kantone lassen sich in `app/static/plan.js`
(`CANTONS`, `DEADLINES`, `TIPS` mit `canton`) ergänzen.

## Mehrere Benutzer

Mehrere Personen können dieselbe Installation nutzen, jede mit ihrem eigenen Dashboard: eigene Portfolios,
Transaktionen, Einstellungen, Vorsorgeprofil und Anmeldung (Passwort, Zwei-Faktor, Wiederherstellungscode). Niemand
sieht die Daten der anderen.

- **Registrieren:** Zuerst schaltet der Administrator unter *Einstellungen → Benutzer* die Registrierung ein. Dann
  auf der Anmeldeseite *Neues Konto erstellen* wählen, Benutzername und Passwort festlegen und den
  danach angezeigten Wiederherstellungscode aufbewahren. Das neue Dashboard ist zu Beginn leer.
- **Administrator:** der Benutzer aus der Ersteinrichtung. Nur er sieht *Einstellungen → Benutzer*: alle Benutzer,
  *Löschen* (entfernt das Konto mit allen Daten) und den Schalter *Neue Benutzer dürfen sich auf der Anmeldeseite
  registrieren* (standardmässig aus; nach dem Anlegen der Konten wieder ausschalten). Updates installiert nur der Administrator.
- Jeder Benutzer hat eine eigene Datenbank: die des Administrators bleibt `finance.db`, weitere Benutzer erhalten
  `users/u<Nummer>.db` im Datenordner. Eine Sicherung (*Sicherung herunterladen*) enthält nur die Daten des
  angemeldeten Benutzers.
- **Passwort vergessen?** Benutzername und Wiederherstellungscode eingeben. `--reset-password` setzt nur die Anmeldung
  des Administrators zurück.
- Pro Adresse lassen sich höchstens 3 neue Konten pro Stunde erstellen.

## iPhone-Widget (Scriptable)

Deine wichtigsten Zahlen auf dem Home-Screen des iPhones: Gesamtwert, investiertes Geld, Gewinn, letzte
Tagesänderung, Verlauf der letzten 12 Monate und deine Portfolios (Widget klein, mittel und gross; auf dem iPad auch
extragross).

1. Die Gratis-App [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) auf dem iPhone installieren.
2. Das Dashboard auf dem iPhone öffnen, *Einstellungen → iPhone-Widget* und *Skript kopieren* tippen (oder
   *Skript herunterladen*).
3. In Scriptable mit **+** ein neues Skript anlegen, einfügen und einmal starten (▶). Adresse des Dashboards,
   Benutzername und Passwort eingeben (und den Zwei-Faktor-Code, falls eingeschaltet).
4. Auf dem Home-Screen ein Scriptable-Widget hinzufügen, im Bearbeiten-Modus antippen und das Skript wählen.

Das Widget aktualisiert sich etwa alle 30 Minuten; ein Tippen öffnet das Dashboard. Das iPhone muss das Dashboard
erreichen: zu Hause im WLAN oder unterwegs über dein VPN (WireGuard/Tailscale). Ohne Verbindung zeigt das Widget die
letzten Zahlen mit ihrem Zeitpunkt. Portfolios, die du im Reiter *Gesamt* ausgeblendet hast, fehlen auch im Widget.

**Sicherheit:** Das Passwort wird nicht gespeichert. Das Dashboard gibt dem Widget ein eigenes Token, das nur diese
Zahlen lesen darf (keine Buchungen, keine anderen Funktionen), im iOS-Schlüsselbund liegt und nach 30 Tagen abläuft;
danach das Skript erneut starten und anmelden. Die Gültigkeit stellst du unter *Einstellungen → iPhone-Widget* selbst
ein: eine beliebige Anzahl Tage (1–3650) oder unbegrenzt. Die Änderung gilt auch für bereits angemeldete Widgets. Unter *Einstellungen → iPhone-Widget* stehen alle Widgets mit ihrem
letzten Abruf, dort lassen sie sich widerrufen; *Abmelden* bzw. *Neu anmelden* im Skript widerruft den eigenen Zugang
sofort. Ein Passwortwechsel oder *Alle anderen Geräte abmelden* meldet auch
alle Widgets ab. Bei einem selbst signierten Zertifikat das Zertifikat am besten auf dem iPhone installieren und ihm
vertrauen (*Einstellungen → Allgemein → Info → Zertifikatsvertrauenseinstellungen*); alternativ kann das Skript ohne
Zertifikatsprüfung verbinden. Im lokalen Betrieb (Programm/`start.*`) gibt es kein Widget, weil das Dashboard nur vom
selben Computer aus erreichbar ist.

## Einstellungen

Die Einstellungen sind in Reiter gegliedert: *Allgemein* (Titel, Basiswährung, Sprache, Kursaktualisierung, Vergleichsindex, News-Ticker, Portfolios, Nettovermögen),
*Sicherheit* (Konto & Passwort, Zwei-Faktor-Anmeldung, Wiederherstellungscode, Sitzungen), *Benutzer* (nur
Administrator), *iPhone-Widget*, *Daten* (Sicherung & Wiederherstellung, automatische Sicherungen, CSV-Export) und *Updates*. Ein Punkt am Reiter
*Updates* zeigt eine neue Version an, ein roter Punkt an *Sicherheit* einen fehlenden Wiederherstellungscode. Jeder
Reiter hat eine eigene Adresse (z.B. `#/einstellungen/updates`).
Änderungen werden automatisch gespeichert (Stand oben in der Karte); nur Benutzername und Passwort haben einen
Speichern-Knopf.

## Sprache & News-Ticker

- **Sprache:** Deutsch oder Englisch unter *Einstellungen → Allgemein*. Gilt für das ganze Dashboard und die News.
- **News-Ticker:** Laufschrift über den Portfolio-Tabs mit aktuellen Schlagzeilen (Google News, letzte 14 Tage) zu den
  gehaltenen Positionen des geöffneten Portfolios. Der Server holt die Meldungen und speichert sie 30 Minuten zwischen;
  der Browser verbindet sich nicht direkt mit Google. Abschaltbar in den Einstellungen.
- Suchbegriff pro Position anpassbar: Position anklicken → *News-Suchbegriff* (leer = Name der Position).
- **Säule 3a:** Vorsorgefonds stehen nie in Schlagzeilen. In 3a-Portfolios ordnet der Ticker die Fonds deshalb ihrem
  Markt zu (z. B. SMI, Weltbörsen, Wall Street, Schwellenländer, Immobilien Schweiz, SNB-Zinsen, Gold) und zeigt
  zusätzlich Meldungen zum Anbieter (VIAC, Finpension) und zur Säule 3a allgemein. Ein eigener News-Suchbegriff
  einer Position hat Vorrang.

## Probleme & Wünsche

**Etwas funktioniert nicht?** Eröffne ein [Issue auf GitHub](https://github.com/Kevegl/finance-dashboard/issues/new)
und beschreibe kurz:
- welche Variante du nutzt (Programm für Windows/Mac, Python-Variante, Docker oder Proxmox) und die Version
  (*Einstellungen → Updates*),
- was du gemacht hast, was passiert ist und was du erwartet hättest,
- die Fehlermeldung bzw. einen Screenshot.

> **Bitte keine echten Finanzdaten anhängen**: keine eigenen CSV/PDF-Exporte, Sicherungen, Kontonummern oder
> Screenshots mit echten Beträgen. Issues sind öffentlich. Ersetze Werte durch erfundene oder schwärze sie.
> Bei einem Importproblem helfen zwei, drei Zeilen der Datei mit geänderten Zahlen.

**Geplant:** Weitere Funktionen folgen, z.B. Importe von weiteren Brokern und 3a-Anbietern. Wünsche dafür
ebenfalls gern als Issue, am besten mit einer Beispieldatei mit erfundenen Werten.

## Entwicklung & Tests

```bash
cd app && python3 server.py      # Server-Modus, http://localhost:8080, Daten in data/
python3 app/launcher.py          # lokaler Betrieb wie beim Doppelklick, http://127.0.0.1:8765
python3 tests/smoke_server.py    # Kurztest Server-Modus inkl. Import aller Beispiel-CSVs
python3 tests/multi_user.py      # mehrere Benutzer: Registrierung, getrennte Daten, Administrator, Löschen
python3 tests/widget_api.py      # iPhone-Widget: Lese-Token, Kennzahlen, Widerruf
python3 tests/calc_unit.py       # Unit-Tests: Zahlen, Daten, Berechnung, Login-Sperre, Einrichtungscode
python3 tests/tax_report.py      # Jahresabschluss: Kursliste, Zuordnung, Abwählen, Säule 3a
python3 tests/update_verify.py   # Signaturprüfung des Update-Dienstes (git + ssh-keygen)
node tests/ui_globals.js         # keine doppelten globalen Namen in den Skripten der Oberfläche
python3 tests/smoke_local.py     # Kurztest lokaler Betrieb (Start, Anmeldung, zweite Instanz, Beenden)
```

Im Ordner `beispiel-csv/` liegen Testdateien für alle Formate (erfundene Werte).

**Aufbau des Servers** (`app/`, nur Python-Standardbibliothek):

| Datei | Inhalt |
|---|---|
| `server.py` | HTTP: Routing-Tabellen `GET_ROUTES`/`POST_ROUTES`, Anmeldeschutz, Start |
| `taxreport.py`, `kursliste.py` | Jahresabschluss für die Steuererklärung, Kursliste der ESTV lesen |
| `config.py` | Umgebungsvariablen und Konstanten; `config.BASE` = aktuelle Basiswährung |
| `store.py` | SQLite: `db_tx()` (Transaktion, schliesst die Verbindung), Schema/Migrationen, Einstellungen, Sicherung |
| `validate.py` | Prüfung von Datum, Zahlen und Typ einer Transaktion |
| `auth.py` | Passwort-Hash, Sitzungen, Benutzer (Registrierung, Administrator), Zwei-Faktor, Wiederherstellungscode, Anmeldeprotokoll |
| `portfolio.py` | Berechnung: Bestände, Kostenbasis, Erträge, Historie |
| `widget.py` | Kennzahlen für das iPhone-Widget (`/api/widget/summary`); Skript in `static/scriptable-widget.js` |
| `prices.py`, `news.py`, `muni.py` | Kurse/Wechselkurse, News-Ticker, Gemeindesteuerfüsse (externe Abfragen) |
| `importers.py`, `uploads.py` | CSV-Formate der Anbieter, PDF-/ZIP-Upload |
| `updates.py`, `local_update.py`, `launcher.py` | Updates (root-Dienst, Releases), lokaler Betrieb |

**Screenshots fürs README neu erstellen:** `python3 docs/screenshots/demo_data.py /tmp/fd-demo` legt ein
Demo-Dashboard mit erfundenen Werten und Kursen an. Danach den Server damit starten
(`FD_DATA_DIR=/tmp/fd-demo FD_PRICE_TTL=999999999 python3 app/server.py`) und
`node docs/screenshots/shoot.js http://127.0.0.1:8080 docs/screenshots <Import-CSV>` ausführen (Playwright nötig).
Für das Bild der Einstellungen den Server zusätzlich mit `FD_LOCAL=1` starten und `shoot.js` mit `local` aufrufen. GitHub Actions führt die
Kurztests bei jedem Push auf Windows, macOS und Linux aus (`.github/workflows/tests.yml`), inklusive der
Startskripte und des Docker-Images.

### Neue Version veröffentlichen

1. Die Versionsnummer in `app/VERSION` erhöhen, z.B. auf `1.1.0`, committen und pushen. Schema
   `Major.Minor.Patch`: **Patch** (`1.2.0` → `1.2.1`) für Fehlerbehebungen und kleine Verbesserungen,
   **Minor** (`1.2.1` → `1.3.0`) sobald eine neue Funktion dabei ist, **Major** (`1.x` → `2.0.0`) nur bei Brüchen,
   etwa wenn die Rückkehr zur vorherigen Version mit derselben Datenbank nicht mehr geht. Für Updates zählt nur,
   dass die Nummer grösser ist.
2. Auf GitHub unter *Releases → Draft a new release* den Tag `v1.1.0` anlegen (muss zu `app/VERSION` passen),
   Änderungen kurz beschreiben und auf *Publish release* klicken.
   Alternativ im Terminal: `git tag -a v1.1.0 -m "Änderungen …" && git push origin v1.1.0`. Die Tag-Nachricht
   wird zu den Release-Notizen, das Release legt der Workflow selbst an. Sind [signierte Updates](#signierte-updates)
   eingerichtet, signiert der Workflow *Release signieren* die Version; mit *Required reviewers* zuerst unter *Actions* freigeben
   (*Review deployments*). Bis dahin `.github/workflows` auf `main` nicht ändern, sonst lehnt GitHub das Tag ab.
   Vorher installiert der Update-Dienst sie nicht.
3. Der Workflow `.github/workflows/release.yml` baut dann automatisch:
   - das Docker-Image `ghcr.io/kevegl/finance-dashboard:1.1.0` bzw. `:latest`,
   - die Windows-`.exe` und die Mac-App, testet beide und hängt sie ans Release.

   Beim allerersten Image muss das Paket einmal öffentlich geschaltet werden: GitHub → *Packages* →
   `finance-dashboard` → *Package settings* → *Change visibility* → *Public*.

Alle Installationen auf dem Kanal «Releases» (Programm, Python-Variante, Docker-Hinweis und neue
Proxmox-Installationen) sehen die neue Version innerhalb eines Tages. Mit *Run workflow* lässt sich der
Release-Workflow auch ohne Veröffentlichung testen. Die gebauten Dateien liegen dann als Artefakte beim Lauf.

## Sicherheit

**Anmeldung** (alle Varianten)
- Benutzername und Passwort legst du beim ersten Aufruf fest. Das Passwort wird nur als PBKDF2-Hash gespeichert.
  Nach 5 Fehlversuchen ist die Anmeldung von dieser Adresse aus 15 Minuten gesperrt, auch bei vielen
  gleichzeitigen Anfragen.
- **Einrichtungscode** (Server und Docker): Solange noch kein Passwort festgelegt ist, verlangt die Ersteinrichtung
  einen einmaligen Code. So kann niemand im Netzwerk eine frische Installation vor dir übernehmen. Der Code steht in
  der Ausgabe von `install.sh`, im Protokoll (`journalctl -u finance-dashboard` bzw. `docker logs`) und in
  `setup-code.txt` im Datenordner. Nach der Einrichtung wird er gelöscht; nach `--reset-password` gibt es einen neuen.
  Im lokalen Betrieb (Programm/`start.*`, nur auf diesem Computer erreichbar) braucht es keinen Code. Dafür
  beantwortet das lokale Dashboard nur Anfragen an `127.0.0.1` oder `localhost`. So kann eine Webseite es nicht
  unter ihrem eigenen Domainnamen ansprechen (DNS-Rebinding).
- **Wiederherstellungscode:** Nach der Einrichtung zeigt das Dashboard einmalig einen Code wie
  `K7Q2M-…` an. Bewahre ihn getrennt vom Passwort auf, z.B. im Passwortmanager oder ausgedruckt. Damit setzt du auf
  der Anmeldeseite unter *Passwort vergessen?* ein neues Passwort, ganz ohne Befehle. Danach gibt es sofort einen
  neuen Code. Bestehende Installationen erzeugen ihren Code unter *Einstellungen → Sicherheit → Wiederherstellungscode*.
- **Zwei-Faktor-Anmeldung (optional):** Unter *Einstellungen → Sicherheit → Zwei-Faktor-Anmeldung* einschalten und den
  QR-Code mit einer Authenticator-App scannen (z.B. Google Authenticator, Microsoft Authenticator, 1Password,
  Bitwarden). Alternativ den Schlüssel von Hand eintippen. Auf dem Handy öffnet der Link *In Authenticator-App
  öffnen* die App direkt. Danach
  braucht die Anmeldung zusätzlich den 6-stelligen Code. Handy verloren? Der Wiederherstellungscode schaltet die
  Zwei-Faktor-Anmeldung aus.
- **Anmeldeprotokoll:** *Einstellungen → Sicherheit → Sitzungen* zeigt die letzte Anmeldung, die Fehlversuche der letzten
  30 Tage und ein Protokoll mit Zeit und Adresse. Auf dem Server stehen die Ereignisse zusätzlich im Systemprotokoll
  (`journalctl -u finance-dashboard`).
- Sitzungen laufen nach 30 Tagen ab. Unter *Einstellungen → Sicherheit → Sitzungen* kannst du alle anderen Geräte abmelden.
  Ein Passwortwechsel meldet sie automatisch ab.

**Server-Installation (Proxmox/LXC)**
- HTTPS mit automatisch erneuertem Zertifikat. Das Dashboard läuft als eigener Benutzer ohne Sonderrechte,
  stark eingeschränkt durch systemd: Es darf nur in seinen Datenordner schreiben, hat keinen Zugriff auf Geräte,
  Kernel-Einstellungen oder andere Prozesse und darf nur die nötigen Systemaufrufe nutzen.
  Startet der Dienst in einem Container mit der vollen Einschränkung nicht, lockert `install.sh` nur die
  container-abhängigen Optionen und meldet das.
- **Automatische Sicherheitsupdates:** `install.sh` richtet `unattended-upgrades` ein. Damit installiert Debian
  Sicherheitsupdates, z.B. für Python und OpenSSL, täglich selbst. Betroffene Dienste startet es danach neu.
  Abschalten: in `/etc/apt/apt.conf.d/20auto-upgrades` beide Werte auf `"0"` setzen.
- Updates des Dashboards laufen über einen getrennten Dienst, siehe [Updates im Dashboard](#updates-im-dashboard-proxmox).
- Von aussen nur über VPN (WireGuard/Tailscale) erreichbar machen, keine Portweiterleitung im Router.

**Lokal und Docker:** Lokal ist das Dashboard nur auf dem eigenen Computer erreichbar (`127.0.0.1`).
Docker läuft ohne HTTPS und gehört deshalb nur ins Heimnetz oder hinter ein VPN. Aktuelle System-Bibliotheken
kommen dort mit jedem neuen Image.

## Datenschutz
Deine Finanzdaten bleiben auf deinem Gerät bzw. Server. Es gibt kein Benutzerkonto, keine Cloud und keine
Telemetrie. Das Dashboard verbindet sich nur mit diesen Diensten, immer vom Server aus und nie direkt aus dem Browser:

| Dienst | Wozu | Was gesendet wird |
|---|---|---|
| Yahoo Finance | Kurse und Wechselkurse | Ticker-Symbole deiner Positionen |
| Google News | News-Ticker (in den Einstellungen abschaltbar) | Suchbegriffe zu deinen Positionen |
| Statistisches Amt Kanton Zürich | Gemeindesteuerfüsse (Spartipps) | nichts Persönliches (offene Daten) |
| GitHub | tägliche Prüfung auf neue Versionen, Download von Updates | nichts Persönliches |

Mengen, Beträge und Transaktionen verlassen das Gerät nie.

Das Repository enthält nur Code und erfundene Beispieldaten. Datenbank, Sicherungen, eigene CSV/PDF-Exporte,
`.env`-Dateien und Zertifikate sind per `.gitignore` ausgeschlossen. Lokal getestet landet die Datenbank in
`data/` (ebenfalls ignoriert).
