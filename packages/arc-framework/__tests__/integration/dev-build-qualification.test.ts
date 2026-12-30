/** Self-hosting freshness requires current evidence independently of output timestamps. */
import { readFile, rm, writeFile, utimes } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { buildOwnedArtifacts } from "../../src/lib/build-entry.js";
import { withBuildArtifactOwnership } from "../../src/lib/build-ownership.js";
import { DEV_BUILD_STAMP_NAME } from "../../src/lib/build-evidence.js";
import { checkDevBuildStaleness, createDevCheckDeps, hashSourceInputs } from "../../src/lib/dev-check.js";
import { makeNativeBuildFixture } from "../helpers/native-build-fixture.js";
import { timeLimit } from "../helpers/time-limit.js";

it.each(["absent"])("refuses %s qualification despite newer output and permits repaired freshness", async (fault) => {
  const { root, packageRoot } = await makeNativeBuildFixture();
  const cli = join(packageRoot, "dist/cli.js");
  const stamp = join(packageRoot, "dist", DEV_BUILD_STAMP_NAME);
  try {
    await withBuildArtifactOwnership({ packageRoot, operation: "freshness repair" }, async (lease) => {
      await buildOwnedArtifacts(lease, "fast");
      if (fault === "absent") await rm(stamp);
      if (fault === "malformed") await writeFile(stamp, "{broken");
      if (fault === "old") await writeFile(stamp, JSON.stringify({ schemaVersion: 1,
        inputsHash: hashSourceInputs([join(packageRoot, "src/cli.ts")], packageRoot) }));
      const newer = new Date(Date.now() + 60_000);
      await utimes(cli, newer, newer);
      expect(checkDevBuildStaleness(createDevCheckDeps(cli)).kind).toBe("stale");
      await buildOwnedArtifacts(lease, "fast");
      expect(checkDevBuildStaleness(createDevCheckDeps(cli))).toEqual({ kind: "fresh" });
      expect(await readFile(cli, "utf8")).toContain("new-native-runtime");
    });
  } finally { await rm(root, { recursive: true, force: true }); }
}, timeLimit("derived43790ms"));
