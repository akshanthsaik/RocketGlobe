# RocketGlobe

[![Launch Library 2](https://img.shields.io/badge/Launch%20Library%202-1b97f3)](https://thespacedevs.com/llapi)

A desktop app for exploring rocket launches on a 3D globe: every launch since 1957, upcoming ones included, with the pads, rockets and agencies behind them. Everything runs locally on your machine: no account, no cloud service.

![Launches on the globe, with the next-launch countdown](docs/screenshots/globe-launches.png)

## Download

Get the installer from the [latest release](../../releases/latest). RocketGlobe runs on Windows 10 and 11.

The installer isn't code-signed, so Windows SmartScreen may warn you. Click **More info**, then **Run anyway**.

The app updates itself from 1.0.0 on. If you have 0.3.0 or older, install 1.0.0 by hand once.

## Features

- **Globe:** launch pads sized and coloured by how often they've been used, and countries shaded by the agencies based there.
- **Browse:** launches, pads, rockets and agencies, with filters and full details.
- **Search:** press Ctrl+K to find anything, or run a command.
- **Next launch:** a live countdown; click it to fly to the pad.
- **History:** scrub or play through launch history since 1957, with the camera following each launch.
- **Always current:** the app syncs with Launch Library 2 every few hours, within its free usage limit.
- **Offline:** it works without a connection, from a local copy of the data.

## Screenshots

| | |
| --- | --- |
| ![Launch detail](docs/screenshots/launch-detail.png) | ![Timeline](docs/screenshots/timeline.png) |
| A launch, with its pad's history | Playing through launch history |
| ![Agencies](docs/screenshots/agencies.png) | ![Search](docs/screenshots/search.png) |
| Countries shaded by agencies based there | Ctrl+K search across launches, pads, rockets and agencies |

## Data

<a href="https://thespacedevs.com/llapi"><img src="public/ll2-logo.svg" alt="Launch Library 2" width="64" align="left"></a>

Launch data comes from [Launch Library 2](https://thespacedevs.com/llapi) by [The Space Devs](https://thespacedevs.com/), who make it free to use. If you find RocketGlobe useful, consider [supporting them](https://thespacedevs.com/supportus). RocketGlobe is not affiliated with The Space Devs.

<br clear="left">

## Building from source

See the [development guide](docs/DEVELOPMENT.md).

## License

[MIT](LICENSE)
