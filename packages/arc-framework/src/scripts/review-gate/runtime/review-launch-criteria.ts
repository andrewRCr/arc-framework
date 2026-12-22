/** bind caller marks to the parsed success criteria of the exact task list */
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { digestBytes } from "../../../lib/kernel/index.js";
import type { ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { ReviewLaunchCriterion, ReviewLaunchCriterionIdentity, ReviewLaunchMark } from "../../../lib/store/kinds/review/launch/criteria.js";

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

/** refuse a launch whose criterion evidence cannot be established */
export function invalidCriteria(condition: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition,
    { text: "Resolve the exact Success Criteria in the sized task list and provide one mark with evidence per criterion." });
}

function identifyCriterion(item: MarkdownNode & { checked?: boolean | null }, headingPath: string[], ordinal: number): ReviewLaunchCriterionIdentity {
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

/** identify the criteria of a specific task-list version */
export function identifyCriteria(content: string): ReviewLaunchCriterionIdentity[] {
  const ast = fromMarkdown(content, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  const headings: CriterionHeading[] = [];
  const result: ReviewLaunchCriterionIdentity[] = [];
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

type DesignNode = ReturnType<typeof fromMarkdown>["children"][number];

function designCriteriaSections(nodes: readonly DesignNode[]): Set<string> {
  const sections = new Set<string>();
  const headings: CriterionHeading[] = [];
  for (const node of nodes) {
    if (node.type === "paragraph" && compactText(node).startsWith("Success Criteria:")) sections.add("Success Criteria");
    if (node.type !== "heading") continue;
    while ((headings.at(-1)?.depth ?? 0) >= node.depth) headings.pop();
    headings.push({ depth: node.depth, title: compactText(node), count: 0 });
    const root = headings.findIndex(heading => heading.title === "Success Criteria");
    if (root >= 0) sections.add(headings.slice(root).map(heading => heading.title).join(" > "));
  }
  return sections;
}

function criterionSupersessions(children: readonly DesignNode[]): { id: string; reference: string }[] {
  const start = children.findIndex(node => (node.type === "heading" && compactText(node) === "Amendments")
    || (node.type === "paragraph" && compactText(node) === "Amendments:"));
  if (start < 0) return [];
  const rows: { id: string; reference: string }[] = [];
  for (const node of children.slice(start + 1)) {
    if (node.type === "heading") break;
    if (node.type !== "list") continue;
    for (const item of node.children) {
      const row = /^(A[1-9]\d*)\s+—.*?\bSupersedes:\s+(.+?)\.\s+Trigger:/u.exec(compactText(item));
      if (row?.[1] !== undefined && row[2] !== undefined && /^(?:\u00a7 )?Success Criteria(?: >|\s+¶|$)/u.test(row[2])) {
        rows.push({ id: row[1], reference: row[2] });
      }
    }
  }
  return rows;
}

/** read criterion supersession references and possible design-side loci */
export function readDesignCriterionReferences(content: string): {
  sections: ReadonlySet<string>; supersessions: { id: string; reference: string }[];
} {
  const { children } = fromMarkdown(content);
  return { sections: designCriteriaSections(children), supersessions: criterionSupersessions(children) };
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

/** stop admission while an author mark still identifies an unmet criterion */
export function requireMetCriteriaMarks(marks: readonly ReviewLaunchMark[]): void {
  const unmet = marks.find(mark => mark.state === "[ ]");
  if (unmet === undefined) return;
  throw new ReviewOwnerSelectionError("invalid-input", `Criterion ${unmet.locus} is unmet (${unmet.evidence}).`,
    { text: "Fix the gap, size the current head, re-mark the criterion with evidence, then retry the launch." });
}


/** confirm explicit text identities and keep only the author's judgment for the existing mark binder */
export function confirmReviewLaunchMarks(content: string, request: ReviewLaunchRequest): ReviewLaunchMark[] {
  const { sizedAt, marks } = request;
  requireMetCriteriaMarks(marks);
  if (marks.length === 0 || (sizedAt !== undefined && marks.every(mark => mark.digest === undefined))) return marks;
  const digests = new Map(identifyCriteria(content).map(criterion => [criterion.locus, criterion.digest]));
  return marks.map(({ digest, ...mark }) => {
    const current = digests.get(mark.locus);
    if (digest === undefined && sizedAt === undefined) {
      throw new ReviewOwnerSelectionError("invalid-input", `Criterion ${mark.locus} has a mark without a criterion digest or a sizedAt binding.`,
        { text: "Re-mark the current criterion and supply its text digest, or size the current task list before re-marking and supply sizedAt." });
    }
    if (digest !== undefined && digest !== current) {
      throw new ReviewOwnerSelectionError("invalid-input",
        `Criterion ${mark.locus} changed since it was marked. Marked digest ${digest}, observed ${current ?? "no criterion at that locus"}.`,
        { text: "Re-mark the current criterion with its digest and evidence, then retry the launch." });
    }
    return mark;
  });
}
