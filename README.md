# RocketGlobe

A desktop app that shows global rocket launch activity on a globe: upcoming launches, launch pads, agencies, and rockets, plus a history player to scrub through decades of spaceflight. Data comes from a local copy of [Launch Library 2](https://ll.thespacedevs.com/), synced in the background. No account, no cloud service, nothing but a local file.

## Download

Grab the latest installer from the [Releases page](../../releases/latest). Windows only for now. Run it, launch the app, nothing else to set up.

> **Note:** the installer isn't code-signed yet, so Windows may show a "Windows protected your PC" prompt. Click **More info → Run anyway**.

## What it does

- **Globe view**: pads and agencies plotted on a flat, schematic globe, colored by launch activity.
- **Launches, pads, rockets, agencies**: browse and filter every entity in the local database.
- **Timeline**: scrub or auto-play through launch history, camera following along.
- **Sync**: the Sync button fetches what changed on Launch Library 2 in the background, including webcast links. It stays within LL2's free hourly limit; if the limit runs out partway, the next sync picks up where it stopped.

## Screenshots

![Globe view, Launches mode](docs/screenshots/globe-launches.png)
Globe view: pads plotted by launch activity, filters and upcoming/decided/previous counts in the sidebar.

![Launch detail with pad inset](docs/screenshots/launch-detail.png)
Launch detail, with a pad-focus inset for the launch site.

![Timeline scrub](docs/screenshots/timeline.png)
Timeline: scrub or auto-play through launch history.

![Agencies view, choropleth by launches](docs/screenshots/agencies.png)
Agencies view: globe colored by launches per country, list sorted by launch count.

## Building from source

See [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## Data source

Launch data comes from [The Space Devs' Launch Library 2 API](https://ll.thespacedevs.com/). RocketGlobe is not affiliated with The Space Devs.

## License

[MIT](LICENSE)
