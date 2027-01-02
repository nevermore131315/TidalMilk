<div align="center">
  <img src="data/tidalmilk.png" alt="TidalMilk" width="130">
  <h1>TidalMilk</h1>
  <p><strong>TIDAL on Linux, with a MilkDrop visualizer behind your library or over your whole screen.</strong></p>
</div>

<p align="center">
  <img src="data/tidalmilk_background.jpg" width="49%" alt="The visualizer running behind the TidalMilk interface" />
  <img src="data/tidalmilk_fullscreen.jpg" width="49%" alt="The visualizer in fullscreen with the interface hidden" />
</p>
<p align="center"><sub>The library in the first picture is demo data.</sub></p>

TidalMilk is a fork of [SONE](https://github.com/lullabyX/sone), the native TIDAL player for Linux by
[lullabyX](https://github.com/lullabyX). The player is their work; [see what SONE can do](SONE_README.md). TidalMilk adds
the visualizer, drawn by [Butterchurn](https://github.com/jberg/butterchurn), and installs beside SONE with its own
settings.

It needs a paid [TIDAL](https://tidal.com) subscription and is not affiliated with TIDAL or endorsed by SONE.

## Keys

| Key | Does |
| --- | --- |
| `Shift+V` | Visualizer behind the interface, on / off |
| `V` | Visualizer fullscreen, interface gone. `V`, `Esc` or a double-click brings it back |
| `N` | Next visual (they also change every 30 s) |
| `B` | Previous visual |
| `H` | Hold this visual; again lets it change |
| `X` | Never show this visual again |

Fullscreen shows these keys for a few seconds as it opens. All six can be rebound under **Shortcuts** in the account menu.

## Install

There are no packages yet, so you build it yourself. Install the tools and libraries for your distro listed under
[Building from source](SONE_README.md#building-from-source), then:

```bash
git clone https://github.com/nevermore131315/TidalMilk.git
cd TidalMilk
./scripts/install-local.sh
```

This installs for your user only, without root: the app goes to `~/.local/bin/tidalmilk`, with an entry in your app
launcher. To update, run `git pull` and the script again. The packages and install commands in SONE's README install SONE,
not TidalMilk.

## Signing in

**Sign in with TIDAL** gives you everything up to Hi-Res. If SONE is installed and signed in on the same computer, **Use my
SONE login** copies that login instead; SONE stays signed in, and its files are not changed. A **Login Code** works too,
but TIDAL limits it to AAC at 320 kbps.

## Status

This is an early version, so far run on one computer: Fedora 45, GNOME on Wayland, NVIDIA.

- **Exclusive and bit-perfect output have not been tested with the visualizer.** It only reads a copy of the audio, so it
  should not change what your DAC gets.
- **Sign-in may fail** with a "403 Request blocked" page from TIDAL. We have seen it once and don't know the cause. The
  other two ways to sign in don't use that page.
- **About 60 frames per second is the ceiling** for now, on faster monitors too.
- Some settings still say "SONE".

Plans are in the [roadmap](ROADMAP.md). Please report TidalMilk problems
[here](https://github.com/nevermore131315/TidalMilk/issues), not to SONE.

## How it works

`src-tauri/src/visualizer.rs` copies the samples on their way to the output, stamped with the moment they will be heard.
`src/components/MilkLayer.tsx` draws whatever is audible right now. Settings live in `~/.config/tidalmilk`.

To pull in a new SONE release: `git fetch upstream --tags && git merge <tag>`, with `upstream` set to SONE's repository.

## Credits and license

- [SONE](https://github.com/lullabyX/sone) by lullabyX, GPL-3.0. If you like the player,
  [support its author](https://patreon.com/lullabyX).
- [Butterchurn](https://github.com/jberg/butterchurn) and its preset pack by jberg, MIT.
- MilkDrop by Ryan Geiss, and the preset authors, whose names are in the preset titles.

TidalMilk is [GPL-3.0](LICENSE), like SONE. The visualizer was written with AI assistance.

*Nevermore Team I, C, G*
