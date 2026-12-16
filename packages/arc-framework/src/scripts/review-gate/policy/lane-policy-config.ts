/** Configured source order and pass ceiling for one review lane. */

import type { ConfigSettings } from "../../../lib/config/schema.js";

/** Parse one bracketed or bare comma-separated review-source setting without reordering it. */
export function parseReviewSourceIds(value: string | undefined): readonly string[] {
  if (value === undefined || value.trim() === "") return [];
  const trimmed = value.trim();
  const startsList = trimmed.startsWith("[");
  const endsList = trimmed.endsWith("]");
  if (startsList !== endsList) throw new Error("review source list must use matched brackets");
  const list = startsList ? trimmed.slice(1, -1) : trimmed;
  if (list.trim() === "") return [];
  return list.split(",").map((sourceId) => sourceId.trim()).filter((sourceId) => sourceId !== "");
}

/** One lane's configured source order and pass ceiling. */
export interface LanePolicyConfig {
  readonly sources: readonly string[];
  readonly maxPasses: number;
}

/** Preserve the configured standard source order, which determines reservation rank. */
export function resolveConfiguredLanePolicy(input: {
  lane: "standard";
  settings: Pick<ConfigSettings, "review.standard_sources" | "review.standard_max_passes">;
}): LanePolicyConfig {
  return {
    sources: parseReviewSourceIds(input.settings["review.standard_sources"]),
    maxPasses: Number(input.settings["review.standard_max_passes"]),
  };
}
