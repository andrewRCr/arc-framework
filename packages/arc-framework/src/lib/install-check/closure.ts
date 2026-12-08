/** Render and audit the Markdown that an install configuration produces. */

import { posix, relative, sep } from "node:path";
import { auditLinks, type LinkAuditIo, type MarkdownParseCache } from "../../scripts/audit-links.js";
import { needsRendering } from "../classification.js";
import { buildConfigKeyOverrides, buildConfigMap, buildTokenMap } from "../config/index.js";
import { resolveArcPath } from "../layout/index.js";
import { renderTemplate } from "../manifest/apply.js";
import { resolveInstallSet, type InstallResolution } from "../template/claims-resolution.js";
import type { InstallClaimsTable } from "../template/claims-schema.js";
import { findResidualInitTokens, getInitTokenNames } from "../template/recipe.js";
import { renderTokens } from "../template/render.js";
import { deriveInstallConfigurations, PROJECT_NAME_SAMPLES, type InstallConfigurationAnswers } from "./configurations.js";
import type { InstallCheckDiagnostic } from "./diagnostics.js";
import { hookReferenceProblems, hookTargetProblem, isIgnoredInstallTarget, readHookLinks } from "./hook-links.js";
import { readInstallMarkdown, sourceTokenProblems, undefinedReferences } from "./reference-checks.js";
import {
  compareSampleAnchors, nameDependentAnchorProblems, sameFileAnchorProblems, skillTargetProblems,
} from "./target-checks.js";

const TEMPLATE_DIR = "arc";
const ARC_PREFIX = `${resolveArcPath({ kind: "arc-root" })}/`;

/** The resolved files and rendered Markdown for one install. */
export interface RenderedInstall {
  /** Includes files that can be link targets without being rendered as Markdown. */
  installed: readonly InstallResolution["installed"][number][];
  /** Rendered Markdown keyed by its manifest output path, relative to the ARC root. */
  outputs: ReadonlyMap<string, string>;
  /** Original Markdown keyed by its package source path. */
  sourceContents: ReadonlyMap<string, string>;
}

/**
 * Render the installed Markdown for one set of init answers.
 * @param listing - Tracked source paths relative to the package template root.
 * @param readContent - Return a listed source's contents using its template-relative POSIX path.
 */
export async function renderInstallConfiguration(
  listing: readonly string[],
  table: InstallClaimsTable,
  answers: InstallConfigurationAnswers,
  readContent: (path: string) => string,
): Promise<RenderedInstall> {
  const config = buildConfigMap(answers);
  const { installed } = resolveInstallSet(table, listing, config);
  const tokens = buildTokenMap(answers);
  const overrides = buildConfigKeyOverrides(answers);
  const sourceContents = new Map<string, string>();
  const readFile = (path: string): Promise<string> => {
    const source = relative(TEMPLATE_DIR, path).split(sep).join("/");
    const content = readContent(source);
    sourceContents.set(source, content);
    return Promise.resolve(content);
  };
  const outputs = new Map<string, string>();
  for (const { templatePath, outputPath } of installed) {
    if (outputPath.endsWith(".md")) {
      outputs.set(outputPath, await renderTemplate(TEMPLATE_DIR, templatePath, tokens, config, overrides, readFile));
    }
  }
  return { installed, outputs, sourceContents };
}

/**
 * Audit the Markdown an install writes and identify the answers behind each defect.
 * @param alternateOutputs - The same install rendered under the second sample project name.
 * @param parseCache - Reuse rendered Markdown trees across configurations when auditing an install matrix.
 */
export function auditInstallConfiguration(
  { installed, outputs, sourceContents }: RenderedInstall,
  table: InstallClaimsTable,
  answers: InstallConfigurationAnswers,
  alternateOutputs: RenderedInstall["outputs"] = new Map(),
  parseCache: MarkdownParseCache = new Map(),
): InstallCheckDiagnostic[] {
  const sources = new Map(installed.map(({ outputPath, templatePath }) => [ARC_PREFIX + outputPath, templatePath]));
  const markdown = repositoryPaths(outputs);
  const paths = [...markdown.keys()].filter((path) => !posix.basename(path).startsWith("template-"));
  const io = installLinkIo(sources, markdown);
  const { diagnostics } = auditLinks(paths, io, parseCache);
  const configuration = configurationLabel(table, answers);
  const context: OutputAuditContext = {
    io,
    reported: new Set(diagnostics.map(withoutColumn)),
    tokens: buildTokenMap(answers),
    anchors: compareSampleAnchors(markdown, repositoryPaths(alternateOutputs), parseCache),
    parseCache,
  };
  return [
    ...diagnostics.map((diagnostic) => formatAuditLink(diagnostic, sources, configuration)),
    ...paths.flatMap((path) => {
      const templatePath = sources.get(path);
      const original = templatePath === undefined ? undefined : sourceContents.get(templatePath);
      if (templatePath === undefined || original === undefined) throw new Error(`Missing package source for "${path}"`);
      return auditOutput(path, templatePath, original, context).map((problem) => ({
        ...problem, path: templatePath, message: `Configuration ${configuration}: ${problem.message}`,
      }));
    }),
  ];
}

function repositoryPaths(outputs: RenderedInstall["outputs"]): ReadonlyMap<string, string> {
  return new Map([...outputs].map(([path, content]) => [ARC_PREFIX + path, content]));
}

function installLinkIo(sources: ReadonlyMap<string, string>, outputs: ReadonlyMap<string, string>): LinkAuditIo {
  const directories = installedDirectories(sources.keys());
  const kind = (path: string): ReturnType<LinkAuditIo["kind"]> => {
    if (sources.has(path)) return "file";
    return directories.has(path || ".") ? "directory" : null;
  };
  return {
    readFile(path) {
      const content = outputs.get(path);
      if (content === undefined) throw new Error(`Missing rendered Markdown for "${path}"`);
      return content;
    },
    kind,
    ignoredTargets: (paths) => new Set(paths.filter((path) => isIgnoredInstallTarget(path, kind(path)))),
  };
}

function formatAuditLink(
  diagnostic: string, sources: ReadonlyMap<string, string>, configuration: string,
): InstallCheckDiagnostic {
  const source = /^([\s\S]+?\.md):\d+:\d+: /u.exec(diagnostic)?.[1];
  const templatePath = source === undefined ? undefined : sources.get(source);
  if (templatePath === undefined) throw new Error(`Unexpected link audit diagnostic: ${diagnostic}`);
  return {
    ...brokenLink(diagnostic),
    path: templatePath,
    message: `Configuration ${configuration}: ${diagnostic}`,
  };
}

type OutputProblem = Omit<InstallCheckDiagnostic, "path">;

interface OutputAuditContext {
  io: LinkAuditIo;
  reported: ReadonlySet<string>;
  tokens: Record<string, string>;
  anchors: ReturnType<typeof compareSampleAnchors>;
  parseCache: MarkdownParseCache;
}

function auditOutput(
  path: string, templatePath: string, original: string, { io, reported, tokens, anchors, parseCache }: OutputAuditContext,
): OutputProblem[] {
  const content = io.readFile(path);
  const markdown = readInstallMarkdown(content, parseCache);
  const hook = readHookLinks(content);
  const targets = [...new Set([...markdown.targets, ...hook.targets.map(({ target }) => target)])];
  const sourceWithTokens = needsRendering(templatePath) ? renderTokens(original, tokens) : original;
  const problems = [
    ...hookReferenceProblems(hook),
    ...undefinedReferences(markdown, sourceWithTokens),
    ...sourceTokenProblems(original),
    ...nameDependentAnchorProblems(path, targets, anchors),
    ...sameFileAnchorProblems(content, targets, anchors.get(path)?.primary, parseCache),
    ...skillTargetProblems(path, targets),
  ];
  const unique = new Map(problems.map((problem) => [problem.message, problem]));
  return [
    ...hookProblems(path, hook.targets, io, reported).map(brokenLink),
    ...[...unique.values()].map((problem) => ({ ...problem, message: `${path}: ${problem.message}` })),
  ];
}

function brokenLink(message: string): OutputProblem {
  return { code: "broken-link", message, remedy: "Fix the link, or claim its target." };
}

function withoutColumn(diagnostic: string): string {
  return diagnostic.replace(/(\.md:\d+):\d+: /u, "$1: ");
}

function hookProblems(
  source: string,
  targets: ReturnType<typeof readHookLinks>["targets"],
  io: LinkAuditIo,
  reported: ReadonlySet<string>,
): string[] {
  return targets.flatMap(({ target, line, column }) => {
    const problem = hookTargetProblem(source, target, (path) => io.kind(path));
    if (problem === undefined) return [];
    const diagnostic = `${source}:${String(line)}:${String(column)}: ${problem}`;
    return reported.has(withoutColumn(diagnostic)) ? [] : [diagnostic];
  });
}

function installedDirectories(paths: Iterable<string>): Set<string> {
  const directories = new Set<string>();
  for (const path of paths) {
    let directory = posix.dirname(path);
    while (!directories.has(directory)) {
      directories.add(directory);
      if (directory === ".") break;
      directory = posix.dirname(directory);
    }
  }
  return directories;
}

function configurationLabel(table: InstallClaimsTable, answers: InstallConfigurationAnswers): string {
  const values = table.prompts.flatMap(({ id, type, config_key: key }) => {
    const answer = answers[id];
    if (key === undefined || (type !== "select" && type !== "confirm")) return [];
    if (typeof answer !== "string" && typeof answer !== "boolean") return [];
    return [`${key}=${String(answer)}`];
  });
  return values.join(", ") || "default";
}

/**
 * Audit each derived install, or return the predicate defects that prevent deriving the configurations.
 * @param listing - Tracked source paths relative to the package template root.
 * @param readContent - Return a listed source's contents using its template-relative POSIX path.
 */
export async function checkInstallClosure(
  listing: readonly string[],
  table: InstallClaimsTable,
  readContent: (path: string) => string,
): Promise<InstallCheckDiagnostic[]> {
  const { configurations, diagnostics } = deriveInstallConfigurations(listing, table, readContent);
  if (diagnostics.length > 0) return diagnostics;

  const defects: InstallCheckDiagnostic[] = [];
  const parseCache: MarkdownParseCache = new Map();
  for (const answers of configurations) {
    const rendered = await renderInstallConfiguration(listing, table, answers, readContent);
    const tokenNames = getInitTokenNames(table.prompts, buildTokenMap(answers));
    const tokenSources = [...rendered.sourceContents].flatMap(([path, content]) =>
      findResidualInitTokens(content, tokenNames).length > 0 ? [path] : []);
    const alternate = await renderInstallConfiguration(
      tokenSources, table, { ...answers, project_name: PROJECT_NAME_SAMPLES[1] }, readContent,
    );
    defects.push(...auditInstallConfiguration(rendered, table, answers, alternate.outputs, parseCache));
  }
  return defects;
}
