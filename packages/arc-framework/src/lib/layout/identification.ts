/**
 * Recognition of managed paths as the semantic layout addresses that project them.
 *
 * The inverse of {@link resolveArcPath}, for callers that receive a repository path and need the
 * address behind it — most consequentially, whether two paths are the same work-unit artifact seen at
 * two lifecycle placements. Candidate addresses are read out of the path's own segments and then
 * confirmed by projecting them back, so this module never becomes a second authority on path shape:
 * a projection change it does not follow makes recognition fail rather than disagree.
 */

import { SlugSchema, type Slug } from "../kernel/index.js";
import { inFlightItemOfGroup, resolveArcPath } from "./projection.js";
import {
  ArcLayoutAddressSchema,
  companionFileKey,
  type ArcLayoutAddress,
  ArchiveQuarterSchema,
  ArchiveSequenceSchema,
  ProjectDocumentKindSchema,
  WorkUnitArtifactKindSchema,
  type WorkUnitArtifactKind,
  type WorkUnitPlacement,
} from "./schema.js";

/** One work-unit artifact recognized from its managed path. */
export interface IdentifiedWorkUnitArtifact {
  readonly placement: WorkUnitPlacement;
  readonly slug: Slug;
  readonly artifact: WorkUnitArtifactKind;
}

/** Checkout facts required to interpret its own active folder without reading local state. */
export interface ActiveLayoutContext {
  readonly claim: Slug | null;
  readonly layoutActive: "nested" | "flat";
}

const PROJECT_DOCUMENT_PATHS: ReadonlySet<string> = new Set(
  ProjectDocumentKindSchema.options.map((document) => resolveArcPath({ kind: "project-document", document })),
);

/** Whether a path is a code-owned project document regenerated from tracked lifecycle state. */
export function isProjectDocumentPath(path: string): boolean {
  return PROJECT_DOCUMENT_PATHS.has(path);
}

/** Read the artifact kind and slug out of a work-unit artifact filename. */
function parseArtifactFilename(file: string): { slug: Slug; artifact: WorkUnitArtifactKind } | null {
  const match = /^([a-z]+)-(.+)\.md$/u.exec(file);
  const artifact = WorkUnitArtifactKindSchema.safeParse(match?.[1]);
  const slug = SlugSchema.safeParse(match?.[2]);
  if (!artifact.success || !slug.success) return null;
  return { slug: slug.data, artifact: artifact.data };
}

/**
 * Enumerate the placements a directory could name.
 *
 * Every candidate is a guess the projection then accepts or rejects, so a shape that resembles two
 * placements costs one extra comparison rather than an ambiguity the caller has to resolve.
 */
function candidatePlacements(directory: readonly string[], active?: ActiveLayoutContext): WorkUnitPlacement[] {
  const [root, ...rest] = directory;
  if (root !== ".arc") return [];
  const candidates = activePlacements(rest, active);
  if (rest.length === 3 && rest[0] === "user" && rest[2] === "active") {
    const identity = SlugSchema.safeParse(rest[1]);
    if (identity.success) {
      candidates.push({ kind: "active", scope: { kind: "contributor", identity: identity.data } });
    }
  }
  if (rest[0] === "backlog" && rest.length >= 3) {
    const commitment = rest[1];
    const cohort = SlugSchema.array().safeParse(rest.slice(2, -1));
    if ((commitment === "planned" || commitment === "provisional") && cohort.success) {
      candidates.push({ kind: "backlog", commitment, cohort: cohort.data });
    }
  }
  const container = rest[2];
  if (rest[0] === "completed" && rest.length === 3 && container !== undefined) {
    const quarter = ArchiveQuarterSchema.safeParse(rest[1]);
    const sequence = ArchiveSequenceSchema.safeParse(container.slice(0, container.indexOf("_")));
    if (quarter.success && sequence.success) {
      candidates.push({ kind: "completed", quarter: quarter.data, sequence: sequence.data });
    }
  }
  return candidates;
}

function activePlacements(directory: readonly string[], context?: ActiveLayoutContext): WorkUnitPlacement[] {
  if (directory[0] !== "active") return [];
  if (directory.length === 4 && directory[1] === "in-flight") {
    const item = inFlightItemOfGroup(directory[2]);
    return item === null ? [] : [{ kind: "active", scope: { kind: "project", location: { kind: "another", item } } }];
  }
  if (context === undefined) return directory.length === 1 ? [{ kind: "active", scope: { kind: "project" } }] : [];
  if (context.claim === null) return [];
  const matches = context.layoutActive === "flat" ? directory.length === 1 : directory.length === 2 && directory[1] === "current";
  return matches ? [{ kind: "active", scope: { kind: "project", location: {
    kind: "own", claim: context.claim, layoutActive: context.layoutActive,
  } } }] : [];
}

/**
 * Recognize one managed path as a work-unit artifact.
 *
 * @param path - Repository-relative POSIX path to recognize.
 * @param active - Explicit checkout context; omission retains the legacy flat project layout.
 * @returns The artifact's placement, slug, and kind, or `null` when the path is not one.
 */
export function identifyWorkUnitArtifactPath(path: string, active?: ActiveLayoutContext): IdentifiedWorkUnitArtifact | null {
  const segments = path.split("/");
  const file = segments.pop();
  if (file === undefined) return null;
  const parsed = parseArtifactFilename(file);
  if (parsed === null) return null;
  for (const placement of candidatePlacements(segments, active)) {
    const address = { kind: "work-unit-artifact", placement, ...parsed } as const;
    let projected: string;
    try {
      projected = resolveArcPath(address);
    } catch {
      continue;
    }
    if (projected === path) return { placement, slug: parsed.slug, artifact: parsed.artifact };
  }
  return null;
}

/** Recognize the coordinates of an Errand description below its completed quarter. */
export function identifyCompletedErrandPath(path: string): ArcLayoutAddress | null {
  const match = /^\.arc\/completed\/([^/]+)\/errands\/([^/]+)_errand-([^/]+)\.md$/u.exec(path);
  if (match === null) return null;
  const address = ArcLayoutAddressSchema.safeParse({ kind: "errand-description", slug: match[3],
    placement: { kind: "completed", quarter: match[1], closeOrder: match[2] } });
  return address.success && resolveArcPath(address.data) === path ? address.data : null;
}

/** Recognize the former flat Errand path without granting it a current file address. */
export function isLegacyCompletedErrandPath(path: string, expectedSlug?: Slug): boolean {
  const match = /^\.arc\/completed\/([^/]+)\/errand-([^/]+)\.md$/u.exec(path);
  return match !== null && ArchiveQuarterSchema.safeParse(match[1]).success && SlugSchema.safeParse(match[2]).success
    && (expectedSlug === undefined || match[2] === expectedSlug);
}

/** Recognize a file strictly within the work-item container established by the caller. */
export function identifyWorkUnitFileAddress(path: string,
  container: Extract<ArcLayoutAddress, { kind: "work-unit-container" }>): ArcLayoutAddress | null {
  const prefix = `${resolveArcPath(container)}/`;
  if (!path.startsWith(prefix)) return null;
  const relative = path.slice(prefix.length);
  const copy = /^cohort-([^/]+)\.md$/u.exec(relative);
  const placement = container.placement;
  const location = placement.kind === "active" && placement.scope.kind === "project" ? placement.scope.location : undefined;
  const coordinates = workItemFileCoordinates(relative, container.slug);
  const parsed = ArcLayoutAddressSchema.safeParse(copy !== null && location?.kind === "own"
    ? { kind: "cohort-copy", cohort: copy[1], location }
    : coordinates === null ? null : { ...coordinates, placement, slug: container.slug });
  return parsed.success && resolveArcPath(parsed.data) === path ? parsed.data : null;
}

function workItemFileCoordinates(relative: string, slug: Slug): Record<string, unknown> | null {
  const artifact = parseArtifactFilename(relative);
  if (artifact !== null && artifact.slug === slug) return { kind: "work-unit-artifact", artifact: artifact.artifact };
  if (relative === `spec-${slug}-prd.md`) return { kind: "work-unit-spec-part", part: "prd" };
  if (relative === `spec-${slug}-rfc.md`) return { kind: "work-unit-spec-part", part: "rfc" };
  if (relative === `inbound-${slug}.md`) return { kind: "work-unit-inbound" };
  if (relative === `errand-${slug}.md`) return { kind: "errand-description" };
  const key = companionFileKey(relative, slug);
  return key === null ? null : { kind: "work-unit-companion", key };
}
