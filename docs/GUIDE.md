# Decky Levels guide

Everything that does not fit in the [README](../README.md). New here? Start with [Installation](../README.md#installation) and [Quick start](../README.md#quick-start).

**Use it:** [Every option](#using-decky-levels) · [Troubleshooting](#troubleshooting) · [Updates](#updates)<br>
**Go deeper:** [What was tested](#what-was-tested) · [How it works](#how-it-works) · [Development](#development) · [Credits](#credits)

## Using Decky Levels

Both bars show in the top left corner, where Steam has its volume bar, and go away one second after the last change. Only one is on the screen at a time: the one that changed last. They only show the level. Dragging them does nothing, and touches go through to what is under them.

Everything is in one panel in the Quick Access Menu.

<p align="center"><img src="screenshots/panel.png" alt="The panel: percentage, output name, four colors, rounded corners, shadow, Reset to defaults and Reload bars" width="340"></p>

### Brightness bar

It has a sun icon and shows when you use Steam's brightness shortcut: hold the **Steam** button and move the left stick up or down. It also shows at 0% and 100%, when the level cannot go further.

**Which controllers have the shortcut:** Steam has it only in its layouts for the Steam Deck controller. That covers a Steam Deck and any handheld whose controller Steam sees as one. Steam's layouts for DualSense and Xbox controllers do not have it, and Steam offers no way to add it. The plugin does not add it either.

If you have held the **Steam** button for more than 10 seconds before moving the stick, let it go and press it again: the plugin no longer counts it as held, because a controller that disconnects never reports the release.

Nothing else brings this bar up: not the slider in the Quick Access Menu, not waking the console up, and not a brightness that changes by itself.

### Volume bar

It has a speaker icon and shows whenever Steam would show its own volume bar, which stays hidden. At 0% the icon has a cross. While one of Steam's volume sliders is on the screen, neither bar shows, as without the plugin.

Under the bar is the name of the output, when Steam does not count it as built-in speakers: headphones, a TV or a Bluetooth speaker. On some handhelds, the Legion Go 2 among them, Steam also names the built-in ones, there "Ryzen HD Audio Controller". Turn **Show output name** off to hide it.

### Look

Every option is for both bars and is saved at once.

- **Show percentage** adds the number at the end of the bar. It is off by default.
- **Show output name** is the name under the volume bar. It is on by default.
- **Fill**, **Empty part**, **Background** and **Icon and text** open Decky's color window with hue, saturation, lightness and alpha. A lower alpha lets the picture under the bar through. The color changes when you confirm the window; canceling it changes nothing.
- **Rounded corners** goes from 0 to 16 px in steps of 4. It is 0 by default.
- **Shadow** is on by default.
- **Reset to defaults** asks first, then puts all of the above back. The default look is close to Steam's volume bar.

### Preview

While the plugin's page is open, both bars are on the screen, one under the other, with the levels there are now. They go away when you close the menu, change to another of its tabs or open a color window.

The preview comes up to 1.3 seconds late after the plugin starts, after **Reload bars** and when Steam still draws the volume, so that it never covers Steam's own bar.

### Reload bars

Builds both bars anew if one stops showing up. It takes about a second and a half, and changes no settings.

### About

The last row of the panel: the version, the license, Rayek's store and [updates](#updates).

**Use Rayek's store** sets Decky's store channel to Rayek's store (`https://decky.rayek.workers.dev`) after you confirm. While it is selected, plugins from the official store get no update offers. To go back, set **Store channel** to **Default** in **Decky Settings → General**.

## Troubleshooting

| What you see | What to do |
|---|---|
| No brightness bar | Check that the shortcut changes the brightness at all, see [which controllers have it](#brightness-bar) |
| "The brightness bar is off" · "This version of Steam does not report the brightness shortcut." | A Steam update changed what the plugin uses. Look for a newer version of the plugin. The volume bar is not affected |
| "The brightness bar does not show in games" · "Steam offers no way to draw over a game right now." | Choose **Reload bars**. If it stays, a Steam update changed what the plugin uses: look for a newer version. In Steam itself the bar still shows |
| "Steam shows its own volume bar" · "Decky Levels cannot replace it right now." | Choose **Reload bars**. If it stays, a Steam update changed what the plugin uses: look for a newer version. The volume works as without the plugin |
| Two bars at once | Another plugin draws one too. Turn it off in Decky |
| A name under the volume bar you do not want | Turn off **Show output name** |
| A bar stopped showing up | Choose **Reload bars**. If that does not help, restart Decky |
| "The change could not be saved: …" | The text says why, for example a full disk. The setting goes back to the saved one |
| The look is back to the defaults | The settings file and its last good copy were damaged. The damaged settings are kept in `~/homebrew/settings/DeckyLevels/`, with `corrupt` in its name |
| "The plugin's backend is not answering. Restart Decky." or "Settings unavailable" | Restart Decky. The bars work meanwhile. If the settings cannot be read, **Updates** is in the panel. If the check fails there too, install the newest ZIP through Decky, as in [Installation](../README.md#from-a-zip-file) |

**Reporting a problem:** [open an issue](https://github.com/Rayekkk/DeckyLevels/issues) with your device, controller, SteamOS version, plugin version and the newest file from `~/homebrew/logs/DeckyLevels/`.

## Updates

The plugin asks GitHub for a newer release when it starts and then once a day. You can turn **Check automatically** off in **About**. This is the only thing it uses the network for.

When there is a newer release, a row at the top of the panel opens **About**. **Hide update banner** in **About** removes that row; updates still show in **About** and in Decky's plugin list. **Update to &lt;version&gt;** saves its ZIP to your Downloads folder, checks it against the size and SHA-256 GitHub states, and opens Decky's install window. Confirm it to update. Your settings stay.

**Update channel** in **About** says which versions are offered: **Stable**, the default, only full releases; **Beta** also test versions such as `1.1.0-pre.1` before their full release. Back on **Stable** you keep the installed version until a newer full release is out.

## What was tested

On a Legion Go 2 with SteamOS 3.9.10 and Decky 4.0.0:

- By hand, with the controller Steam sees as a Steam Deck one: the brightness shortcut and the volume buttons, in Steam and in Hollow Knight.
- By hand as well: choosing a color with a touch and with the D-pad, headphones connected while the plugin runs, the PIN screen, and adaptive brightness in changing light.
- Never two bars at once, sampled every 30 ms while the volume changed.
- Steam's volume bar comes back when the plugin is turned off, also with a bar on the screen. The bars work again after the plugin is reloaded, its backend is killed and Decky restarts.
- After a bar is gone, Steam's window is no longer held over the game.
- With the volume slider in the Quick Access Menu open, no bar shows.
- The preview on the plugin's page, in Steam and over Hollow Knight, and gone on the other tabs, in the color window and after closing the menu.
- Confirming and canceling the color window, all switches, **Reset to defaults**, **Reload bars** and a look of my own after the plugin was reloaded and after Decky restarted.
- With Steam made to refuse to show the volume bar over a game: the volume went back to Steam at once, and the plugin took it over again after about a second. Steam's own bar was not looked at on the screen.
- A damaged settings file with a damaged last good copy: the bars have the default look, and the damaged settings are kept.
- The check for updates. There was no release yet to download.

Steam's signal for the held Steam button also came from a virtual DualSense Edge, but Steam has no brightness shortcut for it.

Not checked: HDMI and Bluetooth outputs connected while the plugin runs, going to sleep with a bar on the screen, and the update from a real release.

## How it works

The bars are plain elements in the main window of Steam's interface. To get one above a game, the plugin asks Steam to show that window over the game for as long as the bar is on the screen, the same way Steam does it for its own volume bar. The game keeps the controls.

**Brightness:** Steam reports every change of the brightness, but not what caused it. It also reports which controller layout is active, and while the **Steam** button is held that is the layout with the shortcuts. A change during that time is the shortcut, so the bar shows. The plugin does not read the controller itself.

**Volume:** Steam has a switch that keeps its volume bar hidden while one of its own sliders is on the screen. The plugin uses that switch, once, and gives it back when it is turned off or cannot draw its bar. It waits 1.3 seconds first, because a bar of Steam's that is already there does not go away.

None of this is an official interface, so a Steam update may take a part away. Then that bar is off, Steam's volume bar stays, and the panel says so.

The backend is a program in Rust that runs as your user, not as root. It keeps the settings and downloads the updates. The bars do not poll, they wait for Steam's events. Two things run at intervals: a check every 2 seconds that Decky is still running, and a look every 15 minutes whether the daily check for updates is due.

## Development

Requires Node.js 24, Rust through rustup (the toolchain and both musl targets are pinned in `backend/rust-toolchain.toml`) and Python 3.14.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck      # frontend types
npm run test:frontend  # bars and panel against a stand-in for Steam
npm run test:backend   # the panel calls only methods the backend has
npm run test:rust      # backend: format, clippy, tests, cargo deny
npm run build          # compile the frontend and the backend for x86_64 and aarch64
npm run package        # create artifacts/DeckyLevels-<version>.zip and its .sha256
npm run check          # all of the above
```

Install the result through Decky's **Install Plugin from ZIP**. Steam is a stand-in in the tests, so a change to the bars still needs a check on a handheld.

The code shared with my other Decky plugins comes from [DeckyKit-RS](https://github.com/Rayekkk/DeckyKit-RS) at one tag, named in `package.json`, `backend/Cargo.toml` and `.github/workflows/`.

## Credits

- [decky-brightness-bar](https://github.com/rasitayaz/decky-brightness-bar) - the inspiration for the brightness bar
- "Delly Volume", a theme for CSS Loader - the inspiration for the volume bar
- [Decky Loader](https://decky.xyz) and [@decky/ui](https://github.com/SteamDeckHomebrew/decky-frontend-lib) - the plugin loader and the interface library

Component licenses are listed in [NOTICE](../NOTICE).
