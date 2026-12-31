/** the documents no state token covers, in the checkout whose own command brings it up to date */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { atomicWriteFile } from "../../fs.js";
import type { Slug } from "../../kernel/index.js";
import { KIND_SHAPES, familyOf, type FamilyId, type KindId } from "../catalog.js";
import { DOCUMENT_KINDS, type DocumentTips } from "../documents.js";
import { RecordReferenceSchema, type RecordReference } from "../identity.js";
import { personalDocumentPath, projectDocumentPath } from "../target-classification.js";
import type { ProjectionIndex, RecordEntry } from "./index-schema.js";
import type { ProjectionLocation } from "./location.js";
import type { ProjectionSource } from "./record-source.js";
import { holdsCurrentRecord } from "./refresh-rebuild.js";

/** the file beside the index that says what the checkout's documents reflect. an older build never reads it, and its
 * cleanup of the folder leaves it. */
export const LAID_DOCUMENTS_FILE = "direction";
/** the tip that each document's file reflects. a kind this build does not know is one a newer build laid, and is kept. */
const LaidDocumentsSchema = z.strictObject({ format: z.literal(1), tips: z.record(z.string(), z.string().min(1)) });
type LaidTips = Readonly<z.infer<typeof LaidDocumentsSchema>["tips"]>;

/** whether a record belongs to a document that only its checkout's own command lays */
export function isStandingDocument(reference: RecordReference): boolean {
  return DOCUMENT_KINDS.includes(reference.kind);
}

/** whether a path is where such a document's file stands in a checkout of the person's */
export function isStandingDocumentPath(path: string, identity: Slug): boolean {
  return DOCUMENT_KINDS.some(kind => standingDocumentPath(kind, identity) === path);
}

function standingDocumentPath(kind: KindId, identity: Slug): string | null {
  return projectDocumentPath(kind) ?? personalDocumentPath(kind, identity);
}

/**
 * where each document stands in the store, beside what this checkout's files reflect. only a command in its own checkout
 * holds one. a refresh by any other has none, and so leaves these files, their index entries and this record alone.
 */
export class StandingDocuments {
  private laid: LaidTips;

  private constructor(private readonly location: ProjectionLocation, private readonly identity: Slug,
    /** the tip of each document that this checkout lays: the project's, and those of the person who uses it */
    private readonly tips: LaidTips, private readonly recorded: LaidTips) {
    this.laid = recorded;
  }

  /** read what the checkout's files reflect. a missing or unreadable file means that every document is laid again. */
  static async read(location: ProjectionLocation, identity: Slug, tips: DocumentTips): Promise<StandingDocuments> {
    const own = tips.filter(({ kind, owner }) => KIND_SHAPES[kind].owner !== "person" || owner === identity);
    return new StandingDocuments(location, identity, Object.fromEntries(own.map(({ kind, tip }) => [kind, tip])), await readLaidTips(location));
  }

  /** the documents whose file is not known to be right: one that moved, one that is gone, and one the index has no entry for */
  owed(index: ProjectionIndex): RecordReference[] {
    return DOCUMENT_KINDS.filter(kind => this.tips[kind] !== this.laid[kind] || (this.entry(index, kind) === undefined) !== (this.tips[kind] === undefined))
      .map(kind => this.reference(index, kind));
  }

  /** the families a full lay lists: those with a document in the store or a file of one in the index */
  families(index: ProjectionIndex): FamilyId[] {
    return DOCUMENT_KINDS.filter(kind => this.tips[kind] !== undefined || this.entry(index, kind) !== undefined).map(familyOf);
  }

  /** note the tips that the files reflect after a pass. a document the pass left behind keeps its old one, and is owed again. */
  async note(index: ProjectionIndex, source: Pick<ProjectionSource, "read">): Promise<void> {
    for (const kind of DOCUMENT_KINDS) {
      const tip = this.tips[kind], entry = this.entry(index, kind);
      if (tip === this.laid[kind]) continue;
      const read = await source.read({ reference: this.reference(index, kind) });
      const settled = read.status === "ok" ? entry !== undefined && (entry.pending || holdsCurrentRecord(entry, read.result))
        : tip === undefined && read.refusal.code === "not-found" && entry === undefined;
      if (!settled) continue;
      const others = Object.entries(this.laid).filter(([name]) => name !== kind);
      this.laid = Object.fromEntries(tip === undefined ? others : [...others, [kind, tip]]);
    }
  }

  /** write what was noted, once the index that holds the files is written. a crash between the two lays the same again. */
  async save(checkpoint?: () => Promise<void>): Promise<void> {
    if (isDeepStrictEqual(this.laid, this.recorded)) return;
    await atomicWriteFile(join(this.location.stateDir, LAID_DOCUMENTS_FILE), `${JSON.stringify({ format: 1, tips: this.laid })}\n`,
      { createParents: false, checkpoint });
  }

  private entry(index: ProjectionIndex, kind: KindId): RecordEntry | undefined {
    const path = standingDocumentPath(kind, this.identity), entry = path === null ? undefined : index.entries[path];
    return entry?.kind === "record" ? entry : undefined;
  }

  /** the document as the index names it, whose owner holds the project's ID, or by its owner's name alone */
  private reference(index: ProjectionIndex, kind: KindId): RecordReference {
    return this.entry(index, kind)?.reference ?? RecordReferenceSchema.parse({ kind,
      owner: KIND_SHAPES[kind].owner === "person" ? { type: "person", name: this.identity } : { type: "project", name: "project" } });
  }
}

async function readLaidTips(location: ProjectionLocation): Promise<LaidTips> {
  try { return LaidDocumentsSchema.parse(JSON.parse(await readFile(join(location.stateDir, LAID_DOCUMENTS_FILE), "utf8"))).tips; }
  catch { return {}; }
}
