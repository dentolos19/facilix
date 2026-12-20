# 0003. Serve Simulated Cameras From R2

- Status: Accepted
- Date: 2026-12-20

## Context

With the simulator container gone (see [0001](0001-single-project-monolith.md)), the sample videos need another way to look like live cameras, and processing needs frames without OpenCV. The user asked whether Cloudflare's Stream and Realtime products could serve this, and to keep running costs low. The options were checked against the Cloudflare documentation as of December 19, 2026, and against the account.

| Product                   | What It Offers                                                                                                                               | Verdict                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Stream Videos**         | Adaptive HLS and DASH, thumbnails, clipping, and a Worker binding, for $5 per 1,000 minutes stored and $1 per 1,000 minutes delivered.       | Skipped. A clock-synced MP4 from R2 does the same here for almost nothing.                      |
| **Stream Live Inputs**    | Push ingest over RTMPS, SRT, or WHIP, automatic recording, LL-HLS and WHEP playback, `clip.mp4` up to 60 s, and connection events to Queues. | Deferred. The path for real cameras, though it cannot pull RTSP.                                |
| **Media Transformations** | Frames, spritesheets, and clips from MP4s under 100 MB and 10 minutes, with a binding that is free in beta.                                  | Deferred. Alchemy 2.0.0-beta.88 has no binding for it, and the local runtime cannot emulate it. |
| **Realtime SFU and TURN** | A WebRTC SFU at $0.05 per GB after 1 TB, with a WebSocket adapter that sends JPEG frames at 1 fps.                                           | Skipped. It needs a WebRTC publisher, which only on-site hardware could provide.                |
| **RealtimeKit and MoQ**   | Meetings SDK, and Media over QUIC in beta.                                                                                                   | Skipped. Neither fits camera feeds or recording.                                                |

## Decision

[`scripts/samples.ts`](../../scripts/samples.ts) prepares each sample once with ffmpeg: a loop whose period `P` is the length rounded to a multiple of 30 s, at least 30 s, re-encoded as H.264 with a keyframe every 2 s and no audio, then cut into 30 s chunks and 1 fps JPEG frames. It uploads them to R2 as `samples/<id>/loop.mp4`, `chunks/<k>.mp4`, and `frames/<s>.jpg`, about 0.5 GB for the 25 samples, and writes each period into [`samples/videos.json`](../../samples/videos.json).

- **Live View**: The player loads `/samples/<id>`, which streams the loop from R2 with Range support to signed-in users, and seeks to `(now / 1000) % P`, re-syncing when it drifts more than 1.5 s. Every viewer sees the same moment, with one request per view and no playlist polling.
- **Recording**: The segment for a 30 s clock window points at chunk `floor(t / 30) mod (P / 30)`, the part of the loop that was playing. Chunk and frame assets are shared by every facility.
- **Processing**: `createSampleFrameSource` reads the chunk's 30 frames for Roboflow. Detections are cached per workflow and chunk, and OpenRouter analyses per prompt, context, model, and chunk, under `samples/<id>/`, so after the first pass through a loop, processing makes no model calls.

Real cameras plug in through a `FrameSource` and a recorder. The intended path is a Stream live input per camera, pushed by the camera or an on-site relay, with each 30 s window fetched as a `clip.mp4` and its frames taken with Media Transformations once Alchemy can bind it.

## Consequences

- Live feeds and recordings cost only R2 storage and reads, within the free tier.
- Repeating loops repeat their analysis results, so alerts on simulated feeds recur with the loop, limited by each plugin's cooldown.
- Changing a sample needs `just samples` again, locally and for each deployed bucket.
- Real cameras stay out of scope until the live-input path is built; a Stream live input recording around the clock would cost about $216 per camera a month at 30-day retention.
