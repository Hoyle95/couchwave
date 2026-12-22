<p align="center"><img src="public/icons/icon.svg" alt="Couchwave logo: a couch whose back is a sound wave" width="96"></p>

<h1 align="center">Couchwave</h1>

<p align="center"><b>Watch YouTube together with your friends, from your own computer.</b></p>

Couchwave is a watch party you host yourself. Paste a YouTube link, or search and pick, and it joins a shared
queue where everyone takes turns. Videos play in sync on every screen, laptop or phone, with chat, GIFs,
emoji reactions and votes to skip. A DJ keeps the music going when the queue runs dry, at an even volume.

Set it up once and leave it: it keeps yt-dlp up to date, retries stuck downloads, won't fill your disk, and
tells you when there's a new version. Everyone has their own nickname and password. All it needs is Node.js,
yt-dlp and ffmpeg: no database, no npm packages.

![Couchwave in a browser: the search bar, a video playing with emoji reactions floating over it and a skip vote in progress, four friends online and the chat with GIFs on the right (with Activity a tab away), and below the video the queue, each song with its picture, length and channel](docs/screenshot.png)

<p align="center">
  <b><a href="docs/INSTALL.md">Getting started and setup guide</a></b>
  &nbsp;·&nbsp;
  <b><a href="docs/FEATURES.md">Full feature list and commands</a></b>
  &nbsp;·&nbsp;
  <b><a href="CHANGELOG.md">What's new</a></b>
</p>

## Install in one line

**Windows** (in PowerShell):

```powershell
irm https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.ps1 | iex
```

**Linux** (Debian, Ubuntu, Raspberry Pi OS):

```sh
curl -fsSL https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.sh | bash
```

It installs what Couchwave needs, makes it start with the computer, and shows its address and room password.
To update, double-click `update.cmd` (Windows) or run `node server.js --update`. More in the
[setup guide](docs/INSTALL.md#one-line-install), including [Docker](docs/INSTALL.md#docker) for a NAS or home
server.

## Feedback

Couchwave is almost ready for 1.0. Before then, we'd most like to hear how installing and running it went for
you, especially somewhere new: another Linux, a Raspberry Pi, a NAS, Docker or a home server. What worked,
what didn't, and what was confusing.

Ideas or bugs: [open an issue](https://github.com/Hoyle95/couchwave/issues), or email me through
[my website](https://matthoyle.me/#contact).

## Credits

- Designed by [Matt Hoyle](https://matthoyle.me/), built with Claude Opus 5.5, and reviewed by many other AI models.
- The screenshots show [Big Buck Bunny](https://peach.blender.org/) and other
  [Blender open movies](https://studio.blender.org/films/), © Blender Foundation, under the
  Creative Commons Attribution licence (CC BY).
- The font is [Inter](https://rsms.me/inter/) (SIL Open Font License, see `public/fonts/OFL.txt`), with
  [Limelight](https://fonts.google.com/specimen/Limelight) for the Cinema theme's headings (the same licence, see
  `public/fonts/OFL-Limelight.txt`). Both are included so the
  site never loads anything from Google.

## Licence

The code is open source under the [Apache License 2.0](LICENSE), copyright 2026
[Hoyle95](https://github.com/Hoyle95). **The name "Couchwave" and its logo aren't covered**: if you share
your own version, please give it a different name and logo ("based on Couchwave" is fine).
