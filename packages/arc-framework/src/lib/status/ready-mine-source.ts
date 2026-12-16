/**
 * filesystem source for the ready-mine slice — scans local planned metas and
 * resolves dependency satisfaction through the lifecycle index, producing the
 * render rows the user view's ready section consumes.
 *
 * two reads, both local:
 *
 * - **Planned set** — every `meta-*.md` under `backlog/planned/**` (recursive, so
 *   both standalone and cohort-wrapped subdirs are covered), parsed into the
 *   render-relevant fields.
 * - **Lifecycle index** — the local lifecycle-complete index, including
 *   `completed/`, so dependency satisfaction can distinguish shipped targets
 *   from dangling edges.
 *
 * the pure {@link buildReadyMineSlice} applies the identity and unblocked filters.
 * because every read is local, this source is always available — it never depends
 * on remote reachability, unlike the Git-derived in-flight slice.
 *
 * @module
 */

import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";

import { emptyParsedMetaRecord, parseMetaRecord } from "../active/meta-reader.js";
import {
  buildLifecycleIndex,
  collectLifecycleMetaFiles,
  type LifecycleIndexFs,
} from "../work-unit/lifecycle-index.js";

import { buildReadyMineSlice, type PlannedWorkUnit } from "./ready-mine.js";
import type { StatusViewRow } from "./render.js";

/** `meta-<name>.md` filename shape; capture group 1 is the canonical WU-name */
const META_FILE_RE = /^meta-(.+)\.md$/;

const NODE_FS: LifecycleIndexFs = {
  readdir: (p) => readdir(p, { withFileTypes: true }),
  readFile: (p) => readFile(p, "utf8"),
};

/** options for {@link loadReadyMineSlice} */
export interface LoadReadyMineSliceOptions {
  /** repository root (the directory containing `.arc/`) */
  cwd: string;
  /** owner to filter to; `null` keeps every planned WU */
  identity: string | null;
}

/** the canonical WU-name from a `meta-<name>.md` path */
function wuNameOf(metaPath: string): string {
  const match = META_FILE_RE.exec(basename(metaPath));
  return match?.[1] ?? basename(metaPath);
}

/** parse one planned meta into its render-relevant fields */
async function parsePlanned(metaPath: string): Promise<PlannedWorkUnit | null> {
  let content: string;
  try {
    content = await readFile(metaPath, "utf8");
  } catch {
    return null;
  }
  // the view is advisory — one malformed meta must not crash the scan
  let record;
  try {
    record = parseMetaRecord(content);
  } catch {
    record = emptyParsedMetaRecord();
  }
  const { owner, cohort, workClass, priority } = record;
  return {
    name: wuNameOf(metaPath),
    ...(owner !== null ? { owner } : {}),
    dependsOn: record.dependsOn,
    ...(cohort !== null ? { cohort } : {}),
    ...(workClass !== null ? { class: workClass } : {}),
    ...(priority !== null ? { priority } : {}),
  };
}

/**
 * load the identity's ready-mine slice from local planned metas
 *
 * @param options - repository root and the identity filter
 * @returns the ready render rows (owned, unblocked planned work)
 */
export async function loadReadyMineSlice(
  options: LoadReadyMineSliceOptions,
): Promise<StatusViewRow[]> {
  const { cwd, identity } = options;

  const plannedFiles = (await collectLifecycleMetaFiles(cwd, NODE_FS))
    .filter(({ location }) => location === "planned")
    .map(({ path }) => path);
  const planned = (await Promise.all(plannedFiles.map(parsePlanned))).filter(
    (workUnit): workUnit is PlannedWorkUnit => workUnit !== null,
  );
  const lifecycleIndex = await buildLifecycleIndex({ cwd, fs: NODE_FS });

  return buildReadyMineSlice(planned, lifecycleIndex, identity);
}
