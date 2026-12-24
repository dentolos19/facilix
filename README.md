<img alt="Facilix" src="banner.png">

---

Facilix is a smart facility monitoring and operations platform for modern food factories. It gives facility managers and security staff one dashboard to map the facility, watch CCTV and sensor devices, and respond to incidents before they escalate.

CCTV footage runs through outcome-oriented intelligence plugins backed by vision models, while simulated cameras and sensors, played from sample videos, let the whole platform be explored without real hardware.

## Features

- **Facility Editor**: Draw zones and place devices on a 2D map, then review the layout in 3D.
- **CCTV Intelligence**: Run plugins for restricted areas, PPE, loading bays, hygiene, and safety on camera footage.
- **Sensor Monitoring**: Track live sensor readings and history for each device.
- **Incident Alerts**: Raise events with evidence frames and review them on the facility map.
- **Dashboards**: Review portfolio health, security posture, and CCTV processing across facilities.
- **Assistant**: Ask an AI assistant about devices, events, sensors, and media.

## Tech Stack

- [TanStack Start](https://tanstack.com/start/latest) for the full-stack React application and server functions.
- [Cloudflare](https://developers.cloudflare.com) Workers, D1, R2, Durable Objects, and Workflows for hosting, monitoring, and processing.
- [Alchemy](https://alchemy.run) and [Infisical](https://infisical.com) for deployment and secrets.
- [Drizzle ORM](https://orm.drizzle.team) for the database schema and migrations.
- [Better Auth](https://www.better-auth.com) for authentication.
- [shadcn/ui](https://ui.shadcn.com) and [Tailwind CSS](https://tailwindcss.com) for the interface.
- [React Three Fiber](https://r3f.docs.pmnd.rs) and [Konva](https://konvajs.org) for the 3D view and 2D map editor.
- [OpenRouter](https://openrouter.ai) and [Roboflow](https://roboflow.com) for the assistant and vision models.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) 1.5 or newer
- [Node.js](https://nodejs.org) 22.23 or newer
- [Just](https://just.systems)
- [ffmpeg](https://ffmpeg.org) to prepare the sample videos
- [Git LFS](https://git-lfs.com) for the sample videos

### Setup

1. Install dependencies.

   ```sh
   just setup
   ```

2. Connect Alchemy to Infisical once. Without Infisical access, use your own or ask the owner for the secrets and put them into `.env`, following `.env.template`.

   ```sh
   bunx alchemy profile edit --add Infisical
   ```

3. Start the app, which applies the local database migrations, and open http://localhost:3000.

   ```sh
   just start
   ```

4. In another terminal, upload the sample videos to the local bucket for the simulated cameras.

   ```sh
   just samples --local
   ```

## Documentation

- [Agent Instructions](AGENTS.md)
- [Product Specifications](PRODUCT.md)
- [Design System](DESIGN.md)
- [Documentation Guidelines](docs/README.md)
- [Local Development](docs/guides/development.md)
- [Deployment](docs/guides/deployment.md)
- [Security Checks](docs/guides/security-checks.md)

## License

Licensed under the [MIT License](LICENSE).
