/** undoing a failed start tells a changed Errand record from every other failure to undo it */
import { expect, it } from "vitest";
import { TransientIdentityRecordV3Schema } from "../../../src/lib/errand/identity-record.js";
import type { OrdinaryErrandRecord } from "../../../src/lib/errand/identity-transitions.js";
import { rollbackOpenClaim } from "../../../src/lib/errand/open-rollback.js";
import type { OpenOrdinaryErrandRuntimeOptions } from "../../../src/lib/errand/open-runtime.js";
import { transitionStoreErrand } from "../../../src/lib/errand/store-runtime.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { recordPut } from "../../../src/lib/store/lifecycle-write.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";

const timestamp = "2026-10-14T00:00:00Z", slug = "fix-it";
const unused = async (): Promise<never> => { throw new Error("Unexpected Git"); };

function record(): OrdinaryErrandRecord {
  const parsed = TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand", purpose: "errand", slug, claimId: "a".repeat(32),
    intent: "Fix it", branch: `chore/${slug}`, createdAt: timestamp, updatedAt: timestamp, origin: "description", originEntry: null,
    state: "open", savedHead: null, changeRequest: null });
  if (parsed.kind !== "errand" || parsed.purpose !== "errand") throw new Error("Expected ordinary Errand");
  return parsed;
}

function runtime(rest: Partial<OpenOrdinaryErrandRuntimeOptions>): OpenOrdinaryErrandRuntimeOptions {
  return { cwd: "/repo", slug, inbox: null, protection: "full", base: "main", syncBase: false, createdAt: timestamp, identity: "alice",
    locationTemplate: "../{name}", repo: "repo", postCreateScript: "", registeredHarnessDirs: "", exec: unused, execInput: unused,
    projectId: async () => "repo", ...rest };
}

async function claimed() {
  const h = createLifecycleHarness(), options = runtime({ store: h.store });
  const opened = await transitionStoreErrand({ ...options, store: h.store }, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected an open Errand");
  const claim = opened.value;
  const saved = async () => {
    const { reference } = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
    return lifecycleSuccess(await h.store.read({ reference }));
  };
  return { h, saved, undo: () => rollbackOpenClaim(options, claim) };
}

it("reports an unavailable pull as itself and undoes the claim once it works again", async () => {
  const { h, saved, undo } = await claimed(), before = await saved(), pull = h.store.pull.bind(h.store);
  h.store.pull = async () => ({ status: "ok", result: { states: [{ status: "move-incomplete", condition: "State was only partly pulled.",
    remedy: { text: "Repair the state remote." } }], pulls: [] } });
  expect(await undo()).toEqual({ kind: "undo-failed", condition: "State was only partly pulled. Repair the state remote." });
  expect(await saved()).toEqual(before);
  h.store.pull = pull;
  expect(await undo()).toMatchObject({ kind: "rolled-back" });
  expect((await saved()).placement?.kind).toBe("completed");
});

it.each(["before the undo reads it", "at the undo's write"])("reports a record that another session changed %s as a change", async moment => {
  const { h, saved, undo } = await claimed(), batch = h.store.batch.bind(h.store);
  const change = async () => {
    const current = await saved();
    lifecycleSuccess(await h.store.write({ ...recordPut(current, { content: JSON.stringify({ ...JSON.parse(current.content) as object, intent: "Another concern" }) }),
      provenance: { verb: "save", lifecycleAction: "update" } }));
  };
  if (moment === "at the undo's write") h.store.batch = async input => { await change(); return batch(input); };
  else await change();
  expect(await undo()).toEqual({ kind: "generation-mismatch" });
  expect(await saved()).toMatchObject({ placement: { kind: "active" }, content: expect.stringContaining("Another concern") });
});

it("reports a failed Git step as itself where Errand records are kept in the checkout", async () => {
  const exec: OpenOrdinaryErrandRuntimeOptions["exec"] = async (_command, args) => {
    if (args[0] === "fetch") throw new Error("The remote hung up");
    if (args[0] === "rev-parse") throw new Error("Not a repository");
    return { stdout: "", stderr: "" };
  };
  expect(await rollbackOpenClaim(runtime({ exec }), record())).toMatchObject({ kind: "undo-failed", condition: expect.stringContaining("The remote hung up") });
});
