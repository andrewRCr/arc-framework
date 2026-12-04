/** Check rendered anchor targets and the destinations carried by skill sources. */

import { posix } from "node:path";
import { decodeLinkComponent, headingAnchors, type MarkdownParseCache } from "../../scripts/audit-links.js";
import type { InstallCheckDiagnostic } from "./diagnostics.js";

const EXTERNAL_TARGET = /^[a-z][a-z0-9+.-]*:/iu;
const SKILL_OUTPUT = /^\.arc\/system\/\.internal\/skills\/[^/]+\/SKILL\.md$/u;

interface SampleAnchors {
  primary: ReadonlySet<string>;
  dependent: ReadonlySet<string>;
}

/** Collect the anchors lost when only the project name changes. */
export function compareSampleAnchors(
  outputs: ReadonlyMap<string, string>,
  alternateOutputs: ReadonlyMap<string, string>,
  parseCache?: MarkdownParseCache,
): Map<string, SampleAnchors> {
  const samples = new Map<string, SampleAnchors>();
  for (const [path, alternate] of alternateOutputs) {
    const content = outputs.get(path);
    if (content === undefined) continue;
    const primary = headingAnchors(content, parseCache);
    const alternateAnchors = headingAnchors(alternate, parseCache);
    const dependent = new Set([...primary].filter((anchor) => !alternateAnchors.has(anchor)));
    samples.set(path, { primary, dependent });
  }
  return samples;
}

/** Refuse links to an anchor produced by the project name. */
export function nameDependentAnchorProblems(
  source: string,
  targets: readonly string[],
  anchors: ReadonlyMap<string, SampleAnchors>,
): Omit<InstallCheckDiagnostic, "path">[] {
  return targets.flatMap((target) => {
    const hash = target.indexOf("#");
    if (hash < 0 || hash === target.length - 1 || EXTERNAL_TARGET.test(target)) return [];
    const file = hash === 0 ? source : resolveFile(source, target.slice(0, hash));
    const fragment = decodeLinkComponent(target.slice(hash + 1));
    if (file === undefined || anchors.get(file)?.dependent.has(fragment) !== true) return [];
    return [{
      code: "name-dependent-anchor",
      message: `link relies on an anchor produced by {{PROJECT_NAME}} -> ${target}`,
      remedy: "Link to a heading or anchor that carries no token.",
    }];
  });
}

/** Refuse nonempty same-file fragments without a rendered target anchor. */
export function sameFileAnchorProblems(
  content: string,
  targets: readonly string[],
  primary?: ReadonlySet<string>,
  parseCache?: MarkdownParseCache,
): Omit<InstallCheckDiagnostic, "path">[] {
  const sameFile = targets.filter((target) => target.startsWith("#") && target.length > 1);
  if (sameFile.length === 0) return [];
  const anchors = primary ?? headingAnchors(content, parseCache);
  return sameFile.filter((target) => !anchors.has(decodeLinkComponent(target.slice(1)))).map((target) => ({
    code: "missing-same-file-anchor",
    message: `same-file anchor has no heading -> ${target}`,
    remedy: "Fix the link, or keep it inside the same arc:if block as its heading.",
  }));
}

/** Refuse relative destinations that would move with a skill's harness copy. */
export function skillTargetProblems(
  source: string,
  targets: readonly string[],
): Omit<InstallCheckDiagnostic, "path">[] {
  if (!SKILL_OUTPUT.test(source)) return [];
  return targets.filter((target) =>
    !target.startsWith("#") && !EXTERNAL_TARGET.test(target) && !decodeLinkComponent(target).startsWith("/")
  ).map((target) => ({
    code: "relative-skill-target",
    message: `relative target in skill -> ${target}`,
    remedy: "Name the .arc/ path from the repository root in a code span.",
  }));
}

function resolveFile(source: string, pathWithQuery: string): string | undefined {
  const path = decodeLinkComponent(pathWithQuery.split("?", 1)[0] ?? "");
  if (path === "") return undefined;
  const joined = path.startsWith("/") ? path.replace(/^\/+/, "") : posix.join(posix.dirname(source), path);
  return posix.normalize(joined).replace(/\/$/u, "");
}
