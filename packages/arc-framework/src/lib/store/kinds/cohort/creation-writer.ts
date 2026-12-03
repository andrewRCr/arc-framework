/** Creation of cohort identity and optional member coordination from the canonical template. */
import { SlugSchema, type Slug } from "../../../kernel/index.js";
import { proseAtoms } from "../../../markdown/prose-tokens.js";
import { readDesignPurpose } from "../design/index.js";

const PURPOSE_LABEL = "**Purpose:** ";
const COHORT_WRAP_COLUMN = 120;

/** One authored member section, preserved in its supplied order. */
export interface CohortMemberSection { readonly slug: Slug; readonly body: string }

/** Create a cohort document from the template's identity floor.
 * @param template - Canonical cohort template text.
 * @param cohort - Canonical one- or two-segment cohort path.
 * @param purpose - Authored Purpose, or undefined for the incomplete sentinel.
 * @param members - Optional member headings and their authored bodies.
 * @returns Created content, or null for an invalid path or a drifted template.
 */
export function writeCohortDocument(template: string, cohort: string, purpose?: string, members: readonly CohortMemberSection[] = []): string | null {
  const source = template.replaceAll("\r\n", "\n");
  const heading = "# Cohort: `{cohort-name}`\n";
  const parentStart = source.indexOf("**Parent:**");
  const purposeStart = source.indexOf("**Purpose:** {");
  if (!source.startsWith(heading) || parentStart < heading.length || purposeStart <= parentStart) return null;
  const segments = cohort.split("/");
  if (segments.length > 2 || !segments.every((segment) => SlugSchema.safeParse(segment).success)) return null;
  const leaf = segments.at(-1);
  if (leaf === undefined) return null;
  const identity = source.slice(heading.length, parentStart);
  const parent = segments.length === 2 ? `**Parent:** \`${segments[0]}\`\n\n` : "";
  const floor = `# Cohort: \`${leaf}\`\n${identity}${parent}${wrapPurpose(purpose ?? "—")}\n\n---\n`;
  if (members.length === 0) return floor;
  const sections = members.map(({ slug, body }) => `### \`${slug}\`\n\n${body}`).join("\n\n");
  return `${floor}\n## Members\n\n${sections}\n\n---\n`;
}

function wrapPurpose(purpose: string): string {
  const original = PURPOSE_LABEL + purpose;
  if (original.split(/\r?\n/u).every(line => line.length <= COHORT_WRAP_COLUMN)) return original;

  let wrapped = PURPOSE_LABEL;
  let column = PURPOSE_LABEL.length;
  let previousEnd = 0;
  for (const atom of proseAtoms(purpose)) {
    const gap = purpose.slice(previousEnd, atom.start);
    const firstLine = atom.text.split(/\r?\n/u)[0] ?? "";
    const canBreak = gap === " " && previousEnd > 0 && !wrapped.endsWith("\\");
    const separator = canBreak && column + gap.length + firstLine.length > COHORT_WRAP_COLUMN ? "\n" : gap;
    const chunk = separator + atom.text;
    wrapped += chunk;
    const lastNewline = chunk.lastIndexOf("\n");
    column = lastNewline < 0 ? column + chunk.length : chunk.length - lastNewline - 1;
    previousEnd = atom.end;
  }
  wrapped += purpose.slice(previousEnd);

  // A new line can turn authored text into a Markdown block or another field.
  return readDesignPurpose(wrapped) === readDesignPurpose(original) ? wrapped : original;
}
