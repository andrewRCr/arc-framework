/** a suspended run with a stop and a decision owed, in short, as the surfaces that show one are given it */
import type { RunSummary } from "../../src/lib/autonomy/run-summary.js";

/** that run's summary. its words are not what the composer writes, so that a surface can only have got them from here. */
export const RUN_SUMMARY: RunSummary = {
  text: "a level · suspended\nOwed:\n- 11111111: `Why.`",
  state: "suspended", level: "merge-ready", run: { clone: "6f1ed002-ab59-4c5c-8d5a-3f0b2c1d4e5f", here: true }, changed: ["protection"],
  held: ["commit", "push"], owed: { stops: ["11111111"], decisions: ["22222222"], unread: 0 },
};
