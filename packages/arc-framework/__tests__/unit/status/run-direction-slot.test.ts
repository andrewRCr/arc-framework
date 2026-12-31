/** when a session's envelope holds what the project's order says of it */
import { describe, expect, it } from "vitest";
import { runSessionInitStatus, type SessionInitProbes } from "../../../src/commands/status.js";
import { SessionInitProbeResultSchema } from "../../../src/commands/status/schema.js";
import type { SessionDirection } from "../../../src/lib/direction/session.js";
import { baseFrame, frameWithRow, selectedRow } from "../../helpers/agenda-fixtures.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";
import { activeSessionInit, sessionInitProbes, worktreeIdentity, type SessionInitProbeOverrides } from "../../helpers/session-init-fixtures.js";

const unnamed = (unit: string): SessionDirection => ({ lines: [{ kind: "unnamed", document: "project", unit }], first: [] });
const onUnit: SessionInitProbeOverrides = {
  active: async () => activeSessionInit({ resolution: "single", path: ".arc/active/meta-demo.md", sessionType: "execution" }) };
const linked: SessionInitProbeOverrides = { worktreeIdentity: async () => worktreeIdentity({ kind: "linked", path: "/wt/demo" }) };

/** start a session and hold its envelope to the schema that every reader takes it by */
async function start(overrides: SessionInitProbeOverrides) {
  const asked: unknown[] = [];
  const direction: SessionInitProbes["direction"] = overrides.direction ?? (async unit => unnamed(String(unit)));
  const envelope = await runSessionInitStatus({ identity: "andrew", role: "maintainer", probes: sessionInitProbes({ ...overrides,
    direction: async (...input) => { asked.push(input[0]); return direction(...input); } }) });
  assertSchemaAccepts(SessionInitProbeResultSchema, envelope);
  return { envelope, asked };
}

describe("the order's slot in a session's envelope", () => {
  it.each([["linked", linked], ["primary", {}]] as const)("holds what the order says of the unit that a %s checkout is on", async (_name, checkout) => {
    const { envelope, asked } = await start({ ...onUnit, ...checkout });
    expect(envelope.direction).toEqual({ ok: true, value: unnamed("demo") });
    expect(asked).toEqual(["demo"]);
  });

  it("is left out when the order says nothing, and nothing else in the envelope changes", async () => {
    const { envelope } = await start({ ...onUnit, ...linked, direction: async () => null });
    expect(envelope).toEqual(await runSessionInitStatus({ identity: "andrew", role: "maintainer", probes: sessionInitProbes({ ...onUnit, ...linked }) }));
    expect(envelope).not.toHaveProperty("direction");
  });

  it("is left out of a linked checkout with no unit, which asks nothing of the order", async () => {
    const { envelope, asked } = await start(linked);
    expect(envelope).not.toHaveProperty("direction");
    expect(asked).toEqual([]);
  });

  it("holds what the order puts first in a primary checkout with nothing in hand, asked once the sweep is done", async () => {
    const order: string[] = [], first: SessionDirection = { lines: [], first: [{ unit: "next", document: "project", place: 1, title: "Work", reason: null }] };
    const { sweep } = sessionInitProbes();
    const { envelope, asked } = await start({ direction: async () => { order.push("direction"); return first; },
      sweep: async (...input) => { const swept = await sweep(...input); order.push("sweep"); return swept; } });
    expect(envelope.direction).toEqual({ ok: true, value: first });
    expect(asked).toEqual([null]);
    expect(order).toEqual(["sweep", "direction"]);
  });

  it("is left out of a primary checkout that an Errand has, which asks nothing of the order", async () => {
    const frame = baseFrame(), row = selectedRow(frame);
    const { envelope, asked } = await start({ derivedLocusState: async () => frameWithRow({ ...row, kind: "transient", subject: { kind: "errand", key: "tidy", claimId: "claim" } }) });
    expect(envelope).not.toHaveProperty("direction");
    expect(asked).toEqual([]);
  });

  it("holds the failure alone when the order could not be asked", async () => {
    const { envelope } = await start({ ...onUnit, ...linked, direction: async () => { throw new Error("The store went away."); } });
    expect(envelope.direction).toEqual({ ok: false, error: { kind: "runtime", message: "The store went away." } });
    expect(envelope.deliveryPosition).toEqual({ ok: true, value: null });
  });
});
