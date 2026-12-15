import { expect, it } from "vitest";
import { runSessionInitStatus } from "../../../src/commands/status/run.js";
import { activeSessionInit, sessionInitProbes, worktreeIdentity } from "../../helpers/session-init-fixtures.js";

const activeUnit = async () => activeSessionInit({ resolution: "single", path: ".arc/active/meta-work.md" });
const linkedCheckout = async () => worktreeIdentity({ kind: "linked", path: "/linked" });
const unavailable = async (): Promise<never> => { throw new Error("Checkout could not be read."); };

it("omits personal references in a linked checkout holding a unit", async () => {
  const result = await runSessionInitStatus({ identity: "andrew", role: "maintainer",
    probes: sessionInitProbes({ active: activeUnit, worktreeIdentity: linkedCheckout }) });

  expect(result.active).toMatchObject({ ok: true, value: { resolution: "single" } });
  expect(result).not.toHaveProperty("userReferenceReconcile");
});

it.each([
  { label: "with a unit", active: activeUnit, resolution: "single" },
  { label: "without a unit", active: async () => activeSessionInit(), resolution: "none" },
])("reports personal references in the primary $label", async ({ active, resolution }) => {
  const result = await runSessionInitStatus({ identity: "andrew", role: "maintainer",
    probes: sessionInitProbes({ active }) });

  expect(result.active).toMatchObject({ ok: true, value: { resolution } });
  expect(result.userReferenceReconcile).toMatchObject({ ok: true, value: { status: "clean" } });
});

it.each([
  { kind: "primary", checkout: async () => worktreeIdentity() },
  { kind: "linked", checkout: linkedCheckout },
])("omits personal references in a $kind checkout without a known user", async ({ kind, checkout }) => {
  const result = await runSessionInitStatus({ identity: null, role: "maintainer",
    probes: sessionInitProbes({ worktreeIdentity: checkout }) });

  expect(result.worktree).toMatchObject({ ok: true, value: { identity: { kind } } });
  expect(result).not.toHaveProperty("userReferenceReconcile");
});

it("reports personal references when a failed identity probe publishes a primary checkout", async () => {
  const result = await runSessionInitStatus({ identity: "andrew", role: "maintainer",
    probes: sessionInitProbes({ worktreeIdentity: unavailable }) });

  expect(result.worktree).toMatchObject({ ok: true, value: { identity: { kind: "primary" } } });
  expect(result.userReferenceReconcile).toMatchObject({ ok: true, value: { status: "clean" } });
});

it("omits personal references when the worktree probe fails", async () => {
  const result = await runSessionInitStatus({ identity: "andrew", role: "maintainer",
    probes: sessionInitProbes({ worktree: unavailable, active: activeUnit }) });

  expect(result.worktree).toMatchObject({ ok: false });
  expect(result).not.toHaveProperty("userReferenceReconcile");
});
