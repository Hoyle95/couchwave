<p align="center"><img src="public/icons/icon.svg" alt="Couchwave logo: a couch whose back is a sound wave" width="96"></p>

<h1 align="center">Couchwave</h1>

<p align="center"><b>Watch videos together with your friends, from your own computer.</b></p>

A watch party you host yourself. Search and pick, paste a link, or upload a video of your own, and it joins a shared queue where
everyone takes turns.

- **In sync on every screen**, laptop or phone, with chat, GIFs, emoji reactions and votes to skip.
- **A DJ** keeps the music going with more from YouTube when the queue runs dry, and every song plays at an even volume.
- **Everyone has their own nickname**, with its own password.
- **Looks after itself**: updates yt-dlp, retries stuck downloads, won't fill your disk, and says when there's a new version.
- **Small and yours**: just Node.js, yt-dlp and ffmpeg. No database, no npm packages, no accounts anywhere else.

![Couchwave in a browser: the search bar, a video playing with emoji reactions floating over it and a skip vote in progress, four friends online and the chat with GIFs on the right (with Activity a tab away), and below the video the queue, each song with its picture, length and channel](docs/screenshot.webp)

<p align="center">
  <b><a href="docs/INSTALL.md">Setup guide</a></b>
  &nbsp;·&nbsp;
  <b><a href="docs/FEATURES.md">Features and commands</a></b>
  &nbsp;·&nbsp;
  <b><a href="CHANGELOG.md">What's new</a></b>
</p>

## What you can play

| From | Search for it | Paste a link |
|---|---|---|
| **YouTube** | Yes | Videos, Shorts and playlists |
| **SoundCloud** | Yes | Tracks |
| **Dailymotion** | Yes | Videos |
| **Internet Archive** | Yes | Videos and sound, also a link to one file |
| **Twitch** | No | Clips and past streams |
| **Streamable** | No | Videos |
| **Bandcamp** | No | Tracks |

**You can also upload your own videos and music**, with the button beside the search box: up to 2 GB each. Whoever runs it
can [change the limit or turn this off](docs/INSTALL.md#settings). Couchwave converts what browsers can't play, and deletes each file
once it has played.

Livestreams can't be played. Couchwave isn't connected to, or approved by, any of these sites, and comes with no videos:
whoever runs it, and whoever adds to its queue, is responsible for having the right to play what they choose and for
following each site's terms.

## Install in one line

**Windows** (in PowerShell):

```powershell
irm https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.ps1 | iex
```

**Linux** (Debian, Ubuntu, Raspberry Pi OS):

```sh
curl -fsSL https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.sh | bash
```

This installs everything it needs, starts Couchwave with the computer, and shows the address and room password.
For a NAS or home server, use [Docker](docs/INSTALL.md#docker).

**To update**, double-click `update.cmd` (Windows) or run `node server.js --update` in the Couchwave folder.

## Feedback

Couchwave is almost ready for 1.0. How did installing and running it go for you, especially on another Linux, a
Raspberry Pi, a NAS or Docker? What worked, what didn't, what was confusing?
[Open an issue](https://github.com/Hoyle95/couchwave/issues), or email me through
[my website](https://matthoyle.me/#contact). Ideas and bugs are welcome too.

## Credits

**Couchwave wouldn't exist without two free projects. A big thank you to everyone who works on them:**

- **[yt-dlp](https://github.com/yt-dlp/yt-dlp)** does all the downloading. [Support the people behind it](https://github.com/yt-dlp/yt-dlp/blob/master/Maintainers.md).
- **[FFmpeg](https://github.com/FFmpeg/FFmpeg)** makes it all playable: every song, video and file goes through it.
  [Support FFmpeg](https://ffmpeg.org/donations.html).

Also:

- Designed by [Matt Hoyle](https://matthoyle.me/).
- Screenshots: [Big Buck Bunny](https://peach.blender.org/) and other
  [Blender open movies](https://studio.blender.org/films/), © Blender Foundation, CC BY.
- Fonts: [Inter](https://rsms.me/inter/), and [Limelight](https://fonts.google.com/specimen/Limelight) in the Cinema
  theme, both under the SIL Open Font License (`OFL.txt` and `OFL-Limelight.txt` in `public/fonts/`). They're
  included, so nothing loads from Google.
- Site logos: [Simple Icons](https://simpleicons.org/), CC0. They belong to their owners, and only show where a song is from or where a search looks.

## Licence

[GNU General Public License, version 3 only](LICENSE), copyright 2026 [Hoyle95](https://github.com/Hoyle95). **The name "Couchwave" and its
logo aren't covered**: if you share your own version, share its code under the same licence, and give it a different name and logo ("based on Couchwave" is
fine).
