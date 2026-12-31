/** Translate layout file addresses to their declared store roles. */
import { assertNever, type Slug } from "../kernel/index.js";
import { resolveArcPath, type ArcLayoutAddress } from "../layout/index.js";
import type { KindId } from "./catalog.js";
/** Logical target identity independent of a projected directory. */
export interface ClassifiedStoreTarget { kind: KindId; key?: string; workItem?: string; cohort?: string; identity?: string; entryList: boolean }
const artifactKinds = { meta: "work-item/meta", draft: "work-item/draft", spec: "work-item/spec", tasks: "work-item/task-list", notes: "work-item/notes" } as const;
/** Resolve the kind and key owned by a file address, exhaustively over the address vocabulary. */
export function classifyStoreAddress(address: ArcLayoutAddress): ClassifiedStoreTarget | null {
  switch (address.kind) {
    case "work-unit-artifact": return { kind: artifactKinds[address.artifact], workItem: address.slug, entryList: false };
    case "work-unit-companion": return { kind: "work-item/companion", workItem: address.slug, key: address.key, entryList: false };
    case "work-unit-spec-part": return { kind: "work-item/companion", workItem: address.slug, key: `spec-${address.part}`, entryList: false };
    case "work-unit-inbound": return { kind: "work-item/inbound", workItem: address.slug, entryList: true };
    case "errand-description": return { kind: "work-item/description", workItem: address.slug, entryList: true };
    case "candidate-record": return { kind: "review/candidate", workItem: address.slug, entryList: false };
    case "integration-boundary-record": return { kind: "review/integration-boundary", workItem: address.slug, entryList: false };
    case "transition-record": return { kind: "lineage/transition", workItem: address.origin, entryList: false };
    case "inbox": return address.scope.kind === "project" ? { kind: "project-inbox/inbox", entryList: true }
      : { kind: "personal/inbox", identity: address.scope.identity, entryList: true };
    case "direction": return address.scope.kind === "project" ? { kind: "project-vector/direction", entryList: true }
      : { kind: "user-vector/direction", identity: address.scope.identity, entryList: true };
    case "scratch-document": return { kind: "personal/document", identity: address.identity, key: address.key, entryList: false };
    case "user-document": return address.document.kind === "working-memory" ? { kind: "personal/working-memory", identity: address.identity, entryList: true }
      : { kind: "personal/session-context", key: address.document.workUnit, identity: address.identity, entryList: false };
    case "cohort-document": return { kind: "cohort/document", cohort: address.cohort[1] ?? address.cohort[0], entryList: false };
    case "cohort-copy": return { kind: "cohort/document", cohort: address.cohort, entryList: false };
    case "arc-root": case "editor-document-root": case "editor-document": case "placement-root": case "work-unit-container":
    case "procedure-root": case "project-document": case "user-root": case "work-unit-export": return null;
    default: return assertNever(address);
  }
}

/** the addresses of the documents a project owns, each of which is one file of a checkout wherever the checkout works */
const projectDocuments: Partial<Record<KindId, ArcLayoutAddress>> = {
  "project-inbox/inbox": { kind: "inbox", scope: { kind: "project" } },
  "project-vector/direction": { kind: "direction", scope: { kind: "project" } },
};
/** give the file that shows one of the project's own documents, which anyone may edit; null for every other record */
export function projectDocumentPath(kind: KindId): string | null {
  const address = projectDocuments[kind];
  return address === undefined ? null : resolveArcPath(address);
}

/** the addresses of the documents a person has one of, each of which is one file of their own checkouts */
const personalDocuments: Partial<Record<KindId, (identity: Slug) => ArcLayoutAddress>> = {
  "personal/inbox": identity => ({ kind: "inbox", scope: { kind: "identity", identity } }),
  "personal/working-memory": identity => ({ kind: "user-document", identity, document: { kind: "working-memory" } }),
  "user-vector/direction": identity => ({ kind: "direction", scope: { kind: "identity", identity } }),
};
/** give the file that shows a document a person has one of, which its owner alone may edit; null for every other record */
export function personalDocumentPath(kind: KindId, identity: Slug): string | null {
  const address = personalDocuments[kind]?.(identity);
  return address === undefined ? null : resolveArcPath(address);
}
