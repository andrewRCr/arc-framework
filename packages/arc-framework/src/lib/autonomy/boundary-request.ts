/** what a session hands to a boundary: the JSON request of `arc autonomy boundary`, which holds only what ARC can't read for itself */
import { fromMarkdown } from "mdast-util-from-markdown";
import { z } from "zod";
import type { KernelRegistry } from "../kernel/index.js";
import { refuse, type RunRefusal } from "./run-refusal.js";

/** the registered name of a boundary's request */
export const AUTONOMY_BOUNDARY_REQUEST_SCHEMA_ID = "autonomy-boundary-request";

const text = z.string().trim().min(1);

/** what the session ran, what the change now does, and the result that its act came from */
export const AutonomyBoundaryRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  checks: z.array(z.strictObject({ name: text, result: z.enum(["passed", "failed", "not-run"]), detail: text.optional() })).optional()
    .describe("How each check of this change ended."),
  changed: text.optional().describe("The changed behavior as its own output and not a description of it, in Markdown with every code fence closed."),
  result: z.record(z.string(), z.json()).optional()
    .describe("At publish and merge, the whole act-ready result that arc review resolve gave for that act. A merge's has its supplied members filled in."),
});
/** what a session hands to a boundary */
export type AutonomyBoundaryRequest = z.infer<typeof AutonomyBoundaryRequestSchema>;

/** register the request, so that it can be looked up by its name */
export function registerAutonomyBoundarySchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(AutonomyBoundaryRequestSchema, { id: AUTONOMY_BOUNDARY_REQUEST_SCHEMA_ID, version: 1, migrationPosture: "strict-current", authored: "request" });
  return registry;
}

/** a block that runs on past the end of its text, and the line that closes it */
export interface OpenBlock { readonly what: "a code fence" | "an HTML block"; readonly closer: string }

type MarkdownNode = ReturnType<typeof fromMarkdown> | ReturnType<typeof fromMarkdown>["children"][number];
const AFTER = "AFTER";

/**
 * find a block that a text leaves open. a fence inside a list or a quote counts too: it hides nothing by the letter of
 * Markdown, and a reader that is less exact still loses what follows
 */
export function findOpenBlock(source: string): OpenBlock | null {
  const body = source.trimEnd(), tree = fromMarkdown(`${body}\n\n${AFTER}`), last = tree.children.at(-1), lastText = textOf(body, last);
  // what comes after the text has to stand as a paragraph of its own
  if (last?.type === "html") return { what: "an HTML block", closer: closerOfHtml(lastText) };
  const fence = last?.type === "code" ? openingOf(lastText) : findOpenFence(tree, body);
  return fence === null ? null : { what: "a code fence", closer: fence };
}

function textOf(body: string, node: MarkdownNode | undefined): string { return body.slice(node?.position?.start.offset ?? 0, node?.position?.end.offset); }
function openingOf(block: string): string | null { return /^(?:`{3,}|~{3,})/u.exec(block)?.[0] ?? null; }

function findOpenFence(node: MarkdownNode, body: string): string | null {
  if (node.type === "code") {
    const block = textOf(body, node), opening = openingOf(block);
    return opening === null || isClosed(block, opening) ? null : opening;
  }
  if (!("children" in node)) return null;
  for (const child of node.children) {
    const found = findOpenFence(child, body);
    if (found !== null) return found;
  }
  return null;
}

/** whether a fenced block's last line closes it. a quote's own mark can stand in front of it */
function isClosed(block: string, opening: string): boolean {
  const lines = block.split(/\r\n?|\n/u), last = (lines.at(-1) ?? "").replace(/^[\s>]*/u, "").trimEnd();
  return lines.length > 1 && /^(?:`+|~+)$/u.test(last) && last.startsWith(opening);
}

const HTML_CLOSERS: readonly (readonly [opening: RegExp, closer: string])[] = [[/^<!--/u, "-->"], [/^<\?/u, "?>"], [/^<!\[CDATA\[/u, "]]>"], [/^<![a-z]/iu, ">"]];
function closerOfHtml(block: string): string {
  return HTML_CLOSERS.find(([opening]) => opening.test(block))?.[1] ?? `</${/^<([a-z]+)/iu.exec(block)?.[1] ?? "pre"}>`;
}

/** refuse a request whose text would hide the rest of the report, and say what to close */
export function refuseOpenText({ changed }: AutonomyBoundaryRequest): RunRefusal | null {
  const open = changed === undefined ? null : findOpenBlock(changed);
  return open === null ? null : refuse("open-text", `\`changed\` leaves ${open.what} open, which would hide the rest of the report from the person.`,
    `Close it with ${open.closer} on a line of its own, then retry. Nothing was written.`);
}
