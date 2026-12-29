/**
 * the commit message for an approved fix round, in the project's commit format.
 *
 * the body records the approved disposition set and each finding's fate, and names the criteria fixes the same
 * approval released; the `Context:` footer names the task list, or the standalone anchor outside a design unit, with
 * `(code review)`. The subject is composed from the fixes and is the author's to sharpen.
 *
 * @module
 */
const WIDTH = 72;
const SUBJECT_PREFIX = "fix: ";

interface FixedFinding {
  findingId: string;
  title?: string;
  disposition: "fix" | "defer" | "reject";
  verifiedSeverity: string | null;
  sourceVerification: "verified" | "not-supported";
  rationale: string;
}

function lowerFirst(text: string): string {
  // an acronym or a name keeps its case
  return /^[A-Z][a-z]/u.test(text) ? `${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
}

/** wrap one bullet at the commit body's width, continuing under its text */
function bullet(text: string): string[] {
  const words = `- ${text.replace(/\s+/gu, " ").trim()}`.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line !== "" && line.length + 1 + word.length > WIDTH) {
      lines.push(line);
      line = `  ${word}`;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  return [...lines, line];
}

/** one code fix names its title; any other release counts its fixes, since a criteria fix has no title */
function subject(codeTitles: readonly string[], criteriaFixes: number): string {
  const [only] = codeTitles;
  const single = only === undefined || codeTitles.length > 1 || criteriaFixes > 0 ? undefined : `${SUBJECT_PREFIX}${lowerFirst(only)}`;
  if (single !== undefined && single.length <= WIDTH) return single;
  const count = Math.max(codeTitles.length + criteriaFixes, 1);
  return `${SUBJECT_PREFIX}apply ${String(count)} approved review ${count === 1 ? "fix" : "fixes"}`;
}

/** compose the release's commit message from what the approval released */
export function reviewFixCommitMessage(input: {
  context: string;
  dispositionSet?: { dispositionSetId: string; findings: readonly FixedFinding[] };
  criteria?: { pass: number; findingIds: readonly string[] };
}): string {
  const { dispositionSet, criteria } = input;
  const codeFixes = (dispositionSet?.findings ?? []).filter(finding => finding.disposition === "fix")
    .map(finding => finding.title ?? finding.findingId);
  const body = [
    ...(dispositionSet === undefined ? [] : [`Review disposition set: ${dispositionSet.dispositionSetId}`,
      ...dispositionSet.findings.flatMap(finding => bullet(`${finding.findingId}: ${finding.sourceVerification === "verified"
        ? finding.verifiedSeverity ?? "unrated" : "not-supported"} / ${finding.disposition} — ${finding.rationale}`))]),
    ...(criteria === undefined ? [] : [`Criteria pass ${String(criteria.pass)}:`,
      ...criteria.findingIds.flatMap(findingId => bullet(`${findingId}: criteria / fix`))]),
  ];
  return [subject(codeFixes, criteria?.findingIds.length ?? 0), "", ...body, "", `Context: ${input.context} (code review)`].join("\n");
}
