/** collect the categories as reports, mapping and planning become available */

import { comeDownItems, type ComeDownInput } from "./come-down.js";
import type { FirstDerivationCause, FirstDerivationListing } from "./first-derivation.js";
import type { DerivationLists } from "./output-lists.js";
import type { Listed } from "./plan.js";
import type { DerivationReading } from "./reading.js";
import type { ReviewedLimits } from "./reviewed-limits.js";
import type { RowMapping } from "./row-mapping.js";
import { readCaseStops, readStopEvidence, type HeldCase } from "./stops.js";

/** collect listings independent of the source and the plan */
export function reportLists(reading: DerivationReading): DerivationLists & { readonly held: readonly HeldCase[] } {
  const { held, listedRunErrors, listed } = readStopEvidence(reading);
  return { held, runErrors: listedRunErrors, ...listed.length === 0 ? {} : { reached: { stopLimits: listed } } };
}

type PlanItem = FirstDerivationListing | FirstDerivationCause;

const planCategory = {
  "class-over-ceiling": "conflicts",
  "pair-out-of-order": "conflicts",
  "factor-rejected": "conflicts",
  "factor-withheld": "conflicts",
  "raise-withheld": "conflicts",
  "default-case": "defaults",
  "too-slow": "conflicts",
  "below-floor": "conflicts",
  "pair-cycle": "conflicts",
  "source-unwritten": "unmapped",
  "site-over-ceiling": "conflicts",
  "pair-over-ceiling": "conflicts",
  "unwritten-over-ceiling": "conflicts",
} satisfies Readonly<Record<PlanItem["kind"], "conflicts" | "defaults" | "unmapped">>;

/** update the categories that a plan produces, keeping the already mapped rows */
export function collectPlanLists(lists: DerivationLists, mapping: RowMapping, planned: readonly PlanItem[],
  edits: readonly unknown[] = []): void {
  lists.unmapped = [...mapping.listings, ...planned.filter(item => planCategory[item.kind] === "unmapped"), ...edits];
  lists.conflicts = planned.filter(item => planCategory[item.kind] === "conflicts");
  lists.defaults = planned.filter(item => planCategory[item.kind] === "defaults");
}

/** add the case-stop listings that depend on the final plan to the report evidence */
export function collectCaseStopLists(lists: DerivationLists, reading: DerivationReading, margin: number,
  declarations: ReviewedLimits["declarations"], planned: readonly FirstDerivationListing[]): void {
  const listed = planned.filter((item): item is Extract<Listed, { kind: "too-slow" | "default-case" }> =>
    item.kind === "too-slow" || item.kind === "default-case");
  const cases = readCaseStops({ ...reading, margin, declarations, plan: { listed } });
  lists.hangs = cases.flagged;
  lists.stopLimits = [...lists.reached?.stopLimits ?? [], ...cases.listed.filter(item => item.kind !== "too-slow")];
  delete lists.reached?.stopLimits;
  lists.conflicts = [...lists.conflicts ?? [], ...cases.listed.filter(item => item.kind === "too-slow")];
}


/** complete the come-down category once the run's final table and classes are known */
export function collectComeDownList(lists: DerivationLists, input: ComeDownInput): void {
  lists.comeDown = comeDownItems(input);
}
