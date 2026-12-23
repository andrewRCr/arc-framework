import { expect, it } from "vitest";
import { runSessionInitStatus } from "../../../src/commands/status/run.js";
import { SessionInitProbeResultSchema } from "../../../src/commands/status/schema.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../helpers/schema-assertion.js";
import { activeSessionInit, cleanUserReferenceReconcile, sessionInitProbes, worktreeIdentity,
  type SessionInitProbeOverrides } from "../../helpers/session-init-fixtures.js";

function envelope(overrides: SessionInitProbeOverrides = {}) {
  return runSessionInitStatus({ identity: "andrew", role: "maintainer", probes: sessionInitProbes(overrides) });
}

async function cleanReferences() {
  return { ok: true, value: await cleanUserReferenceReconcile({ kind: "not-needed", reason: "no-remote" }) };
}

it("requires the personal references slot in the primary without a held unit", async () => {
  const result = await envelope();
  delete result.userReferenceReconcile;
  assertSchemaRefuses(SessionInitProbeResultSchema, result, ["userReferenceReconcile"]);
  assertSchemaAccepts(SessionInitProbeResultSchema, {
    ...result, userReferenceReconcile: await cleanReferences(),
  });
});

it("refuses a personal references slot in a linked checkout holding a unit", async () => {
  const result = await envelope({
    worktreeIdentity: async () => worktreeIdentity({ kind: "linked", path: "/linked" }),
    active: async () => activeSessionInit({ resolution: "single", path: ".arc/active/meta-work.md" }),
  });
  assertSchemaRefuses(SessionInitProbeResultSchema, {
    ...result, userReferenceReconcile: await cleanReferences(),
  }, ["userReferenceReconcile"]);
  delete result.userReferenceReconcile;
  assertSchemaAccepts(SessionInitProbeResultSchema, result);
});

it("refuses personal references on an unknown identity published after a probe failure", async () => {
  const result = await envelope({ worktreeIdentity: async () => { throw new Error("Could not read checkout identity"); } });
  expect(result.worktree).toMatchObject({ ok: true, value: { identity: { kind: "unknown" } } });
  assertSchemaAccepts(SessionInitProbeResultSchema, result);
  assertSchemaRefuses(SessionInitProbeResultSchema, {
    ...result, userReferenceReconcile: await cleanReferences(),
  }, ["userReferenceReconcile"]);
});
