/** whether a moved section's text reached its target */
import { canonicalDigest } from "../kernel/canonical/canonical-json.js";
import { v3DecomposeUnitText, type V3DecomposeContentUnit } from "../work-unit/decompose-content.js";
import type { CutMap } from "./cut-map-schema.js";

type Locator = CutMap["machine"]["sourceUnits"][number]["sourceLocator"];

/** a section with every section of its file, which hold its subsections */
export interface ScannedSection { units: readonly V3DecomposeContentUnit[]; unit: V3DecomposeContentUnit }

/** name a section by its heading and file, as a message shows it */
export function describeSection(locator: Locator): string {
  if (locator.kind === "whole-file") return locator.artifact;
  return locator.kind === "preamble" ? `the opening of ${locator.artifact}`
    : `"${"#".repeat(locator.level)} ${locator.headingSource}" in ${locator.artifact}`;
}

/**
 * look for text of its own at a target heading or under it. A member starts as a copy of the origin, so what that copy
 * brought to the heading is not the moved section's text, unless it is the same section.
 * @param source - the origin's section
 * @param target - the section at its target
 * @param copied - what the member's copy brought to the target, when that is another section
 * @param others - the headings in the target's file that other sections were sent to, whose text is not this one's
 */
export function sectionArrived(source: ScannedSection, target: ScannedSection, copied?: ScannedSection, others: readonly Locator[] = []): boolean {
  if (v3DecomposeUnitText(source.unit) === "") return true;
  const brought = new Set(copied === undefined ? [] : textsUnder(copied));
  return textsUnder(target, new Set(others.map(canonicalDigest))).some(text => !brought.has(text));
}

/** the text of a section and of each subsection under it, leaving out the empty ones and those of other sections */
function textsUnder({ units, unit }: ScannedSection, others: ReadonlySet<string> = new Set()): string[] {
  const texts = [v3DecomposeUnitText(unit)], level = headingLevel(unit);
  let other: number | undefined;
  for (const next of units.slice(units.indexOf(unit) + 1)) {
    const depth = headingLevel(next);
    if (depth <= level) break;
    if (other !== undefined && depth > other) continue;
    other = others.has(canonicalDigest(next.locator)) ? depth : undefined;
    if (other === undefined) texts.push(v3DecomposeUnitText(next));
  }
  return texts.filter(text => text !== "");
}

/** an opening holds no subsections, so it ranks with the deepest heading */
function headingLevel({ locator }: V3DecomposeContentUnit): number {
  return locator.kind === "section" ? locator.level : 6;
}
