/** the ask of a break-out, composed from its entry in the log alone, so that any session can put it to a person again */
import type { AutonomyStop } from "../store/kinds/autonomy-log/index.js";
import type { GrantState } from "./standing.js";
import { composeStopReport, type StopFacts } from "./stop-report.js";

/** a stop that something found makes, at every level */
export type BreakOutStop = Extract<AutonomyStop, { kind: "break-out" }>;

/**
 * compose a break-out's whole ask, the same whoever raised it
 * @param stop - the break-out as its entry holds it
 * @param state - what has become of the grant, which says where a yes leads
 */
export function composeBreakOut({ reason, recommendation, overlap }: BreakOutStop, state: GrantState["state"], facts: StopFacts): string {
  const asks = recommendation === undefined ? "Shall the work go on?" : "Do you approve what is recommended above?";
  return composeStopReport({ ...facts, finding: { found: reason, ...recommendation === undefined ? {} : { recommendation }, ...overlap === undefined ? {} : { overlap } },
    question: `${asks} ${afterYes(state)}${overlap === undefined ? "" : " The run does not stop again for a path listed under Overlap in that same work."} You can also ask for something else, or end the run.` });
}

/** say where a yes leads, by what has become of the grant, for every ask that leaves the grant as it is */
export function afterYes(state: GrantState["state"]): string {
  if (state === "in-force") return "On a yes the run goes on under the same grant, to the merge ask.";
  if (state === "none") return "On a yes the work goes on, at the stops it has with no grant.";
  return "The grant itself waits for your answer too, so nothing is released by a yes to this alone.";
}
