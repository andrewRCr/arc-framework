/** Read the installed copies needed to assess claims that raise ARC's ownership. */

import { stat } from "node:fs/promises";
import { join } from "node:path";

import { UserFacingError } from "../errors.js";
import type { InstallResolution } from "../template/claims-resolution.js";
import type { ReadFileFn } from "../template/files.js";
import type { Manifest } from "../types.js";
import { raisesOwnership } from "./plan.js";

/** Report whether a path names a directory, following links. */
export type StatPathFn = (path: string) => Promise<{ isDirectory(): boolean }>;

/**
 * Read each kept file whose claim raises ownership, leaving absent copies out of the map.
 *
 * @param statPath - Examines the folders above a copy reported absent, which some platforms report for a copy below a
 *   file standing where a folder belongs.
 * @throws UserFacingError when a copy cannot be read for a reason other than absence.
 */
export async function readRaisedCopies(
  arcDir: string,
  manifest: Manifest,
  installed: readonly InstallResolution["installed"][number][],
  readFile: ReadFileFn,
  statPath: StatPathFn = stat,
): Promise<ReadonlyMap<string, string>> {
  const copies = new Map<string, string>();
  for (const { outputPath, classification } of installed) {
    const entry = manifest.files[outputPath];
    if (!entry || !raisesOwnership(entry.classification, classification)) continue;
    const copy = await readRaisedCopy(arcDir, outputPath, readFile, statPath);
    if (copy !== undefined) copies.set(outputPath, copy);
  }
  return copies;
}

async function readRaisedCopy(
  arcDir: string, outputPath: string, readFile: ReadFileFn, statPath: StatPathFn,
): Promise<string | undefined> {
  try {
    return await readFile(join(arcDir, outputPath));
  } catch (error) {
    if (errorCode(error) !== "ENOENT") throw unreadableCopyError(outputPath, describeError(error));
    await refuseFileAboveCopy(arcDir, outputPath, statPath);
    return undefined;
  }
}

/** Windows reports a path below a file as absent, so absence only counts once every existing folder above is one. */
async function refuseFileAboveCopy(arcDir: string, outputPath: string, statPath: StatPathFn): Promise<void> {
  const folders = outputPath.split("/").slice(0, -1);
  for (let depth = 1; depth <= folders.length; depth++) {
    const relative = folders.slice(0, depth).join("/");
    let isDirectory: boolean;
    try {
      isDirectory = (await statPath(join(arcDir, relative))).isDirectory();
    } catch (error) {
      if (errorCode(error) === "ENOENT") return;
      throw unreadableCopyError(outputPath, describeError(error));
    }
    if (!isDirectory) throw unreadableCopyError(outputPath, `ENOTDIR: .arc/${relative} is a file where a folder belongs`);
  }
}

function errorCode(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}

function describeError(error: unknown): string {
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : String(error);
  return typeof code === "string" ? `${code}: ${message}` : message;
}

function unreadableCopyError(outputPath: string, why: string): UserFacingError {
  return new UserFacingError({
    code: "manifest.raised-copy-unreadable",
    whatHappened: `Could not read .arc/${outputPath}, which the package now claims with more ownership`,
    why,
    whatToDo: "Resolve the reported error at that path, for example by restoring read access or moving aside what stands at or above the path, then retry.",
  });
}
