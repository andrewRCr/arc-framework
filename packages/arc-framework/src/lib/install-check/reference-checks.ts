/** Compare rendered references with the definitions carried by their package source. */

import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { parseAuditMarkdown, type MarkdownParseCache } from "../../scripts/audit-links.js";
import { undefinedReference, type InstallCheckDiagnostic } from "./diagnostics.js";
import { readHookLinks } from "./hook-links.js";

type MarkdownNode = ReturnType<typeof fromMarkdown> | ReturnType<typeof fromMarkdown>["children"][number];

interface ParsedInstallMarkdown {
  content: string;
  nodes: MarkdownNode[];
  targets: string[];
}

function* walk(node: MarkdownNode): Generator<MarkdownNode> {
  yield node;
  if ("children" in node) {
    for (const child of node.children) yield* walk(child);
  }
}

function definitions(nodes: readonly MarkdownNode[]): Set<string> {
  return new Set(nodes.flatMap((node) => node.type === "definition" ? [node.identifier] : []));
}

function sourceDefinitions(content: string): Map<string, string> {
  const labels = new Map<string, string>();
  // Copy the Markdown spelling. A normalized identifier can grow past the parser's label length limit.
  fromMarkdown(content, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown(), {
      exit: {
        definitionLabel(token) {
          const node = this.stack.at(-1);
          if (node?.type === "definition") labels.set(node.identifier, this.sliceSerialize(token));
        },
      },
    }],
  });
  return labels;
}

/** Parse an installed output and collect its link, image, and definition targets. */
export function readInstallMarkdown(content: string, parseCache?: MarkdownParseCache): ParsedInstallMarkdown {
  const nodes = [...walk(parseAuditMarkdown(content, parseCache))];
  return { content, nodes, targets: nodes.flatMap((node) => "url" in node ? [node.url] : []) };
}

/** Report template tokens carried in link destinations and reference labels in the package text. */
export function sourceTokenProblems(content: string): Omit<InstallCheckDiagnostic, "path">[] {
  const pattern = /\{\{\w+\}\}/gu;
  const tokens = [...new Set(content.match(pattern))];
  if (tokens.length === 0) return [];

  const prefix = tokenMarkerPrefix(content);
  const markers = new Map(tokens.map((token) => [token, prefix + token.slice(2)]));
  const marked = content.replaceAll(pattern, (token) => markers.get(token) ?? token);
  const nodes = [...walk(parseAuditMarkdown(marked))];
  const hook = readHookLinks(marked);
  const targets = [
    ...nodes.flatMap((node) => "url" in node ? [node.url] : []),
    ...hook.targets.map(({ raw }) => raw),
  ];
  const labels = [
    ...nodes.flatMap((node) => "label" in node && typeof node.label === "string" ? [node.label] : []),
    ...hook.definitions.map(({ raw }) => raw),
    ...hook.references.map(({ raw }) => raw),
    ...probeFullReferenceLabels(marked, prefix),
  ];
  return [...markers].flatMap(([token, marker]) => [
    ...(targets.some((target) => target.includes(marker)) ? [targetTokenProblem(token)] : []),
    ...(labels.some((label) => label.includes(marker)) ? [labelTokenProblem(token)] : []),
  ]);
}

function tokenMarkerPrefix(content: string): string {
  // Mark the opening braces without lengthening the label or mistaking decoded entities for substitutions.
  for (let code = 0xf0000; code <= 0xffffd; code++) {
    const prefix = String.fromCodePoint(code);
    if (!content.includes(prefix)) return prefix;
  }
  let prefix = "\uE000\uE000";
  while (content.includes(prefix)) prefix += "\uE000";
  return prefix;
}

function probeFullReferenceLabels(content: string, prefix: string): string[] {
  // An undefined full reference can be split across several inline nodes or lines.
  // Supply potential token-bearing labels and let the parser recognize full references.
  const candidates = new Set<string>();
  for (const match of content.matchAll(/\[((?:\\[\s\S]|[^\][\\]){1,999})\]/gu)) {
    const label = match[1];
    if (label?.includes(prefix) === true) candidates.add(label);
  }
  if (candidates.size === 0) return [];
  const placeholders = [...candidates].map((label) => `[${label}]: #`).join("\n");
  return [...walk(parseAuditMarkdown(`${content}\n\n${placeholders}`))].flatMap((node) => {
    if (node.type !== "linkReference" && node.type !== "imageReference") return [];
    return node.referenceType === "full" && typeof node.label === "string" ? [node.label] : [];
  });
}

function targetTokenProblem(token: string): Omit<InstallCheckDiagnostic, "path"> {
  return {
    code: "token-in-link-target",
    message: `link target carries the token ${token}`,
    remedy: "Write the target without the token.",
  };
}

function labelTokenProblem(token: string): Omit<InstallCheckDiagnostic, "path"> {
  return {
    code: "token-in-reference-label",
    message: `reference label carries the token ${token}`,
    remedy: "Write the usage and definition labels as the same plain text, without the token.",
  };
}

/** Find the usages that only resolve when a removed definition is put back. */
export function undefinedReferences(
  { content: body, nodes }: ParsedInstallMarkdown,
  sourceContent: string,
): Omit<InstallCheckDiagnostic, "path">[] {
  if (body === sourceContent) return [];
  const present = definitions(nodes);
  const missing = [...sourceDefinitions(sourceContent)].filter(([identifier]) => !present.has(identifier));
  if (missing.length === 0) return [];

  const placeholders = missing.map(([, label]) => `${label}: #`).join("\n");
  const augmented = [...walk(parseAuditMarkdown(`${body}\n\n${placeholders}`))];
  // The parser discards a leading byte-order mark before assigning positions.
  const end = body.length - Number(body.startsWith("\uFEFF"));
  const appended = definitions(augmented.filter((node) => (node.position?.start.offset ?? -1) > end));
  if (missing.some(([identifier]) => !appended.has(identifier))) {
    return [{
      code: "open-rendered-block",
      message: "Output ends inside a block the rendering left open.",
      remedy: "Keep the block's opening and closing lines on the same side of every arc:if line.",
    }];
  }
  return augmented.flatMap((node) => {
    if (node.type !== "linkReference" && node.type !== "imageReference") return [];
    if (!appended.has(node.identifier)) return [];
    return [undefinedReference(node.label ?? node.identifier)];
  });
}
