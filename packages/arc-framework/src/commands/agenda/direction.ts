/** the project's order at a session's start: informational surfaces, none of which stops one */
import { readSessionDirection, type DirectionLine, type FirstUnit, type SessionDirection } from "../../lib/direction/session.js";
import type { Store } from "../../lib/store/contract.js";
import type { Probe } from "../status.js";
import { safeProbe, toProbe } from "../status/result-composition.js";
import type { OrientationSurface } from "./orientation.js";
import { renderDegradedSlot } from "./render.js";

/** show what a session's envelope holds of the order: its lines, the units it puts first, or the slot's own failure. nothing
 * when the envelope has no such slot. */
export function compileDirectionOrientation(slot: Probe<SessionDirection> | undefined): OrientationSurface[] {
  if (slot === undefined) return [];
  if (!slot.ok) {
    const failure = renderDegradedSlot("direction", slot);
    return failure === null ? [] : [{ id: "degraded-slot", steps: [failure], informational: true }];
  }
  const { lines, first } = slot.value;
  return [...lines.length === 0 ? [] : [showDirection(lines.map(describeLine).join("\n"))],
    ...first.length === 0 ? [] : [show("direction-first", ["**First in the order, not started:**", ...first.map(describeUnit)].join("\n"))]];
}

/** offer to add the design unit that a start names when no entry of the order names it. the start asks the order itself,
 * because the envelope's slot answers for the checkout that the session runs in.
 * @param store - the project's store
 * @param unit - the current name of the unit to start
 * @returns the offer, or why the order cannot say. nothing for a unit that an entry names, and for a project with no order.
 */
export async function compileStartDirection(store: Pick<Store, "read">, unit: string): Promise<OrientationSurface[]> {
  const slot = toProbe(await safeProbe("direction", () => readSessionDirection(store, unit)));
  if (!slot.ok) return compileDirectionOrientation(slot);
  return (slot.value?.lines ?? []).flatMap(line => line.kind === "entry" ? [] : [showDirection(line.kind === "failed" ? describeLine(line)
    : `Direction · \`${unit}\` is in no entry of the project's order, and \`arc route --to project-direction\` adds one.`)]);
}

function showDirection(text: string): OrientationSurface { return show("direction", text); }

function show(surface: string, text: string): OrientationSurface {
  return { id: surface, steps: [{ type: "render", surface, text }], informational: true };
}

function describeUnit({ unit, place, title, reason }: FirstUnit): string {
  return [`- \`${unit}\``, `#${place}`, title, ...reason === null ? [] : [reason]].join(" · ");
}

function describeLine(line: DirectionLine): string {
  if (line.kind === "failed") return `Direction · ${line.condition} ${line.remedy.text}`;
  if (line.kind === "unnamed") return `Direction · \`${line.unit}\` is in no entry of the project's order.`;
  const { place, entries, title, reason, others } = line;
  return ["Direction", `#${place} of ${entries}`, title, ...reason === null ? [] : [reason],
    ...others === 0 ? [] : [others === 1 ? "1 other entry names it." : `${others} other entries name it.`]].join(" · ");
}
