<p><img src="docs/banner.png" alt="Decky Levels: Matching brightness and volume bars for SteamOS" width="100%"></p>

<div align="center">

[![Release](https://img.shields.io/github/v/release/Rayekkk/DeckyLevels?label=release&style=flat-square&logoColor=white&logo=github&color=C2410C)](https://github.com/Rayekkk/DeckyLevels/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Rayekkk/DeckyLevels/total?label=downloads&style=flat-square&logoColor=white&color=15803D&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZiI%2BPHBhdGggZD0iTTkgMmg2djhoNWwtOCA4LTgtOGg1ek0zIDIwaDE4djJIM3oiLz48L3N2Zz4%3D)](https://github.com/Rayekkk/DeckyLevels/releases)
[![Last commit](https://img.shields.io/github/last-commit/Rayekkk/DeckyLevels?label=last%20commit&style=flat-square&logoColor=white&logo=git&color=0969DA)](https://github.com/Rayekkk/DeckyLevels/commits/main)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-9A6700?style=flat-square&logoColor=white&logo=opensourceinitiative)](LICENSE)<br>
[![Tested on](https://img.shields.io/badge/tested_on-Legion_Go_2-6E40C9?style=flat-square&logoColor=white)](#requirements)
[![SteamOS 3.9.10](https://img.shields.io/badge/SteamOS-3.9.10-0E7490?style=flat-square&logoColor=white&logo=steam)](#requirements)

**One bar for brightness and volume on SteamOS handhelds, in Steam and over a running game.** Steam's brightness shortcut gets a bar, which it does not have on its own, and Steam's volume bar is replaced by one that matches. Colors, corners and shadow are yours to choose.

[Features](#features) · [Requirements](#requirements) · [Installation](#installation) · [Quick start](#quick-start) · [Common problems](#common-problems) · [Documentation](#documentation)

</div>

<p><a href="docs/screenshots/in-game.png"><img src="docs/screenshots/in-game.png" alt="The volume bar over Hollow Knight's title screen, with the name of the output under it" width="100%"></a></p>

<table align="center">
<tr>
<td align="center" width="50%"><a href="docs/screenshots/bars-default.png"><img src="docs/screenshots/bars-default.png" alt="Both bars in their default look, close to Steam's own volume bar" width="340"></a><br>Default look<br><br><a href="docs/screenshots/bars-custom.png"><img src="docs/screenshots/bars-custom.png" alt="Both bars in a violet and orange look with rounded corners and percentages" width="340"></a><br><a href="docs/GUIDE.md#look">Look of your own</a></td>
<td align="center" width="50%"><a href="docs/screenshots/panel.png"><img src="docs/screenshots/panel.png" alt="The panel: percentage, output name, four colors, rounded corners, shadow, Reset to defaults and Reload bars" width="340"></a><br><a href="docs/GUIDE.md#using-decky-levels">Panel</a></td>
</tr>
</table>

## Features

| Feature | What you can do |
|---|---|
| **[Brightness bar](docs/GUIDE.md#brightness-bar)** | See the level when you use Steam's brightness shortcut, in Steam and in games. Only controllers that have the shortcut in Steam get this bar |
| **[Volume bar](docs/GUIDE.md#volume-bar)** | See the volume in the same style, in place of Steam's own bar. At 0% the icon shows that the sound is off |
| **[Look](docs/GUIDE.md#look)** | Choose four colors with transparency, rounded corners and shadow for both bars, with or without the percentage and the name of the output |
| **[Preview](docs/GUIDE.md#preview)** | See both bars with their current levels while the plugin's page is open |
| **[Updates](docs/GUIDE.md#updates)** | Get new versions through **About → Check for updates** |

The plugin only shows the levels, it does not change them. When it cannot replace Steam's volume bar, that one stays, and the panel says so.

## Requirements

| Requirement | Details |
|---|---|
| **Device** | A SteamOS handheld. Tested on the **Legion Go 2** |
| **Controller** | For the brightness bar: one that Steam sees as a Steam Deck controller, because only its layouts have the shortcut. The volume bar works with any |
| **System** | SteamOS in Gaming Mode, tested on 3.9.10 |
| **Plugin loader** | The newest stable [Decky Loader](https://decky.xyz), tested on 4.0.0 |
| **Extra packages** | None |

Not checked yet: HDMI and Bluetooth outputs connected while the plugin runs, a bar on the screen when the console goes to sleep, and an update from a real release. [The full list](docs/GUIDE.md#what-was-tested)

## Installation

Turn off or remove any other plugin that shows a brightness or volume bar, or you may see two.

### From Rayek's store (recommended)

1. In Gaming Mode, open **Quick Access Menu → Decky → Settings → General**.
2. Set **Store channel** to **Custom** and paste this address:

   ```
   https://decky.rayek.workers.dev
   ```

3. Open Decky's **Store** tab and install **Decky Levels**.

Plugins from the official store stay installed, but get no update offers while this channel is selected. To go back, set **Store channel** to **Default**.

### From a ZIP file

1. Download `DeckyLevels-<version>.zip` from [Releases](https://github.com/Rayekkk/DeckyLevels/releases/latest).
2. In **Decky → Settings → General**, turn on **Developer mode**.
3. Open **Developer**, choose **Install Plugin from ZIP** and select the file.

### Updating and uninstalling

- **Update:** open **About → Check for updates** and choose **Update to &lt;version&gt;**. Nothing is installed without your confirmation. Your settings stay.
- **Uninstall:** remove Decky Levels in **Decky Settings → Plugins**. Steam's own volume bar comes back at once. Your settings stay in `~/homebrew/settings/DeckyLevels/`; delete that folder to remove them too.

## Quick start

1. Press a volume button: the new bar shows in the top left corner and goes away after a second.
2. With a Steam Deck controller layout, hold the **Steam** button and move the left stick up or down: the brightness bar shows.
3. Open the Quick Access Menu, go to Decky and choose **Decky Levels**. Both bars show while you change their look.

## Common problems

| What you see | What to do |
|---|---|
| No brightness bar | Check that the shortcut changes the brightness at all. Steam has it only in the layouts of the Steam Deck controller. The slider in the Quick Access Menu shows no bar on purpose |
| A name such as "Ryzen HD Audio Controller" on the volume bar | Steam does not count that output as built-in speakers. Turn off **Show output name** |
| "Steam shows its own volume bar" | The plugin could not take over. Choose **Reload bars**. If it stays, a Steam update changed something: look for a newer version |
| A bar stopped showing up | Choose **Reload bars** |
| "Settings unavailable" | Restart Decky. The bars work without the settings, in the default look |

More answers are in the [full guide](docs/GUIDE.md#troubleshooting). Still stuck? [Open an issue](https://github.com/Rayekkk/DeckyLevels/issues) with your device, SteamOS version and the version of Decky Levels.

## Documentation

- [Guide](docs/GUIDE.md): the [brightness bar](docs/GUIDE.md#brightness-bar) and which controllers have it, the [volume bar](docs/GUIDE.md#volume-bar) and every option of the [look](docs/GUIDE.md#look)
- [Troubleshooting](docs/GUIDE.md#troubleshooting) and [what was tested](docs/GUIDE.md#what-was-tested)
- [How it works](docs/GUIDE.md#how-it-works): how the bars get over a game, and how Steam's volume bar is turned off and given back
- [Updates](docs/GUIDE.md#updates) and [changelog](CHANGELOG.md)
- [Building from source](docs/GUIDE.md#development)

## AI disclosure

Most of this code was written by AI. What I tested, and what I haven't, is listed under [Requirements](#requirements), and every release is in the [changelog](CHANGELOG.md). I'm an IT engineer, I know what this code does, and I run it on my own hardware. Bugs are on me, not the AI.

## About this project

Decky Levels was inspired by [decky-brightness-bar](https://github.com/rasitayaz/decky-brightness-bar) and by the "Delly Volume" theme for CSS Loader. Both are good as they are, and this plugin is not meant to fix or improve them. I liked the two and wanted to bring them together in one consistent plugin.

Released under [GPL-3.0-or-later](LICENSE) with [additional terms](ADDITIONAL-TERMS.md). The logo and banner are not covered by it, see [NOTICE](NOTICE). Thanks to the [people and projects](docs/GUIDE.md#credits) it builds on. Not affiliated with Valve.
