/** a command whose build is replaced while it loads runs again on the build that replaced it */
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { TEST_CONTROLLER_TOKEN_ENV } from "../../src/lib/build-ownership.js";
import { DEV_BUILD_RERUN_ENV, DEV_BUILD_STAMP_NAME, refreshDevBuildAfterAction } from "../../src/lib/dev-check.js";
import { copyLiveDependencies } from "../helpers/copy-live-dependencies.js";
import { makeNativeBuildFixture } from "../helpers/native-build-fixture.js";
import { timeLimit } from "../helpers/time-limit.js";

const REPLACED = "info: another build replaced the arc dev build while `arc marker` was loading; "
  + "running it again on the new one.\n";
const REPLACED_AGAIN = "warn: another build replaced the arc dev build while `arc marker` was loading; "
  + "this run may use older code.\n";

let root: string;
let packageRoot: string;
let running: ReturnType<typeof start> | undefined;

/**
 * a CLI that marks each start in its gate directory, waits there to be released, then admits itself and prints a label.
 * a start left unreleased ends itself, since a re-run on Windows outlives the process the case can stop.
 */
function runtime(label: string): string {
  return `
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDevBuildGuardDeps, rerunDevCommand, runDevBuildGuard } from "./lib/dev-check.js";
const gate = process.argv[2];
const start = readdirSync(gate).filter((file) => file.startsWith("loaded-")).length + 1;
writeFileSync(join(gate, \`loaded-\${start}\`), "");
const deadline = Date.now() + ${timeLimit("derived65685ms")};
while (!existsSync(join(gate, \`release-\${start}\`))) {
  if (Date.now() > deadline) throw new Error(\`start \${start} was never released\`);
  await new Promise((settle) => setTimeout(settle, 20));
}
const admission = await runDevBuildGuard({ commandPath: "arc marker" },
  createDevBuildGuardDeps(fileURLToPath(import.meta.url)));
if (admission.kind === "rerun") await rerunDevCommand();
process.stdout.write("${label}");
`;
}

async function publish(label: string): Promise<void> {
  await writeFile(join(packageRoot, "src/cli.ts"), runtime(label));
  await expect(refreshDevBuildAfterAction(join(packageRoot, "dist/cli.js"))).resolves.toEqual({ kind: "refreshed" });
}

/** start the CLI through its launcher, outside any test controller, holding each start until it is released */
async function start() {
  const gate = await mkdtemp(join(root, "gate-"));
  const child = spawn(process.execPath, [join(packageRoot, "bin/arc.js"), gate], { cwd: packageRoot,
    stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ARC_E2E_SKIP_BUILD: undefined,
      [DEV_BUILD_RERUN_ENV]: undefined, [TEST_CONTROLLER_TOKEN_ENV]: undefined } });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
  const closed = new Promise<number | null>((settle) => { child.once("close", settle); });
  return {
    child,
    loaded: async (count: number) => {
      while (!existsSync(join(gate, `loaded-${count}`))) {
        if (child.exitCode !== null || child.signalCode !== null) {
          throw new Error(`The CLI ended before start ${count}: ${stderr}`);
        }
        await delay(20);
      }
    },
    release: async (count: number) => { await writeFile(join(gate, `release-${count}`), ""); },
    ended: async () => {
      const code = await closed;
      return { code, stdout, stderr, starts: readdirSync(gate).filter((file) => file.startsWith("loaded-")).length };
    },
  };
}

beforeAll(async () => {
  ({ root, packageRoot } = await makeNativeBuildFixture());
  const sourcePackage = resolve(import.meta.dirname, "../..");
  await copyLiveDependencies(sourcePackage, packageRoot, ["src/lib/dev-check.ts"]);
  await mkdir(join(packageRoot, "bin"));
  await copyFile(join(sourcePackage, "bin/arc.js"), join(packageRoot, "bin/arc.js"));
  await publish("first");
}, timeLimit("derived65685ms"));

afterEach(async () => {
  (await running)?.child.kill("SIGKILL");
  running = undefined;
});

afterAll(async () => { await rm(root, { recursive: true, force: true }); });

it("runs a command once when its build stays in place", async () => {
  const command = await (running = start());
  await command.release(1);
  expect(await command.ended()).toEqual({ code: 0, stdout: "first", stderr: "", starts: 1 });
}, timeLimit("derived43790ms"));

it("runs a command again on a build published while it was loading", async () => {
  const command = await (running = start());
  await command.loaded(1);
  await publish("second");
  await command.release(1);
  await command.release(2);
  expect(await command.ended()).toEqual({ code: 0, stdout: "second", stderr: REPLACED, starts: 2 });
}, timeLimit("derived65685ms"));

it("runs a command again when a build was still being published as it started", async () => {
  await rm(join(packageRoot, "dist", DEV_BUILD_STAMP_NAME));
  const command = await (running = start());
  await command.loaded(1);
  await publish("third");
  await command.release(1);
  await command.release(2);
  expect(await command.ended()).toEqual({ code: 0, stdout: "third", stderr: REPLACED, starts: 2 });
}, timeLimit("derived65685ms"));

it("warns and carries on when the build is replaced again during the second start", async () => {
  const command = await (running = start());
  await command.loaded(1);
  await publish("fourth");
  await command.release(1);
  await command.loaded(2);
  await publish("fifth");
  await command.release(2);
  expect(await command.ended()).toEqual({ code: 0, stdout: "fourth", stderr: REPLACED + REPLACED_AGAIN, starts: 2 });
}, timeLimit("derived65685ms"));
