/**
 * neutral contracts for `arc view` artifact resolution and rendering
 *
 * @module
 */

import type { Location } from "../work-unit/lifecycle-state.js";
import type { Slug } from "../kernel/index.js";
import type { RecordReference, RecordVersion } from "../store/identity.js";
import type { WorkUnitPlacement } from "../layout/index.js";

export const VIEW_KINDS = [
  "tasks",
  "spec",
  "draft",
  "meta",
  "design",
  "notes",
  "cohort",
  "session-notes",
  "working-memory",
  "inbox",
] as const;

export type ViewKind = typeof VIEW_KINDS[number];

export type ViewArtifactResult = (
  | { status: "resolved"; kind: ViewKind; path: string; workUnit: string | null }
  | { status: "resolved"; kind: ViewKind; content: string; ref: string; displayLabel: string; workUnit: string | null }
  | { status: "resolved"; source: "store"; kind: ViewKind; content: string; ref: string; displayLabel: string; workUnit: string | null; renderCommand: string }
  | { status: "absent"; kind: ViewKind }
  | { status: "error"; kind: string; message: string }
) & { warnings?: readonly string[] };

/** a resolved file or reference artifact ready for a viewer destination */
export type ResolvedViewArtifact = Extract<ViewArtifactResult, { status: "resolved" }>;

export interface ResolvedViewTarget {
  status: "resolved";
  slug: Slug;
  placement: WorkUnitPlacement;
  location: Location;
  metaPath: string;
  taskListPath: string | null;
  artifactSource?: { kind: "checkout"; cwd: string } | { kind: "ref"; ref: string } | { kind: "store"; reference: RecordReference };
  /** present when a UID selected the unit, since its slug can lead to another unit's record or files */
  uid?: string;
}

export type ViewTargetResult =
  | ResolvedViewTarget
  | { status: "completed"; slug: string }
  | { status: "unavailable"; slug?: string; message?: string };

/** one record read selected by a semantic view kind; a null path means no file here is known to hold it */
export type StoreViewArtifactRead =
  | { status: "found"; path: string | null; content: string; version: RecordVersion; conflicts: readonly RecordReference[]; warnings?: string[] }
  | { status: "absent" }
  | { status: "error"; message: string };
/** store selection stays at the handler boundary; the resolver receives only record facts */
export interface StoreViewArtifactInput {
  kind: ViewKind;
  target?: ResolvedViewTarget;
  project: boolean;
  identity: string | null;
}

export interface ResolveViewArtifactOptions {
  cwd: string;
  kind?: string;
  project: boolean;
  identity: string | null;
  forSlug?: string;
}

export type ViewArtifactResolver = (
  options: ResolveViewArtifactOptions,
) => Promise<ViewArtifactResult>;

export interface RunViewOptions {
  cwd: string;
  kind?: string;
  project: boolean;
  identity: string | null;
  current?: boolean;
  /** print the resolved artifact's absolute path instead of its content */
  path?: boolean;
  /** open the actual resolved file in the configured editor */
  editor?: boolean;
  /** explicit adapter-bound permission to hand off terminal interaction */
  editorAllowed?: boolean;
  forSlug?: string;
  nonInteractive?: boolean;
}

export interface ViewOutput {
  stdout: string;
  stderr: string;
  exitCode: 0 | 1;
}
