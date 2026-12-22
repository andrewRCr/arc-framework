/** a build published after the launcher noted the stamp leaves a different stamp file behind */
import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { access, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { publishStagedBuild } from "../../src/lib/build-publication.js";
import { DEV_BUILD_STAMP_NAME, isLoadedBuildReplaced, LAUNCH_STAMP } from "../../src/lib/dev-check.js";
import { makeStagedBuildFixture } from "../helpers/staged-build-fixture.js";

const builtAt = new Date("2026-01-01T00:00:00Z");
let root: string;
let cli: string;
let stamp: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "arc-build-replaced-"));
  mkdirSync(join(root, "dist"));
  cli = join(root, "dist/cli.js");
  stamp = join(root, "dist", DEV_BUILD_STAMP_NAME);
  writeFileSync(stamp, "first");
  utimesSync(stamp, builtAt, builtAt);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, LAUNCH_STAMP);
  rmSync(root, { recursive: true, force: true });
});

/** note a stamp as the launcher does, or null for one that was absent */
function note(file: string | null): void {
  Reflect.set(globalThis, LAUNCH_STAMP, file === null ? null : statSync(file, { bigint: true }));
}

it("reports no replacement while the noted stamp is still in place", () => {
  note(stamp);
  expect(isLoadedBuildReplaced(cli)).toBe(false);
});

it("reports a stamp file replaced within the same modification time", () => {
  note(stamp);
  const staged = join(root, "staged");
  writeFileSync(staged, "second");
  utimesSync(staged, builtAt, builtAt);
  renameSync(staged, stamp);
  expect(isLoadedBuildReplaced(cli)).toBe(true);
});

it("reports a stamp rewritten in place", () => {
  note(stamp);
  utimesSync(stamp, builtAt, new Date(builtAt.getTime() + 1));
  expect(isLoadedBuildReplaced(cli)).toBe(true);
});

it("reports a stamp that was absent at launch and is present now", () => {
  note(null);
  expect(isLoadedBuildReplaced(cli)).toBe(true);
});

it("reports a stamp that was present at launch and is gone now", () => {
  note(stamp);
  rmSync(stamp);
  expect(isLoadedBuildReplaced(cli)).toBe(true);
});

it("reports no replacement for a stamp absent both at launch and now", () => {
  rmSync(stamp);
  note(null);
  expect(isLoadedBuildReplaced(cli)).toBe(false);
});

it("reports no replacement when no launcher noted a stamp", () => {
  expect(isLoadedBuildReplaced(cli)).toBe(false);
});

it("publishes a build with no stamp in place from its first live change until its last", async () => {
  const fixture = makeStagedBuildFixture();
  const live = join(fixture.packageRoot, "dist"), liveStamp = join(live, DEV_BUILD_STAMP_NAME);
  const changes: string[] = [];
  const change = async (file: string, apply: () => Promise<void>) => {
    if (file !== liveStamp) await expect(access(liveStamp)).rejects.toMatchObject({ code: "ENOENT" });
    await apply();
    changes.push(file);
  };
  try {
    await writeFile(liveStamp, "previous stamp");
    await writeFile(join(live, "obsolete.js"), "old artifact");
    await publishStagedBuild(fixture.lease, fixture.staged, fixture.evidence, { checkCli: async () => {},
      rename: (source, destination) => change(destination, () => rename(source, destination)),
      remove: (file) => change(file, () => rm(file, { force: true })) });
    expect([changes[0], changes.at(-1)]).toEqual([liveStamp, liveStamp]);
    expect(changes).toContain(join(live, "cli.js"));
    expect(changes).toContain(join(live, "obsolete.js"));
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});
