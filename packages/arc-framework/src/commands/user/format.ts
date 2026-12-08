import type { UserSaveResult } from "./types.js";

/**
 * Build user-facing summary for a save result.
 *
 * @param result - Save result
 * @returns Formatted message for terminal display
 */
export function buildSaveSummary(result: UserSaveResult): string {
  const lines: string[] = [];
  lines.push(`Saved ${result.fileCount} file(s) to user notes on ${result.commit}`);
  lines.push(`Identity: ${result.identity}`);

  if (result.warnings.length > 0) {
    lines.push("");
    lines.push("Skipped files:");
    for (const w of result.warnings) {
      lines.push(`  - ${w.path} (${w.detail})`);
    }
  }

  if ((result.bookkeepingWarnings?.length ?? 0) > 0) {
    lines.push("");
    lines.push("Warnings:");
    for (const warning of result.bookkeepingWarnings ?? []) {
      lines.push(`  - ${warning}`);
    }
  }

  return lines.join("\n");
}

/** Whether a save result has details worth surfacing beyond the success line. */
export function hasSaveWarnings(result: UserSaveResult): boolean {
  return result.warnings.length > 0 || (result.bookkeepingWarnings?.length ?? 0) > 0;
}
