/** project coded causes from source-verified findings and explicit approvals */
import type { DispositionReportItem } from "../core/disposition-records.js";
import type { ReviewCauseRecurrence, ReviewMaterialCause } from "../core/review-cause-facts.js";

interface CodeLook {
  producerId: string;
  findings: readonly DispositionReportItem[];
  restarts: readonly string[];
  completePass: boolean;
}

type Occurrence = ReviewMaterialCause["looks"][number];

function groupLook(look: CodeLook): Map<string, { all: Occurrence; material: Occurrence }> {
  const grouped = new Map<string, { all: Occurrence; material: Occurrence }>();
  for (const finding of look.findings) {
    if (finding.sourceVerification !== "verified" || finding.cause === undefined) continue;
    const occurrence = grouped.get(finding.cause) ?? {
      all: { producerId: look.producerId, findingIds: [] },
      material: { producerId: look.producerId, findingIds: [] },
    };
    occurrence.all.findingIds.push(finding.findingId);
    if (finding.verifiedSeverity !== "minor") occurrence.material.findingIds.push(finding.findingId);
    grouped.set(finding.cause, occurrence);
  }
  return grouped;
}

function addMaterial(counts: Map<string, Occurrence[]>, cause: string, occurrence: Occurrence): void {
  if (occurrence.findingIds.length === 0) return;
  const history = counts.get(cause) ?? [];
  history.push(occurrence);
  counts.set(cause, history);
}

/** keep active consecutive streaks and an independent series of material occurrences since each reset */
export function projectReviewCauseHistory(looks: readonly CodeLook[]): {
  recurrenceStops: ReviewCauseRecurrence[];
  materialOccurrences: ReviewMaterialCause[];
} {
  const material = new Map<string, Occurrence[]>();
  let consecutive = new Map<string, Occurrence[]>();
  for (const look of looks) {
    // a fix's read that does not draw a cause leaves its streak standing, since approving a repair restarts no count;
    // a complete pass where a cause carries no key ends its streak, and the session counts what it recognizes there
    const grouped = groupLook(look);
    const next = look.completePass ? new Map<string, Occurrence[]>() : new Map(consecutive);
    for (const [cause, occurrence] of grouped) {
      const streak = consecutive.get(cause) ?? [];
      if (streak.length < 3) streak.push(occurrence.all);
      next.set(cause, streak);
      addMaterial(material, cause, occurrence.material);
    }
    // the Owner's decision follows the look that asked for it
    for (const cause of look.restarts) {
      material.delete(cause);
      next.delete(cause);
    }
    consecutive = next;
  }
  const recurrenceStops = [...consecutive].sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([cause, [first, second, third]]) => first === undefined || second === undefined || third === undefined
      ? [] : [{ cause, looks: [first, second, third] as [Occurrence, Occurrence, Occurrence] }]);
  return { recurrenceStops, materialOccurrences: [...material].map(([cause, history]) => ({ cause, looks: history })) };
}
