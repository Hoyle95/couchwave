# Setup guide

Couchwave needs **Node.js 22.13 or newer**, **yt-dlp** and **ffmpeg**. The one-line install sets it all up for you.

- **Install**: [one line](#one-line-install), or by hand on [Windows](#windows),
  [Linux](#linux-debian-ubuntu-raspberry-pi-os) or [Docker](#docker)
- **Set up**: [settings](#settings), [GIFs](#gifs-in-the-chat), [letting friends in](#letting-friends-in),
  [keeping it running](#keep-it-running)
- **Look after it**: [updating](#updating), [your data](#your-data), [troubleshooting](#troubleshooting)

> [!TIP]
> **Run it at home**, on a spare PC, a Raspberry Pi or a NAS. Video sites' bot checks often block rented servers
> and cloud hosts, but rarely a home connection. A rented server can work, but expect to need
> [`videoCookies`](#videocookies).

## One-line install

**Windows**: open **PowerShell** from the Start menu and paste:

```powershell
irm https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.ps1 | iex
```

**Linux** (Debian, Ubuntu, Raspberry Pi OS): open a terminal and paste:

```sh
curl -fsSL https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.sh | bash
```

Then open the address it shows (usually <http://localhost:3000>), and send your friends their address and the
room password. Everyone picks a nickname and a password for it the first time.

<p align="center"><img src="screenshot-join.webp" alt="The join screen: a profile picture, a nickname with its own password, the room password below, and a Join the party button" width="450"></p>

**What it does**:

- Installs Node.js, yt-dlp and ffmpeg if they're missing (with winget on Windows, apt on Linux).
- Downloads the newest release into `Couchwave` in your home folder (`couchwave` on Linux), checked against
  GitHub's checksum.
- Starts it, now and with the computer. If port 3000 is taken, a new install uses the next free one.
- Lets friends on your home network in, with a Windows Firewall rule for private networks (or ufw rules, if
  ufw is on).

Windows asks for administrator rights once; Linux asks for your `sudo` password. On Linux, run it as the user
Couchwave should run as: root works too, but an ordinary user is safer.

**Options**: set `COUCHWAVE_DIR` to install somewhere else, or `COUCHWAVE_PORT` to pick a new install's port. In
PowerShell, put `$env:COUCHWAVE_PORT = 3001` before the line; on Linux, end the line with
`| COUCHWAVE_PORT=3001 bash`. You can read the scripts first:
[install.ps1](https://github.com/Hoyle95/couchwave/blob/main/install.ps1) and
[install.sh](https://github.com/Hoyle95/couchwave/blob/main/install.sh).

**To uninstall**:

- **Windows**: double-click `stop.cmd` in the Couchwave folder. In an administrator PowerShell, run
  `Unregister-ScheduledTask Couchwave` and `Remove-NetFirewallRule -DisplayName Couchwave`. Then delete the folder.
- **Linux**: `sudo systemctl disable --now couchwave`, `sudo rm /etc/systemd/system/couchwave.service`, then
  `rm -r ~/couchwave`. If ufw is on, also remove its three rules for
  Couchwave's port: `sudo ufw status numbered` lists them, and `sudo ufw delete <number>` removes one.

## Windows

1. Install the tools in PowerShell, then close and reopen it:

   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install yt-dlp.yt-dlp
   winget install Gyan.FFmpeg
   ```

2. Download **couchwave-…zip** (not "Source code") from **Assets** under the newest
   [release](https://github.com/Hoyle95/couchwave/releases). Make an empty folder, like `Documents\Couchwave`, and
   extract the zip into it: the zip has no folder of its own.

3. Double-click **`start.cmd`** and keep the window open. To stop Couchwave, close the window or double-click
   **`stop.cmd`**.

4. Open <http://localhost:3000>. The room password is in **`config.json`**, made on the first run.

To start it with the PC, see [Keep it running](#keep-it-running).

## Linux (Debian, Ubuntu, Raspberry Pi OS)

1. Install the tools. yt-dlp comes from its own release, not `apt`, so Couchwave can keep it up to date:

   ```sh
   sudo apt update
   sudo apt install -y nodejs ffmpeg python3 git curl unzip
   node --version    # needs v22.13 or newer
   mkdir -p ~/.local/bin
   curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o ~/.local/bin/yt-dlp
   chmod +x ~/.local/bin/yt-dlp
   export PATH="$HOME/.local/bin:$PATH"
   ```

   If Node.js is older than 22.13, get a newer one from [nodejs.org](https://nodejs.org/en/download). On other
   distros, install the same things with your package manager.

2. Get the latest release and start it:

   ```sh
   git clone https://github.com/Hoyle95/couchwave.git
   cd couchwave
   git checkout "$(git describe --tags --abbrev=0 origin/main)"   # the latest release
   node server.js
   ```

   Without git, unzip **couchwave-…zip** from the [Releases page](https://github.com/Hoyle95/couchwave/releases)
   into a folder of its own, and run `node server.js` there:
   `mkdir ~/couchwave && unzip ~/Downloads/couchwave-v*.zip -d ~/couchwave`.

3. Open <http://localhost:3000>. The first start shows the room password and the address for friends at home. The
   password is kept in **`config.json`**.

To run it as a service, see [Keep it running](#keep-it-running).

## Docker

For Unraid, Synology, TrueNAS, Portainer or Docker Compose, on amd64 or arm64 (like a 64-bit Raspberry Pi).
Node.js, ffmpeg and yt-dlp are inside. Put this in a folder as `docker-compose.yml`:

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

The logs show where to open it and the room password.

- **Data and settings** are in `couchwave-data`. After changing `couchwave-data/config.json`, run
  `docker compose restart`.
- **Another port**: change the first number in `ports`, like `"8080:3000"`. Friends use this computer's address
  and that number, like `http://192.168.1.20:8080`.
- **Updating**: `docker compose pull`, then `docker compose up -d`. (`--update` doesn't work in Docker.)
- **Commands**: `docker compose exec couchwave node server.js --status`. To stop it, `docker compose stop`.
- **Health**: `docker ps` shows whether it's healthy, from [`/health`](#troubleshooting).

## Settings

Settings are in `config.json`, made on the first run. `start.cmd` restarts Couchwave when you save it; otherwise,
restart it yourself. A missing setting uses its default.

| Setting | Default | What it does |
|---|---|---|
| `password` | random | The room password. Changing it logs everyone out. |
| `port` | `3000` | The port it runs on. |
| `votePercent` | `60` | How many of the people online must vote to skip a song or remove someone else's: 2 of 3, or 3 of 5. |
| `maxVideoHours` | `3` | The longest video allowed, in hours (`1.5` or `0.25` work too), as each is downloaded in full. Longer ones are taken out, and Activity says why. |
| `djMaxMinutes` | `10` | The longest song [the DJ](FEATURES.md#chat-commands-and-the-dj) adds or looks for more like, in minutes (`180` is 3 hours). It never goes over `maxVideoHours`. |
| `downloadAhead` | `20` | How many songs at the top of the queue download early. The rest wait, so a long playlist doesn't fill the disk. |
| `downloadsAtOnce` | `3` | How many download at the same time. Fewer is gentler on a slow connection. |
| `public` | `false` | **Keep it `false`.** `true` removes the room password. |
| `trustProxy` | see [below](#trustproxy) | Which proxies to believe about who's visiting. Most setups don't need it. |
| `updateCheck` | `true` | Asks GitHub once a day for a newer release and says so in Activity. It installs nothing and sends nothing about you. |
| `allowUploads` | `true` | Lets people add video and sound files from their own device. `false` turns it off and hides the button. |
| `maxUploadMB` | `2000` | The biggest file someone can add, in megabytes. |
| `videoCookies` | off | A signed-in account, if the bot check won't go away. See [below](#videocookies). |
| `klipyKey` | off | Your own key for [GIFs in the chat](#gifs-in-the-chat). |
| `gifFilter` | `"medium"` | How strict KLIPY is about GIFs: `"off"`, `"low"`, `"medium"` or `"high"`. |

> [!WARNING]
> With `public` set to `true`, anyone who finds your address can join, chat, and add songs that **your computer
> then downloads**.

### trustProxy

By default, Couchwave believes proxies on this computer and on private networks (home, Docker, Tailscale) about
who's visiting and whether it's over `https://`. A device there could pretend to be another address and dodge the
limits on guessing passwords, so keep those networks to people you trust.

- **A proxy anywhere else**, like a rented server, needs its address listed: `["203.0.113.5"]` or `["10.8.0.0/24"]`.
- **`false`** trusts none. Use it when nothing sits in front of Couchwave, and always if the internet can reach it
  directly (like Docker Desktop with a router port opened).

### videoCookies

Only for when the bot check keeps stopping downloads, or a video needs a signed-in account. Use either:

- **a cookies file** in the Netscape `cookies.txt` format, exported from a browser where you're signed in
  ([yt-dlp's guide](https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies)). Keep it in `data/`:
  `"videoCookies": "data/video-cookies.txt"`,
- **or a browser on this computer**: `"firefox"`, `"chrome"`, `"edge"`, `"brave"`, `"opera"`, `"vivaldi"`,
  `"whale"`, `"chromium"` or `"safari"`. On Windows, Chrome and Edge usually can't be read: use Firefox or a file.

It's only used for the site that's searched unless you pick another, never for the rest. Its old name, `youtubeCookies`, still works.

**Use a spare account.** The site can block an account it thinks is a bot, and everyone in the room can play
anything it can see, like a private video shared with it. Only its own lists (Watch Later, likes, history,
subscriptions) are refused.

## GIFs in the chat

A GIF button beside the chat's emoji, with GIFs from [KLIPY](https://klipy.com). It needs **your own free key**:

1. Sign up at [partner.klipy.com](https://partner.klipy.com/), go to **API Keys**, and create a key.
2. Add it to `config.json`, with a comma after the line above it:

   ```json
     "public": false,
     "klipyKey": "paste your key here"
   }
   ```

3. Save, restart Couchwave if it doesn't by itself, and refresh the page. No **GIF** button? `data/server.log` says
   what's wrong with the key.
4. A new key is in **testing mode**: 100 searches an hour for the whole room. Once it works, ask for **Production**
   access in the partner panel. It's free, with no limit.

- **Your friends can see the key**, because GIFs load straight from each browser. Use it only for Couchwave, and if
  it's misused, delete it and make a new one.
- **KLIPY sees** the searches, which GIFs are sent, each person's IP address and an id that doesn't say who they
  are. Never nicknames, messages or anything about your room.
- If you remove the key, GIFs already sent stay.

## Your data

Everything is in `data/`, with downloads and the log. The queue, chat, history, accounts (passwords are hashed) and logins
are in one file there, `couchwave.db` (with a `-wal` and `-shm` file beside it while Couchwave runs).

**To back up everything**, stop Couchwave, then copy `data/` and `config.json`. To wipe the chat, Activity or history, see
`--clear` in the [server commands](FEATURES.md#server-commands).

**Daily backups** are made by themselves in `data/backups/`, and the last 7 days are kept. Each has `couchwave.db` and
`config.json`, but no songs: queued ones download again.

- **To go back to one**, stop Couchwave, copy that day's `couchwave.db` into `data/` and its `config.json` into the
  Couchwave folder (in Docker, both go in `couchwave-data`), and start it.
- **If `couchwave.db` is ever damaged**, Couchwave goes back to the newest backup by itself.

**Coming from v0.8.0 or older**, everything moves into `couchwave.db` the first time it starts. The old files
(`state.json`, `accounts.json` and so on) stay in `data/` for a day, then go into `data/backups/before-the-database/`. Delete
that folder once you're happy. To go back to an older version instead, stop Couchwave and copy them back into `data/`
first: everything is then as it was when it moved.

On Linux and Mac, only the user running Couchwave can read these files, so back them up as that user (or with
`sudo`). Docker leaves them as they are.

## Keep it running

The [one-line install](#one-line-install) has already done this.

### Windows: start with the PC

Open PowerShell **as administrator** in the Couchwave folder and run:

```powershell
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c start.cmd' -WorkingDirectory "$PWD"
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName Couchwave -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) `
  -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U) -Settings $settings -Force
```

It starts at boot, without anyone logging in, and restarts 5 seconds after a crash. If you move the folder, run this
again from the new place.

- **To stop it**, double-click **`stop.cmd`**. (`Stop-ScheduledTask` alone leaves Couchwave running.)
- **To start it again**, run `Start-ScheduledTask Couchwave` or restart the PC.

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

**At home**, friends open `http://<this computer's IP>:3000`. The join screen shows the address when you open
Couchwave on this computer. (Or run `ipconfig` on Windows and look for **IPv4 Address**, or `hostname -I` on Linux.)
If Windows asks whether Node.js may use the network, allow **private networks**.

> [!IMPORTANT]
> **From the internet, don't just open Couchwave's port on your router.** Passwords would travel unencrypted, and
> everyone would look like one visitor to the limits on guessing. Put one of these in front of it.

- **[Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/setup/)**: free, gives you an `https://` address,
  and needs no ports opened on your router.
- **[Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy)**: gets an `https://` certificate for your
  domain by itself. The whole Caddyfile:

  ```
  couch.example.com {
      reverse_proxy localhost:3000
  }
  ```

Either can run on this computer or another at home. Phones need `https://` to offer "Install app".

**Other proxies** work if they send `X-Forwarded-For` and `X-Forwarded-Proto`. For nginx, add these next to
`proxy_pass`:

```
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

A proxy that isn't on this computer or your home network also needs its address in [`trustProxy`](#trustproxy).

To log someone out, reset a forgotten password or delete an account, see the
[server commands](FEATURES.md#server-commands).

## Updating

Activity says when a newer Couchwave is out, and the [changelog](../CHANGELOG.md) says what changed. Updating keeps
your settings and data, and open pages load the new version by themselves. From v0.8.0 or older, check `node --version`
first: Couchwave now needs 22.13 or newer.

**Easiest**: double-click `update.cmd` (Windows), or run `node server.js --update` in the Couchwave folder. It asks
first (`--update --yes` skips that), then:

1. downloads the newest release and checks its checksum,
2. tries it on a spare port with a copy of your data, and stops there if it doesn't start,
3. puts the new files in place, keeping the old version in `data/update/previous`,
4. restarts Couchwave (if you started it by hand, it asks you to start it again),
5. and goes back to the old version if the new one doesn't come up.

If it's cut short, run it again. It doesn't work in Docker or a git copy.

**Other ways**:

- **The [one-line install](#one-line-install) again** also updates one you installed by hand (set `COUCHWAVE_DIR` if
  it's elsewhere).
- **By hand**: stop Couchwave (`stop.cmd`, or `sudo systemctl stop couchwave`), unzip the newest **couchwave-…zip**
  over your folder, replacing the files (on Linux, `unzip -o ~/Downloads/couchwave-v*.zip -d ~/couchwave`), and start
  it again. If the changelog says files were removed, delete those.
- **With git**: `git fetch --tags`, then `git checkout "$(git describe --tags --abbrev=0 origin/main)"`, and restart.
  The very latest code (`git checkout main`, `git pull`) may not be tested.

## Troubleshooting

`data/server.log` says what went wrong, and `node server.js --status` shows how it's doing.

**Songs**

- **"Blocked by the site", "Rate limit" or "Bot check"**: run `yt-dlp -U`, then use the song's retry button.
  If that doesn't help, the site is checking your connection, often after many downloads, on a VPN or on a rented
  server. At home it usually passes within hours. Meanwhile downloads and searches pause (a minute, then longer, up
  to 15), then go one song at a time. If it keeps coming back, see [`videoCookies`](#videocookies).
- **One song keeps failing** while others work: the site wants a signed-in account for it. Pick another version, or
  use [`videoCookies`](#videocookies). `node server.js --remove-song <its number>` removes it without a vote.
- **"Download stalled"**: it got nowhere for 5 minutes, and is tried again. If it keeps happening, check the internet
  connection.
- **"Disk full"**: less than 2 GB is free. Free some space and downloads carry on within a minute.
- **"can't find yt-dlp"** (or ffmpeg, or ffprobe): install it as in the [Windows](#windows) or
  [Linux](#linux-debian-ubuntu-raspberry-pi-os) steps, then restart Couchwave. On Windows, reopen PowerShell or
  restart the PC first.
- **"yt-dlp can't update itself here"**: it came from pip or a package manager. Update it that way now and then, or
  install it as in the [Linux](#linux-debian-ubuntu-raspberry-pi-os) steps.
- **Your own yt-dlp settings file** (like `~/.config/yt-dlp/config`) does nothing here: Couchwave ignores it.

**Connecting and logging in**

- **Friends at home can't connect**, but <http://localhost:3000> works: they need this computer's IP, not
  `localhost`. On Windows, go to **Windows Security** → **Firewall & network protection** → **Allow an app through
  firewall** and tick **Private** for Node.js. On Linux with ufw: `sudo ufw allow 3000/tcp`.
- **"Too many wrong passwords for …"**: 20 wrong in 15 minutes, so new logins with that nickname wait 15 minutes (or
  until a restart). For a forgotten password, see `--set-password` in the
  [server commands](FEATURES.md#server-commands).
- **"Too many wrong passwords"** for everyone at once, behind a proxy: Couchwave can't tell visitors apart. Check the
  proxy sends `X-Forwarded-For`, and see [`trustProxy`](#trustproxy).
- **"Lots of new nicknames have been made from here"**: 10 from one address in an hour. It clears after an hour or a
  restart.
- **"Logins are paused"**: the accounts in `data/couchwave.db` can't be read. The log says why.
- **The log says someone came "straight from the internet over plain http"**: a router port leads straight to
  Couchwave. Close it and use Cloudflare Tunnel or Caddy.

**Running it**

- **Won't start**: usually a broken `config.json`, a Node.js older than 22.13, or a port already in use (pick another `port`).
- **A command says Couchwave "didn't answer within 10 seconds"**: run it in the Couchwave folder, as the user
  Couchwave runs as.
- **Everyone has to log in again, and the newest messages are missing**: `data/couchwave.db` was damaged, so Couchwave went
  back to its newest daily backup. The damaged file is kept beside it as `couchwave.db.broken-…`.
- **For an uptime monitor**: `/health` answers `{"ok":true}`, or 503 while Couchwave can't save its data or read its
  accounts. It says nothing else about your room.
