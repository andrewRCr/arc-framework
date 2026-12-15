/**
 * canonical path, serialization, and digest helpers for coupling-audit artifacts
 *
 * @module
 */

import { canonicalize, digestBytes } from "../kernel/canonical/canonical-json.js";
import { toForwardSlash } from "../fs.js";
import { CouplingAuditValidationError } from "./contracts.js";
import type {
  CandidateEvidence,
  CouplingClassInventory,
  CouplingManifest,
  CouplingScanResult,
  RoutingLedger,
} from "./types.js";

type CandidateDigestInput = Omit<CandidateEvidence, "id" | "evidenceDigest">;

/** output seams for deterministic JSON emission */
export interface CanonicalJsonOutput {
  /** write a complete UTF-8 payload to a requested repository path */
  writeFile(path: string, content: string): Promise<void>;
  /** write a complete payload to stdout when the destination is `-` */
  writeStdout(content: string): void;
}

/**
 * normalize a repository-relative path without resolving it against the host
 *
 * @param inputPath - repository path using either platform separator
 * @returns POSIX-form relative path without a leading `./`
 */
export function normalizeRepositoryPath(inputPath: string): string {
  return toForwardSlash(inputPath).replace(/^\.\//, "");
}

/**
 * serialize JSON-compatible input with recursively sorted object keys and one
 * trailing newline. array ordering remains an artifact-level contract.
 *
 * @param value - JSON-compatible artifact value
 * @returns stable pretty-printed UTF-8 text
 */
export function canonicalJson(value: unknown): string {
  return `${canonicalize(value)}\n`;
}

/**
 * hash a canonical JSON value with SHA-256
 *
 * @param value - JSON-compatible artifact value
 * @returns lowercase hexadecimal digest
 */
export function digestCanonicalJson(value: unknown): string {
  return digestBytes(Buffer.from(canonicalize(value), "utf8")).slice("sha256:".length);
}

/**
 * derive the canonical evidence digest for one catch-all candidate span.
 * candidate IDs and stored digests are excluded to avoid a recursive identity.
 *
 * @param evidence - candidate evidence fields
 * @returns lowercase SHA-256 digest
 */
export function digestCandidateEvidence(evidence: CandidateDigestInput): string {
  return digestCanonicalJson({ ...evidence, path: normalizeRepositoryPath(evidence.path) });
}

/**
 * bind a bulk disposition to the exact sorted set of candidate digests
 *
 * @param candidateDigests - candidate evidence digests, in any order
 * @returns lowercase SHA-256 digest for the unique member set
 */
export function digestMemberSet(candidateDigests: readonly string[]): string {
  const unique = [...new Set(candidateDigests)];
  for (const digest of unique) {
    if (!/^[a-f0-9]{64}$/.test(digest)) {
      throw new CouplingAuditValidationError("memberSet", `invalid candidate digest: ${digest}`);
    }
  }
  unique.sort(compareCanonicalBytes);
  return digestCanonicalJson(unique);
}

function lexical(left: string, right: string): number {
  return compareCanonicalBytes(left, right);
}

function compareCanonicalBytes(left: string, right: string): number {
  return Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function canonicalCandidate<T extends CandidateEvidence>(candidate: T): T {
  return { ...candidate, path: normalizeRepositoryPath(candidate.path) };
}

function compareCandidate(left: CandidateEvidence, right: CandidateEvidence): number {
  return (
    lexical(left.path, right.path) ||
    left.line - right.line ||
    left.column - right.column ||
    left.endLine - right.endLine ||
    left.endColumn - right.endColumn ||
    lexical(left.token, right.token) ||
    lexical(left.id, right.id)
  );
}

function canonicalizeClasses(classes: CouplingScanResult["classes"]): void {
  classes.sort((left, right) => lexical(left.classId, right.classId));
  classes.forEach((entry) => {
    entry.files = entry.files.map(normalizeRepositoryPath).sort(lexical);
    entry.hits = entry.hits.map(canonicalCandidate).sort(compareCandidate);
  });
}

/**
 * normalize the disposition-independent class inventory for hashing and comparison
 *
 * @param inventory - raw class inventory from the deterministic scan
 * @returns detached canonical representation
 */
export function canonicalizeClassInventory(inventory: CouplingClassInventory): CouplingClassInventory {
  const output = structuredClone(inventory);
  canonicalizeClasses(output.classes);
  return output;
}

/**
 * normalize all path-bearing fields and ordered collections in a manifest
 *
 * @param manifest - validated coupling manifest
 * @returns detached canonical representation
 */
export function canonicalizeManifest(manifest: CouplingManifest): CouplingManifest {
  const output = structuredClone(manifest);
  output.corpus.packageRoot = normalizeRepositoryPath(output.corpus.packageRoot);
  output.corpus.installedDelta = output.corpus.installedDelta.map(normalizeRepositoryPath).sort(lexical);
  output.corpus.repoRootDelta = output.corpus.repoRootDelta.map(normalizeRepositoryPath).sort(lexical);
  output.corpus.excluded = output.corpus.excluded
    .map((entry) => ({ ...entry, path: normalizeRepositoryPath(entry.path) }))
    .sort((left, right) => lexical(left.path, right.path));
  output.classes.sort((left, right) => lexical(left.id, right.id));
  output.classes.forEach((entry) => {
    entry.patterns.sort((left, right) => lexical(left.id, right.id));
    entry.citations = entry.citations
      .map((citation) => ({ ...citation, path: normalizeRepositoryPath(citation.path) }))
      .sort((left, right) => lexical(`${left.path}#${left.anchor}`, `${right.path}#${right.anchor}`));
    entry.idioms.sort(lexical);
  });
  output.catchAllVectors.sort((left, right) => lexical(left.id, right.id));
  output.catchAllVectors.forEach((entry) => {
    entry.patterns.sort((left, right) => lexical(left.id, right.id));
    entry.surfaceKinds.sort(lexical);
  });
  output.dispositions.exact.sort((left, right) => lexical(left.id, right.id));
  output.dispositions.bulk.sort((left, right) => lexical(left.id, right.id));
  output.dispositions.bulk.forEach((entry) => entry.predicate.values.sort(lexical));
  return output;
}

/**
 * normalize all path-bearing fields and ordered evidence collections in a scan result
 *
 * @param result - validated scan result
 * @returns detached canonical representation
 */
export function canonicalizeScanResult(result: CouplingScanResult): CouplingScanResult {
  const output = structuredClone(result);
  canonicalizeClasses(output.classes);
  output.candidates.classified = output.candidates.classified.map(canonicalCandidate).sort(compareCandidate);
  output.candidates.classified.forEach((entry) => entry.classIds.sort(lexical));
  output.candidates.dismissed = output.candidates.dismissed.map(canonicalCandidate).sort(compareCandidate);
  output.candidates.unresolved = output.candidates.unresolved.map(canonicalCandidate).sort(compareCandidate);
  output.reportInputs.rankedInventory.sort((left, right) => left.rank - right.rank);
  output.reportInputs.substrateAbstractions.forEach((entry) => {
    entry.idioms.sort(lexical);
    entry.evidenceDigests.sort(lexical);
  });
  const inventoryRank = new Map(output.reportInputs.rankedInventory.map((entry) => [entry.classId, entry.rank]));
  output.reportInputs.substrateAbstractions.sort(
    (left, right) => (inventoryRank.get(left.classId) ?? 0) - (inventoryRank.get(right.classId) ?? 0),
  );
  output.reportInputs.placementReaders.classIds.sort(lexical);
  output.reportInputs.placementReaders.idioms.sort(lexical);
  output.reportInputs.placementReaders.readers = output.reportInputs.placementReaders.readers
    .map((entry) => ({
      ...entry,
      path: normalizeRepositoryPath(entry.path),
      classIds: entry.classIds.sort(lexical),
      evidenceDigests: entry.evidenceDigests.sort(lexical),
    }))
    .sort((left, right) => lexical(left.path, right.path));
  output.diagnostics.sort((left, right) =>
    lexical(`${left.code}:${left.path}:${left.message}`, `${right.code}:${right.path}:${right.message}`),
  );
  return output;
}

/**
 * normalize packet and anchor order before ledger validation and persistence
 *
 * @param ledger - routing ledger to canonicalize
 * @returns detached canonical representation
 */
export function canonicalizeRoutingLedger(ledger: RoutingLedger): RoutingLedger {
  const output = structuredClone(ledger);
  output.packets.sort((left, right) => lexical(left.id, right.id));
  output.packets.forEach((packet) => {
    packet.classIds.sort(lexical);
    packet.extractRefs.sort(lexical);
    packet.evidenceAnchors.sort(lexical);
    packet.reportAnchors.sort(lexical);
    packet.classEvidence.sort((left, right) => lexical(left.classId, right.classId));
  });
  return output;
}

/**
 * emit one canonical JSON payload to an explicit file or stdout destination
 *
 * @param value - JSON-compatible artifact value
 * @param destination - requested path, or `-` for stdout
 * @param output - injected file/stdout seams
 */
export async function emitCanonicalJson(
  value: unknown,
  destination: string,
  output: CanonicalJsonOutput,
): Promise<void> {
  const content = canonicalJson(value);
  if (destination === "-") {
    output.writeStdout(content);
    return;
  }
  if (destination.trim() === "") throw new CouplingAuditValidationError("destination", "expected a path or '-'");
  await output.writeFile(normalizeRepositoryPath(destination), content);
}
