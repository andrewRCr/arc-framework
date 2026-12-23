/** Validate historical planning relocations for retirement authorization. */

import { posix } from "node:path";

import { isSafeCohortPath, validateCohortPath } from "../active/cohort-path.js";
import { parseMetaRecord } from "../active/meta-reader.js";
import {
  deleteOperation,
  writeOperation,
  type PatchOperation,
} from "../canonical/content-digest.js";
import { validateManagedPath, type ManagedPath } from "../kernel/canonical/managed-path.js";
import type { GitExec } from "../git/exec.js";
import { SlugSchema } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";
import { artifactMatcher } from "./mutators/relocate-artifacts.js";

const ROADMAP_PATH = resolveArcPath({ kind: "project-document", document: "roadmap" });
/**
 * Committed park validation outcome. A rejection carrying `evidence: "absent"` established that the
 * commit is structurally not a park transition at all — a merge or root commit, or a tree holding
 * nothing of the subject's artifact group under the planned root (the shape of any ordinary in-flight
 * head). A rejection without it is park-shaped but invalid, so the mismatch is worth surfacing.
 */
export type CommittedParkTransitionValidation =
  | { status: "resolved"; transition: { commit: string } }
  | { status: "rejected"; reason: string; evidence?: "absent" };

/** Git and blob boundaries for validating a committed relocation. */
export interface ParkPlanningTransitionValidationDeps {
  cwd?: string;
  exec: GitExec;
  readBlob(ref: string | null, path: ManagedPath): Promise<Uint8Array | null>;
}

/** Validate committed park structure while preserving unexpected Git/blob failures. */
export async function validateCommittedParkPlanningTransitionStrict(
  deps: ParkPlanningTransitionValidationDeps,
  params: { name: string; branch: string; commit: string },
): Promise<CommittedParkTransitionValidation> {
  const commit = await resolveCommit(deps, params.commit);
  const parents = await readCommitParents(deps, commit);
  const [parent] = parents;
  if (parents.length !== 1 || parent === undefined) {
    return {
      status: "rejected",
      reason: "The park transition must be a direct single-parent commit.",
      evidence: "absent",
    };
  }
  const plannedRoot = resolveArcPath({ kind: "placement-root", tier: "planned" });
  const sourceDir = resolveArcPath({ kind: "placement-root", tier: "active" });
  const matcher = artifactMatcher(params.name);
  const metaName = `meta-${params.name}.md`;
  const [plannedRootTree, sourceTree, patch] = await Promise.all([
    readTreeEntries(deps, commit, plannedRoot),
    readTreeEntries(deps, parent, sourceDir),
    readDiffOperations(deps, parent, commit, metaName),
  ]);
  const plannedCandidates = plannedRootTree.filter((entry) => matcher.test(posix.basename(entry.path)));
  if (plannedCandidates.length === 0) {
    return {
      status: "rejected",
      reason: "The transition does not contain a complete planning artifact group.",
      evidence: "absent",
    };
  }
  const plannedMetas = plannedCandidates.filter((entry) => posix.basename(entry.path) === metaName);
  const plannedMeta = plannedMetas[0];
  if (plannedMetas.length !== 1 || plannedMeta === undefined) {
    return { status: "rejected", reason: "The transition does not contain a complete planning artifact group." };
  }
  const plannedDir = posix.dirname(plannedMeta.path);
  const plannedMetaBytes = patch.writtenMetaBlobs.get(plannedMeta.path)
    ?? await requireBlob(deps, commit, plannedMeta.path);
  const plannedRecord = parseMetaRecord(decodeUtf8(plannedMetaBytes));
  if (plannedRecord.state !== "Planning" || plannedRecord.branch !== params.branch) {
    return { status: "rejected", reason: "The planned result does not match its planning branch." };
  }
  const cohort = plannedRecord.cohort?.trim() ?? "";
  if (!isSafeCohortPath(cohort) || validateCohortPath(cohort) !== null) {
    return { status: "rejected", reason: "The planned result carries an invalid Cohort path." };
  }
  const cohortSegments = cohort === "" || cohort === "[none]" ? [] : cohort.split("/");
  if (cohortSegments.some((segment) => !SlugSchema.safeParse(segment).success)) {
    return { status: "rejected", reason: "The planned result carries an invalid Cohort path." };
  }
  const expectedPlannedDir = resolveArcPath({
    kind: "work-unit-container",
    placement: {
      kind: "backlog",
      commitment: "planned",
      cohort: cohortSegments.map((segment) => SlugSchema.parse(segment)),
    },
    slug: SlugSchema.parse(params.name),
  });
  if (plannedDir !== expectedPlannedDir) {
    return { status: "rejected", reason: "The planned result does not match its Cohort placement." };
  }
  const plannedTree = plannedRootTree.filter(
    (entry) => entry.path === plannedDir || entry.path.startsWith(`${plannedDir}/`),
  );
  const plannedEntries = selectExactArtifactGroup(plannedTree, plannedDir, matcher);
  const sourceEntries = selectExactArtifactGroup(sourceTree, sourceDir, matcher);
  if (
    !plannedEntries.some((entry) => posix.basename(entry.path) === metaName)
    || !sourceEntries.some((entry) => posix.basename(entry.path) === metaName)
  ) {
    return { status: "rejected", reason: "The transition does not contain a complete planning artifact group." };
  }
  if (plannedTree.length !== plannedEntries.length) {
    return { status: "rejected", reason: "The planned result contains a path outside the design-unit artifact group." };
  }
  assertMatchingRelocation(sourceEntries, plannedEntries);
  await assertAllowedTransitionPatch(
    deps,
    parent,
    commit,
    params.name,
    patch.operations,
    sourceEntries,
    plannedEntries,
  );

  // patch coverage already established a readable write for every planned artifact
  for (const entry of plannedEntries) {
    if (entry.mode !== "100644" || entry.type !== "blob") {
      throw new Error(`The park transition requires regular non-executable files: ${entry.path}`);
    }
  }
  return {
    status: "resolved",
    transition: { commit },
  };
}

async function resolveCommit(deps: ParkPlanningTransitionValidationDeps, ref: string): Promise<string> {
  const { stdout } = await deps.exec("git", ["rev-parse", "--verify", `${ref}^{commit}`], gitCwd(deps));
  const oid = stdout.trim();
  if (oid === "") throw new Error(`Cannot resolve commit: ${ref}`);
  return oid;
}

async function readCommitParents(deps: ParkPlanningTransitionValidationDeps, commit: string): Promise<string[]> {
  const { stdout } = await deps.exec("git", ["rev-list", "--parents", "-n", "1", commit], gitCwd(deps));
  const fields = stdout.trim().split(/\s+/u);
  if (fields.shift() !== commit) throw new Error(`Cannot read commit relation: ${commit}`);
  return fields;
}

interface TreeEntry {
  mode: string;
  type: string;
  oid: string;
  path: ManagedPath;
}

async function readTreeEntries(
  deps: ParkPlanningTransitionValidationDeps,
  ref: string,
  path: string,
): Promise<TreeEntry[]> {
  const { stdout } = await deps.exec(
    "git",
    ["ls-tree", "--full-tree", "-r", "-z", ref, "--", path],
    gitCwd(deps),
  );
  return splitNull(stdout).map((record) => {
    const match = /^(\d+) ([^ ]+) ([0-9a-f]+)\t(.+)$/u.exec(record);
    if (match === null) throw new Error(`Malformed Git tree entry: ${JSON.stringify(record)}`);
    return {
      mode: match[1] ?? "",
      type: match[2] ?? "",
      oid: match[3] ?? "",
      path: validateManagedPath(match[4] ?? ""),
    };
  });
}

function selectExactArtifactGroup(entries: readonly TreeEntry[], dir: string, matcher: RegExp): TreeEntry[] {
  return entries.filter((entry) => posix.dirname(entry.path) === dir && matcher.test(posix.basename(entry.path)));
}

function assertMatchingRelocation(source: readonly TreeEntry[], planned: readonly TreeEntry[]): void {
  const sourceByName = new Map(source.map((entry) => [posix.basename(entry.path), entry]));
  const plannedByName = new Map(planned.map((entry) => [posix.basename(entry.path), entry]));
  if (sourceByName.size !== plannedByName.size) {
    throw new Error("The park transition does not relocate the complete source artifact group.");
  }
  for (const [name, sourceEntry] of sourceByName) {
    const plannedEntry = plannedByName.get(name);
    if (
      plannedEntry === undefined
      || sourceEntry.mode !== plannedEntry.mode
      || sourceEntry.type !== plannedEntry.type
      || sourceEntry.oid !== plannedEntry.oid
    ) throw new Error("The park transition does not relocate the complete source artifact group.");
  }
}

async function assertAllowedTransitionPatch(
  deps: ParkPlanningTransitionValidationDeps,
  parent: string,
  commit: string,
  name: string,
  operations: readonly PatchOperation[],
  source: readonly TreeEntry[],
  planned: readonly TreeEntry[],
): Promise<void> {
  const expectedDeletes = new Set(source.map((entry) => entry.path));
  const expectedWrites = new Set(planned.map((entry) => entry.path));
  for (const operation of operations) {
    if (operation.path === ROADMAP_PATH) {
      const [before, after] = await Promise.all([
        requireBlob(deps, parent, ROADMAP_PATH),
        requireBlob(deps, commit, ROADMAP_PATH),
      ]);
      const beforeText = decodeUtf8(before);
      const afterText = decodeUtf8(after);
      const beforeState = roadmapState(beforeText, name);
      const afterState = roadmapState(afterText, name);
      const rowTransitionValid = beforeState === "Active" && afterState === "Planning";
      const absentProjectionValid = beforeState === null && afterState === null
        && isRoadmapDocument(afterText);
      if (!rowTransitionValid && !absentProjectionValid) {
        throw new Error(
          `The park transition carries an invalid ROADMAP lifecycle change: ${beforeState ?? "absent"}`
          + ` -> ${afterState ?? "absent"}.`,
        );
      }
      continue;
    }
    if (operation.operation === "delete" && expectedDeletes.delete(operation.path)) continue;
    if (operation.operation === "write" && expectedWrites.delete(operation.path)) continue;
    throw new Error(`The park transition touches a path outside its result: ${operation.path}`);
  }
  if (expectedDeletes.size > 0 || expectedWrites.size > 0) {
    throw new Error("The park transition patch does not cover the complete relocation.");
  }
}

function isRoadmapDocument(content: string): boolean {
  return content.startsWith("# Roadmap: Project Status\n")
    && !content.includes("<<<<<<<")
    && !content.includes("=======")
    && !content.includes(">>>>>>>");
}

function roadmapState(content: string, name: string): string | null {
  for (const line of content.split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim().replaceAll("`", ""));
    if (cells[1] === name) return cells[0] ?? null;
  }
  return null;
}

async function requireBlob(
  deps: ParkPlanningTransitionValidationDeps,
  ref: string,
  path: ManagedPath,
): Promise<Uint8Array> {
  const bytes = await deps.readBlob(ref, path);
  if (bytes === null) throw new Error(`Git tree blob disappeared: ${ref}:${path}`);
  return bytes;
}

async function readDiffOperations(
  deps: ParkPlanningTransitionValidationDeps,
  parent: string,
  commit: string,
  metaName: string,
): Promise<{ operations: PatchOperation[]; writtenMetaBlobs: ReadonlyMap<ManagedPath, Uint8Array> }> {
  const { stdout } = await deps.exec(
    "git",
    ["diff-tree", "--no-commit-id", "--name-status", "--no-renames", "-r", "-z", parent, commit],
    gitCwd(deps),
  );
  const fields = splitNull(stdout);
  if (fields.length % 2 !== 0) throw new Error("Malformed Git name-status output.");
  const operations: PatchOperation[] = [];
  const writtenMetaBlobs = new Map<ManagedPath, Uint8Array>();
  for (let index = 0; index < fields.length; index += 2) {
    const status = fields[index];
    const pathText = fields[index + 1];
    if (status === undefined || pathText === undefined) throw new Error("Malformed Git name-status output.");
    const path = validateManagedPath(pathText);
    if (status === "D") {
      operations.push(deleteOperation(path));
      continue;
    }
    if (status === "A" || status === "M") {
      const bytes = await requireBlob(deps, commit, path);
      operations.push(writeOperation(path, bytes));
      if (posix.basename(path) === metaName) writtenMetaBlobs.set(path, bytes);
      continue;
    }
    throw new Error(`Unsupported park transition operation ${status}: ${path}`);
  }
  return { operations, writtenMetaBlobs };
}

function gitCwd(deps: ParkPlanningTransitionValidationDeps): { cwd: string } | undefined {
  return deps.cwd === undefined ? undefined : { cwd: deps.cwd };
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function splitNull(value: string): string[] {
  return value.split("\0").filter((field) => field !== "");
}
