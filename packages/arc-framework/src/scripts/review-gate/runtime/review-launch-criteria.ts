/** bind caller marks to the parsed success criteria of the exact task list */
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { digestBytes } from "../../../lib/kernel/index.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { ReviewLaunchCriterion, ReviewLaunchMark } from "../../../lib/store/kinds/review/launch/criteria.js";

type CriterionIdentity = Omit<ReviewLaunchCriterion, "state" | "evidence" | "deviation">;
type MarkdownNode = { type: string; children?: readonly MarkdownNode[]; value?: string; url?: string; alt?: string | null };
type CriterionHeading = { depth: number; title: string; count: number };
const blockTypes = new Set(["list", "listItem", "blockquote", "table", "tableRow"]);
const marker = /^\[[ xX~]\](?:\s+|$)/u;
const encoder = new TextEncoder();

function parsedText(node: MarkdownNode): string {
  const text = node.children?.map(parsedText).join(blockTypes.has(node.type) ? " " : "")
    ?? node.value ?? node.alt ?? (node.type === "break" ? " " : "");
  return node.url === undefined ? text : `${text} (${node.url})`;
}

function compactText(node: MarkdownNode): string {
  return parsedText(node).replace(/\s+/gu, " ").trim();
}

function invalidCriteria(condition: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition,
    { text: "Resolve the exact Success Criteria in the sized task list and provide one mark with evidence per criterion." });
}

function identifyCriterion(item: MarkdownNode & { checked?: boolean | null }, headingPath: string[], ordinal: number): CriterionIdentity {
  const locus = [...headingPath, ordinal].join(" > ");
  const text = compactText(item);
  if (typeof item.checked !== "boolean" && !marker.test(text)) {
    throw invalidCriteria(`Criterion ${locus} is missing its task-list checkbox.`);
  }
  const criterion = typeof item.checked === "boolean" ? text : text.replace(marker, "").trim();
  if (criterion.length === 0) throw invalidCriteria(`Criterion ${locus} has no text.`);
  return { locus, headingPath, ordinal, digest: digestBytes(encoder.encode(criterion)) };
}

function selectHeading(headings: CriterionHeading[], node: MarkdownNode & { depth: number }, found: boolean): boolean {
  while ((headings.at(-1)?.depth ?? 0) >= node.depth) headings.pop();
  const title = compactText(node);
  if (title === "Success Criteria" && found) throw invalidCriteria("The task list has more than one Success Criteria heading.");
  if (title === "Success Criteria" || headings.length > 0) headings.push({ depth: node.depth, title, count: 0 });
  return found || title === "Success Criteria";
}

function identifyCriteria(content: string): CriterionIdentity[] {
  const ast = fromMarkdown(content, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  const headings: CriterionHeading[] = [];
  const result: CriterionIdentity[] = [];
  let found = false;
  for (const node of ast.children) {
    if (node.type === "heading") found = selectHeading(headings, node, found);
    const heading = headings.at(-1);
    if (heading === undefined || node.type !== "list") continue;
    const path = headings.map(entry => entry.title);
    for (const item of node.children) result.push(identifyCriterion(item, path, ++heading.count));
  }
  if (!found) throw invalidCriteria("The task list has no Success Criteria heading.");
  return result;
}

/** compute criterion identities from source and require exactly one mark for each locus */
export function bindReviewLaunchCriteria(content: string, marks: readonly ReviewLaunchMark[]): ReviewLaunchCriterion[] {
  const criteria = identifyCriteria(content);
  const byLocus = new Map(marks.map(mark => [mark.locus, mark]));
  if (byLocus.size !== marks.length || byLocus.size !== criteria.length) {
    throw invalidCriteria("Criterion marks must cover every criterion exactly once.");
  }
  return criteria.map(criterion => {
    const mark = byLocus.get(criterion.locus);
    if (mark === undefined) throw invalidCriteria(`Criterion ${criterion.locus} has no mark.`);
    return { ...mark, ...criterion };
  });
}
