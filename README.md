# RocketGlobe

[![Launch Library 2](https://img.shields.io/badge/Launch%20Library%202-1b97f3)](https://thespacedevs.com/llapi)

A desktop app that shows global rocket launch activity on a globe: upcoming launches, launch pads, agencies, and rockets, plus a history player to scrub through decades of spaceflight. Data comes from a local copy of [Launch Library 2](https://ll.thespacedevs.com/), synced in the background. No account, no cloud service, nothing but a local file.

## Download

Grab the latest installer from the [Releases page](../../releases/latest). Windows only for now. Run it, launch the app, nothing else to set up.

> **Note:** the installer isn't code-signed yet, so Windows may show a "Windows protected your PC" prompt. Click **More info → Run anyway**.

## What it does

- **Globe view**: pads and agencies plotted on a flat, schematic globe, colored by launch activity.
- **Launches, pads, rockets, agencies**: browse and filter every entity in the local database.
- **Timeline**: scrub or auto-play through launch history, camera following along.
- **Next launch**: a countdown to the next launch over the globe; click it to fly there.
- **Search**: press Ctrl+K (⌘K on Mac) to find any launch, pad, rocket or agency, or run a command.
- **Sync**: the app fetches what changed on Launch Library 2 in the background, on its own every few hours or when you press Sync, including webcast links. It stays within LL2's free hourly limit; if the limit runs out partway, the next sync picks up where it stopped.
- **Updates**: when a new version is out, the app offers to install it at startup.

## Screenshots

![Globe view, Launches mode](docs/screenshots/globe-launches.png)
Globe view: pads plotted by launch activity, the countdown to the next launch, and upcoming/decided/previous counts in the sidebar.

![Launch detail with pad inset](docs/screenshots/launch-detail.png)
Launch detail, with a pad-focus inset for the launch site.

![Timeline scrub](docs/screenshots/timeline.png)
Timeline: scrub or auto-play through launch history.

![Agencies view, choropleth by launches](docs/screenshots/agencies.png)
Agencies view: countries shaded by how many agencies are headquartered there, list sorted by launch count.

## Building from source

See [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## Data

<a href="https://thespacedevs.com/llapi"><img src="public/ll2-logo.svg" alt="Launch Library 2" width="64" align="left"></a>

Launch data comes from [Launch Library 2](https://thespacedevs.com/llapi) by [The Space Devs](https://thespacedevs.com/), free to use. If RocketGlobe is useful to you, consider [supporting them](https://thespacedevs.com/supportus). RocketGlobe is not affiliated with The Space Devs.

<br clear="left">

## License

[MIT](LICENSE)
