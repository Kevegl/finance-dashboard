# Finance Dashboard

**English** | [Deutsch](README.de.md)

A lean, self-hosted portfolio dashboard – runs locally on your computer (Windows, macOS, Linux) or on your own
server / Proxmox homelab. Imports CSV exports from **Relai** (Bitcoin), **Interactive Brokers** (ETFs/stocks) and
**Finpension Invest**,
plus any other CSV through column mapping, PDF statements from Finpension and VIAC (Swiss pillar 3a) and account
statements from **Swiss banks** (savings accounts with pots).

- No external Python packages – just Python 3 and SQLite
- Live prices and exchange rates from Yahoo Finance (no API key), refreshed every 4 h
- Valuation in your base currency (default CHF), cost basis by the average-cost method
- Duplicate detection: the same file (or an IBKR statement plus a Flex Query) can be imported repeatedly
- Savings accounts with pots: import Swiss bank statements (e.g. ZKB, UBS, PostFinance, Raiffeisen, Will Be), track interest and split the balance into pots
- Light/dark mode, works on phones too
- Savings tips & retirement: tax estimate, pillar 3a status, FIRE and pension calculators, deadlines (canton of Zurich)
- Return p.a. (time-weighted and XIRR), comparison with a benchmark index, income per month/year and net worth incl. pension fund and mortgage
- Automatic daily backups in the data folder
- Year-end statement for the Swiss tax return, optionally with the Federal Tax Administration's price list
- UI in German and English

More features are planned, e.g. imports from further brokers and 3a providers. Please report problems or wishes as an
[issue](https://github.com/Kevegl/finance-dashboard/issues), see [Problems & wishes](#problems--wishes).

> The UI and the tax/retirement features are tailored to Switzerland (CHF, pillar 3a, canton of Zurich). The portfolio
> part works with any base currency.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dunkel.png">
  <img src="docs/screenshots/dashboard-hell.png" alt="Overview of the dashboard with total value, performance, allocation and positions">
</picture>

<sub>All values in the images are made up (sample data from <code>beispiel-csv/</code>).</sub>

## How it works

1. **Download your exports** – transactions as CSV (Relai, Interactive Brokers, Finpension) or the PDF statements
   (VIAC), and for savings accounts the account statement from your e-banking. For other providers any CSV file works.
2. **Import** – drag the file into the dashboard. It recognises the provider, shows a preview and skips entries that
   already exist. Nothing is saved until you click *Import*.
3. **Keep the overview** – prices and exchange rates update automatically. At the top you see total value (with the
   change vs. the previous day), money invested and profit, below that the development over time, the allocation and
   all positions – each with its price change over the last 24 hours in percent.
   Next to its current value, each position shows the purchase amount (*Invested*, incl. fees).
   In the transaction list, the *Since buy* column shows how each purchase has performed since – in percent and as an amount (incl. fees).
   With two or more portfolios, the *Total* tab combines them all: total value, money invested, profit and history.
   The switch next to each portfolio leaves it out of the total; the figures update immediately and the choice is
   saved (also for the [iPhone widget](#iphone-widget-scriptable)). For savings accounts each
   [pot](#savings-accounts-and-pots) has its own switch too, e.g. for money someone else keeps with you: a hidden pot
   counts neither towards the value nor the money paid in, in the history from the date of its moves.
4. **Set goals** – enter a [target quantity](#target-quantity-goal-per-holding) per holding and see what is still
   missing at the current price. Savings accounts get [pots](#savings-accounts-and-pots) with a savings goal.

<table>
  <tr>
    <td width="62%" valign="top"><img src="docs/screenshots/import.png" alt="Import with automatic detection and preview"></td>
    <td valign="top"><img src="docs/screenshots/handy.png" alt="Dashboard on a phone in dark mode"></td>
  </tr>
  <tr>
    <td><b>Import:</b> provider is detected, preview before saving, duplicates are skipped.</td>
    <td><b>Phone:</b> adapts to small screens, light or dark.</td>
  </tr>
</table>

**Multiple portfolios and pillar 3a** – every account gets its own tab. For 3a accounts the dashboard works with the
payments made: *paid in by you* versus *total value*, including cash balance.

<img src="docs/screenshots/saeule-3a.png" alt="Pillar 3a portfolio with payments and performance">

**Savings accounts and pots** – import account statements from ZKB, UBS, PostFinance, Raiffeisen, Will Be and other
banks, track the interest as performance and split the balance into pots such as “Emergency fund” or “Holidays” –
with a savings goal and progress, even across several accounts. [More](#savings-accounts-and-pots)

<img src="docs/screenshots/sparkonten.png" alt="Savings portfolio with pots, savings goals and two accounts">

**Returns & net worth** – time-weighted return and your personal return (XIRR) per year, comparison with an index
such as the world ETF `VT`, dividends and interest per month, and your net worth including pension fund and mortgage.
[More](#returns-income-and-benchmark)

<img src="docs/screenshots/rendite.png" alt="Return per year with benchmark, income per month and net worth">

**Savings tips & retirement** (*Retirement* button at the top) – deadlines for the coming months, how much 3a payments
and pension-fund buy-ins save in taxes, and how your municipality compares. The *FIRE & pension* tab answers one
question: at what age can you stop working? The data in your profile is stored only in your own dashboard.

<img src="docs/screenshots/spartipps.png" alt="Savings tips & retirement view with pillar 3a status, deadlines, taxes and municipality comparison">

<img src="docs/screenshots/fire.png" alt="FIRE & pension: slider for the exit age and wealth by age">

**Settings → Program and updates** – shows the version and data folder, checks daily for new versions and installs
them with one click. If a new version does not start, the dashboard automatically returns to the previous one.

<img src="docs/screenshots/einstellungen.png" width="640" alt="Settings with program info and update check">

## Which variant suits me?

| You have …                                   | Recommendation                                               | Updates                         |
|----------------------------------------------|--------------------------------------------------------------|---------------------------------|
| a Windows PC or Mac, no wish to fiddle        | [**Download the program**](#program-windows--mac)            | one click in the dashboard      |
| Windows, Mac or Linux with Python            | [**Python variant**](#python-variant-windows-mac-linux)      | one click in the dashboard      |
| a NAS (Synology, QNAP), Raspberry Pi, Docker | [**Docker**](#docker-nas-raspberry-pi)                       | `docker compose pull`           |
| a Proxmox server / Linux server              | [**Proxmox (LXC)**](#installation-on-proxmox-lxc)            | one click in the dashboard      |

With the first two variants the dashboard only runs on your computer (`http://127.0.0.1:8765`) and is not reachable
from the network. They need no installation and no administrator rights. Server and Docker are also reachable from
your phone, at home or through a VPN.

## Program (Windows & Mac)

1. On GitHub under [**Releases**](https://github.com/Kevegl/finance-dashboard/releases/latest) download the matching
   file:
   - Windows: `FinanzDashboard-<version>-windows-x64.zip`
   - Mac with Apple silicon (M1 or newer): `FinanzDashboard-<version>-macos-arm64.zip`. For older Intel Macs use the
     [Python variant](#python-variant-windows-mac-linux).
2. Unzip the file, e.g. into *Documents* (Windows) or *Applications* (Mac).
3. **Start:**
   - Windows: double-click `FinanzDashboard.exe`. On first start Windows warns you («Windows protected your PC»)
     because the program is not signed with a paid certificate. Click *More info → Run anyway*.
   - Mac: start `FinanzDashboard.app` with *right-click → Open*. If only a warning appears instead:
     *System Settings → Privacy & Security → Open Anyway*. This is only needed the first time.
4. Your browser opens. On the first visit you choose a username and password.

While the dashboard runs, a small **status window** shows «Finance Dashboard – running on this computer» with the
buttons *Open in browser* and *Quit*. It stays in the taskbar or dock even if you close the browser, and can be
minimised. Closing the window quits the dashboard. You can also quit under *Settings → Updates → Quit dashboard*.
If you launch the program again while it is running, it only opens the browser. Troubleshooting messages are in
`local/launcher.log` in the data folder (see below).

## Python variant (Windows, Mac, Linux)

1. Install **Python 3.10 or newer** if you do not have it yet:
   [python.org/downloads](https://www.python.org/downloads/). On Windows tick *Add python.exe to PATH*.
   On Linux Python is usually already installed.
2. On GitHub under [**Releases**](https://github.com/Kevegl/finance-dashboard/releases/latest) download *Source code
   (zip)* of the latest version and unzip it.
3. **Start** with a double-click:
   - Windows: `start.bat`
   - macOS: `start.command`. The first time use *right-click → Open*, because the file comes from the internet.
   - Linux: `./start.sh` in a terminal

   A console window, the small status window (as with the program, see above) and the browser open.
   On Linux the status window only appears if `python3-tk` is installed, otherwise only the console is shown.

**Quit:** *Quit* in the status window, *Settings → Updates → Quit dashboard*, or `Ctrl+C` in the console window.

### Data, updates and password (program and Python variant)

**Your data** is stored separately from the program in your user profile. The program and the Python variant use the
same folder, so you can switch at any time:

| System  | Data folder |
|---------|-------------|
| Windows | `%LOCALAPPDATA%\FinanzDashboard` |
| macOS   | `~/Library/Application Support/FinanzDashboard` |
| Linux   | `~/.local/share/finanz-dashboard` |

You can delete or replace the program / download folder at any time, your data is kept.
Still, download a backup from time to time under *Settings → Data → Backup*.
Use the environment variable `FD_DATA_DIR` to choose a different data folder and `FD_PORT` for a different port.

**Updates:** Once a day the dashboard asks GitHub whether a new version exists. A dot on the gear icon shows that an
update is available.
- It is installed only when you click under *Settings → Updates*. The dashboard downloads the new version into the
  data folder, restarts and checks that it runs. If it does not start, it automatically returns to the previous
  version. There is also a *Restore previous version* button.
- If you manually download a newer copy, that one is used automatically.

**Forgot your password?** Set a new one with your **recovery code** (see [Security](#security)): on the sign-in
page choose *Forgot password?*, or in the **status window** click *Forgot password …* → *With recovery code …*.

Without a recovery code you can only **start over**: status window → *Forgot password …* → *Start over – delete all
data …* and confirm by typing `DELETE` (German: `ENTFERNEN`). All portfolios, transactions and settings are deleted
permanently and an empty dashboard starts. This way nobody who sits at your unlocked computer can open your data with
a password of their own.

> Real protection against people with access to your computer comes from your computer account: lock the screen,
> use a Windows/macOS password or Windows Hello/Touch ID, and turn on disk encryption (BitLocker/FileVault).

## Docker (NAS, Raspberry Pi)

Ready-made image for amd64 and arm64 (Raspberry Pi 4/5, most NAS): `ghcr.io/kevegl/finance-dashboard`.
Download [`docker-compose.yml`](docker-compose.yml) and start it:

```bash
docker compose up -d
```

The dashboard is then available at `http://<address-of-the-device>:8080`. On a Synology NAS you can also use
*Container Manager → Project → Create* with this file. Data lives in the volume `fd-data`.
For the initial setup you need the **setup code** from the container log:
`docker logs finance-dashboard` (line «Einrichtungscode für die Ersteinrichtung: XXXX-XXXX», the server log is in German).

**Updates:** *Settings → Updates* shows when a new version exists. Install it with:

```bash
docker compose pull && docker compose up -d
```

Or automatically with [Watchtower](https://containrrr.dev/watchtower/).

Docker runs without HTTPS. Make it reachable only in your home network or through a VPN and do not set up port
forwarding on your router. Forgot your password: on the sign-in page with the recovery code (see
[Security](#security)) or, without a code, with:

```bash
docker exec finance-dashboard python3 server.py --reset-password
```

## Installation on Proxmox (LXC)

1. **Create the container** (on the Proxmox host, Debian 12 template):
   ```bash
   pveam update && pveam download local debian-12-standard_12.7-1_amd64.tar.zst
   ID=120   # a free container ID on your Proxmox host
   pct create $ID local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst \
     --hostname finance --cores 1 --memory 512 --rootfs local-lvm:4 \
     --net0 name=eth0,bridge=vmbr0,ip=dhcp --unprivileged 1 --features nesting=1 --start 1
   ```
   (Adjust ID, storage and template version to your system – `pveam available | grep debian` shows the current version.)

2. **Fetch the code** and install (inside the container):
   ```bash
   pct enter $ID
   apt update && apt install -y git
   git clone https://github.com/Kevegl/finance-dashboard.git /root/finance-dashboard
   cd /root/finance-dashboard && bash install.sh
   ```

3. Open in your browser: `https://<container-IP>:8080` (confirm the certificate warning once)

### Settings
In `/etc/finance-dashboard.env`, then `systemctl restart finance-dashboard`:

| Variable | Meaning | Default |
|---|---|---|
| `FD_PORT` | Port | `8080` |
| `FD_BASE_CCY` | Initial base currency (can be changed later in the settings) | `CHF` |
| `FD_PRICE_TTL` | Default price refresh interval in seconds (each user can choose 15 min – 4 h in the settings) | `14400` |

**Security:** `install.sh` automatically enables **HTTPS** (self-signed certificate). On the **first visit** you
choose a username and password in the browser; this requires the **setup code** that `install.sh` prints at the end
(also in `/var/lib/finance-dashboard/setup-code.txt` and `journalctl -u finance-dashboard`). The password is stored
as a PBKDF2 hash, sign-in uses a secure session cookie valid for 30 days. Changing the password, signing out other
devices and CSV export are under **Settings** (gear at the top right). After 5 wrong passwords the IP is blocked for
15 minutes.
Forgot your password: on the sign-in page with the recovery code. Without a code, in the container run
`cd /opt/finance-dashboard/app && FD_DATA_DIR=/var/lib/finance-dashboard python3 server.py --reset-password`;
the initial setup then appears again. Further protections are described under [Security](#security).
Make it reachable from outside only through a VPN (WireGuard/Tailscale), no port forwarding on your router.

**Backup:** Under *Settings → Data → Backup & restore* you download a JSON file with all portfolios, transactions, pots,
ticker settings and the price history (without the password). After a reinstall: set up your login → restore the backup.
Also recommended: include the container in your Proxmox backup job.

**Multiple portfolios:** Use the tabs at the top of the dashboard (+ = new portfolio, double-click = rename). Each
portfolio has its own transactions and imports; manage/delete them under *Settings → Portfolios*. When creating one
you choose its type: *Standard portfolio* (stocks, ETFs, crypto), *Pillar 3a / pension account* (works with the
payments made) or *Savings accounts with pots*.

**Update:** easiest in the dashboard under *Settings → Updates* (see below). Alternatively in the container:
`cd /root/finance-dashboard && git pull && bash install.sh` (data and settings are kept – they live outside the repo
in `/var/lib/finance-dashboard` and `/etc/finance-dashboard.env`).

## Updates in the dashboard (Proxmox)

If the dashboard was installed via `git clone`, `install.sh` also sets up a small update service. Under
*Settings → Updates* you then see the installed version and whether a new one exists (with a change list), and can
install it with one click. A dot on the gear icon shows that an update is available.

- **Daily check:** A systemd timer checks once a day whether a new version exists. Installation only happens on click.
- **Channel:** change it under *Settings → Updates* (administrator) or via `FD_UPDATE_CHANNEL` in
  `/etc/finance-dashboard.env`. `release` offers only published versions (git
  tags `v1.2.3`). This is the default for new installations. With `main` every new commit is an update. Without an
  entry `main` applies, so existing installations behave as before.
- **Security:** The dashboard runs as a restricted user and only writes a job file when you click. The job is executed
  by the root service `finance-dashboard-update`, which accepts only `check`, `update`, `rollback` and the channel switch, only fetches
  fast-forward updates from its own repository and never overwrites local changes.
- **Signature check (recommended):** Because `install.sh` runs as root during an update, a foreign push to GitHub
  (stolen account or token) could execute code in the container. On the `release` channel the service
  therefore installs only signed versions as soon as a key is stored – see [Signed updates](#signed-updates).
  Without a key only your GitHub account protects you: switch on two-factor authentication there.
- **Automatic rollback:** If the dashboard does not respond after the update, the previous version is restored.
  There is also a *Restore previous version* button.
- By hand in the container: `finance-dashboard-update check | update | rollback | channel-release | channel-main`, status in
  `/var/lib/finance-dashboard-update/status.json`, timer: `systemctl list-timers finance-dashboard-update-check.timer`.

### Signed updates

On the `release` channel the check runs automatically as soon as the file [`release_signers`](release_signers) in the
repository contains a public key:

1. **Signing:** When a version is published, the workflow `sign.yml` adds a signed tag `signed/v1.2.3` next to `v1.2.3`,
   pointing to the same commit. Only GitHub knows the private key (secret `RELEASE_SIGNING_KEY`).
2. **Distributing the key:** `install.sh` copies `release_signers` to `/etc/finance-dashboard/`. Nothing needs to be set
   up in the container. The first version containing a key is still accepted unchecked; from then on the check applies.
3. **Checking:** Before every installation the update service checks key, version name and commit. If the signature is
   missing or does not match, *Settings → Updates* shows «Cannot be installed» and nothing is executed.

**One-time setup** (only for the owner of the repository, also for your own fork):

1. Create a key on your own computer and just press Enter twice when asked for a passphrase (the workflow cannot type
   one):

   ```bash
   ssh-keygen -t ed25519 -C "finance-dashboard release" -f finance_release
   ```

2. On GitHub under *Settings → Environments* create the environment `release-signing`. Switch on *Required reviewers*
   and add yourself: every signature then waits for your approval. Under *Deployment branches and tags* allow only
   tags `v*`.
3. In this environment create the secret `RELEASE_SIGNING_KEY` with the entire content of the file `finance_release`
   (not as a general repository secret, otherwise the approval has no effect).
4. Add the content of `finance_release.pub` as a new line in `release_signers` and commit it:

   ```
   release namespaces="git" ssh-ed25519 AAAA…your-public-key… finance-dashboard release
   ```

5. Store the file `finance_release` safely (password manager) and delete it from the computer.

What this protects against: a stolen token or a foreign push cannot publish a valid version without your approval.
Someone who takes over your whole GitHub account can also give that approval. So switch on two-factor authentication,
or use your own list (below) with a key that is never stored on GitHub.

**Changing the key:** add the new one as a second line in `release_signers` and sign one more release with the old key.
Only then replace the secret and remove the old line. Anyone who skips this intermediate release has to update by hand
once (`git pull && bash install.sh`).

**`main` channel:** the bundled list does not apply here because single commits are not signed. Switch to the
«Releases» channel under *Settings → Updates*, or in the container:

```bash
finance-dashboard-update channel-release
```

**Your own key list (stricter, optional):** If `/etc/finance-dashboard/allowed_signers` contains a key, only this list
applies, on both channels; updates never change it. This lets you sign tags on your own computer
(`git config gpg.format ssh`, `git config user.signingkey …`, `git tag -s v1.2.3 -m "…"`). On the `main` channel the
latest commit must be signed. Different path: `FD_UPDATE_SIGNERS=/path/to/file` in `/etc/finance-dashboard.env`.
Requires git 2.34 or newer (Debian 12 onwards).

Note: The check applies to the Proxmox installation with the update service. The program, the Python variant and
Docker download releases directly from GitHub over HTTPS.

**Private repository** (only for your own private fork): the container needs read access, ideally a deploy key:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/finance_deploy -N "" -C "finance-lxc"
printf 'Host github.com\n  IdentityFile ~/.ssh/finance_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
cat ~/.ssh/finance_deploy.pub   # on GitHub: Repo → Settings → Deploy keys → Add (without write access)
git clone git@github.com:Kevegl/finance-dashboard.git /root/finance-dashboard
```

## Exporting CSV

**Relai:** app → *Transactions* → arrow at the top right → choose period → format *CSV*.
Buys and sells are imported; withdrawals to your own wallet are skipped (the BTC is still yours).

**Interactive Brokers** – two variants, both detected automatically:
- *Activity Statement*: Client Portal → Performance & Reports → Statements → *Activity* → choose period → format
  **CSV**. Also contains dividends and the exchange (for automatic price tickers).
- *Flex Query*: Performance & Reports → Flex Queries → Activity Flex Query with the section *Trades* (fields incl.
  Symbol, TradeDate, Quantity, TradePrice, CurrencyPrimary, IBCommission, Buy/Sell, ListingExchange) → format CSV.

Tip: at IBKR export the statement for a whole year or since account opening. Currency-exchange trades (e.g. CHF→USD)
are skipped.

**Other providers** (Swissquote, PostFinance, Yuh, …): in the import dialog choose *Other provider* and map the
columns (date, asset, quantity, price, amount …).

**Bank account statement** (savings account): in your e-banking open the account → account transactions / movements →
choose period → export as **CSV** (some banks call the format *Excel/CSV*). Then import it into a portfolio of type
*Savings accounts with pots* – see [Savings accounts and pots](#savings-accounts-and-pots).

## Prices & tickers
On import the Yahoo ticker is set automatically where possible (BTC → `BTC-CHF`, IBKR with exchange LSE →
`VWRA.L`, SIX → `CHSPI.SW` …). If a ticker is missing, the position is valued at the last purchase price – a notice
appears at the top. Click the position to set the ticker or enter a manual price.
Suffixes: `.SW` SIX, `.L` London, `.DE` Xetra, `.AS` Amsterdam, `.PA` Paris, no suffix = USA.

The *24h* column shows the change vs. the previous close (in the quote currency). Before the market opens and at
weekends this is the change on the last trading day. The figure below *Total value* likewise compares the latest price
with the previous trading day's (“vs. previous day”); deposits and withdrawals are not counted. Pillar 3a funds often
publish only one price per trading day, and with a delay.

**Automatic refresh:** under *Settings → General* you choose how often the server fetches prices: every 15 or
30 minutes, every hour or every 4 hours (default, or `FD_PRICE_TTL`). Stocks, ETFs and indices are only fetched during
trading hours and once shortly after the close (closing price); in the evening and at weekends they rest. Crypto and
currencies always follow the interval, funds with one price per day are fetched at most twice a day. If Yahoo throttles
with “429 Too Many Requests”, the automatic refresh pauses (10 minutes, longer if it repeats, at most 3 hours). An
open dashboard reloads its figures every 5 minutes. The *Refresh prices* button at the top fetches all prices immediately at any time.
Yahoo publishes no official limit; a few dozen tickers every 15 minutes stay far below the known rules of thumb.
Shorter intervals hardly help, as Yahoo delays SIX prices by about 15 minutes.

The server needs internet access to `query1.finance.yahoo.com` for this.

## Returns, income and benchmark

Below the chart, the **Returns & income** card (in every portfolio and in the *Total* tab) shows:

- **Your return per year** (XIRR, money-weighted) – your personal annual return: it accounts for when and how much you
  invested. Paying in a lot before a rise puts it above the investment return.
- **Investment return per year** (time-weighted) – how the invested money performed, without the effect of deposits and
  withdrawals. Funds and indices are measured the same way, so the figure is directly comparable.
- **Why do the percentages differ?** – explains the figures using your own portfolio.
- **Per year** – gain in your currency (change in value excluding deposits and withdrawals) and the return of each
  calendar year.
- **Income** – dividends and interest per month (last 24 months) or per year as bars, after withholding tax, plus the
  total of the last 12 months.

With less than a year of history the return since the start is shown instead of an annual figure. Above the chart the
time-weighted return of the selected period (1M … Max) is shown as well.

**Reading the chart:** hover to see value, gain and money invested on that day. Drag with the mouse button held (two
fingers on a phone) to measure gain and return between two days, excluding deposits and withdrawals. With the keyboard:
arrow keys for the day, together with Shift for a period.

**Benchmark:** enter a Yahoo ticker under *Settings → General*, e.g. `VT` (Vanguard Total World), `URTH` (MSCI World)
or `CHSPI.SW` (SPI). The chart then shows a third line: what you would have if you had invested (and withdrawn) the
same amounts on the same days in this index – converted into your base currency. The returns card shows the index
return per year and overall. Prefer an accumulating or broad ETF; plain indices such as `^SSMI` exclude dividends.
The field itself tells you whether prices exist for the ticker.

## Net worth

In the *Total* tab the **Other items** card holds assets outside your portfolios and debts; the **net worth** then
becomes the main figure at the top, with its composition: e.g. pension fund
(amount from your pension statement), property, another account or a vehicle, and as debts a mortgage, loan or
leasing. You enter the amounts yourself (*+ Item*); recording a new balance with a date keeps the history, and the list
shows the change since the previous balance. Hidden portfolios and pots are excluded here too. With only one
portfolio, add the first item under *Settings → General → Portfolios*; the *Total* tab then appears.

## Year-end statement for the tax return

The *Taxes* button at the top (or `#/steuern`) shows a filling aid for the Swiss securities schedule for each year:
every holding with quantity, price as of 31 December, tax value, income A (with Swiss withholding tax), income B
(without) and foreign withholding tax, plus totals, **CSV** and **Print**. While the year is running it is marked
*provisional*. The base currency must be CHF.

- **Who owns what?** Per portfolio *Me*, *Partner* or *Joint 50/50*, per account for pillar 3a. At the top you choose
  whose return it is (*Both together* for a joint return).
- **Deselect:** holdings and savings pots can be left out, e.g. money that belongs to someone else. They stay visible
  under *Not included* with a reason.
- **Pillar 3a** is not part of your taxable assets: only the year's contributions are shown for the deduction.
- **FTA price list:** download the full list (*Initial*, XML as ZIP) from
  [ICTax](https://www.ictax.admin.ch/extern/en.html#/xml) and upload it; the view links to this page. Tax values and income, including that of accumulating
  funds, then come from the official list; distributions that are capital gains do not count. Holdings are matched by
  ISIN. For IBKR the import reads it from the Activity Statement; if it is missing, enter it in the view (or upload the
  statement again, the preview is enough). The list is still updated in the following year and can be loaded again.
- **Limits:** a filling aid, not an official tax statement. Cash on broker accounts is not tracked in standard
  portfolios. Optional dividends, income not yet set and securities quoted in percent are marked for checking.

## Automatic backups

The dashboard stores a backup in the data folder **every day** (subfolder `backups`, for other users
`users/u<number>-backups`) and keeps the newest 14. Set the frequency (daily, weekly, off) and the number under
*Settings → Data → Automatic backups*; there you can also download, restore directly or delete backups, and *Back up
now* creates one immediately. Before every restore (also from an uploaded file) the dashboard saves the current state.
Lowering the number deletes the oldest automatic backups immediately; the dashboard asks first.
The files are compressed JSON (`.json.gz`) in the same format as *Download backup*. As they live on the same device,
they do not replace a backup elsewhere (e.g. a Proxmox backup of the container or a downloaded file now and then).

## Target quantity (goal per holding)
Click a holding → enter a *Target quantity*, e.g. 1 BTC or 100 units of VWRA. While you type, the dialog shows how
much is missing and what it costs at the current price. The *Holdings* table then gets a *To target* column with the
missing amount, the missing quantity and your progress, plus the cost to reach all targets below it. Fees are not
included. Targets apply per portfolio; clear the field to remove a target.

## Savings accounts and pots
For savings accounts, create a portfolio of type **Savings accounts with pots** (tab *+* or *Settings → Portfolios*).

- **Import:** export the account statement as CSV in your e-banking and import it – bank and columns are detected
  automatically. Supported are **Will Be, ZKB, UBS** (German and newer English format), **PostFinance, Raiffeisen,
  Migros Bank, Valiant, Neon, Yuh, BCV, BEKB and BancaStato**; other banks usually work too if the file has columns
  such as *Date*, *Text* and *Amount* or *Debit*/*Credit* (German, French, Italian or English, also with preamble
  lines). The import dialog has a *Savings account name* (empty = name of the bank), so several savings accounts can
  live in the same portfolio. Credits become deposits, debits withdrawals, interest closings interest, account fees
  fees, and withholding tax is deducted. Name and address from multi-line booking texts are not stored. Manual
  deposits: *+ Transaction*, type *Deposit*, asset = account name. Sample files with made-up values:
  `beispiel-csv/sparkonto_*.csv`. The formats come from public open-source parsers and could not be checked against a
  real export for every bank – if a statement is not recognised, please open an
  [issue](https://github.com/Kevegl/finance-dashboard/issues) with its header line (without amounts).
- **Performance:** as for pillar 3a – total value, *Paid in*, *Gain since start* (= interest minus fees) and the
  development over time. Each account appears as its own holding with its interest.
- **Pots:** use *+ Pot* to create e.g. “Emergency fund”, “Holidays” or “Car”, optionally with a savings goal and a
  progress bar. With a goal and a date under *Reach goal by*, the pot shows the monthly savings rate needed (missing
  amount divided by the full months until that date, rounded up); it can be switched off per pot. The total of the shown
  rates appears above the pots. *Move money* (or *+ Add* / *− Take out* on a pot) moves an amount of one account from “unallocated”
  into a pot, between pots or back. A pot can hold money from several accounts. The money stays on the account –
  balance and interest do not change; new interest goes to “unallocated”. Transfers can be undone; a deleted pot
  releases its money. If a withdrawal leaves more money in the pots than on the account, a notice appears. A transfer
  cannot be undone if that would leave more money in the pots than on the account. To change the order of the pots,
  drag a tile to another position with the mouse.
- **Good to know:**
  - Re-importing the same statement is fine – duplicates are skipped. If it is accidentally imported under another
    account name, the preview warns you and offers to assign the bookings to the existing account instead of counting
    them twice.
  - If an account has the same name as a share in another portfolio (e.g. account “UBS” and UBS shares), it is kept as
    “UBS (Konto)” so the two do not share price and asset class.
  - If you rename an account (by editing all its bookings), the pot allocations move along. Money in pots of an account
    without bookings can still be taken out.
  - For accounts in a foreign currency, pots work in the base currency, the same as the display.
  - A custom transaction list (columns such as type, asset, quantity) is not treated as a bank statement and goes to
    column mapping.

## Finpension Invest (free assets)

- Export the transaction report (`transaktions_report.csv`) in the Finpension app and import it into a normal
  portfolio – it is detected automatically (example: `beispiel-csv/finpension_invest.csv`).
- Buys and sells are kept in the fund currency including stamp duty and exchange fees; dividends and custody or
  wealth management fees are imported too. Funds from Finpension's range get their ISIN so the price ticker is found
  automatically; an unknown fund keeps its name and the price is only taken over from a name search if it matches
  your own purchase price.
- Currency exchanges and deposits are skipped: the exchange is already in the purchase price, and a normal portfolio
  counts what was bought. For a pillar 3a portfolio use the Finpension 3a report (see below).

## Pillar 3a: Finpension and VIAC

- **Finpension:** export the transaction report as CSV and import it (detected automatically).
- **VIAC:** offers no CSV export – import the PDF statements instead (several PDFs at once or as a ZIP).
  Recognised are trade confirmations (buy/sell), distributions, interest and management fees.
- Deposits/withdrawals and transfers between foundations are pure cash movements and are skipped.
- Interest and account fees go through the position “CASH” and flow into “Net income”.
- The funds usually have no Yahoo price – they are valued at the last buy/sell price (quite current with monthly
  purchases) or a manual price (click the position).
- PDF import needs `pdftotext` (package `poppler-utils`, installed by install.sh).
- **Several 3a accounts in one portfolio:** a report always covers one whole account – for every provider: each CSV
  file, each ZIP of statements or all PDF statements selected together (e.g. VIAC). The import recognises the account
  from bookings that already belong to an account (e.g. a newer report of the same account). If it cannot tell, it
  asks: choose an existing account or enter a new name. The suggestion is the only account of the same provider that
  ends before the report (new statements), otherwise a new account (“Finpension 1”, “VIAC 1” …). Several reports can
  be uploaded at once. If you imported before this version, simply upload the reports again – existing bookings are
  assigned to the chosen account, not duplicated. Single transactions can be assigned via *Assign account* or when
  editing; the *3a account* field in the import assigns all bookings to one fixed account.
- **Closed accounts** (everything transferred to another foundation or withdrawn, e.g. VIAC → Finpension) no longer
  count as accounts; the card lists them with the transfer and the gain until then. A transfer from another 3a account
  counts as paid in at the receiving account (shown as “incl. transfer”).
- **“Pillar 3a accounts” card:** value, paid in, gain and share per account, plus the goal that a number of accounts
  (default 5) are equally large at staggered withdrawal – one account per year from 60 (with 5 accounts 60–64), all
  before the pension fund lump sum at 65, because lump sums in the same year are added together; this breaks the
  progression of the capital withdrawal tax. Contributions run until the end of work, at most until the last withdrawal. The largest account is withdrawn first;
  accounts withdrawn later grow longer and receive contributions longer. The card shows withdrawal ages, the target
  amount per account, forecast and progress per account, accounts that are too large and how to split the next
  contribution (real return from *Savings tips & retirement*, the 3a maximum every year). Number of accounts, first
  withdrawal, end of work, your age and the 3a maximum can be changed under *Adjust goal*.
- **Enter the 3a maximum yourself:** under *Adjust goal* or in the profile of *Savings tips & retirement*, in case the
  amount changes before an update with the official values arrives (empty = official value).

## Savings tips & retirement

The *Retirement* button at the top (or `#/vorsorge`) opens a dedicated view with the tabs *Overview*,
*FIRE & pension*, *Tips* and *Profile*. Details are collapsed below each chart.

- **Pillar 3a and deadlines:** a timeline of the next 12 months (health insurance 30 Nov, 3a / pension-fund buy-in until year end, tax
  return …) and a ring showing how much you have already paid into pillar 3a this year – the payments in your 3a portfolios are counted.
- **Your taxes:** estimate of income tax, marginal rate and savings from a 3a payment, a 3a catch-up payment and a
  pension-fund buy-in (one-off vs. staggered). You can enter the marginal rate from your own tax bill under *Profile → More settings*.
- **Municipal tax rates:** for the canton of Zurich the server fetches the current rates automatically (at most once a
  day) from the open data of the Statistical Office (`www.web.statistik.zh.ch`, dataset «Steuerfüsse der Zürcher
  Gemeinden» on opendata.swiss). New years appear as soon as the canton publishes them; in the profile the fetch can
  be triggered or switched off. Alternatively upload the CSV manually (the year is read from the file name; uploaded
  tables are not overwritten by the fetch). Then choose your municipality and denomination; municipalities with
  several rates (school/church municipalities) offer a choice of variants. A chart shows where your
  municipality ranks among all municipalities of the canton.
- **Multiple 3a accounts:** e.g. show or compare your own and your partner's account separately; per account you can
  set pension-fund affiliation, earned income and taxable income.
- **FIRE & pension:** use the slider to pick the age you stop working and see at once whether your money lasts to 95
  (pillar 3a only counts from age 60),
  along with wealth by age (saving, bridge, pension), progress to your FIRE number, the earliest exit age and what you
  live on in retirement. AHV contributions as a non-employed person and the pension gap are under *All figures*. Wealth is taken from your portfolios (can be overridden).
- **Example values:** as long as the profile still holds default values, the results are marked as an example. Enter your
  own values or confirm them with *These are correct*.
- **Tips & tricks:** about 45 tips on taxes, retirement provision, investing, everyday life, FIRE, retirement and
  upcoming law changes – with personal figures from your profile, to expand and tick off; the
  six with the biggest impact come first.

**New year:** 3a payments and deadlines always refer to the current year. Annual tips (3a, health insurance,
deductions …) reopen on 1 January, one-off ones stay done; time-limited tips disappear after their year of validity.
Official yearly values (maximum AHV pension, 3a maximum, federal tariff) are in `YEAR_VALUES`/`FED_BY_YEAR` in
`app/static/plan.js` and arrive via updates. If they are missing for a new year, the previous year's values apply with
a notice – there you can enter the new maximum AHV pension; the 3a maximum amounts (24 % and 120 % of the annual
maximum pension) are calculated from it.

The profile is stored on the server (in the database, so it is part of the backup). All tariffs are approximations
(federal tax per the official 2026 tariff, cantonal tax simplified) and are not advice. Further cantons can be added
in `app/static/plan.js` (`CANTONS`, `DEADLINES`, `TIPS` with `canton`).

## Multiple users

Several people can use the same installation, each with their own dashboard: their own portfolios, transactions,
settings, savings profile and sign-in (password, two-factor, recovery code). Nobody sees the data of anyone else.

- **Sign up:** first the administrator switches sign-up on under *Settings → Users*. Then on the sign-in page click *Create a new account*, choose a username and password and save the recovery
  code shown afterwards. The new dashboard starts empty.
- **Administrator:** the user created during the initial setup. Only the administrator sees *Settings → Users*: a list
  of all users, *Delete* (removes the account with all its data) and the switch *New users may sign up on the sign-in
  page* (off by default; switch it off again once the accounts exist). Updates are installed only by the administrator.
- Each user has a separate database: the administrator's stays `finance.db`, further users get `users/u<number>.db`
  in the data folder. Backups (*Download backup*) contain only the data of the signed-in user.
- **Forgot password?** Enter your username and recovery code. `--reset-password` resets only the administrator's sign-in.
- At most 3 new accounts per hour and address can be created.

## iPhone widget (Scriptable)

Your key figures on the iPhone Home Screen: total value, money invested, gain, last day, the history of the last
12 months and your portfolios (small, medium and large widget; extra large on the iPad).

1. Install the free app [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) on the iPhone.
2. Open the dashboard on the iPhone, go to *Settings → iPhone widget* and tap *Copy script* (or *Download script*).
3. In Scriptable create a new script with **+**, paste it and run it once (▶). Enter the dashboard address, your
   username and password (and the two-factor code, if switched on).
4. On the Home Screen add a Scriptable widget, tap it while editing and choose the script.

The widget refreshes about every 30 minutes; a tap opens the dashboard. The iPhone must reach the dashboard: at home in
your Wi-Fi or on the go through your VPN (WireGuard/Tailscale). Without a connection the widget shows the last figures
with their time. Portfolios you switched off in the *Total* tab are left out of the widget as well.

**Security:** the password is not stored. The dashboard gives the widget its own token that can only read these
figures (no transactions, no other functions), is kept in the iOS keychain and expires after 30 days; then run the
script again to sign in. You choose the validity yourself under *Settings → iPhone widget*: any number of days
(1–3650) or unlimited. The change also applies to widgets that are already signed in. *Settings → iPhone widget* lists all widgets with their last use and revokes them; *Sign out* or *Sign in again* in
the script revokes its own access right away. Changing
the password or *Sign out all other devices* also signs out all widgets. With a self-signed certificate it is best to
install the certificate on the iPhone and trust it (*Settings → General → About → Certificate Trust Settings*); the
script can alternatively connect without checking the certificate. In local mode (program/`start.*`) the widget is not
available, because the dashboard is reachable only from the same computer.

## Settings

The settings are split into tabs: *General* (title, base currency, language, price refresh, benchmark, news ticker, portfolios, net worth), *Security*
(account & password, two-factor sign-in, recovery code, sessions), *Users* (administrator only), *iPhone widget*,
*Data* (backup & restore, automatic backups, CSV export) and *Updates*. A dot on the *Updates* tab marks a new version, a red dot on
*Security* a missing recovery code. Each tab has its own address (e.g. `#/einstellungen/updates`).
Changes are saved automatically (status at the top of the card); only user name and password have a save button.

## Language & news ticker

- **Language:** German or English under *Settings → General*. Applies to the whole dashboard and the news.
- **News ticker:** a scrolling line above the portfolio tabs with current headlines (Google News, last 14 days) about
  the positions held in the open portfolio. The server fetches the items and caches them for 30 minutes; the browser
  never connects to Google directly. Can be switched off in the settings.
- The search term can be customised per position: click the position → *News search term* (empty = name of the
  position).
- **Pillar 3a:** pension funds never make headlines. In 3a portfolios the ticker therefore maps the funds to their
  market (e.g. SMI, world markets, Wall Street, emerging markets, Swiss real estate, SNB interest rates, gold) and
  additionally shows news about the provider (VIAC, Finpension) and pillar 3a in general. A position's own news search
  term takes precedence.

## Problems & wishes

**Something does not work?** Open an [issue on GitHub](https://github.com/Kevegl/finance-dashboard/issues/new) and
briefly describe:
- which variant you use (program for Windows/Mac, Python variant, Docker or Proxmox) and the version
  (*Settings → Updates*),
- what you did, what happened and what you expected,
- the error message or a screenshot.

> **Please do not attach real financial data**: no own CSV/PDF exports, backups, account numbers or screenshots with
> real amounts. Issues are public. Replace values with made-up ones or black them out.
> For an import problem, two or three lines of the file with changed numbers are enough.

**Planned:** more features, e.g. imports from further brokers and 3a providers. Wishes are welcome as an issue, ideally
with a sample file containing made-up values.

## Development & tests

```bash
cd app && python3 server.py      # server mode, http://localhost:8080, data in data/
python3 app/launcher.py          # local mode as with a double-click, http://127.0.0.1:8765
python3 tests/smoke_server.py    # quick test of server mode incl. import of all sample CSVs
python3 tests/multi_user.py      # several users: sign-up, separate data, administrator rights, deleting a user
python3 tests/widget_api.py      # iPhone widget: read-only token, key figures, revoking
python3 tests/calc_unit.py       # unit tests: numbers, dates, calculation, login lockout, setup code
python3 tests/tax_report.py      # year-end statement: price list, ownership, deselection, pillar 3a
python3 tests/update_verify.py   # signature check of the update service (git + ssh-keygen)
node tests/ui_globals.js         # no global name defined twice across the UI scripts
python3 tests/smoke_local.py     # quick test of local mode (start, sign-in, second instance, quit)
```

The folder `beispiel-csv/` contains test files for all formats (made-up values).

**Server structure** (`app/`, Python standard library only):

| File | Contents |
|---|---|
| `server.py` | HTTP: routing tables `GET_ROUTES`/`POST_ROUTES`, login protection, startup |
| `taxreport.py`, `kursliste.py` | Year-end tax statement, reading the FTA price list |
| `config.py` | Environment variables and constants; `config.BASE` = current base currency |
| `store.py` | SQLite: `db_tx()` (transaction, closes the connection), schema/migrations, settings, backup |
| `validate.py` | Validation of date, numbers and type of a transaction |
| `auth.py` | Password hash, sessions, users (sign-up, administrator), two-factor, recovery code, sign-in log |
| `portfolio.py` | Calculation: holdings, cost basis, income, history |
| `widget.py` | Key figures for the iPhone widget (`/api/widget/summary`); script in `static/scriptable-widget.js` |
| `prices.py`, `news.py`, `muni.py` | Prices/exchange rates, news ticker, municipal tax rates (external requests) |
| `importers.py`, `uploads.py` | Provider CSV formats, PDF/ZIP upload |
| `updates.py`, `local_update.py`, `launcher.py` | Updates (root service, releases), local mode |

**Regenerating the README screenshots:** `python3 docs/screenshots/demo_data.py /tmp/fd-demo` creates a demo
dashboard with made-up values and prices. Then start the server with it
(`FD_DATA_DIR=/tmp/fd-demo FD_PRICE_TTL=999999999 python3 app/server.py`) and run
`node docs/screenshots/shoot.js http://127.0.0.1:8080 docs/screenshots <import-CSV>` (Playwright required).
For the settings image also start the server with `FD_LOCAL=1` and call `shoot.js` with `local`. GitHub Actions runs
the quick tests on every push on Windows, macOS and Linux (`.github/workflows/tests.yml`), including the start
scripts and the Docker image.

### Publishing a new version

1. Raise the version number in `app/VERSION`, e.g. to `1.1.0`, commit and push. Scheme `major.minor.patch`:
   **patch** (`1.2.0` → `1.2.1`) for bug fixes and small improvements, **minor** (`1.2.1` → `1.3.0`) as soon as a
   new feature is included, **major** (`1.x` → `2.0.0`) only for breaking changes, e.g. when returning to the
   previous version with the same database is no longer possible. For updates, only a higher number matters.
2. On GitHub under *Releases → Draft a new release* create the tag `v1.1.0` (must match `app/VERSION`), briefly
   describe the changes and click *Publish release*.
   Alternatively in a terminal: `git tag -a v1.1.0 -m "Changes …" && git push origin v1.1.0`. The tag message becomes
   the release notes; the workflow creates the release itself. Once [signed updates](#signed-updates) are
   set up, the workflow *Release signieren* signs the version; with *Required reviewers* approve it first under *Actions* (*Review
   deployments*). Do not change `.github/workflows` on `main` until then, otherwise GitHub rejects the tag. Until then the update service will not install it.
3. The workflow `.github/workflows/release.yml` then builds automatically:
   - the Docker image `ghcr.io/kevegl/finance-dashboard:1.1.0` and `:latest`,
   - the Windows `.exe` and the Mac app, tests both and attaches them to the release.

   For the very first image the package must be made public once: GitHub → *Packages* → `finance-dashboard` →
   *Package settings* → *Change visibility* → *Public*.

All installations on the «Releases» channel (program, Python variant, Docker notice and new Proxmox installations)
see the new version within a day. With *Run workflow* the release workflow can also be tested without publishing.
The built files are then available as artifacts of the run.

## Security

**Sign-in** (all variants)
- You choose username and password on the first visit. The password is stored only as a PBKDF2 hash.
  After 5 failed attempts sign-in from that address is blocked for 15 minutes, even with many simultaneous requests.
- **Setup code** (server and Docker): as long as no password is set, the initial setup requires a one-time code. This
  way nobody on the network can take over a fresh installation before you. The code is in the output of
  `install.sh`, in the log (`journalctl -u finance-dashboard` or `docker logs`) and in `setup-code.txt` in the data
  folder. It is deleted after setup; after `--reset-password` there is a new one. In local mode (program/`start.*`,
  reachable only from this computer) no code is needed. Instead the local dashboard only answers requests addressed to
  `127.0.0.1` or `localhost`, so a web page cannot reach it under its own domain name (DNS rebinding).
- **Recovery code:** after setup the dashboard shows a code like `K7Q2M-…` once. Keep it separate from your password,
  e.g. in a password manager or printed. With it you set a new password on the sign-in page under *Forgot password?*,
  without any commands. A new code is issued immediately afterwards. Existing installations generate their code under
  *Settings → Security → Recovery code*.
- **Two-factor sign-in (optional):** switch it on under *Settings → Security → Two-factor sign-in* and scan the QR code with an
  authenticator app (e.g. Google Authenticator, Microsoft Authenticator, 1Password, Bitwarden). Alternatively type
  the key in by hand. On a phone the link *Open in authenticator app* opens the app directly. After that sign-in
  additionally needs the 6-digit code. Lost your phone? The recovery code switches two-factor sign-in off.
- **Sign-in log:** *Settings → Security → Sessions* shows the last sign-in, the failed attempts of the last 30 days and a log
  with time and address. On the server the events are also in the system log (`journalctl -u finance-dashboard`).
- Sessions expire after 30 days. Under *Settings → Security → Sessions* you can sign out all other devices. Changing the
  password signs them out automatically.

**Server installation (Proxmox/LXC)**
- HTTPS with an automatically renewed certificate. The dashboard runs as its own user without special privileges,
  heavily restricted by systemd: it may only write to its data folder, has no access to devices, kernel settings or
  other processes and may only use the necessary system calls. If the service does not start in a container with the
  full restrictions, `install.sh` relaxes only the container-dependent options and reports it.
- **Automatic security updates:** `install.sh` sets up `unattended-upgrades`. Debian then installs security updates,
  e.g. for Python and OpenSSL, by itself every day. Affected services are restarted afterwards.
  To switch off: set both values in `/etc/apt/apt.conf.d/20auto-upgrades` to `"0"`.
- Dashboard updates run through a separate service, see [Updates in the dashboard](#updates-in-the-dashboard-proxmox).
- Make it reachable from outside only through a VPN (WireGuard/Tailscale), no port forwarding on your router.

**Local and Docker:** locally the dashboard is reachable only from your own computer (`127.0.0.1`).
Docker runs without HTTPS and therefore belongs only in your home network or behind a VPN. Current system libraries
arrive there with every new image.

## Privacy
Your financial data stays on your device or server. There is no user account, no cloud and no telemetry. The dashboard
connects only to these services, always from the server and never directly from the browser:

| Service | Purpose | What is sent |
|---|---|---|
| Yahoo Finance | Prices and exchange rates | Ticker symbols of your positions |
| Google News | News ticker (can be switched off in the settings) | Search terms for your positions |
| Statistical Office of the canton of Zurich | Municipal tax rates (savings tips) | nothing personal (open data) |
| GitHub | Daily check for new versions, download of updates | nothing personal |

Quantities, amounts and transactions never leave the device.

The repository contains only code and made-up sample data. Database, backups, your own CSV/PDF exports, `.env` files
and certificates are excluded via `.gitignore`. When tested locally the database ends up in `data/` (also ignored).
