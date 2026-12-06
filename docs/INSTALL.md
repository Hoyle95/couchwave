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
> **We recommend a release** from the [Releases page](https://github.com/Hoyle95/couchwave/releases): they're
> tested. Cloning the repo gets the very latest code, which may not be. If you try it anyway, tell us how it
> goes on [Discord](https://discord.com/invite/pNtyzNkch6) or in an
> [issue](https://github.com/Hoyle95/couchwave/issues).

## Quick start

1. Install it with the [one-line install](#one-line-install) (or step by step: [Windows](#windows) or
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

It does what the step-by-step guides below do, with good defaults:

- on a new install, asks whether Couchwave may count this server, anonymously (type `y` or `n`; off unless
  you say yes: see [Counting servers](#counting-servers)),
- installs Node.js, yt-dlp and ffmpeg if they're missing (with winget on Windows, apt on Linux),
- downloads the newest release into `Couchwave` in your home folder (`couchwave` on Linux), and checks it
  against GitHub's checksum,
- makes it start with the computer (a scheduled task, or a service on Linux), and lets friends on your home
  network in (a Windows Firewall rule for private networks, or ufw rules if ufw is on),
- starts it, then shows its address, the one for friends on your network, and the room password. If another
  program uses port 3000, a new install takes the next free one (3001, 3002…).

On Windows it asks for administrator rights once (for starting with the PC and the firewall rule); on Linux
it asks for your password for `sudo`. **To update**, double-click `update.cmd` (Windows) or run
`node server.js --update` in the Couchwave folder (see [Updating](#updating)), or run the same line again. Either
way your `config.json` and `data/` are kept.

Like any script you paste from the internet, you can read it first:
[install.ps1](https://github.com/Hoyle95/couchwave/blob/main/install.ps1) and
[install.sh](https://github.com/Hoyle95/couchwave/blob/main/install.sh). Options: set `COUCHWAVE_DIR` to
install somewhere else, or `COUCHWAVE_PORT` to pick the port of a new install (in PowerShell,
`$env:COUCHWAVE_PORT = 3001` before the line; on Linux, end the line with `| COUCHWAVE_PORT=3001 bash`),
and `COUCHWAVE_COUNT_ME` to `yes` or `no` to answer its question ahead of time.

**To uninstall**: on Windows, double-click `stop.cmd` in the Couchwave folder, then in an administrator
PowerShell run `Unregister-ScheduledTask Couchwave` and `Remove-NetFirewallRule -DisplayName Couchwave`, and
delete the folder. On Linux, run `sudo systemctl disable --now couchwave`,
`sudo rm /etc/systemd/system/couchwave.service` and `rm -r ~/couchwave`.

## Windows

1. Install the tools. Open PowerShell and run:

   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install yt-dlp.yt-dlp
   winget install Gyan.FFmpeg
   ```

   Close and reopen PowerShell afterwards.

2. Get Couchwave: on the [Releases page](https://github.com/Hoyle95/couchwave/releases), download
   **couchwave-…zip** under **Assets** of the newest release (not "Source code"). The zip has no folder of
   its own inside, so first make a new, empty folder where you want Couchwave to live (like
   `Documents\Couchwave`): that's your Couchwave folder. Then right-click the zip, choose **Extract All**,
   click **Browse**, and pick that folder.

3. Double-click **`start.cmd`** in the Couchwave folder and keep the window open. To stop Couchwave, close
   that window, or double-click **`stop.cmd`**.

4. Open <http://localhost:3000>. The room password is in **`config.json`**, made the first time it runs,
   with the other [settings](#settings). Couchwave restarts by itself when you save it.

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

   yt-dlp is installed from its own release rather than `apt` so that Couchwave can keep it up to date
   (YouTube changes often, and old versions stop working). If `node --version` is older than 22 (yt-dlp
   needs it for YouTube), install a newer Node from [nodejs.org](https://nodejs.org/en/download). On other
   distros, install the same things with your package manager.

2. Get Couchwave (the latest release) and start it:

   ```sh
   git clone https://github.com/Hoyle95/couchwave.git
   cd couchwave
   git checkout "$(git describe --tags --abbrev=0 origin/main)"   # the latest release, not untested code
   node server.js
   ```

   Or download **couchwave-…zip** from the newest release on the
   [Releases page](https://github.com/Hoyle95/couchwave/releases) and unzip it into a new folder of its own
   (the zip has no folder inside), then start it from there:

   ```sh
   mkdir ~/couchwave
   unzip ~/Downloads/couchwave-v*.zip -d ~/couchwave
   cd ~/couchwave
   node server.js
   ```

3. Open <http://localhost:3000>. The first start shows the address, the address for friends at home and the
   room password it made up, saved in **`config.json`** with the other [settings](#settings) (restart
   Couchwave after changing them). The join screen, opened at `localhost` on this computer, shows the address
   for friends too.

## Docker

For a NAS or home server that runs Docker (Unraid, Synology, TrueNAS, Portainer, or plain Docker Compose). Each
release has an image for PCs and servers (amd64) and 64-bit Raspberry Pi and other ARM boards (arm64), with
Node.js, ffmpeg and yt-dlp inside. Make a folder for it, put this in it as `docker-compose.yml`:

```yaml
services:
  couchwave:
    image: ghcr.io/hoyle95/couchwave:beta
    ports: ["3000:3000"]
    volumes: ["./couchwave-data:/app/data"]
    restart: unless-stopped
```

then start it from that folder:

```sh
docker compose up -d
docker compose logs couchwave
```

The logs show where to open it and the room password it made up. Everything Couchwave keeps (its settings,
accounts, queue, downloads and backups) is in the `couchwave-data` folder, so the container can be removed and
made again without losing anything. The settings file is `couchwave-data/config.json` (see
[Settings](#settings)); after changing it, `docker compose restart`. To use another port, change the first
number in `ports` (like `"8080:3000"`) rather than `port` in config.json.

- **Updating**: `docker compose pull`, then `docker compose up -d`. "A newer Couchwave is out" in Activity
  says the same. (`--update` doesn't work in Docker: the image is the update.)
- **Commands** like `--status` run inside it: `docker compose exec couchwave node server.js --status`. To stop
  it, use `docker compose stop` (not `--stop`: Docker would start it again).
- **Being counted** is off unless you add `"countMe": true` to config.json: see
  [Counting servers](#counting-servers).
- **Health**: Docker checks [`/health`](#troubleshooting) by itself, so `docker ps` shows whether it's healthy.
- **Friends at home** use this computer's address with the first port number, like `http://192.168.1.20:3000`.
  To let friends in from the internet, point Cloudflare Tunnel or Caddy at `localhost:3000` as in
  [Letting friends in](#letting-friends-in).
- Couchwave runs as an ordinary user inside the container, and makes the data folder its own when it starts.
- yt-dlp keeps itself up to date inside the container; pulling a new image brings a fresh one too.

## Settings

Settings are in `config.json`, made on the first run. On Windows (`start.cmd`) Couchwave restarts by
itself when you save it; otherwise, restart it. A setting missing from an older `config.json` uses its default.

- `password`: the room password. Changing it logs everyone out.
- `port`: 3000 by default (any whole number from 1 to 65535).
- `votePercent`: how many of the people online have to vote to skip a song or remove someone else's.
  60 by default, so 2 of 3 or 3 of 5.
- `maxVideoHours`: how long any one video can be, in hours (each is downloaded in full to your computer). A
  longer one is taken out of the queue as soon as its length is known, and Activity says why.
  3 by default; any number works, like `1.5` (an hour and a half) or `0.25` (15 minutes).
- `downloadAhead`: how many songs at the top of the queue are downloaded ahead of time, so they play
  without waiting. 20 by default. The rest download as they move up, so a long playlist doesn't fill the disk.
  Songs that can never download (deleted or private videos) don't count.
- `downloadsAtOnce`: how many of those download at the same time. 3 by default. Fewer is gentler on a
  slow connection.
- `public`: see below. Keep it `false`.
- `trustProxy`: which proxies Couchwave believes about who's visiting and whether it's over `https://` (see
  [Letting friends in](#letting-friends-in)). Most setups don't need it.
  - By default, proxies on this computer and on private networks (your home network, Docker, Tailscale) are
    trusted. A device there could pretend to be at another address and so dodge the limits on guessing: keep
    those networks to people you trust.
  - A proxy anywhere else, like a rented server, needs its address or range listed: `["203.0.113.5"]` or
    `["10.8.0.0/24"]`.
  - `false` trusts no proxy. Use it when nothing sits in front of Couchwave, and always if it's reachable
    straight from the internet without one (like Docker Desktop with a router port opened, where every visit
    seems to come from inside).
- `countMe`: `true` lets Couchwave tell its maker once a day that this server is running, anonymously (the
  version, operating system, CPU type and whether it's in Docker). Off (`false`) unless you turn it on: see
  [Counting servers](#counting-servers).
- `updateCheck`: once a day Couchwave asks GitHub for a newer release, and says so in Activity and the log if
  there is (it installs nothing, and sends nothing about you or your room). `false` turns this off.
- `youtubeCookies`: only if YouTube keeps stopping downloads with its bot check, or a video only shows to
  signed-in accounts. It lets yt-dlp use a signed-in YouTube account, from either:
  - a cookies file, like `"youtubeCookies": "data/youtube-cookies.txt"`, exported from a browser where you're
    signed in to YouTube (in the Netscape `cookies.txt` format: see
    [yt-dlp's guide](https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies)). Keep it in
    `data/`, so it's never shared or uploaded.
  - or a browser on this computer where you're signed in to YouTube: `"firefox"`, `"chrome"`, `"edge"`,
    `"brave"`, `"opera"`, `"vivaldi"`, `"whale"`, `"chromium"` or `"safari"`. On Windows, Chrome and Edge's cookies
    usually can't be read; Firefox or a cookies file work.

  Use a spare Google account, not your main one: YouTube can block an account it thinks is a bot.
- `klipyKey`: your own KLIPY key, which turns on GIFs in the chat. Without it there's no GIF button. See
  [GIFs in the chat](#gifs-in-the-chat).
- `gifFilter`: how strict KLIPY is about what GIFs show up: `"off"`, `"low"`, `"medium"` (the default) or
  `"high"`. You can also block words and searches for your key in KLIPY's partner panel.

> [!WARNING]
> **Keep `public` set to `false`.** With `"public": true` there's no room password: anyone who finds your
> address can join, chat, and add songs that **your computer then downloads**. Nicknames keep their passwords,
> but strangers can make up new ones. We strongly recommend never turning it on, above all on the internet.

## GIFs in the chat

Couchwave can show a GIF button next to the emoji in the chat, with trending GIFs and a search, from
[KLIPY](https://klipy.com). It's off until you add **your own KLIPY key** (they're free). Each Couchwave uses
its own key, so a problem with anyone else's never affects yours.

1. Sign up at [partner.klipy.com](https://partner.klipy.com/), go to **API Keys**, and create a key.
2. Add it to `config.json`, with a comma after the line above it, and quotes around the key:

   ```json
     "public": false,
     "klipyKey": "paste your key here"
   }
   ```

3. Save. On Windows (`start.cmd`) Couchwave restarts by itself; otherwise, restart it. Refresh the page and
   the **GIF** button appears next to the emoji. If it doesn't, `data/server.log` says what's wrong with the key.
4. A new key is in **testing mode**: 100 searches an hour, shared by everyone in your room. Once it works, ask
   for **Production** access in the partner panel. It's free, and has no limit.

What to know:

- **Your friends can see the key.** KLIPY asks that GIFs load straight from each person's browser, so the
  page gets the key once someone has logged in, and anyone in your room could copy it. That's how KLIPY keys
  are meant to work (Discord does the same), but use this key only for Couchwave. If it's misused, delete it
  in the partner panel and put a new one in `config.json`.
- **What KLIPY sees:** the searches, which GIFs are sent, and each person's IP address, as any website does,
  plus an id per person that doesn't say who they are. Never nicknames, messages or anything about your room.
- **What shows up:** see `gifFilter` in the [settings](#settings).
- GIFs already sent stay in the chat if you remove the key later; the button just goes away.

## Your data

Everything Couchwave saves is in `data/`: the queue, chat and history, the accounts (passwords scrambled,
never stored as typed) and who's logged in, the downloaded songs and the logs. **To back up, copy `data/`**
(and `config.json`). No new downloads start while the disk has less than 2 GB free. To wipe the chat, the Activity log or the played history, see `--clear` in the
[server commands](FEATURES.md#server-commands).

On Linux and Mac, only the user running Couchwave can read `data/` and `config.json` (they hold the
accounts, logins and the room password): Couchwave sets that every time it starts, so copy or back them up
as that user (or with `sudo`). In Docker it doesn't, since the container keeps them apart and you may want
to edit `config.json` from outside it.

Couchwave also backs itself up once a day, into `data/backups/` (a folder for each day, keeping the last 7):
the accounts and logins, the queue, chat and history, and `config.json`. To go back to one, stop Couchwave,
copy that day's files back into `data/` (and `config.json` back into the Couchwave folder), and start it
again. Songs aren't in the backups: queued ones are downloaded again. For a copy somewhere safer, copy `data/backups/` to another drive now and then.

## Counting servers

Couchwave's maker would like to know roughly how many Couchwave servers are running, and on which versions
and systems, to know what to keep working. **It's off unless you say yes**: the one-line install asks once
(type `y` or `n`), and otherwise you can turn it on with `"countMe": true` in `config.json`. Change your mind
any time: set it back to `false` and restart Couchwave.

When it's on, Couchwave sends this to `https://ping.hoyle.cloud` a couple of minutes after it starts and then
once a day, and nothing else:

```json
{ "app": "couchwave", "v": "0.6.0", "os": "linux", "arch": "arm64", "docker": true }
```

That's the Couchwave version, the operating system, the CPU type and whether it runs in Docker. Never anything
about you, your room or your friends: no nicknames, songs, chat, settings, addresses or passwords.

- **What's kept:** the day, those details, the country the message came from, and a code made from your
  server's IP address and a random key that's replaced every day (the old key is deleted). Your IP address
  itself is never stored, and the code can't be turned back into it or matched with another day's, so a server
  can't be followed from one day to the next. The numbers are only seen by Couchwave's maker, as totals.
- **Who:** Matt Hoyle, who makes Couchwave ([matthoyle.me](https://matthoyle.me/)). Questions: the
  [Discord](https://discord.com/invite/pNtyzNkch6) or an [issue](https://github.com/Hoyle95/couchwave/issues).
  It runs on Cloudflare, which carries the message like any web request; the data is kept in the EU.
- **Why it's allowed:** you agreed to it (consent, under UK and EU data protection law), and you can take that
  back any time as above. If you're unhappy with how it's handled, you can complain to your data protection
  authority (in the UK, the ICO).
- **Leave it off** and Couchwave never contacts ping.hoyle.cloud. Its other connections are in
  [Settings](#settings) (`updateCheck`, `klipyKey`) and to YouTube for the songs.

## Keep it running

### Windows: start with the PC

Open PowerShell **as administrator** in the Couchwave folder and run:

```powershell
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c start.cmd' -WorkingDirectory "$PWD"
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName Couchwave -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) `
  -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U) -Settings $settings -Force
```

It then starts at boot (no need to log in), and starts again 5 seconds after it crashes or can't start. If
you move the Couchwave folder, run the same commands again from its new place.

To stop it, double-click **`stop.cmd`** in the Couchwave folder (or run `node server.js --stop` there). It
saves everything, then stops Couchwave and the task, so nothing starts it again. (`Stop-ScheduledTask
Couchwave` on its own leaves Couchwave running.) To start it again: `Start-ScheduledTask Couchwave`, or
restart the PC.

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

Restart it after changing `config.json` or updating: `sudo systemctl restart couchwave`.

## Letting friends in

On your home network, friends open `http://<this machine's IP>:3000` (or the port you set in
`config.json`). To find the IP, run `ipconfig` on Windows (the **IPv4 Address**, like `192.168.1.20`) or
`hostname -I` on Linux. The first time Couchwave runs, Windows asks whether Node.js may use the network:
allow it on **private networks**, or friends can't connect (see [Troubleshooting](#troubleshooting) if you
missed it).

To host it publicly, we recommend either:

- **[Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/setup/)**: free, gives you an `https://`
  address, and needs no ports opened on your router.
- **[Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy)**: a web server that gets an
  `https://` certificate for your domain automatically. This Caddyfile is all it needs:

  ```
  couch.example.com {
      reverse_proxy localhost:3000
  }
  ```

> [!IMPORTANT]
> **Don't just open Couchwave's port on your router.** Without a tunnel or proxy, passwords travel unencrypted
> and strangers are harder to tell apart. Keep the long room password Couchwave made up, too.

Either way, use `https://`: passwords and logins travel over it, and phones only offer "Install app" on
secure sites. Both tell Couchwave who's visiting and that it's over `https://`, so logins are never sent
unencrypted and wrong passwords are counted for each visitor, not everyone at once. They can run on this
computer or another on your home network (in Docker, on a NAS, over Tailscale).

Other proxies work too, as long as they send `X-Forwarded-For` (who's visiting) and `X-Forwarded-Proto`
(`http` or `https`). For nginx, add these two lines next to its `proxy_pass`:

```
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

A proxy that isn't on this computer or your home network (say, on a rented server) also needs its address
in [`trustProxy`](#settings).

Then send your friends the address and the room password. The first time they join, they pick a nickname
and a password for it. To log someone out, reset a forgotten password or delete an account, see the
[server commands](FEATURES.md#server-commands).

## Updating

Couchwave says in Activity (and the log) when "a newer Couchwave is out". Updating never touches
`config.json` or `data/`, so settings, accounts and the room are kept. What's changed is in the
[changelog](../CHANGELOG.md).

**Easiest: the update command.** On Windows, double-click `update.cmd` in your Couchwave folder. Anywhere,
run this in the Couchwave folder:

```sh
node server.js --update
```

It asks first (saying how many people are listening, since it restarts Couchwave), then:

1. downloads the newest release and checks it against the checksum GitHub publishes for it,
2. tries the new version out on a spare port with a copy of your data, and stops there if it doesn't start,
3. keeps the version it replaces in `data/update/previous`, and puts the new files in place,
4. restarts Couchwave the right way for how it runs (`start.cmd` and the startup task pick the new files up
   by themselves; the Linux service is asked to restart; started by hand, it stops it and says to start it
   again),
5. and if it restarted Couchwave and the new version doesn't come up, puts the old one back.

If it's cut short (like by a power cut), run it again (after 15 minutes, if it says another update is running).

It doesn't run in a copy of the git repository (use `git`, below) or in Docker (pull the new image).
`--update --yes` skips the question, for scripts. It never updates by itself. On v0.3.0 or older, which don't
have it yet, update once with the one-line install or by hand (below).

**Or run the [one-line install](#one-line-install) again.** It also installs anything missing, and works for a
Couchwave installed by hand too (set `COUCHWAVE_DIR` if it isn't in the default folder).

**By hand: the newest release.**

1. Download **couchwave-…zip** (not "Source code") from the newest release on the
   [Releases page](https://github.com/Hoyle95/couchwave/releases).
2. Stop Couchwave, so it doesn't restart halfway through with a mix of old and new files: on Windows,
   double-click `stop.cmd` (or close the `start.cmd` window); on Linux, `sudo systemctl stop couchwave`.
   v0.2.1 and older have no `stop.cmd`: close the `start.cmd` window, or if it starts with the PC, run
   `Stop-ScheduledTask Couchwave` in an administrator PowerShell and end the **Node.js** processes in Task
   Manager.
3. Unzip it into your Couchwave folder, replacing the old files. On Windows: **Extract All**, **Browse** to
   your Couchwave folder, and replace the files. On Linux: `unzip -o ~/Downloads/couchwave-v*.zip -d ~/couchwave`
   (or wherever your folder is). If the changelog says files moved or were removed, delete the old ones it names.
4. Start it again: double-click `start.cmd` (or `Start-ScheduledTask Couchwave`), or on Linux
   `sudo systemctl start couchwave`.

**With `git`, staying on releases** (as set up in the Linux steps above), from the Couchwave folder:

```sh
git fetch --tags
git checkout "$(git describe --tags --abbrev=0 origin/main)"
```

then restart Couchwave (on Linux, `sudo systemctl restart couchwave`).

**The very latest code** (not recommended): `git checkout main`, then `git pull`. It gets every change before
it's released, so now and then something may not work yet. If `git` says your local changes would be
overwritten, you've edited one of Couchwave's files: `git stash` puts them aside (`git stash pop` brings
them back).

Everyone else just refreshes the page. Settings added in a new version use their defaults until you add
them to `config.json` (see [Settings](#settings)).

## Troubleshooting

- **Songs fail with "Blocked by YouTube", "YouTube rate limit" or "bot check"**: run `yt-dlp -U`, then press
  the song's retry button (Couchwave updates yt-dlp daily, but YouTube sometimes changes faster). Otherwise
  YouTube is checking your connection, often after a lot of downloads or on a VPN; it usually passes within a
  few hours. Meanwhile downloads pause (a minute, then longer, up to 15 minutes), then go one song at a time
  until one works, and the queue shows when each tries again. If it keeps coming back, see `youtubeCookies`
  in the [settings](#settings).
- **Just one song fails, again and again**, while others download fine: YouTube wants a signed-in account
  for that video. Pick another version of the song (or use `youtubeCookies`). If it's someone else's,
  `node server.js --remove-song <its number>` takes it out without a vote.
- **Activity says "yt-dlp can't update itself here"**: yt-dlp was installed with pip or a package manager
  (like `apt`), which won't let it update itself, so it goes out of date as YouTube changes. Update it the same
  way now and then (`pip install -U yt-dlp`, or your package manager), or install it as in the steps for
  [Linux](#linux-debian-ubuntu-raspberry-pi-os) so Couchwave can keep it up to date.
- **To check on Couchwave**: run `node server.js --status` in the Couchwave folder (see
  [server commands](FEATURES.md#server-commands)).
- **For an uptime monitor** (like Uptime Kuma): `http://<address>:3000/health` answers `{"ok":true}` without
  logging in, or an error (503) saying which, while Couchwave can't save its data or read its accounts. It
  says nothing else about your room.
- **Friends on your network can't connect** (but <http://localhost:3000> works for you): check they're using
  this machine's IP, not `localhost` (the join screen shows it, opened on this computer). On Windows, allow
  Node.js through the firewall: **Windows Security** → **Firewall & network protection** → **Allow an app
  through firewall** → tick **Private** for Node.js. On Linux with `ufw` on: `sudo ufw allow 3000/tcp`.
- **Activity says "can't find yt-dlp" (or ffmpeg, or ffprobe)**: it isn't installed, or Couchwave can't see
  it. Install it as in the steps for [Windows](#windows) (then close and reopen PowerShell, or restart the PC)
  or [Linux](#linux-debian-ubuntu-raspberry-pi-os), and restart Couchwave.
- **The Windows install says "ffmpeg still can't be found"**: an older copy of the installer, from before
  winget's yt-dlp package stopped bringing ffmpeg along (November 2026). Run the
  [one-line install](#one-line-install) again, or run `winget install Gyan.FFmpeg` first.
- **A command says Couchwave "didn't answer within 10 seconds"**, or the log says "ignoring a command": it was
  run as another user (like with `sudo`) or from another folder. Run it in the Couchwave folder, as the user
  Couchwave runs as, who should own everything in `data/`.
- **Songs show "Disk full"**: the disk Couchwave is on has less than 2 GB free, so downloads have paused.
  Free up some space and they carry on by themselves within a minute.
- **A song shows "Download stalled"**: its download stopped getting anywhere for 5 minutes, so Couchwave
  stopped it and tries again shortly. If it keeps happening, check this computer's internet connection.
- **Won't start**: the reason is in `data/server.log`. Usually it's a broken `config.json`, or "port … is
  already in use": Couchwave (or something else) is already running on that port. Close it, or pick another
  `port` in `config.json`.
- **"Logins are paused"**: `data/accounts.json` can't be read (e.g. a bad hand edit). The log says why.
- **The queue, chat and history are suddenly empty**: `data/state.json` couldn't be read (the log says why).
  The old file is kept beside it as `state.json.broken-…`, in case you want to look at it or put it back.
- **"Too many wrong passwords for …"**: someone got that nickname's password wrong 20 times in 15 minutes,
  so new logins with it wait 15 minutes (restarting Couchwave clears it). Devices already logged in carry on.
  For a forgotten password, see `--set-password` in the [server commands](FEATURES.md#server-commands).
- **"Too many wrong passwords, try again later"** for everyone at once, behind a proxy: Couchwave can't tell
  your visitors apart. Check the proxy sends `X-Forwarded-For`, and if it isn't on this computer or your home
  network, add its address to `trustProxy` (see [Letting friends in](#letting-friends-in)).
- **"Lots of new nicknames have been made from here"**: 10 new nicknames came from one address within an
  hour (a guard against endless accounts). It clears after an hour, or when Couchwave restarts. The computer
  running Couchwave itself isn't limited.
- **The log says someone reached Couchwave "straight from the internet over plain http"**: a port on your
  router leads straight to Couchwave, so passwords travel unencrypted. Close that port and use Cloudflare
  Tunnel or Caddy instead (see [Letting friends in](#letting-friends-in)).
