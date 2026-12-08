/** Build the terminal reports for a completed or previewed reconfiguration. */

import type { DryRunResult, ReconfigureResult } from "../commands/reconfigure.js";
import { checkBootstrapSummary } from "../lib/checks/bootstrap.js";
import { formatReclassificationReport } from "../lib/manifest/reclassification-report.js";

interface ReportLine {
  level: "info" | "warn";
  text: string;
}

/** Format a completed reconfiguration, marking conflicts as warnings. */
export function formatReconfigurationReport(result: ReconfigureResult): ReportLine[] {
  const counts = [
    [result.updated, "updated"],
    [result.added.length, "added"],
    [result.removed.length, "removed"],
    [result.unchanged, "unchanged"],
    [result.skipped, "skipped"],
    [result.conflicts.length, "conflicts"],
  ] as const;
  const parts = counts.filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`);
  const lines: ReportLine[] = [];
  const info = (text: string): void => { lines.push({ level: "info", text }); };
  const pathSection = (heading: string, paths: readonly string[], level: ReportLine["level"]): void => {
    if (paths.length === 0) return;
    lines.push({ level, text: heading }, ...paths.map((path) => ({ level, text: `  .arc/${path}` })));
  };

  if (parts.length > 0) info(parts.join(", "));
  pathSection("Conflicts require manual resolution:", result.conflicts, "warn");
  pathSection("Kept for review (may contain your changes):", result.keptForReview, "info");
  for (const line of checkBootstrapSummary(result.checkBootstrap)) info(line);
  pathSection("Kept on disk (removed from ARC tracking):", result.keptByUser, "info");
  for (const line of formatReclassificationReport(result)) info(line);
  return lines;
}

/** Format the effects of a reconfiguration dry run. */
export function formatDryRunReport(result: DryRunResult): string[] {
  const lines: string[] = [];
  if (result.wouldAdd.length > 0) {
    lines.push(`Would add ${result.wouldAdd.length} file(s):`,
      ...result.wouldAdd.map((file) => `  + .arc/${file.outputPath}`));
  }
  if (result.wouldRemove.length > 0) {
    lines.push(`Would remove ${result.wouldRemove.length} file(s):`,
      ...result.wouldRemove.map((file) => `  - .arc/${file.outputPath} (${file.classification})`));
  }
  if (result.wouldMerge.length > 0) {
    lines.push(`Would re-render ${result.wouldMerge.length} file(s):`,
      ...result.wouldMerge.map((file) => `  ~ .arc/${file.outputPath}`));
  }
  lines.push(...formatReclassificationReport(result));
  return lines.length > 0 ? lines : ["Nothing would change."];
}
