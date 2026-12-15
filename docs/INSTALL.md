# Getting started and setup

You need **Node.js 22 or newer**, **yt-dlp** and **ffmpeg**. The one-line install sets all of it up for you.

- [Quick start](#quick-start)
- [One-line install](#one-line-install)
- [Windows, step by step](#windows)
- [Linux, step by step (Debian, Ubuntu, Raspberry Pi OS)](#linux-debian-ubuntu-raspberry-pi-os)
- [Docker](#docker)
- [Settings](#settings)
- [GIFs in the chat](#gifs-in-the-chat)
- [Your data](#your-data)
- [Keep it running](#keep-it-running)
- [Letting friends in](#letting-friends-in)
- [Updating](#updating)
- [Troubleshooting](#troubleshooting)

> [!NOTE]
> **Use a release** from the [Releases page](https://github.com/Hoyle95/couchwave/releases): they're tested.
> The code on `main` is the very latest, and may not be.

> [!TIP]
> **Run it at home**, on a computer that uses your home internet: a spare PC, a Raspberry Pi or a NAS.
> YouTube often blocks downloads from rented servers and cloud hosts with its bot check, but rarely from a
> home connection. A rented server can work, but expect to need [`youtubeCookies`](#settings).

## Quick start

1. Install it with the [one-line install](#one-line-install) (or step by step on [Windows](#windows) or
   [Linux](#linux-debian-ubuntu-raspberry-pi-os)).
2. Open <http://localhost:3000>. The room password is shown at the end of the install, and kept in
   `config.json`.
3. Send your friends the address and the room password (see [Letting friends in](#letting-friends-in)).
   The first time they join, they pick a nickname and a password for it.

<p align="center"><img src="screenshot-join.png" alt="The join screen: a profile picture and nickname with its own password under &quot;You&quot;, the room password below, and a Join the party button" width="450"></p>

## One-line install

**Windows**: open **PowerShell** (from the Start menu) and paste:

```powershell
irm https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.ps1 | iex
```

**Linux** (Debian, Ubuntu, Raspberry Pi OS): open a terminal and paste:

```sh
curl -fsSL https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.sh | bash
```

It:

- installs Node.js, yt-dlp and ffmpeg if they're missing (with winget on Windows, apt on Linux),
- downloads the newest release into `Couchwave` in your home folder (`couchwave` on Linux), checked against
  GitHub's checksum,
- makes it start with the computer, and lets friends on your home network in (a Windows Firewall rule for
  private networks, or ufw rules if ufw is on),
- starts it, and shows its address, the one for friends at home, and the room password. If port 3000 is
  taken, a new install uses the next free one.

On Windows it asks for administrator rights once; on Linux, for your `sudo` password. Run it as the user
Couchwave should run as: run as root, Couchwave runs as root too (it works, but an ordinary user is safer).

You can read the scripts first: [install.ps1](https://github.com/Hoyle95/couchwave/blob/main/install.ps1)
and [install.sh](https://github.com/Hoyle95/couchwave/blob/main/install.sh). To install somewhere else, set
`COUCHWAVE_DIR`; to pick the port of a new install, `COUCHWAVE_PORT` (in PowerShell,
`$env:COUCHWAVE_PORT = 3001` before the line; on Linux, end the line with `| COUCHWAVE_PORT=3001 bash`).

**To uninstall**: on Windows, double-click `stop.cmd` in the Couchwave folder, run
`Unregister-ScheduledTask Couchwave` and `Remove-NetFirewallRule -DisplayName Couchwave` in an administrator
PowerShell, and delete the folder. On Linux: `sudo systemctl disable --now couchwave`,
`sudo rm /etc/systemd/system/couchwave.service` and `rm -r ~/couchwave`.

## Windows

1. Install the tools in PowerShell, then close and reopen it:

   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install yt-dlp.yt-dlp
   winget install Gyan.FFmpeg
   ```

2. Download **couchwave-…zip** from **Assets** under the newest release on the
   [Releases page](https://github.com/Hoyle95/couchwave/releases) (not "Source code"). The zip has no folder
   inside, so make an empty folder first (like `Documents\Couchwave`), then right-click the zip,
   **Extract All**, **Browse**, and pick that folder.

3. Double-click **`start.cmd`** in that folder and keep the window open. To stop Couchwave, close the window
   or double-click **`stop.cmd`**.

4. Open <http://localhost:3000>. The room password is in **`config.json`**, made on the first run with the
   other [settings](#settings). Couchwave restarts by itself when you save it.

## Linux (Debian, Ubuntu, Raspberry Pi OS)

1. Install the tools:

   ```sh
   sudo apt update
   sudo apt install -y nodejs ffmpeg python3 git curl unzip
   node --version    # needs v22 or newer
   mkdir -p ~/.local/bin
   curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o ~/.local/bin/yt-dlp
   chmod +x ~/.local/bin/yt-dlp
   export PATH="$HOME/.local/bin:$PATH"
   ```

   yt-dlp comes from its own release, not `apt`, so Couchwave can keep it up to date. If Node.js is older
   than 22, install a newer one from [nodejs.org](https://nodejs.org/en/download). On other distros, install
   the same things with your package manager.

2. Get the latest release and start it:

   ```sh
   git clone https://github.com/Hoyle95/couchwave.git
   cd couchwave
   git checkout "$(git describe --tags --abbrev=0 origin/main)"   # the latest release
   node server.js
   ```

   Or unzip **couchwave-…zip** from the [Releases page](https://github.com/Hoyle95/couchwave/releases) into
   a folder of its own (`mkdir ~/couchwave && unzip ~/Downloads/couchwave-v*.zip -d ~/couchwave`), and run
   `node server.js` there.

3. Open <http://localhost:3000>. The first start shows the address, the address for friends at home and the
   room password, saved in **`config.json`** with the other [settings](#settings) (restart Couchwave after
   changing them).

## Docker

For a NAS or home server that runs Docker (Unraid, Synology, TrueNAS, Portainer, or Docker Compose). Each
release has an image for amd64 and arm64 (like a 64-bit Raspberry Pi), with Node.js, ffmpeg and yt-dlp
inside. Put this in a folder as `docker-compose.yml`:

```yaml
services:
  couchwave:
    image: ghcr.io/hoyle95/couchwave:beta
    ports: ["3000:3000"]
    volumes: ["./couchwave-data:/app/data"]
    restart: unless-stopped
```

then, from that folder:

```sh
docker compose up -d
docker compose logs couchwave
```

The logs show where to open it and the room password. Everything Couchwave keeps is in `couchwave-data`,
including its settings (`couchwave-data/config.json`; `docker compose restart` after changing them). To use
another port, change the first number in `ports` (like `"8080:3000"`).

- **Updating**: `docker compose pull`, then `docker compose up -d`. (`--update` doesn't work in Docker.)
- **Commands**: `docker compose exec couchwave node server.js --status`. To stop it, `docker compose stop`.
- **Health**: Docker checks [`/health`](#troubleshooting), so `docker ps` shows whether it's healthy.
- **Friends** use this computer's address and the first port number, like `http://192.168.1.20:3000`. For
  the internet, see [Letting friends in](#letting-friends-in).

## Settings

Settings are in `config.json`, made on the first run. With `start.cmd` on Windows, Couchwave restarts by
itself when you save it; otherwise, restart it. A setting that's missing uses its default.

- `password`: the room password. Changing it logs everyone out.
- `port`: 3000 by default.
- `votePercent`: how many of the people online must vote to skip a song or remove someone else's. 60 by
  default, so 2 of 3 or 3 of 5.
- `maxVideoHours`: the longest a video can be, in hours (each is downloaded in full). 3 by default; `1.5`
  or `0.25` work too. Longer ones are taken out of the queue, and Activity says why.
- `downloadAhead`: how many songs at the top of the queue download ahead of time. 20 by default; the rest
  download as they move up, so a long playlist doesn't fill the disk.
- `downloadsAtOnce`: how many download at the same time. 3 by default. Fewer is gentler on a slow connection.
- `public`: keep it `false` (see below).
- `trustProxy`: which proxies Couchwave believes about who's visiting and whether it's over `https://`. Most
  setups don't need it.
  - By default, proxies on this computer and on private networks (home, Docker, Tailscale) are trusted. A
    device there could pretend to be another address and dodge the limits on guessing, so keep those
    networks to people you trust.
  - A proxy anywhere else, like a rented server, needs its address listed: `["203.0.113.5"]` or
    `["10.8.0.0/24"]`.
  - `false` trusts none. Use it when nothing sits in front of Couchwave, and always if the internet can reach
    it directly (like Docker Desktop with a router port opened).
- `updateCheck`: once a day Couchwave asks GitHub whether there's a newer release, and says so in Activity.
  It installs nothing and sends nothing about you. `false` turns it off.
- `youtubeCookies`: only if YouTube keeps stopping downloads with its bot check, or a video needs a signed-in
  account. yt-dlp then uses a signed-in YouTube account, from either:
  - a cookies file exported from a browser where you're signed in, in the Netscape `cookies.txt` format
    ([yt-dlp's guide](https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies)), like
    `"youtubeCookies": "data/youtube-cookies.txt"` (keep it in `data/`),
  - or a browser on this computer: `"firefox"`, `"chrome"`, `"edge"`, `"brave"`, `"opera"`, `"vivaldi"`,
    `"whale"`, `"chromium"` or `"safari"`. On Windows, Chrome's and Edge's usually can't be read; use Firefox
    or a file.

  **Use a spare Google account**, not your main one. YouTube can block an account it thinks is a bot, and
  everyone in the room can play anything that account can see. Couchwave refuses links to an account's own
  lists (Watch Later, likes, history, subscriptions), but not, say, a private video shared with it.
- `klipyKey`: your own KLIPY key, for GIFs in the chat (see [below](#gifs-in-the-chat)).
- `gifFilter`: how strict KLIPY is about which GIFs show up: `"off"`, `"low"`, `"medium"` (the default) or
  `"high"`.

> [!WARNING]
> **Keep `public` set to `false`.** With `true` there's no room password: anyone who finds your address can
> join, chat, and add songs that **your computer then downloads**.

## GIFs in the chat

A GIF button beside the chat's emoji, with trending GIFs and a search from [KLIPY](https://klipy.com). It's
off until you add **your own free KLIPY key**:

1. Sign up at [partner.klipy.com](https://partner.klipy.com/), go to **API Keys**, and create a key.
2. Add it to `config.json`, with a comma after the line above it:

   ```json
     "public": false,
     "klipyKey": "paste your key here"
   }
   ```

3. Save (and restart Couchwave if it doesn't by itself), then refresh the page. If there's no **GIF** button,
   `data/server.log` says what's wrong with the key.
4. A new key is in **testing mode** (100 searches an hour for your whole room). Once it works, ask for
   **Production** access in the partner panel: it's free, with no limit.

Good to know:

- **Your friends can see the key**: GIFs load straight from each browser, so the page has it. That's how KLIPY
  keys work, but use this one only for Couchwave. If it's misused, delete it and make a new one.
- **KLIPY sees** the searches, which GIFs are sent, and each person's IP address, plus an id per person that
  doesn't say who they are. Never nicknames, messages or anything about your room.
- GIFs already sent stay if you remove the key; the button just goes away.

## Your data

Everything Couchwave saves is in `data/`: the queue, chat and history, the accounts (passwords are hashed)
and logins, the downloads and the log. **To back up, copy `data/` and `config.json`.** To wipe the chat,
Activity or history, see `--clear` in the [server commands](FEATURES.md#server-commands).

On Linux and Mac, only the user running Couchwave can read `data/` and `config.json`, so back them up as that
user (or with `sudo`). Docker leaves them as they are.

Couchwave also backs itself up daily into `data/backups/`, keeping the last 7 days: the accounts and logins,
the queue, chat and history, and `config.json`. To go back to one, stop Couchwave, copy that day's files
back (`config.json` into the Couchwave folder, the rest into `data/`), and start it. Songs aren't backed up:
queued ones download again.

No new downloads start while the disk has less than 2 GB free.

## Keep it running

### Windows: start with the PC

Open PowerShell **as administrator** in the Couchwave folder and run:

```powershell
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c start.cmd' -WorkingDirectory "$PWD"
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName Couchwave -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) `
  -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U) -Settings $settings -Force
```

It then starts at boot, without logging in, and restarts 5 seconds after a crash. If you move the folder,
run it again from the new place. To stop it, double-click **`stop.cmd`** (`Stop-ScheduledTask` alone leaves
Couchwave running). To start it again, `Start-ScheduledTask Couchwave` or restart the PC.

### Linux: run as a service

From the Couchwave folder:

```sh
sudo tee /etc/systemd/system/couchwave.service > /dev/null <<EOF
[Unit]
Description=Couchwave
After=network-online.target
Wants=network-online.target

[Service]
User=$USER
WorkingDirectory=$PWD
Environment=PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/env node server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now couchwave
```

After changing `config.json`: `sudo systemctl restart couchwave`.

## Letting friends in

**At home**, friends open `http://<this computer's IP>:3000`. The join screen shows it when you open
Couchwave on this computer; otherwise run `ipconfig` on Windows (the **IPv4 Address**) or `hostname -I` on
Linux. The first time, Windows asks whether Node.js may use the network: allow **private networks**.

**From the internet**, put one of these in front of it:

- **[Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/setup/)**: free, gives you an `https://`
  address, and needs no ports opened on your router.
- **[Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy)**: gets an `https://` certificate for your
  domain by itself. The whole Caddyfile:

  ```
  couch.example.com {
      reverse_proxy localhost:3000
  }
  ```

> [!IMPORTANT]
> **Don't just open Couchwave's port on your router.** Passwords would travel unencrypted, and everyone
> would look like one visitor to the limits on guessing.

Both use `https://`, which phones need to offer "Install app", and tell Couchwave who's visiting. They can
run on this computer or another at home. Other proxies work if they send `X-Forwarded-For` and
`X-Forwarded-Proto`; for nginx, add these next to `proxy_pass`:

```
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

A proxy that isn't on this computer or your home network also needs its address in
[`trustProxy`](#settings).

To log someone out, reset a forgotten password or delete an account, see the
[server commands](FEATURES.md#server-commands).

## Updating

Activity says when "a newer Couchwave is out", and the [changelog](../CHANGELOG.md) says what changed.
Updating never touches `config.json` or `data/`. Everyone else just refreshes the page.

**Easiest**: double-click `update.cmd` (Windows), or run `node server.js --update` in the Couchwave folder.
It asks first (it restarts Couchwave), then:

1. downloads the newest release and checks its checksum,
2. tries it on a spare port with a copy of your data, and stops if it doesn't start,
3. keeps the old version in `data/update/previous` and puts the new files in place,
4. restarts Couchwave (if you started it by hand, it stops it and asks you to start it again),
5. and puts the old version back if the new one doesn't come up.

If it's cut short, run it again. `--update --yes` skips the question. It doesn't work in a git copy (see
below) or Docker (pull the new image).

**Or run the [one-line install](#one-line-install) again.** It works for a Couchwave installed by hand too
(set `COUCHWAVE_DIR` if it's elsewhere).

**By hand**: stop Couchwave (`stop.cmd`, or `sudo systemctl stop couchwave`), unzip the newest
**couchwave-…zip** over your Couchwave folder, replacing the files (on Linux,
`unzip -o ~/Downloads/couchwave-v*.zip -d ~/couchwave`), and start it again. If the changelog says files were
removed, delete those.

**With git**, staying on releases: `git fetch --tags`, then
`git checkout "$(git describe --tags --abbrev=0 origin/main)"`, and restart Couchwave. For the very latest
code instead (not recommended): `git checkout main` and `git pull`.

## Troubleshooting

- **Songs fail with "Blocked by YouTube", "YouTube rate limit" or "bot check"**: run `yt-dlp -U`, then the
  song's retry button. Otherwise YouTube is checking your connection, often after many downloads, on a
  VPN or on a rented server, and at home it usually passes within hours. Meanwhile downloads and searches
  pause (a minute, then longer, up to 15), then go one song at a time. If it keeps coming back, see
  `youtubeCookies` in the [settings](#settings).
- **One song fails again and again** while others work: YouTube wants a signed-in account for it. Pick
  another version (or use `youtubeCookies`). `node server.js --remove-song <its number>` removes it without
  a vote.
- **"yt-dlp can't update itself here"**: it was installed with pip or a package manager. Update it that way
  now and then, or install it as in the [Linux](#linux-debian-ubuntu-raspberry-pi-os) steps.
- **"can't find yt-dlp"** (or ffmpeg, or ffprobe): install it as in the [Windows](#windows) or
  [Linux](#linux-debian-ubuntu-raspberry-pi-os) steps, then restart Couchwave (on Windows, reopen PowerShell
  or restart the PC first).
- **Friends at home can't connect** but <http://localhost:3000> works: they need this computer's IP, not
  `localhost`. On Windows, allow Node.js through the firewall: **Windows Security** → **Firewall & network
  protection** → **Allow an app through firewall** → tick **Private** for Node.js. On Linux with ufw:
  `sudo ufw allow 3000/tcp`.
- **Won't start**: `data/server.log` says why, usually a broken `config.json` or a port already in use (pick
  another `port`).
- **A command says Couchwave "didn't answer within 10 seconds"**: run it in the Couchwave folder, as the user
  Couchwave runs as.
- **"Disk full"**: less than 2 GB is free. Free some space and downloads carry on within a minute.
- **"Download stalled"**: it got nowhere for 5 minutes, so it's tried again. If it keeps happening, check the
  internet connection.
- **"Logins are paused"**: `data/accounts.json` can't be read. The log says why.
- **The queue, chat and history are suddenly empty**: `data/state.json` couldn't be read. The old one is kept
  beside it as `state.json.broken-…`.
- **"Too many wrong passwords for …"**: 20 wrong in 15 minutes, so new logins with that nickname wait 15
  minutes (or until a restart). For a forgotten password, see `--set-password` in the
  [server commands](FEATURES.md#server-commands).
- **"Too many wrong passwords"** for everyone at once, behind a proxy: Couchwave can't tell visitors apart.
  Check the proxy sends `X-Forwarded-For`, and see [`trustProxy`](#settings).
- **"Lots of new nicknames have been made from here"**: 10 new nicknames from one address in an hour. It
  clears after an hour or a restart.
- **The log says someone came "straight from the internet over plain http"**: a router port leads straight to
  Couchwave. Close it and use Cloudflare Tunnel or Caddy.
- **To check on it**: `node server.js --status`. **For an uptime monitor**: `/health` answers `{"ok":true}`,
  or 503 while Couchwave can't save its data or read its accounts. It says nothing else about your room.
