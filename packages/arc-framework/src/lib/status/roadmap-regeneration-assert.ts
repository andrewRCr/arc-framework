/** Compose the project readiness view from inputs read from the Git index. */

import { isAbsolute, relative, sep } from "node:path";

import type { GitExec } from "../git/exec.js";
import { resolveArcPath } from "../layout/index.js";
import { buildLifecycleIndex } from "../work-unit/lifecycle-index.js";
import { listParkedSlugs } from "../work-unit/lifecycle-resolver.js";
import type { TransitionOverlayCompositionInput } from "../work-unit/transition-overlay.js";

import {
  composeProjectReadinessViewResult,
  resolveProjectReadinessRenderStamp,
  resolveProjectReadinessViewInput,
  type ProjectReadinessRenderStamp,
  type ProjectReadinessViewResult,
  type ProjectViewDirEntry,
  type ProjectViewFs,
} from "./project-view.js";
import { resolveProjectErrandOracleContext } from "./project-oracle-context.js";

/** Repo-relative path to the tracked project readiness view. */
export const ROADMAP_PATH = resolveArcPath({ kind: "project-document", document: "roadmap" });

/** Options for {@link createIndexProjectViewFs}. */
export interface IndexProjectViewFsOptions {
  /** Repository root containing the staged index. */
  cwd: string;
  /** Git executor that preserves stdout bytes for blob reads. */
  exec: GitExec;
}

/** Options for rendering the staged-index ROADMAP view. */
export interface RenderRoadmapFromIndexOptions extends IndexProjectViewFsOptions {
  /** Opt into typed purpose facts while retaining the exact same Markdown render. */
  includePurpose?: boolean;
  /** Optional H1 text without the leading `#`. */
  title?: string;
  /** Base branch for the local-ref oracle. */
  baseBranch?: string;
  /** Optional fixed render stamp for tests. */
  renderedRef?: string | ProjectReadinessRenderStamp;
  /** Optional fixed checked-out branch for tests; omitted resolves it from Git. */
  currentBranch?: string | null;
  /** Optional explicit receipt-blind transition suppressions. */
  transitionOverlays?: readonly TransitionOverlayCompositionInput[];
}

/** ROADMAP content plus whether its source snapshot was determinate. */
export interface RoadmapIndexRenderResult {
  content: string;
  indeterminate: boolean;
}

/** ROADMAP structured view plus whether its source snapshot was determinate. */
export interface RoadmapIndexViewResult {
  result: ProjectReadinessViewResult;
  indeterminate: boolean;
}

/** What a staged-index name is: a directory prefix, a regular file, or another staged entry kind. */
type IndexEntryKind = "directory" | "file" | "other";

class IndexDirEntry implements ProjectViewDirEntry {
  constructor(
    readonly name: string,
    private readonly kind: IndexEntryKind,
  ) {}

  isDirectory(): boolean {
    return this.kind === "directory";
  }

  isFile(): boolean {
    return this.kind === "file";
  }
}

/**
 * Build a filesystem adapter whose directory and file reads come from the Git
 * index (`git ls-files --stage` and `git show :path`).
 *
 * @param options - Repository root and Git executor.
 * @returns A project-view filesystem backed by staged content.
 */
export function createIndexProjectViewFs(options: IndexProjectViewFsOptions): ProjectViewFs {
  return {
    readdir: async (path) => listIndexDirectory(options.exec, options.cwd, repoPath(options.cwd, path)),
    readFile: async (path) => {
      const { stdout } = await options.exec("git", ["show", `:${repoPath(options.cwd, path)}`], {
        cwd: options.cwd,
      });
      return stdout;
    },
  };
}

/**
 * Render the structured project readiness view from staged tree inputs and
 * local refs.
 *
 * @param options - Repo root, Git executor, and optional render metadata.
 * @returns The structured readiness view plus source determinacy.
 */
export async function renderRoadmapFromIndexViewResult(
  options: RenderRoadmapFromIndexOptions,
): Promise<RoadmapIndexViewResult> {
  const fs = createIndexProjectViewFs(options);
  const [parkedSlugs, currentBranch, errandContext] = await Promise.all([
    buildLifecycleIndex({ cwd: options.cwd, fs }).then(listParkedSlugs),
    options.currentBranch === undefined
      ? resolveCurrentBranch(options.exec, options.cwd)
      : Promise.resolve(options.currentBranch),
    resolveProjectErrandOracleContext(options.exec),
  ]);
  const input = await resolveProjectReadinessViewInput({
    cwd: options.cwd,
    includePurpose: options.includePurpose === true,
    ...(options.title !== undefined ? { title: options.title } : {}),
    fs,
    localRefs: {
      exec: options.exec,
      acquisitionPolicy: "local",
      ...(options.baseBranch !== undefined ? { baseBranch: options.baseBranch } : {}),
      parkedSlugs,
      ...errandContext,
    },
    ...(currentBranch === null
      ? {}
      : {
          prospective: {
            currentBranch,
          },
        }),
    ...(options.transitionOverlays === undefined ? {} : { transitionOverlays: options.transitionOverlays }),
  });
  const renderedRef = options.renderedRef ?? await resolveProjectReadinessRenderStamp({
    exec: options.exec,
    cwd: options.cwd,
    scope: "tree + local refs",
    liveView: "arc status --project",
  });
  return {
    result: composeProjectReadinessViewResult({ ...input, renderedRef }),
    indeterminate: input.indeterminate,
  };
}

async function resolveCurrentBranch(exec: GitExec, cwd: string): Promise<string | null> {
  try {
    const { stdout } = await exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd });
    const branch = stdout.trim();
    return branch === "" || branch === "HEAD" ? null : branch;
  } catch {
    return null;
  }
}

/**
 * Render the project readiness view from staged tree inputs and local refs.
 *
 * @param options - Repo root, Git executor, and optional render metadata.
 * @returns Rendered content with a trailing newline, plus determinacy.
 */
export async function renderRoadmapFromIndexResult(
  options: RenderRoadmapFromIndexOptions,
): Promise<RoadmapIndexRenderResult> {
  const { result, indeterminate } = await renderRoadmapFromIndexViewResult(options);
  return {
    content: withTrailingNewline(result.markdown),
    indeterminate,
  };
}

/**
 * Render only the staged-index ROADMAP content.
 *
 * @param options - Repo root, Git executor, and optional render metadata.
 * @returns Rendered content with a trailing newline.
 */
export async function renderRoadmapFromIndex(
  options: RenderRoadmapFromIndexOptions,
): Promise<string> {
  return (await renderRoadmapFromIndexResult(options)).content;
}

function withTrailingNewline(content: string): string {
  return content.endsWith("\n") ? content : `${content}\n`;
}

function repoPath(cwd: string, path: string): string {
  const rel = relative(cwd, path).split(sep).join("/");
  if (rel === "") return ".";
  if (rel === ".." || rel.startsWith("../") || isAbsolute(rel)) {
    throw new Error(`Path is outside repository root: ${path}`);
  }
  return rel;
}

async function listIndexDirectory(exec: GitExec, cwd: string, dir: string): Promise<ProjectViewDirEntry[]> {
  const { stdout } = await exec("git", ["ls-files", "--stage", "--", dir], { cwd });
  const entries = new Map<string, IndexEntryKind>();
  for (const line of stdout.split("\n")) {
    const staged = parseLsFilesStage(line);
    if (staged === null) continue;
    const rest = relativeIndexPath(dir, staged.path);
    if (rest === null || rest === "") continue;
    const [name, ...tail] = rest.split("/");
    if (name === undefined || name === "") continue;
    const kind = tail.length > 0 || entries.get(name) === "directory"
      ? "directory"
      : staged.regularFile ? "file" : "other";
    entries.set(name, kind);
  }
  return [...entries.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, kind]) => new IndexDirEntry(name, kind));
}

/** Split one `ls-files --stage` row into its path and whether its mode is a regular file's. */
function parseLsFilesStage(line: string): { path: string; regularFile: boolean } | null {
  const tab = line.indexOf("\t");
  if (tab === -1) return null;
  const mode = line.slice(0, line.indexOf(" "));
  return { path: line.slice(tab + 1), regularFile: mode === "100644" || mode === "100755" };
}

function relativeIndexPath(dir: string, path: string): string | null {
  if (dir === ".") return path;
  if (path === dir) return "";
  const prefix = `${dir}/`;
  return path.startsWith(prefix) ? path.slice(prefix.length) : null;
}
