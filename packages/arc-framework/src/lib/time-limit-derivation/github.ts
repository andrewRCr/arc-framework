/** access full-portability runs and report artifacts through GitHub CLI */

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { PORTABILITY_RECORD_FILE } from "../portability-record.js";
import type { DerivationArtifact } from "./artifacts.js";

const actions = "repos/{owner}/{repo}/actions";
const nightsEndpoint = "workflows/full-portability.yml/runs?branch=main&event=schedule&status=completed&per_page=100";
const runId = z.string().regex(/^[1-9]\d*$/u);
const apiRun = z.object({
  path: z.string(),
  head_branch: z.string().nullable(),
  // checked where the run is selected, so a refusal names the run
  head_sha: z.string().nullish(),
  event: z.string(),
  status: z.string(),
  run_attempt: z.number().int().positive(),
});
const apiNight = apiRun.extend({ id: z.number().int().positive() });
const apiArtifact = z.object({
  name: z.string(), expired: z.boolean(),
  // only a selected archive needs a valid digest, and its refusal names the run and archive
  digest: z.unknown().optional(),
});

type Run = z.infer<typeof apiRun>;
type ListedRun = Run & { readonly id: string };
type Artifact = z.infer<typeof apiArtifact>;

/** the report read from an archive and, when the archive holds one, its shard record */
export interface ArchiveFiles {
  readonly report: string;
  readonly record?: string;
}

/** read workflow runs and report artifacts from the checkout's repository */
export interface DerivationPort {
  run(id: string): Run;
  /** list scheduled runs on main in newest-first order */
  nightlies(): readonly ListedRun[];
  /** list a run's artifacts across all attempts */
  artifacts(id: string): readonly Artifact[];
  /** read the selected report file and any shard record in each archive, keyed by archive name */
  download(id: string, artifacts: readonly DerivationArtifact[]): ReadonlyMap<string, ArchiveFiles>;
}

function gh(args: readonly string[]): string {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

function ghApi(endpoint: string, flags: readonly string[] = []): unknown {
  return JSON.parse(gh(["api", `${actions}/${endpoint}`, ...flags])) as unknown;
}

function listPages<T>(endpoint: string, key: string, schema: z.ZodType<T>): T[] {
  const pages = z.array(z.object({ [key]: z.array(schema) })).parse(ghApi(endpoint, ["--paginate", "--slurp"]));
  return pages.flatMap(page => page[key] ?? []);
}

// the timing archives and runs before the record carry no record file
function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function downloadReports(id: string, artifacts: readonly DerivationArtifact[]): ReadonlyMap<string, ArchiveFiles> {
  if (artifacts.length === 0) return new Map();
  const directory = mkdtempSync(join(tmpdir(), "time-limit-derivation-"));
  try {
    const names = artifacts.flatMap(({ name }) => ["--name", name]);
    gh(["run", "download", runId.parse(id), "--dir", directory, ...names]);
    return new Map(artifacts.map(({ name, fileName }) => {
      // gh writes a single archive's files directly into the directory
      const archive = artifacts.length === 1 ? directory : join(directory, name);
      const report = readFileSync(join(archive, fileName), "utf8");
      const record = readIfPresent(join(archive, PORTABILITY_RECORD_FILE));
      return [name, record === undefined ? { report } : { report, record }];
    }));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** use GitHub CLI in the checkout to list runs and download their reports */
export const githubDerivationPort: DerivationPort = {
  run: id => apiRun.parse(ghApi(`runs/${runId.parse(id)}`)),
  nightlies: () => listPages(nightsEndpoint, "workflow_runs", apiNight).map(run => ({ ...run, id: String(run.id) })),
  artifacts: id => listPages(`runs/${runId.parse(id)}/artifacts?per_page=100`, "artifacts", apiArtifact),
  download: downloadReports,
};
