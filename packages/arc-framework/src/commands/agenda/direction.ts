/** the person's own order and the project's at a session's start: informational surfaces, none of which stops one */
import { readSessionDirection, type DirectionLine, type FirstUnit, type SessionDirection } from "../../lib/direction/session.js";
import type { Store } from "../../lib/store/contract.js";
import type { Probe } from "../status.js";
import { safeProbe, toProbe } from "../status/result-composition.js";
import type { OrientationSurface } from "./orientation.js";
import { renderDegradedSlot } from "./render.js";

/** show what a session's envelope holds of the two orders: their lines, the units they put first, or the slot's own failure.
 * nothing when the envelope has no such slot. */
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

/** offer to add the design unit that a start names when no entry of the project's order names it. the start asks the orders
 * itself, because the envelope's slot answers for the checkout that the session runs in.
 * @param store - the project's store
 * @param unit - the current name of the unit to start
 * @param identity - the person whose own order is asked too, or null for none
 * @returns the offer, and why an order cannot say. nothing for a unit that an entry names, and for a project with no order.
 */
export async function compileStartDirection(store: Pick<Store, "read">, unit: string, identity: string | null): Promise<OrientationSurface[]> {
  const slot = toProbe(await safeProbe("direction", () => readSessionDirection(store, unit, { identity })));
  if (!slot.ok) return compileDirectionOrientation(slot);
  return (slot.value?.lines ?? []).flatMap(line => line.kind === "entry" ? [] : [showDirection(line.kind === "failed" ? describeLine(line)
    : `Direction · \`${unit}\` is in no entry of the project's order, and \`arc route --to project-direction\` adds one.`)]);
}

function showDirection(text: string): OrientationSurface { return show("direction", text); }

function show(surface: string, text: string): OrientationSurface {
  return { id: surface, steps: [{ type: "render", surface, text }], informational: true };
}

function describeUnit({ unit, document, place, title, reason }: FirstUnit): string {
  return [`- \`${unit}\``, `#${place}${document === "personal" ? " in your direction" : ""}`, title, ...reason === null ? [] : [reason]].join(" · ");
}

/** what each document's line begins with */
const LINE_NAMES = { personal: "Your direction", project: "Direction" } as const;

function describeLine(line: DirectionLine): string {
  const name = LINE_NAMES[line.document];
  if (line.kind === "failed") return `${name} · ${line.condition} ${line.remedy.text}`;
  if (line.kind === "unnamed") return `${name} · \`${line.unit}\` is in no entry of the project's order.`;
  const { place, entries, title, reason, others } = line;
  return [name, `#${place} of ${entries}`, title, ...reason === null ? [] : [reason],
    ...others === 0 ? [] : [others === 1 ? "1 other entry names it." : `${others} other entries name it.`]].join(" · ");
}
