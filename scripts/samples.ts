/**
 * Prepares the simulated CCTV samples and uploads them to R2.
 *
 * For each entry in `samples/videos.json`, the source clip becomes a loop whose
 * period is a multiple of 30 s, cut into 30 s chunks and 1 fps frames. Outputs
 * are cached in `.tmp/samples/` and only re-encoded when the source changes.
 *
 * Usage:
 *   bun scripts/samples.ts                Prepare only and write periods to the catalog.
 *   bun scripts/samples.ts --local        Also upload into `alchemy dev` at --url (default http://localhost:3000).
 *   bun scripts/samples.ts --remote       Also upload to the R2 bucket with the Cloudflare REST API.
 *
 * Options: --bucket <name> (default facilix), --only <id,...>, --force.
 * Remote uploads read CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID from the environment.
 */

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

const SEGMENT_SEC = 30;
const KEYFRAME_SEC = 2;
const PIPELINE_VERSION = "2";
const UPLOAD_CONCURRENCY = 8;

const root = join(import.meta.dir, "..");
const samplesDir = join(root, "samples");
const catalogPath = join(samplesDir, "videos.json");
const cacheDir = join(root, ".tmp", "samples");

interface CatalogEntry {
  id: string;
  file: string;
  label: string;
  description: string;
  tags: string[];
  periodSec?: number;
}

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    local: { type: "boolean", default: false },
    remote: { type: "boolean", default: false },
    url: { type: "string", default: "http://localhost:3000" },
    bucket: { type: "string", default: "facilix" },
    only: { type: "string" },
    force: { type: "boolean", default: false },
  },
  allowPositionals: true,
});

if (values.local && values.remote) {
  throw new Error("Choose either --local or --remote.");
}

const catalog = JSON.parse(await readFile(catalogPath, "utf8")) as { videos: CatalogEntry[] };
const only = values.only ? new Set(values.only.split(",")) : null;
const entries = catalog.videos.filter((video) => !only || only.has(video.id));

for (const video of entries) {
  video.periodSec = await prepare(video);
}

await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
await run(["bun", "fmt", catalogPath]);

if (values.local || values.remote) {
  const target = values.remote ? remoteTarget(values.bucket) : localTarget(values.url);
  for (const video of entries) {
    await upload(video, target);
  }
}

// ---------------------------------------------------------------------------
// Preparation
// ---------------------------------------------------------------------------

async function prepare(video: CatalogEntry): Promise<number> {
  const source = join(samplesDir, video.file);
  const outDir = join(cacheDir, video.id);
  const stampPath = join(outDir, "stamp.json");

  const duration = await probeDuration(source);
  const periodSec = Math.max(SEGMENT_SEC, Math.round(duration / SEGMENT_SEC) * SEGMENT_SEC);
  const stamp = JSON.stringify({ version: PIPELINE_VERSION, source: await sha256File(source), periodSec });

  if (!values.force && existsSync(stampPath) && (await readFile(stampPath, "utf8")) === stamp) {
    console.log(`${video.id}: cached (${periodSec} s)`);
    return periodSec;
  }

  console.log(`${video.id}: encoding ${duration.toFixed(1)} s into a ${periodSec} s loop`);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(join(outDir, "chunks"), { recursive: true });
  await mkdir(join(outDir, "frames"), { recursive: true });

  const loop = join(outDir, "loop.mp4");
  await ffmpeg([
    ...(duration < periodSec ? ["-stream_loop", "-1"] : []),
    ["-i", source],
    ["-t", String(periodSec)],
    ["-map", "0:v:0", "-an", "-dn", "-sn", "-map_metadata", "-1", "-map_chapters", "-1"],
    ["-c:v", "libx264", "-preset", "medium", "-crf", "26", "-pix_fmt", "yuv420p"],
    ["-force_key_frames", `expr:gte(t,n_forced*${KEYFRAME_SEC})`],
    ["-movflags", "+faststart"],
    loop,
  ]);

  await ffmpeg([
    ["-i", loop],
    ["-map", "0:v:0", "-c", "copy"],
    ["-f", "segment", "-segment_time", String(SEGMENT_SEC), "-reset_timestamps", "1"],
    ["-segment_format", "mp4", "-segment_format_options", "movflags=+faststart"],
    join(outDir, "chunks", "%d.mp4"),
  ]);

  await ffmpeg([["-i", loop], ["-vf", "fps=1", "-q:v", "5", "-start_number", "0"], join(outDir, "frames", "%d.jpg")]);

  const chunkCount = periodSec / SEGMENT_SEC;
  await trimNumbered(join(outDir, "chunks"), ".mp4", chunkCount);
  await trimNumbered(join(outDir, "frames"), ".jpg", periodSec);

  await writeFile(stampPath, stamp);
  return periodSec;
}

/** Checks a numbered output has exactly `count` files, dropping a trailing partial one. */
async function trimNumbered(dir: string, extension: string, count: number) {
  const files = (await readdir(dir)).filter((file) => file.endsWith(extension));
  for (const file of files) {
    if (Number.parseInt(file, 10) >= count) await rm(join(dir, file));
  }
  for (let i = 0; i < count; i++) {
    if (!existsSync(join(dir, `${i}${extension}`))) {
      throw new Error(`Missing ${join(dir, `${i}${extension}`)}.`);
    }
  }
}

async function probeDuration(path: string): Promise<number> {
  const output = await run([
    "ffprobe",
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    path,
  ]);
  const duration = Number.parseFloat(output);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`Could not read the duration of ${path}.`);
  return duration;
}

async function ffmpeg(args: Array<string | string[]>) {
  await run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...args.flat()]);
}

async function run(command: string[]): Promise<string> {
  const process = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  if (code !== 0) throw new Error(`${command[0]} exited with ${code}: ${stderr.trim()}`);
  return stdout.trim();
}

async function sha256File(path: string): Promise<string> {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

interface UploadTarget {
  name: string;
  put(key: string, body: Blob, contentType: string): Promise<void>;
}

function remoteTarget(bucket: string): UploadTarget {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) throw new Error("Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.");
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}/objects`;
  return {
    name: `remote-${bucket}`,
    async put(key, body, contentType) {
      const response = await fetch(`${base}/${encodeURIComponent(key)}`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": contentType },
        body,
      });
      if (!response.ok) throw new Error(`Upload of ${key} failed with ${response.status}.`);
    },
  };
}

function localTarget(url: string): UploadTarget {
  return {
    name: "local",
    async put(key, body, contentType) {
      const response = await fetch(new URL(`/api/dev/objects/${encodeURIComponent(key)}`, url), {
        method: "PUT",
        headers: { "content-type": contentType },
        body,
      });
      if (!response.ok) throw new Error(`Upload of ${key} failed with ${response.status}. Is \`just start\` running?`);
    },
  };
}

async function upload(video: CatalogEntry, target: UploadTarget) {
  const outDir = join(cacheDir, video.id);
  const ledgerPath = join(outDir, `uploaded-${target.name}.json`);
  const ledger: Record<string, string> = existsSync(ledgerPath) ? JSON.parse(await readFile(ledgerPath, "utf8")) : {};

  const files: Array<{ path: string; key: string; type: string }> = [
    { path: join(outDir, "loop.mp4"), key: `samples/${video.id}/loop.mp4`, type: "video/mp4" },
  ];
  for (const dir of ["chunks", "frames"] as const) {
    for (const file of await readdir(join(outDir, dir))) {
      files.push({
        path: join(outDir, dir, file),
        key: `samples/${video.id}/${dir}/${file}`,
        type: dir === "chunks" ? "video/mp4" : "image/jpeg",
      });
    }
  }

  const pending: typeof files = [];
  const hashes = new Map<string, string>();
  for (const file of files) {
    const hash = await sha256File(file.path);
    hashes.set(file.key, hash);
    if (values.force || ledger[file.key] !== hash) pending.push(file);
  }

  console.log(`${video.id}: uploading ${pending.length} of ${files.length} objects to ${target.name}`);
  let next = 0;
  try {
    await Promise.all(
      Array.from({ length: UPLOAD_CONCURRENCY }, async () => {
        while (next < pending.length) {
          const file = pending[next++];
          await target.put(file.key, Bun.file(file.path), file.type);
          ledger[file.key] = hashes.get(file.key) as string;
        }
      }),
    );
  } finally {
    await writeFile(ledgerPath, JSON.stringify(ledger, null, 2));
  }
}
