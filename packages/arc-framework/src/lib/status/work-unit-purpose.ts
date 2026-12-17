/** read a work unit's design thesis from the same source as its metadata */

import { readDesignPurpose, codeSpanEnds } from "../store/kinds/design/index.js";

import type { GitBlobEntry } from "../io-context.js";
import { dirname, join, posix, win32 } from "node:path";
import { parseMetaRecord } from "../active/meta-reader.js";
import type { ProjectReadinessRecord, ProjectReadinessRecordSource } from "./project-view.js";

/** caller-bound artifact I/O; ref reads never acquire missing objects */
export interface WorkUnitArtifactReaders {
  fs: { readFile(path: string): Promise<string> };
  readAtRef(ref: string, path: string): Promise<GitBlobEntry | null>;
}

/**
 * decode one regular artifact from a caller-bound local ref reader
 * @param ref - selected local ref
 * @param path - repository-relative artifact path
 * @param readAtRef - caller-bound tree-entry reader
 * @returns UTF-8 content, or null for unavailable, nonregular, or undecodable entries
 */
export async function readRegularWorkUnitArtifact(
  ref: string, path: string, readAtRef: WorkUnitArtifactReaders["readAtRef"],
): Promise<string | null> {
  try {
    const entry = await readAtRef(ref, path);
    if (entry === null || (entry.mode !== "100644" && entry.mode !== "100755")) return null;
    return new TextDecoder("utf-8", { fatal: true }).decode(entry.bytes);
  } catch {
    return null;
  }
}

/** one source-bound metadata reader and its sibling-artifact reader */
export interface WorkUnitArtifactReader {
  location: { kind: "checkout"; metaPath: string } | { kind: "ref"; ref: string; metaPath: string };
  readMeta(): Promise<string | null>;
  readArtifact(name: string): Promise<string | null>;
}

/** the selected Design entry, including its complete renderable content */
export interface WorkUnitDesignArtifact {
  name: string;
  content: string;
  purpose: string | null;
}

/**
 * bind metadata and sibling reads to one checkout or local ref
 * @param source - selected record provenance
 * @param readers - caller-bound I/O adapters
 * @returns source-bound readers, or null when the record has no metadata path
 */
export function createWorkUnitArtifactReader(
  source: ProjectReadinessRecordSource,
  readers: WorkUnitArtifactReaders,
): WorkUnitArtifactReader | null {
  if (source.path === undefined) return null;
  const separator = source.path.indexOf(":");
  const ref = source.kind === "in-flight-meta" ? source.path.slice(0, separator) : null;
  if (ref !== null && (separator < 1 || separator === source.path.length - 1)) return null;
  const metaPath = ref === null ? source.path : source.path.slice(separator + 1);
  const paths = ref === null ? { dirname, join } : posix;
  const read = async (path: string): Promise<string | null> => {
    try {
      if (ref === null) return await readers.fs.readFile(path);
      return await readRegularWorkUnitArtifact(ref, path, (selectedRef, artifactPath) => readers.readAtRef(selectedRef, artifactPath));
    } catch {
      return null;
    }
  };
  return {
    location: ref === null ? { kind: "checkout", metaPath } : { kind: "ref", ref, metaPath },
    readMeta: () => read(metaPath),
    readArtifact: (name) => read(paths.join(paths.dirname(metaPath), name)),
  };
}

/**
 * select the first Design entry with a Purpose field, falling back to the first readable entry
 * @param metaContent - work-unit metadata Markdown
 * @param readArtifact - reader for artifacts beside this metadata
 * @returns the selected artifact, or null when none is readable
 */
export async function selectWorkUnitDesign(
  metaContent: string,
  readArtifact: (name: string) => Promise<string | null>,
): Promise<WorkUnitDesignArtifact | null> {
  let design: string[];
  try {
    design = parseMetaRecord(metaContent).design;
  } catch {
    return null;
  }
  let fallback: WorkUnitDesignArtifact | null = null;
  for (const name of design) {
    if (!isSiblingArtifactName(name)) continue;
    const content = await readArtifact(name);
    if (content === null) continue;
    const artifact = { name, content, purpose: extractWorkUnitPurpose(content) };
    fallback ??= artifact;
    if (readDesignPurpose(content) !== null) return artifact;
  }
  return fallback;
}

/** design references name movable sibling artifacts on every supported platform */
function isSiblingArtifactName(name: string): boolean {
  return name !== "." && name !== ".."
    && posix.basename(name) === name && win32.basename(name) === name;
}

/**
 * read a record's thesis through its own metadata and Design list
 * @param source - selected metadata provenance
 * @param readers - checkout and local-only ref readers bound by the caller
 * @returns the selected design's thesis, or null when unavailable
 */
export async function readWorkUnitPurpose(
  source: ProjectReadinessRecordSource,
  readers: WorkUnitArtifactReaders,
): Promise<string | null> {
  const reader = createWorkUnitArtifactReader(source, readers);
  if (reader === null) return null;
  const meta = await reader.readMeta();
  if (meta === null) return null;
  return (await selectWorkUnitDesign(meta, (name) => reader.readArtifact(name)))?.purpose ?? null;
}

/**
 * enrich selected listing records without mutating the composer's source inputs
 * @param records - already-selected project records
 * @param readers - readers bound to the listing's checkout/index and local refs
 * @returns records carrying their nullable design theses
 */
export async function resolveWorkUnitPurposes(
  records: readonly ProjectReadinessRecord[],
  readers: WorkUnitArtifactReaders,
): Promise<ProjectReadinessRecord[]> {
  return await Promise.all(records.map(async (record) => ({
    ...record,
    purpose: await readWorkUnitPurpose(record.source, readers),
  })));
}

/**
 * extract the opening sentence of a Purpose field
 * @param content - design artifact Markdown
 * @returns the thesis, or null when the field has no readable value
 */
export function extractWorkUnitPurpose(content: string): string | null {
  return extractPurposeSentence(readDesignPurpose(content));
}

/** extract the opening sentence of a decoded Purpose field, preserving code spans
 * @param field - nullable raw Purpose from a design record
 * @returns the thesis, or null for an absent, empty, or placeholder value
 */
export function extractPurposeSentence(field: string | null): string | null {
  if (field === null || field === "" || field === "—") return null;
  const codeEnds = codeSpanEnds(field);
  for (let index = 0; index < field.length; index += 1) {
    const codeEnd = codeEnds.get(index);
    if (codeEnd !== undefined) {
      index = codeEnd - 1;
      continue;
    }
    if (/[.?!]/u.test(field[index] ?? "")
      && (index + 1 === field.length || /\s/u.test(field[index + 1] ?? ""))) {
      return field.slice(0, index + 1);
    }
  }
  return field;
}
