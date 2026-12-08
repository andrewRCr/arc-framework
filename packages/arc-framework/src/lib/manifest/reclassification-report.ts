/** Format the ownership decisions recorded in an install change plan. */

import type { FileChangePlan, HeldReclassification } from "./plan.js";

const heldReasons: Record<HeldReclassification["condition"], string> = {
  "copy-differs": "its copy differs from its recorded hash",
  "copy-missing": "its copy is missing",
  "no-recorded-hash": "its entry has no recorded hash",
};

/** List class changes and explain the claims held under their recorded classes. */
export function formatReclassificationReport({ reclassified, held }: Pick<FileChangePlan, "reclassified" | "held">): string[] {
  const changes = reclassified.length > 0
    ? ["File classification changed:", ...reclassified.map((change) => `  ${change}`)]
    : [];
  return [...changes, ...formatHeldReclassifications(held)];
}

function formatHeldReclassifications(held: readonly HeldReclassification[]): string[] {
  if (held.length === 0) return [];
  return [
    "Kept under their recorded class (the package now claims them with more ownership):",
    ...held.map(({ outputPath, recordedClass, claimedClass, condition }) =>
      `  .arc/${outputPath}: ${recordedClass}, claimed ${claimedClass} — ${heldReasons[condition]}`),
    "An update takes a held file over once its copy matches its recorded hash; otherwise taking it over needs a migration.",
  ];
}
