import type { StoreLatencyRun } from "../../../src/lib/store/projection/latency-bounds.js";
import {
  requireAgendaResume, requireCurrentReconcile, requireCurrentUnit, requireInboxEntries, requireLocusRoster,
  requireProjectStatus, requireRestateCandidates,
} from "./cli-output-evidence.js";
import { requireBranchEvidence, requireCompleteStatePull } from "./cli-run-evidence.js";
import type { MeasuredStoreCli } from "./measure-cli.js";
import type { createProjectionTimingTemplates } from "./ref-projection-timing.js";
import { timingId } from "./ref-projection-timing.js";
import { TIMING_CURRENT_UNIT, timingLinkedUnits } from "./ref-projection-timing-checkouts.js";
import { timingInboxSeeds } from "./ref-projection-timing-workload.js";

export type TimingFixture = Awaited<ReturnType<typeof createProjectionTimingTemplates>>;
/** what a command's output check reads from the fixture, which either template builder supplies */
export type InvocationFixture = Pick<TimingFixture, "owners" | "counts">;

export interface Invocation {
  args: readonly string[];
  case: StoreLatencyRun["case"];
  sessionStart?: boolean;
  requireOutput: (run: MeasuredStoreCli, fixture: InvocationFixture, root: string) => void;
}

export const invocations: readonly Invocation[] = [
  { args: ["status", "--json"], case: "long-idle", requireOutput: run => requireCurrentUnit(run, TIMING_CURRENT_UNIT) },
  { args: ["agenda", "session-init", "--json"], case: "caught-up", sessionStart: true,
    requireOutput: (run, fixture) => {
      requireBranchEvidence(run, "agenda");
      requireAgendaResume(run, TIMING_CURRENT_UNIT, fixture.owners);
    } },
  { args: ["status", "--session-init", "--json"], case: "caught-up", sessionStart: true,
    requireOutput: (run, fixture) => {
      requireBranchEvidence(run, "session-init");
      requireCompleteStatePull(run);
      requireCurrentReconcile(run, TIMING_CURRENT_UNIT, fixture.owners);
    } },
  { args: ["status", "--session-handoff", "--json"], case: "caught-up", requireOutput: run => {
    requireBranchEvidence(run, "session-handoff");
    requireRestateCandidates(run, TIMING_CURRENT_UNIT);
  } },
  { args: ["status", "--json"], case: "caught-up", requireOutput: run => requireCurrentUnit(run, TIMING_CURRENT_UNIT) },
  { args: ["status", "--project", "--json"], case: "caught-up",
    requireOutput: (run, fixture) => requireProjectStatus(run, fixture.owners) },
  { args: ["locus"], case: "caught-up", requireOutput: (run, fixture, root) =>
    requireLocusRoster(run, root, timingLinkedUnits(fixture.owners, fixture.counts.linkedCheckouts ?? 0)) },
  ...timingInboxSeeds(TIMING_CURRENT_UNIT, timingId).map((entry): Invocation => ({
    args: ["inbox", entry.list], case: "caught-up", requireOutput: run => requireInboxEntries(run, entry),
  })),
];
