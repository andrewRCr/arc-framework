import assert from "node:assert/strict";
import type { SessionInitAgenda } from "../../../src/commands/agenda/schema.js";
import type { SessionHandoffResult, SessionInitProbeResult } from "../../../src/commands/status/types.js";
import { measuredJson } from "./cli-output-evidence.js";
import type { MeasuredStoreCli } from "./measure-cli.js";
import { TIMING_STATE_REMOTE } from "./ref-projection-timing-checkouts.js";

/** require one clean projection start with exactly the work the measured case expects */
export function requireProjectionStart(run: Pick<MeasuredStoreCli, "events">, longIdle = false): void {
  const starts = run.events.filter(event => event.channel === "projection-start");
  const start = starts[0]?.payload;
  if (starts.length !== 1 || start?.outcome.kind !== "ready") {
    throw new Error(`projection start must end ready once; saw ${starts.map(event => event.payload.outcome.kind).join(", ") || "no event"}`);
  }
  if (start.diagnostics.length > 0) {
    throw new Error(`projection start reported diagnostics ${JSON.stringify(start.diagnostics)}`);
  }
  const applied = longIdle ? "replayed" : "none";
  if (start.applied !== applied) {
    throw new Error(`projection start must report ${applied}; saw ${JSON.stringify(start.applied)}`);
  }
}

export function requireProjectionCatchUp(run: MeasuredStoreCli,
  window: { before: string | null; after: string | null; from: string; to: string }): void {
  requireProjectionStart(run, true);
  if (window.before !== window.from || window.after !== window.to) {
    throw new Error(`projection catch-up must advance the index from ${window.from} to ${window.to}; saw ${window.before} to ${window.after}`);
  }
}

export function requireStatePull(run: MeasuredStoreCli, refs: readonly string[]): void {
  const pulls = run.events.filter(event => event.channel === "pull");
  const pull = pulls[0]?.payload;
  if (pulls.length !== 1 || pull?.remote !== TIMING_STATE_REMOTE) {
    throw new Error(`state pull must merge from ${TIMING_STATE_REMOTE} once; saw ${pulls.map(event => event.payload.remote).join(", ") || "no event"}`);
  }
  const incoming = pull.incomingRefs.filter(ref => !ref.startsWith("refs/arc/history/"));
  const missing = refs.filter(ref => !incoming.includes(ref));
  const unexpected = incoming.filter(ref => !refs.includes(ref));
  const duplicates = incoming.filter((ref, i) => incoming.indexOf(ref) !== i);
  if (missing.length || unexpected.length || duplicates.length) {
    throw new Error(`state pull refs differ: missing [${missing}], unexpected [${unexpected}], duplicated [${duplicates}]`);
  }
  if (pull.notices.length) {
    throw new Error(`state pull must complete without notices; saw ${JSON.stringify(pull.notices)}`);
  }
}

/** require the session-init envelope to confirm the state pull completed across its remotes */
export function requireCompleteStatePull(run: MeasuredStoreCli): void {
  const { user } = measuredJson<SessionInitProbeResult>(run, "state pull");
  const status = user?.ok ? user.value?.status : undefined;
  assert(status === "noop" || status === "pulled", `state pull must complete; saw ${status ?? "no pull result"}`);
}

export type BranchEvidenceCommand = "session-init" | "session-handoff" | "agenda";

// the timing fixture leaves general session context files unseeded, and its base moves without touching the unit's files
const timingAgendaSurfaces = new Set(["header", "direction", "current-wu-reconcile", "missing-file", "freshness-gap"]);

type ProbeSlot<Envelope> = {
  [Name in keyof Envelope]-?: NonNullable<Envelope[Name]> extends { ok: boolean } ? Name : never;
}[keyof Envelope];

// the seeded identity makes handoff run every probe, and the type holds this list to all the envelope declares
const handoffProbes = {
  derivedLocusState: true, handoffLocus: true, dirty: true, worktree: true, user: true, syncInterlock: true,
  active: true, head: true, pushability: true, restateCandidates: true, releaseRouting: true, inboxState: true,
  pathSet: true,
} satisfies Record<ProbeSlot<SessionHandoffResult>, true>;

/** require the seeded branch comparisons in the status envelope or agenda */
export function requireBranchEvidence(run: MeasuredStoreCli, command: BranchEvidenceCommand): void {
  const part = `${command} branch comparison`;
  if (command === "agenda") {
    const agenda = measuredJson<SessionInitAgenda>(run, part);
    assert(Array.isArray(agenda.steps), `${part} must publish agenda advisories`);
    const surfaces = new Set(agenda.steps.flatMap(step => "surface" in step ? [step.surface] : []));
    assert.deepEqual(surfaces, timingAgendaSurfaces, `${part} must show the seeded surfaces; saw ${[...surfaces].join(", ")}`);
    return;
  }

  const envelope = measuredJson<Record<string, unknown>>(run, part);
  assert(envelope.mode === command, `${part} must publish its status envelope`);
  for (const [name, slot] of Object.entries(envelope)) {
    if (!isRecord(slot) || !("ok" in slot)) continue;
    assert(slot.ok === true, `${part} slot ${name} must be ok; saw ${JSON.stringify(slot)}`);
    const value = slot.value;
    if (isRecord(value) && "remoteEvidence" in value) {
      assert.equal(value.remoteEvidence, "exact", `${part} slot ${name} must show exact remoteEvidence`);
    }
  }
  if (command === "session-handoff") {
    for (const name of Object.keys(handoffProbes)) {
      const slot = envelope[name];
      assert(isRecord(slot) && slot.ok === true, `${part} must publish a successful ${name} slot`);
    }
  }
  requireBranchSlot(envelope.worktree, "worktree", "clean", part);
  if (command === "session-init") requireBranchSlot(envelope.baseDistance, "baseDistance", "diverged", part);
}

function requireBranchSlot(slot: unknown, name: string, state: string, part: string): void {
  assert(isRecord(slot) && slot.ok === true && isRecord(slot.value), `${part} must publish a successful ${name} slot`);
  assert.equal(slot.value.state, state, `${part} ${name} must be ${state}`);
  assert.equal(slot.value.remoteEvidence, "exact", `${part} ${name} must show exact remoteEvidence`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
