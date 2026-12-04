/** Render and audit the Markdown that an install configuration produces. */

import { posix, relative, sep } from "node:path";
import { auditLinks, type LinkAuditIo } from "../../scripts/audit-links.js";
import { buildConfigKeyOverrides, buildConfigMap, buildTokenMap } from "../config/index.js";
import { resolveArcPath } from "../layout/index.js";
import { renderTemplate } from "../manifest/apply.js";
import { resolveInstallSet, type InstallResolution } from "../template/claims-resolution.js";
import type { InstallClaimsTable } from "../template/claims-schema.js";
import { deriveInstallConfigurations, type InstallConfigurationAnswers } from "./configurations.js";
import type { InstallCheckDiagnostic } from "./diagnostics.js";

const TEMPLATE_DIR = "arc";
const ARC_PREFIX = `${resolveArcPath({ kind: "arc-root" })}/`;

/** The resolved files and rendered Markdown for one install. */
export interface RenderedInstall {
  /** Includes files that can be link targets without being rendered as Markdown. */
  installed: readonly InstallResolution["installed"][number][];
  /** Rendered Markdown keyed by its manifest output path, relative to the ARC root. */
  outputs: ReadonlyMap<string, string>;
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
  const readFile = (path: string) => Promise.resolve(readContent(relative(TEMPLATE_DIR, path).split(sep).join("/")));
  const outputs = new Map<string, string>();
  for (const { templatePath, outputPath } of installed) {
    if (outputPath.endsWith(".md")) {
      outputs.set(outputPath, await renderTemplate(TEMPLATE_DIR, templatePath, tokens, config, overrides, readFile));
    }
  }
  return { installed, outputs };
}

/** Audit the Markdown an install writes and identify the answers behind each defect. */
export function auditInstallConfiguration(
  { installed, outputs }: RenderedInstall,
  table: InstallClaimsTable,
  answers: InstallConfigurationAnswers,
): InstallCheckDiagnostic[] {
  const sources = new Map(installed.map(({ outputPath, templatePath }) => [ARC_PREFIX + outputPath, templatePath]));
  const directories = installedDirectories(sources.keys());
  const io: LinkAuditIo = {
    readFile(path) {
      const content = outputs.get(path.slice(ARC_PREFIX.length));
      if (content === undefined) throw new Error(`Missing rendered Markdown for "${path}"`);
      return content;
    },
    kind(path) {
      if (sources.has(path)) return "file";
      return directories.has(path || ".") ? "directory" : null;
    },
  };
  const configuration = configurationLabel(table, answers);
  const paths = [...outputs.keys()]
    .filter((path) => !posix.basename(path).startsWith("template-"))
    .map((path) => ARC_PREFIX + path);
  const { diagnostics } = auditLinks(paths, io);
  return diagnostics.map((diagnostic) => {
    const source = /^([\s\S]+?\.md):\d+:\d+: /u.exec(diagnostic)?.[1];
    const templatePath = source === undefined ? undefined : sources.get(source);
    if (templatePath === undefined) throw new Error(`Unexpected link audit diagnostic: ${diagnostic}`);
    return {
      code: "broken-link",
      path: templatePath,
      message: `Configuration ${configuration}: ${diagnostic}`,
      remedy: "Fix the link, or claim its target.",
    };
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
  for (const answers of configurations) {
    const rendered = await renderInstallConfiguration(listing, table, answers, readContent);
    defects.push(...auditInstallConfiguration(rendered, table, answers));
  }
  return defects;
}
