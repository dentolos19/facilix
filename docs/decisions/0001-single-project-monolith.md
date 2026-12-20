# 0001. Single-Project TypeScript Monolith

- Status: Accepted
- Date: 2026-12-20

## Context

Facilix was three projects: the TanStack Start app in `src/app`, a FastAPI monitoring service in `src/server`, and a FastAPI simulator with MediaMTX in `src/simulator`. Both Python services ran as Cloudflare Containers, which were the app's largest running cost.

- **Monitoring**: The container fetched each facility's device config from the Worker, polled sensors, posted heartbeats, recorded 30 s MP4 segments from RTSP or HLS with ffmpeg, and uploaded them. During processing, the Worker sent each segment back to the container, which extracted about one frame a second with OpenCV and called Roboflow.
- **Simulation**: The simulator looped the sample videos into RTSP, RTMP, and HLS streams through MediaMTX and served randomized sensor readings.

The user asked on December 20, 2026 to make Facilix a single project like their other apps, to drop the containers in favor of TypeScript, to keep real cameras pluggable for later, to serve the sample feeds from R2 through the Worker, and to keep running costs low.

## Decision

The app moved to the repository root, and `src/server` and `src/simulator` were deleted. Their behavior now runs in the Worker:

- **Monitoring**: The `Observer` Durable Object's alarm runs the schedule while monitoring is on: sensor polls at each sensor's interval, a heartbeat every 120 s, and a segment for each camera at every 30 s clock boundary. See [`src/lib/monitoring/monitor.ts`](../../src/lib/monitoring/monitor.ts). Its events, messages, and failure handling match the container's, and the container's API routes and token were removed.
- **Simulated Sensors**: Each reading is a pure function of the device and the time, keeping the old ranges, units, binary states, battery drain, signal, and status rules. Nothing runs between polls.
- **Simulated Cameras**: Each sample is prepared once into a loop of whole 30 s chunks in R2. Viewers play the loop at the position the clock gives, and each recorded segment points at the chunk that was playing. See [0003](0003-cloudflare-media-services.md).
- **Processing**: The `Processor` workflow reads a segment's frames from a `FrameSource` and calls the Roboflow workflow API directly, keeping the container's limits: 4 requests at a time, a 15 s timeout, one retry on 429, 5xx, or network errors, a 100 s budget, and a circuit breaker. Results for a sample chunk are cached in R2, so a loop is analyzed once.

RTSP and RTMP sources were removed from the device settings, since nothing in the Worker can pull them. [`PRODUCT.md`](../../PRODUCT.md) lists real cameras as out of scope, with the path to add them.

### Alternatives Considered

- **Keep the monitoring container and drop only the simulator.** It still costs a container per monitored facility, for work an alarm can do.
- **Keep both containers in one project.** It removes the extra projects but keeps the cost and the Python toolchain.
- **Stream samples through Cloudflare Stream.** It costs at least $5 a month for storage plus delivery, for content that never changes. See [0003](0003-cloudflare-media-services.md).

## Consequences

- One toolchain: Bun runs install, checks, and tests, and the Python and uv steps are gone.
- No containers to pay for, and an idle facility costs nothing, since the alarm runs only while monitoring is on.
- A simulated segment is a shared, pre-cut chunk, so facility deletion and asset cleanup skip assets under `samples/`.
- Simulated recordings are always 30 s; the per-camera segment duration setting was removed.
- Real cameras need new work: a frame source and a recorder for them. See [0003](0003-cloudflare-media-services.md).
- The event logs in the old `Observer` objects, kept for 24 hours, did not carry over to the new Worker.
