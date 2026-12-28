# Features and commands

- [Features](#features)
- [Server commands](#server-commands)
- [Chat commands and the DJ](#chat-commands-and-the-dj)
- [For developers](#for-developers)

## Features

**The queue**

- **Add songs** by pasting a video link (share links and short videos too), or type a name and pick from up to 5 results.
  Not what you wanted? Change the search and try again right there, or pick another site to search: YouTube (used unless
  you pick), SoundCloud, Dailymotion or the Internet Archive. SoundCloud's 30-second previews are left out.
  Playlists can go in whole (up to 100 songs) or as just the one song.
- **Links from other sites**: Dailymotion, Twitch clips and past streams, Streamable, SoundCloud, Bandcamp tracks and the
  Internet Archive, one at a time. Sound on its own plays with a black picture.
- **What you can add**: the info button beside the search box lists the sites and kinds of link that work.
- **Files from your own device**: the button beside the search box adds a video or sound file, up to 2 GB
  (a [setting](INSTALL.md#settings)) and 10 waiting per person. Couchwave converts what browsers can't play, which
  can take a while on a small computer, removes details like where it was filmed, and deletes the file once it has played.
  If the connection drops or a phone locks while a file is being sent, it carries on afterwards, for up to 15 minutes.
- **People take turns**, so one big playlist doesn't hold everyone else up. The queue holds up to 500 songs, 300 of them from one person.
- **What's coming up**: each song's picture, length, channel and rough start time, and when the queue ends.
- **What can't go in**: songs already queued or playing, livestreams and premieres, and links to someone's own lists
  (Watch Later, liked videos, history). A song played from your Watch Later goes in on its own.
- **Votes**: skipping a song or removing someone else's takes a vote among the people online. Your own go straight
  away. How many votes it takes is a [setting](INSTALL.md#settings).
- **Undo**: put back one of your own songs from Activity within 10 minutes. Songs voted out stay out.
- **History** of the last 100 songs: who asked and when, a copy link, and a + to queue it again.
- **Where each song is from**, with the site's logo, in the queue and the history.
- **How far each download is**, as a percentage, also while a file is being converted.
- **Failed downloads** say why (unavailable, private, age-restricted, members only…) and have a retry button. The site's
  hiccups and stalled downloads are retried by themselves. If a site pushes back (a bot check or rate limit),
  its downloads and searches pause for everyone, the queue shows when each song tries again, and other sites carry on. Afterwards its songs
  come one at a time until three have worked, and it waits longer if the site pushes back again within an hour.
- **Careful not to get you blocked**: the same search within 15 minutes isn't sent again, each site gets at most 40 searches
  a minute and 300 an hour, and downloads start a couple of seconds apart. After 200 downloads from one site in an hour,
  only the next two songs in the queue download (300 at the very most) until it's had a rest. A restart doesn't reset this, but it
  shortens a site's pause to a minute, for when you've just turned off a VPN.
- **A DJ** that keeps the music going with songs like yours (see [below](#chat-commands-and-the-dj)).

**Watching**

- **In sync** on every screen, with the picture kept in step with the sound. If you join mid-song, the sound loads first. The next song's start is loaded early, so songs change without a wait. Anyone can pause for everyone, with the button or by clicking the video (double-click
  for full screen). The pause button on your lock screen or headphones pauses just you; "next" there votes to skip.
- **Moving through a song**: only you can move through your song while you're online, so nobody can skip it by jumping
  to the end. Once you've gone, anyone can. The DJ's songs can only be moved by someone who's alone.
- **Even volume**: loud songs are turned down to match the rest.
- **Full screen like Twitch**: the video edge to edge, with the chat alongside or hidden.
- **Works on phones**: plays with the screen locked, installs as an app, and has an audio-only mode to save data. The
  speaker opens a wide volume bar, and the Back button closes a pop-up. With the phone locked or
  another app open, the music should carry on, but some phones may still stop it. If yours does, set your browser's battery use
  to "Optimised" or "Unrestricted" in Android's settings. Opening the page starts it again.
- **Four themes, each in light and dark**: Modern, Lava lamp (see-through panels over moving lava, in any colour
  you pick), Cinema, and Legacy (the look before Modern). Pick with the button at the top right; each browser remembers its own.

**Together**

- **Chat and emoji reactions** that float over the video, and [GIFs](INSTALL.md#gifs-in-the-chat) once you add your own
  free key.
- **Who's online**, and an **Activity** tab: who added, removed or skipped songs, paused, joined or left, with a sound
  for comings and goings (its own volume and mute).
- **Your own nickname**, with its own password, emoji and colour. Use it on as many devices as you like; logging out
  only logs out that one. A login lasts a year from when you last used it.
- **No impostors or floods**: wrong passwords are limited, a new nickname can't look like one that's taken (like
  "Alice" in Cyrillic letters), and everything has a speed limit (30 songs a minute each and 10 searches of each site, for example).

**Hosting**

- **Runs on your own computer** with just Node.js, yt-dlp and ffmpeg: no database to set up, no npm packages, no account anywhere.
- **Easy to share**: the first start shows the address, the one for friends at home, and the room password.
- **Gentle on your connection**: videos are sent at a steady pace, the sound only once, only songs near the top of the queue download ahead,
  and a phone in your pocket gets just the sound. You [choose the limits](INSTALL.md#settings).
- **Quick searches**: while someone has Couchwave open, one yt-dlp waits ready for the next YouTube search (about 45 MB of memory),
  which saves about a second.
- **Keeps itself going**: updates yt-dlp, retries stuck downloads, re-downloads missing files, pauses downloads when
  the disk is nearly full, keeps a damaged save file aside instead of stopping, trims its log, and
  [backs itself up](INSTALL.md#your-data) every day. Activity says when a tool is missing or a new Couchwave is out.
- **Always the latest page**: after an update, open tabs load the new one by themselves at the next song.
- **Locked down**:
  - Browsers run only Couchwave's own scripts, and other sites can't embed it or act as a logged-in user.
  - Video sites aren't told your room's address. Browsers do load song pictures from the main one (and GIFs from KLIPY), so those
    see their IP address.
  - Over `https://`, browsers are told to always use it. The log warns you if friends reach it over plain http from the
    internet.
  - yt-dlp can only read a fixed list of video sites, ffmpeg can't follow links inside an added file, and a request that takes over 15 seconds is closed.
  - On Linux and Mac, only the user running Couchwave can read `config.json` and `data/`.

## Server commands

Run these in the Couchwave folder, as the user Couchwave runs as (on Linux, without `sudo`). They work
whether it's running or not.

| Command | What it does |
|---|---|
| `node server.js` | Starts Couchwave. On Windows, `start.cmd` does this and restarts it when you save `config.json`. |
| `node server.js --stop` | Saves everything and stops Couchwave, and keeps `start.cmd` or the startup task from starting it again (`stop.cmd` does the same). For the Linux service, `sudo systemctl stop couchwave`; in Docker, `docker compose stop`. |
| `node server.js --status` | Whether it's running, who's online, what's playing, the queue, the DJ, free disk space, tool versions, and whether there's a newer Couchwave. |
| `node server.js --update` | Updates to the newest release (`update.cmd` on Windows). See [Updating](INSTALL.md#updating). |
| `node server.js --set-password <name>` | Sets a new password for a forgotten one (it asks, hidden as you type) and logs that nickname out everywhere. |
| `node server.js --delete-account <name>` | Deletes an account and logs it out. Songs it queued stay, as added by "someone". |
| `node server.js --logout-everyone` | Everyone has to log in again. Accounts are kept. |
| `node server.js --remove-song <song>` | Takes a song out of the queue with no vote and no Undo: its number, link or part of its name. It asks first. On its own, it lists the queue. |
| `node server.js --clear <what>` | Clears the `chat`, `activity` or `history` (or `all`) for everyone. It asks first. On its own, it says how much there is of each. |
| `node server.js --version` | Shows the version. |
| `node server.js --help` | Lists these commands. |

Nicknames ignore capitals and extra spaces (`lvj` is `LVJ`). Changing the room password logs everyone out.

## Chat commands and the DJ

Anyone can type these in the chat:

| Command | What it does |
|---|---|
| `!dj on` | Turns the DJ on: it keeps up to 10 songs queued, like the YouTube ones people have asked for. |
| `!dj off` | Turns it off. What it already queued stays. |
| `!dj` | Says whether the DJ is on. |

The DJ:

- **Is off until someone turns it on**, and remembers across restarts.
- **Only works with YouTube videos**: songs from other sites and files people add play as usual, but it can't find more
  like them.
- **Picks** from YouTube's Mix of songs people asked for, once they've played. It prefers other artists, only picks
  songs between 1 and 10 minutes long (a [setting](INSTALL.md#settings)), and skips repeats and anything it added in the last hour.
- **Learns from 👍** on its songs in the history: it only builds on its own picks if someone likes them. Likes are
  private.
- **Goes easy on YouTube**: at most one Mix every 10 seconds and 60 an hour, and none while it's
  pushing back.
- **Rests when nobody is there**: after half an hour with Couchwave closed everywhere, until someone is back.
- **Queues its songs after everyone else's**, as "DJ" 🎧. They can be voted out like any song.
- **Only plays music**: there's no Mix for other videos. With nothing to go on, it says so once in the
  chat and waits.

## For developers

| Where | What's there |
|---|---|
| `server.js` | Where it starts: the version, then a command or the server. |
| `lib/start.js` | Starts the server: settings, the saved room, the DJ, upkeep, then the web server. |
| `lib/room.js` | The room's state (queue, what's playing, history, chat, Activity, votes, who's here), saving it, and telling pages about changes. |
| `lib/songs.js` | Adding songs (links, playlists, searches), queue order, removing and votes to remove. |
| `lib/live.js` | What pages see. Each change goes straight to every open page, and only what's different. A page that missed something is told to ask for it. |
| `lib/status.js` | Where each song is: waiting, downloading, ready or failed. Only this file changes it, and stopping a song stops every program started for it. |
| `lib/store.js` | Everything that's remembered, in `data/couchwave.db` (Node's own SQLite). Only what changed is written, and the files from v0.8.0 and older are brought in. |
| `lib/sites/` | One file for each site: its links, search, name and logo. The page's lists of sites are filled from these (`all.js`). |
| `lib/sites.js`, `lib/uploads.js` | What all sites share: whether a link is allowed and whose it is; and files people add. |
| `lib/downloads.js` | Reading videos' details with yt-dlp, downloading, converting, loudness, retries, the site's pushback and disk space. |
| `lib/playback.js` | Playing the next song, votes to skip, and the every-second tick. |
| `lib/presence.js` | Who's here, joining and leaving. |
| `lib/routes.js` | Everything pages ask for, logging in, and the web server. |
| `lib/web.js` | Sending the page and songs (paced to playing speed), JSON and security headers. |
| `lib/accounts.js`, `lib/logins.js` | Nicknames and passwords, and the login cookies on each device. |
| `lib/addresses.js`, `lib/limits.js` | Visitors' addresses behind proxies, and the limits on guessing and speed. |
| `lib/settings.js`, `lib/log.js` | `config.json`, and `data/server.log`. |
| `lib/admin.js`, `lib/commands.js` | The commands above, and how a running server answers them. |
| `lib/upkeep.js` | Checking the tools, updating yt-dlp, the new-version check and daily backups. |
| `lib/update.js` | `--update`: download, checksum, trial run, putting files in place, and going back. |
| `lib/common.js`, `lib/tools.js` | Shared basics (folders, safe saving, times, video links), and running yt-dlp, ffmpeg and ffprobe. |
| `lib/dj.js` | The DJ. It only uses what `lib/start.js` hands it. |
| `public/` | What browsers load: `index.html`, `css/style.css` (the Legacy theme) `css/cinema.css` and `css/modern.css` (each on top of it), and `css/lava.css` (on top of Modern), `js/`, `fonts/` and `icons/`. |
| `public/js/core.js` | The page's shared basics: helpers, names, profile pictures, and drawing lists. |
| `public/js/profile.js` | Joining, logging out, your colour and emoji, and the theme. |
| `public/js/player.js` | Playing in sync, the controls, skip votes, full screen, reactions and the lock screen. |
| `public/js/chat.js`, `public/js/lists.js` | Chat, emoji, GIFs and sounds; adding songs, the search pop-up, the queue, Activity and history. |
| `public/js/early.js` | Asks what's playing while the rest of the page loads. |
| `public/js/app.js` | Updates from the server, the buttons, and starting it all (it loads last). |
| `Dockerfile`, `docker-entrypoint.sh` | The Docker image, running as the `node` user with its settings in `data/`. |
| `tests/` | The tests, with stand-ins for yt-dlp, ffmpeg and ffprobe in `tests/fakes/` and a headless browser in `tests/browser.js`. |

How the code fits together, and the rules for changing it, are in [CLAUDE.md](../CLAUDE.md).

**Tests**: run `node --test` (on a PC with 6 or more CPU threads, `node --test --test-concurrency=4`, or tests may
time out). They use throwaway copies of Couchwave and stand-ins for the tools, so they need no internet and never touch
your real one. The page is tested in a headless Chrome, Edge or Brave (found by itself, or set `COUCHWAVE_BROWSER`); without
one, those tests are skipped. Every push runs the tests on Linux and Windows; changes to the installers or the Docker
files also try those (`.github/workflows/`).

**Releasing**: set `VERSION` near the top of `server.js`, then publish a GitHub release. The workflows run the tests,
attach `couchwave-<tag>.zip`, try the installers and publish the Docker image.
