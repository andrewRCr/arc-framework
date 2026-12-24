/** whether a moved section's text reached its target */
import type { V3DecomposeContentUnit } from "../work-unit/decompose-content.js";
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
 */
export function sectionArrived(source: ScannedSection, target: ScannedSection, copied?: ScannedSection): boolean {
  if (sectionText(source.unit) === "") return true;
  const brought = new Set(copied === undefined ? [] : textsUnder(copied));
  return textsUnder(target).some(text => !brought.has(text));
}

/** the text of a section and of each subsection under it, leaving out the empty ones */
function textsUnder({ units, unit }: ScannedSection): string[] {
  const start = units.indexOf(unit), level = unit.locator.kind === "section" ? unit.locator.level : 6;
  const end = units.findIndex((next, index) => index > start && (next.locator.kind !== "section" || next.locator.level <= level));
  return units.slice(start, end === -1 ? undefined : end).map(sectionText).filter(text => text !== "");
}

/** a section's text without its heading, which an underlined heading spreads over two lines */
function sectionText({ locator, content }: V3DecomposeContentUnit): string {
  return (locator.kind === "whole-file" ? content : content.replace(/^.*(?:\r?\n {0,3}(?:-+|=+)[ \t]*(?=\r?\n|$))?/u, "")).trim();
}
