# Features and commands

- [Features](#features)
- [Server commands](#server-commands)
- [Chat commands and the DJ](#chat-commands-and-the-dj)
- [For developers](#for-developers)

## Features

**Watching together**

- **Shared queue**: paste a YouTube link (share links and Shorts too) or a playlist, or type a song name and
  pick from what YouTube finds (up to 5, best match first): click one or more, then Add to queue, or
  double-click one. People take turns, so one person's big playlist doesn't hold everyone else up.
- **Playlists** ask whether to add the whole playlist (up to 100 songs) or just the one song. Their
  livestreams and premieres are left out.
- **What can't go in**: a song that's already queued or playing, livestreams, and links to someone's own
  lists (Watch Later, liked videos, history). A song played from your Watch Later goes in on its own. The
  queue holds up to 500 songs.
- **What's coming up**: each song in the queue shows its picture, length, channel and roughly when it should
  start, and the header says how long the queue is and when it ends (if nothing is skipped).
- **In sync** on every screen. Anyone can pause for everyone, with the pause button or by clicking the video
  (double-click for full screen), and the video says who paused it. The pause button on your phone's lock
  screen or headphones pauses just you.
- **Votes**: skipping a song or removing someone else's is a vote ("1 out of 3 voted to skip") among the
  people online; the lock screen's "next" button votes too. Your own songs go straight away. How many votes
  it takes is a [setting](INSTALL.md#settings).
- **Moving through a song**: while you're online, only you can move through your song, so nobody can skip it
  by jumping to the end. Once you've gone, anyone can. The DJ's songs can only be moved by someone who's alone.
- **Undo**: put back one of your own songs from Activity within 10 minutes. Songs voted out stay out.
- **Failed downloads** say why in the queue (unavailable, private, age-restricted, members only…), with a
  retry button. YouTube's hiccups and stalled downloads are retried by themselves. When YouTube pushes back
  (a bot check or rate limit), downloads and searches pause for everyone, then go one song at a time until
  one works; the queue shows when each song tries again.
- **History** of the last 100 songs, with who asked and when, a copy link and a + to queue it again.
- **A DJ** that keeps the music going with songs like the ones you've played (see
  [below](#chat-commands-and-the-dj)).

**Together**

- **Chat and emoji reactions** that float over the video. Everything has a speed limit, so nobody can flood
  the room (for example 30 songs and 10 searches a minute each).
- **GIFs in the chat** from [KLIPY](https://klipy.com), once you add your own free key (see
  [GIFs in the chat](INSTALL.md#gifs-in-the-chat)).
- **Who's online**, and an **Activity** tab beside the chat: who added, removed or skipped songs, paused,
  joined or left, with a sound for comings and goings (its own volume and mute).
- **Profile pictures**: an emoji and a colour of your choice.
- **Your own nickname** with its own password, so nobody can join as you. Use it on as many devices as you
  like; logging out only logs out that one. A login lasts a year from when you last used it. Wrong passwords
  are limited, and a new nickname can't look like one that's taken (like "Alice" in Cyrillic letters).

**Watching**

- **Even volume**: loud songs are turned down to match the rest.
- **Full screen like Twitch**: the video edge to edge, with the chat alongside (or hidden).
- **Works on phones**: keeps playing with the screen locked, installs as an app, and has an audio-only mode
  to save data. With the phone locked, the next song didn't always start; this version should fix that, so
  please [tell us](https://github.com/Hoyle95/couchwave/issues) if it still happens.
- **Three themes, each in light and dark**: Modern (the usual one), Cinema, and Legacy (the look before Modern).
  The button at the top right picks, and each browser remembers its own.
- **Always the latest page**: after an update, open tabs load the new one by themselves at the next song.

**Hosting**

- **Runs on your own computer** with just Node.js, yt-dlp and ffmpeg: no database, no npm packages, no
  account anywhere.
- **Gentle on your connection**: videos are sent at a steady pace, only songs near the top of the queue
  download ahead, and a phone in your pocket gets just the sound.
- **Limits you choose**: the longest video, and how many songs download ahead and at once (see
  [settings](INSTALL.md#settings)).
- **Keeps itself going**: keeps yt-dlp up to date, retries stuck downloads, re-downloads missing files,
  pauses downloads when the disk is nearly full, keeps a damaged save file aside instead of stopping, trims
  its log, and backs itself up every day (the last 7, in `data/backups/`). It says in Activity when a tool
  is missing or a new Couchwave is out. `/health` is there for an uptime monitor.
- **Easy to share**: the first start shows the address, the address for friends at home and the room
  password; the join screen on the computer running it shows the address too.
- **Locked down**:
  - Browsers run only Couchwave's own scripts, and other sites can't embed it or act as a logged-in user.
  - YouTube isn't told your room's address. Browsers do load song pictures from YouTube (and GIFs from
    KLIPY), so those see their IP address.
  - Over `https://`, browsers are told to always use it. The log warns you if friends reach it over plain
    http from the internet.
  - yt-dlp can only read YouTube, and a request that takes over 15 seconds is closed.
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
| `!dj on` | Turns the DJ on: it keeps up to 10 songs queued, like the ones people have asked for. |
| `!dj off` | Turns it off. What it already queued stays. |
| `!dj` | Says whether the DJ is on. |

The DJ:

- **Picks** from YouTube's Mix of songs people asked for, once they've played, taking each in turn in a
  random order. It prefers other artists, only picks songs between 1 and 20 minutes long, and skips repeats
  and anything it added in the last hour. It never builds on its own picks unless someone likes them.
- **Learns from 👍**: its songs in the history have a thumbs-up. Liked songs give it more to go on. Likes are
  private: you see only your own.
- **Goes easy on YouTube**: at most one Mix every 10 seconds and 60 an hour, and none while YouTube is
  pushing back.
- **Stops when nobody is there**: after half an hour with Couchwave closed everywhere, it adds nothing more
  until someone is back.
- **Queues its songs after everyone else's**, as "DJ" 🎧. They can be voted out like any song.
- **Only plays music**: YouTube has no Mix for other videos. With nothing to go on, it says so once in the
  chat and waits.
- **Is off until someone turns it on**, and remembers across restarts.

## For developers

| Where | What's there |
|---|---|
| `server.js` | Where it starts: the version, then a command or the server. |
| `lib/start.js` | Starts the server: settings, the saved room, the DJ, upkeep, then the web server. |
| `lib/room.js` | The room's state (queue, what's playing, history, chat, Activity, votes, who's here), saving it, and telling pages about changes. |
| `lib/songs.js` | Adding songs (links, playlists, searches), queue order, removing and votes to remove. |
| `lib/downloads.js` | Reading YouTube with yt-dlp, downloading, loudness, retries, YouTube's pushback and disk space. |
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
| `lib/common.js`, `lib/tools.js` | Shared basics (folders, safe saving, times, YouTube links), and running yt-dlp, ffmpeg and ffprobe. |
| `lib/dj.js` | The DJ. It only uses what `lib/start.js` hands it. |
| `public/` | What browsers load: `index.html`, `css/style.css` (the Legacy theme) and `css/cinema.css` and `css/modern.css` (the other two, each on top of it), `js/`, `fonts/` and `icons/`. |
| `public/js/core.js` | The page's shared basics: helpers, names, profile pictures, and drawing lists. |
| `public/js/profile.js` | Joining, logging out, your colour and emoji, and the theme. |
| `public/js/player.js` | Playing in sync, the controls, skip votes, full screen, reactions and the lock screen. |
| `public/js/chat.js`, `public/js/lists.js` | Chat, emoji, GIFs and sounds; adding songs, the search pop-up, the queue, Activity and history. |
| `public/js/app.js` | Updates from the server, the buttons, and starting it all (it loads last). |
| `Dockerfile`, `docker-entrypoint.sh` | The Docker image, running as the `node` user with its settings in `data/`. |
| `tests/` | The tests, with stand-ins for yt-dlp, ffmpeg and ffprobe in `tests/fakes/` and a headless browser in `tests/browser.js`. |

How the code fits together:

- Comments are only short section headers; how things should behave is described in these docs.
- Files in `lib/` share what they offer with `Object.assign(exports, …)` at the end, and reach into each
  other when they run (`room.queue`, `downloads.pump()`), never by copying at load time.
- The page's security policy blocks inline scripts: give an element `data-click="name"` (or `data-submit`,
  `data-dblclick`, `data-enter`) and add `name` to `ACTIONS` in `app.js`.
- The page's scripts share one scope and load in order (`core.js` first, `app.js` last).

**Tests**: run `node --test` (on a PC with 6 or more CPU threads, `node --test --test-concurrency=4`, or
tests may time out). Each test runs its own throwaway Couchwave with stand-ins for the tools, so it needs no
internet and never touches your real one. The page is tested in a headless Chrome or Edge (found by itself,
or set `COUCHWAVE_BROWSER`); without one, those tests are skipped. The `COUCHWAVE_…` variables in
`tests/helpers.js` and `lib/` are only for the tests. Every push runs the tests on Linux and Windows; changes
to the installers or the Docker files also try those (`.github/workflows/`).

**Releasing**: set `VERSION` near the top of `server.js`, then publish a GitHub release. The workflows run
the tests, attach `couchwave-<tag>.zip`, try the installers and publish the Docker image.
