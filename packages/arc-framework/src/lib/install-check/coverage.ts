/** Check the package listing against the install claims table. */

import { fromMarkdown } from "mdast-util-from-markdown";
import { parseFrontmatter } from "../frontmatter/generic.js";
import {
  PROJECTED_PERSONAL_PATTERN,
  PROJECTED_PERSONAL_ROOT,
  resolveArcPath,
  resolveTemplateOutputPath,
} from "../layout/index.js";
import { projectionExcludePatterns } from "../store/projection/excludes.js";
import { claimedSkillNames, decideClaim, matchesClaimTarget } from "../template/claims-resolution.js";
import type { InstallClaim, InstallClaimClass, InstallClaimsTable } from "../template/claims-schema.js";
import { ARC_GITIGNORE_ENTRIES } from "../template/files.js";
import type { InstallCheckDiagnostic } from "./diagnostics.js";

const ARC_ROOT = resolveArcPath({ kind: "arc-root" });
const INSTALL_IGNORE_PATTERNS = [
  ...ARC_GITIGNORE_ENTRIES,
  ...projectionExcludePatterns(),
  `${resolveArcPath({ kind: "editor-document-root" })}/`,
];
const SKILL_SOURCE = /^system\/\.internal\/skills\/([^/]+)\/SKILL\.md$/u;
const SKILLS_README = "system/.internal/skills/README.md";

/**
 * Report disagreements between a package's tracked sources and its install claims.
 * @param listing - Tracked file paths relative to the package's template root.
 * @param readContent - Return listed source contents for method frontmatter and the skills README.
 */
export function checkInstallCoverage(
  listing: readonly string[],
  table: InstallClaimsTable,
  readContent: (path: string) => string,
): InstallCheckDiagnostic[] {
  const diagnostics: InstallCheckDiagnostic[] = [];
  for (const path of listing) {
    const diagnostic = fileDiagnostic(path, table.claims, readContent);
    if (diagnostic !== undefined) diagnostics.push(diagnostic);
  }
  return [...diagnostics, ...claimDiagnostics(listing, table.claims), ...readmeDiagnostics(listing, table, readContent)];
}

function isDefaultSkillLabel(node: ReturnType<typeof fromMarkdown>["children"][number]): boolean {
  if (node.type !== "heading" && node.type !== "paragraph") return false;
  const parts = node.children.flatMap((child) => child.type === "strong" ? child.children : [child]);
  return parts.every((part) => part.type === "text")
    && /^Default skill set:?$/u.test(parts.map((part) => part.value).join("").trim());
}

function defaultSkillItems(content: string): { name: string; line: string }[] {
  const { children } = fromMarkdown(content);
  const label = children.findIndex(isDefaultSkillLabel);
  const list = children[label + 1];
  if (label === -1 || list?.type !== "list" || list.ordered) return [];
  const lines = content.split(/\r\n?|\n/u);
  return list.children.flatMap((item) => {
    const paragraph = item.children[0];
    if (paragraph?.type !== "paragraph") return [];
    const name = paragraph.children.find((child) => child.type === "inlineCode")?.value;
    const line = lines[(item.position?.start.line ?? 0) - 1];
    return name === undefined || line === undefined ? [] : [{ name, line }];
  });
}

function readmeDiagnostics(
  listing: readonly string[],
  table: InstallClaimsTable,
  readContent: (path: string) => string,
): InstallCheckDiagnostic[] {
  const claimed = new Set(claimedSkillNames(table, listing));
  const items = listing.includes(SKILLS_README) ? defaultSkillItems(readContent(SKILLS_README)) : [];
  const documented = new Set(items.map(({ name }) => name));
  const diagnostics: InstallCheckDiagnostic[] = [...claimed].filter((name) => !documented.has(name)).map((name) => ({
    code: "undocumented-skill",
    path: SKILLS_README,
    message: `"${SKILLS_README}" omits claimed skill "${name}" from its Default skill set.`,
    remedy: `Add the line: - \`${name}\``,
  }));
  for (const { name, line } of items) {
    if (!claimed.has(name)) {
      diagnostics.push({
        code: "unclaimed-readme-skill",
        path: SKILLS_README,
        message: `"${SKILLS_README}" lists unclaimed skill "${name}" in its Default skill set.`,
        remedy: `Remove the line: ${line}`,
      });
    }
  }
  return diagnostics;
}

function matchesInstallIgnore(path: string, pattern: string): boolean {
  if (pattern === PROJECTED_PERSONAL_PATTERN) {
    const prefix = `${PROJECTED_PERSONAL_ROOT}/`;
    return path.startsWith(prefix) && path.indexOf("/", prefix.length) !== -1;
  }
  return path === pattern || path.startsWith(pattern.endsWith("/") ? pattern : pattern + "/");
}

function ignoredInstallPath(target: string, path: string): InstallCheckDiagnostic | undefined {
  const output = `${ARC_ROOT}/${resolveTemplateOutputPath(path)}`;
  const pattern = INSTALL_IGNORE_PATTERNS.find((pattern) => matchesInstallIgnore(output, pattern));
  if (pattern === undefined) return undefined;
  return {
    code: "ignored-install-path",
    path,
    message: `Claim "${target}" maps "${path}" to ignored output "${output}" (pattern "${pattern}").`,
    remedy: "Move the file so it installs outside ARC's ignored paths, or move it out of arc/. "
      + "Retarget or remove any claim the move leaves matching nothing.",
  };
}

function isMethod(path: string): boolean {
  return path.startsWith("system/methods/") && path.endsWith(".md") && path !== "system/methods/README.md";
}

function methodDiagnostic(
  path: string,
  classification: InstallClaimClass,
  content: string,
): InstallCheckDiagnostic | undefined {
  const { data } = parseFrontmatter(content);
  const hasOverride = typeof data === "object" && data !== null && Object.hasOwn(data, "override-active");
  if (hasOverride && classification !== "Configurable") {
    return {
      code: "override-method-not-configurable",
      path,
      message: `Method "${path}" declares override-active but is claimed ${classification}.`,
      remedy: "Claim the method Configurable.",
    };
  }
  if (!hasOverride && classification === "Configurable") {
    return {
      code: "configurable-method-missing-override",
      path,
      message: `Method "${path}" is claimed Configurable but has no override-active key.`,
      remedy: "Declare the key, or claim the method otherwise.",
    };
  }
  return undefined;
}

function fileDiagnostic(
  path: string,
  claims: readonly InstallClaim[],
  readContent: (path: string) => string,
): InstallCheckDiagnostic | undefined {
  const decision = decideClaim(claims, path);
  if (decision.kind === "unclaimed") {
    return {
      code: "unclaimed-file",
      path,
      message: `No claim matches "${path}".`,
      remedy: "Add a claim, or move the file out of arc/.",
    };
  }
  if (decision.kind === "ambiguous" && decision.claimIndexes.some((index) => claims[index]?.target.includes("*"))) {
    return {
      code: "ambiguous-globs",
      path,
      message: `Multiple glob claims match "${path}" without a literal claim.`,
      remedy: "Give the file a literal claim.",
    };
  }
  if (decision.kind === "decided" && isMethod(path)) {
    return methodDiagnostic(path, decision.claim.class, readContent(path));
  }
  return undefined;
}

function claimDiagnostics(
  listing: readonly string[],
  claims: readonly InstallClaim[],
): InstallCheckDiagnostic[] {
  const diagnostics: InstallCheckDiagnostic[] = [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { target, condition } of claims) {
    if (seen.has(target)) duplicates.add(target);
    seen.add(target);
    const matches = listing.filter((path) => matchesClaimTarget(target, path));
    if (matches.length === 0) {
      diagnostics.push({
        code: "unmatched-claim",
        path: target,
        message: `Claim "${target}" matches no listed source.`,
        remedy: "Remove the claim, or point it at a source.",
      });
    }
    if (condition !== undefined && matches.some((path) => SKILL_SOURCE.test(path))) {
      diagnostics.push({
        code: "conditioned-skill-claim",
        path: target,
        message: `Skill claim "${target}" carries a condition.`,
        remedy: "Drop the condition.",
      });
    }
    for (const path of matches) {
      checkMatchedSource(target, path, diagnostics);
    }
  }
  for (const target of duplicates) {
    diagnostics.push({
      code: "duplicate-target",
      path: target,
      message: `More than one claim has target "${target}".`,
      remedy: "Merge the claims into one.",
    });
  }
  return diagnostics;
}

function checkMatchedSource(target: string, path: string, diagnostics: InstallCheckDiagnostic[]): void {
  const ignored = ignoredInstallPath(target, path);
  if (ignored !== undefined) diagnostics.push(ignored);

  const skill = SKILL_SOURCE.exec(path)?.[1];
  if (skill !== undefined && !skill.startsWith("arc-")) {
    diagnostics.push({
      code: "unprefixed-skill-source",
      path,
      message: `Claim "${target}" matches skill source "${path}" outside the arc- namespace.`,
      remedy: "Rename the skill directory with the arc- prefix, or move it out of arc/. "
        + "Retarget or remove any claim the move leaves matching nothing.",
    });
  }
}
