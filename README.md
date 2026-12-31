<img alt="Facilix" src="docs/banner.png">

[![Website: facilix.dennise.me](https://img.shields.io/badge/Website-facilix.dennise.me-4a90c2?style=flat-square)](https://facilix.dennise.me)

---

Facilix is a facility monitoring platform for food factories. Managers and security staff map a facility, watch its cameras and sensors, and respond to incidents from one dashboard.

> [!NOTE]
> This is a concept project and is not for use in real situations.

<img alt="The Facilix home page with a 3D factory map" src="docs/demo.png">

## Features

- **Facility Editor**: Draw zones and place devices in 2D, then review them in 3D.
- **CCTV Intelligence**: Check footage for restricted areas, protective gear, hygiene, and safety.
- **Sensor Monitoring**: Follow live readings and their history.
- **Incident Alerts**: Review events on the map with evidence frames.
- **Dashboards**: Compare safety and security across facilities.
- **Assistant**: Ask an AI assistant about devices, events, and sensors.

## Development

You need:

- [Bun](https://bun.sh) 1.5 or newer
- [Node.js](https://nodejs.org) 22.23 or newer
- [Just](https://just.systems)
- [FFmpeg](https://ffmpeg.org) and [Git LFS](https://git-lfs.com) for the sample videos

```sh
just setup
just start
```

Then open http://localhost:3000.

Secrets come from Infisical or a `.env` file. Set them up first by following [Local Development](docs/guides/development.md). It also covers the sample videos for the simulated cameras.

## Documentation

- [Local Development](docs/guides/development.md)
- [Deployment](docs/guides/deployment.md)
- [Security Checks](docs/guides/security-checks.md)
- [Agent Instructions](AGENTS.md)

## License

Licensed under the [MIT License](LICENSE).
