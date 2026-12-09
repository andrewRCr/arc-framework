/** Dormant session slots obey presence rules and fail independently. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runSessionInitStatus, type SessionInitProbes } from "../../../src/commands/status.js";
import { SessionInitProbeResultSchema } from "../../../src/commands/status/schema.js";
import { DerivedLocusFrameSchema } from "../../../src/lib/locus/derived-schema.js";
import { createSessionEnvelopeRegistry } from "../../../src/lib/session-envelope/registry.js";
import { sessionInitProbes, worktreeSync } from "../../helpers/session-init-fixtures.js";

async function unavailable(): Promise<never> { throw new Error("unrelated probe unavailable"); }
function probes(scenario = "active-resume", overrides: Partial<SessionInitProbes> = {}): SessionInitProbes {
  const fixture = JSON.parse(readFileSync(join(import.meta.dirname,
    "../../fixtures/session-envelope", `session-init-${scenario}.json`), "utf8")) as { derivedLocusState: { value: unknown } };
  const frame = DerivedLocusFrameSchema.parse(fixture.derivedLocusState.value);
  return {
    derivedLocusState: async () => frame,
    user: unavailable, dirty: unavailable, releaseRouting: unavailable, remoteContext: unavailable,
    worktree: unavailable, currentWuReconcile: unavailable, userReferenceReconcile: unavailable,
    worktreeIdentity: unavailable, currentHusk: unavailable, baseDistance: unavailable,
    baseBranchSync: unavailable, supersession: unavailable, config: unavailable, domainRules: unavailable,
    hooksPath: unavailable, roster: unavailable, recovery: unavailable, sweep: unavailable,
    orphanBranchSweep: unavailable, retiredSubdirs: unavailable, errandSweep: unavailable,
    errandState: unavailable, materializableWorkUnits: unavailable, workUnitState: unavailable,
    inboxState: unavailable, partialPushMarker: unavailable,
    ...overrides,
  };
}

/** The primary checkout, which alone reports paused work, with no current work unit. */
function primaryProbes(overrides: Partial<SessionInitProbes> = {}): SessionInitProbes {
  return probes("orient", { remoteContext: sessionInitProbes().remoteContext, worktree: async () => worktreeSync({ state: "clean" }),
    worktreeIdentity: async () => ({ kind: "primary" }), ...overrides });
}

/** A linked checkout entering its work unit, which reports that unit's inbound figures and no paused work. */
function linkedProbes(overrides: Partial<SessionInitProbes> = {}): SessionInitProbes {
  return probes("active-resume", { worktreeIdentity: async () => ({ kind: "linked", path: "/redacted/worktree" }), ...overrides });
}

describe("dormant session slots", () => {
  it("emits the inbound slot for an identified current work unit and leaves paused work to the primary", async () => {
    const result = await runSessionInitStatus({ identity: "test-user", role: "maintainer", probes: linkedProbes() });
    expect(result.inboundBackPressure).toEqual({ ok: true, value: null });
    expect(result).not.toHaveProperty("pausedWork");
    expect(SessionInitProbeResultSchema.safeParse(result).success).toBe(true);
    const registry = createSessionEnvelopeRegistry();
    expect(registry.get("paused-work")?.safeParse({ items: [] }).success).toBe(true);
    expect(registry.get("inbound-back-pressure")?.safeParse(null).success).toBe(true);
  });
  it("emits paused work and omits inbound figures in the primary checkout with no current work unit", async () => {
    const result = await runSessionInitStatus({ identity: "test-user", role: "maintainer", probes: primaryProbes() });
    expect(result.pausedWork).toEqual({ ok: true, value: { items: [] } });
    expect(result).not.toHaveProperty("inboundBackPressure");
    expect(SessionInitProbeResultSchema.safeParse(result).success).toBe(true);
  });
  it("omits both slots without an identity", async () => {
    const result = await runSessionInitStatus({ identity: null, role: null, probes: probes() });
    expect(result).not.toHaveProperty("pausedWork");
    expect(result).not.toHaveProperty("inboundBackPressure");
  });
  it.each([["pausedWork", primaryProbes], ["inboundBackPressure", linkedProbes]] as const)("isolates %s composition failure",
    async (slot, checkout) => {
      const result = await runSessionInitStatus({ identity: "test-user", role: "maintainer",
        probes: checkout({ [slot]: async () => { throw new Error("slot unavailable"); } }),
      });
      expect(result[slot]).toMatchObject({ ok: false });
      expect(result.derivedLocusState.ok).toBe(true);
      expect(SessionInitProbeResultSchema.safeParse(result).success).toBe(true);
    });
});

it.each([
  ["paused-work", { items: [{ slug: "paused", open: false, reason: "Wait for prerequisite",
    waitsOn: { kind: "work-unit", slug: "prerequisite" }, marks: ["resumable"],
    actions: [{ text: "arc resume paused", argv: ["arc", "resume", "paused"] }],
  }] }],
  ["inbound-back-pressure", { pendingCount: 11, oldestAgeDays: 31,
    countThreshold: 10, ageThresholdDays: 30,
    actions: [{ text: "Run arc inbox current, then re-triage the pending entries." }],
  }],
] as const)("serves the full populated %s contract", (id, value) => {
  const schema = createSessionEnvelopeRegistry().get(id);
  if (schema === undefined) throw new Error(`Missing ${id}`);
  expect(schema.safeParse(value).success).toBe(true);
});

it.each([["pausedWork", primaryProbes], ["inboundBackPressure", linkedProbes]] as const)(
  "requires the eligible %s slot at the output boundary", async (slot, checkout) => {
    const result = await runSessionInitStatus({ identity: "test-user", role: "maintainer", probes: checkout() });
    const incomplete = Object.fromEntries(Object.entries(result).filter(([key]) => key !== slot));
    expect(SessionInitProbeResultSchema.safeParse(incomplete).success).toBe(false);
  });
