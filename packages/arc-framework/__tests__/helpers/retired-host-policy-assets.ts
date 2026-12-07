/** Template-root paths excluded from installations and package shipments. */
export const RETIRED_HOST_POLICY_ASSETS = [
  "reference/templates/arc/merge-gate/README.md",
  "reference/templates/arc/merge-gate/CODEOWNERS",
  "system/workflows/arc/supplemental/setup-merge-gate.md",
  "system/.internal/scripts/confirm-live-change-pair.sh"
] as const;
