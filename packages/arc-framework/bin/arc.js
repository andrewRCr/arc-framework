#!/usr/bin/env node
/**
 * ARC CLI launcher.
 *
 * turns on Node's on-disk compile cache before the CLI bundle loads, so later starts reuse the bundle's
 * compiled code instead of compiling it again. the bundle cannot do this for itself, because Node compiles
 * it before its first statement runs. `NODE_DISABLE_COMPILE_CACHE=1` turns the cache off, and
 * `NODE_COMPILE_CACHE` chooses its directory.
 *
 * it also notes which development build is published before the bundle loads, so the bundle can tell whether another
 * build has replaced the one it came from. the bundle cannot note that for itself either, for the same reason.
 */
import { statSync } from "node:fs";
import { enableCompileCache } from "node:module";

enableCompileCache();
globalThis[Symbol.for("arc.build-stamp-at-launch")] = readBuildStampFile();
await import("../dist/cli.js");

/** the build stamp's file identity, or null when there is none to read */
function readBuildStampFile() {
  try {
    return statSync(new URL("../dist/dev-build-stamp.json", import.meta.url), { bigint: true });
  } catch {
    return null;
  }
}
