import { test } from "bun:test";
import { fileURLToPath } from "node:url";

test("server functions check access, stay within D1's limits, and hide internal errors", async () => {
  // Module mocks must stay in a separate process so they cannot affect other tests.
  const helper = fileURLToPath(new URL("./helpers/server-functions.ts", import.meta.url));
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const child = Bun.spawn([process.execPath, "test", helper], { cwd, stdout: "ignore", stderr: "pipe" });
  const [exitCode, output] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  if (exitCode !== 0) throw new Error(output);
});
