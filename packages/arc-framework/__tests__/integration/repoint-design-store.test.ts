/** Finalizing a spec over the ref backend retires the work unit's draft in the same write that repoints its design. */
import { readFile } from "node:fs/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { RecordReferenceSchema, recordReferences, type RecordReference } from "../../src/lib/store/index.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { runPause, runResumePaused } from "../../src/lib/work-unit/verbs/pause-handover.js";
import { runRepointDesign, type RepointDesignEvent } from "../../src/lib/work-unit/verbs/repoint-design.js";
import { runSetStage } from "../../src/lib/work-unit/verbs/set-stage.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { removeStoreRecord, seedStore, type SeedRecord } from "../helpers/store/seed-store.js";
import { success } from "../helpers/store/suite-tools.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";

const identity = SlugSchema.parse("test-user");
const name = "draft-retire";
const owner = { type: "work-item", name } as const;
const meta = RecordReferenceSchema.parse({ kind: "work-item/meta", owner });
const draft = RecordReferenceSchema.parse({ kind: "work-item/draft", owner });
const spec = RecordReferenceSchema.parse({ kind: "work-item/spec", owner });
const specRecord = { reference: spec, content: `# Spec (\`brief\`): ${name}\n` };

type MetaOverrides = Parameters<typeof makeMetaFixture>[1];
type TestStore = ReturnType<typeof selectStore>;

async function seededRepository(withDraft: boolean, withSpec = true, metaFields: MetaOverrides = {}, companions: SeedRecord[] = []): Promise<{
  root: string; store: TestStore;
}> {
  const root = await createTempRepoCore({ prefix: "arc-repoint-design-" });
  onTestFinished(() => removeGitBackedDir(root));
  const records: SeedRecord[] = [{ reference: meta, placement: { kind: "active" },
    content: makeMetaFixture(name, { state: "Planning", owner: identity, currentWorkflow: "create-spec",
      design: withDraft ? [`draft-${name}.md`] : [], ...metaFields }) }];
  if (withDraft) records.push({ reference: draft, content: `# Draft: ${name}\n` });
  if (withSpec) records.push(specRecord);
  await seedStore(root, identity, [...records, ...companions]);
  return { root, store: selectStore(createDefaultStorePorts({ checkoutRoot: root }), {}) };
}

async function finalize(root: string, store: TestStore, event: RepointDesignEvent = "spec-finalized") {
  const selected = success(await store.read({ reference: meta }));
  return runRepointDesign({ cwd: root, store, writeDesignField: () => Promise.reject(new Error("tracked write")) },
    { owner: selected.reference.owner, event });
}

/** Leave an open text conflict on a stored record: two writes from the same version. */
async function openConflict(store: TestStore, reference: RecordReference): Promise<RecordReference> {
  const held = success(await store.read({ reference }));
  const put = (side: string) => store.write({ action: "put", reference, expected: held.version,
    content: `${held.content}${side} side\n`, provenance: { verb: "edit", lifecycleAction: "edit" } });
  success(await put("stored"));
  const conflict = success(await put("incoming")).conflicts[0];
  if (conflict === undefined) throw new Error("Expected a stored text conflict");
  return conflict;
}

async function resolveConflict(store: TestStore, reference: RecordReference): Promise<void> {
  const conflict = success(await store.read({ reference }));
  success(await store.write({ action: "remove", reference, expected: conflict.version, resolves: [reference],
    provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
}

describe("repoint-design spec-finalized over the ref backend", () => {
  it("distinguishes spec finalization from the stage command in the pause workflow", async () => {
    const workflow = await readFile(
      new URL("../../arc/system/workflows/arc/design-unit-lifecycle/park-design-unit.md", import.meta.url), "utf8",
    );
    const intro = workflow.split("## Steps")[0];
    expect(intro).toMatch(/`arc set-stage`[^.]*\brefuses\b[^.]*\bresumes\b/u);
    expect(intro).toMatch(/`arc repoint-design[^\x60]* spec-finalized`[^.]*\b(?:advances?|advance)\b[^.]*\bpause\b/u);
  });
  it("removes the draft record in the write that points the design at the spec", async () => {
    const { root, store } = await seededRepository(true);

    const result = await finalize(root, store);

    expect(result).toMatchObject({ status: "ok", design: `spec-${name}.md`, removedDraft: `draft-${name}.md` });
    expect(await store.read({ reference: draft })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(success(await store.read({ reference: meta })).fields).toMatchObject({ design: [`spec-${name}.md`] });
  });

  it("finalizes a paired spec only while both companions are stored and unchanged", async () => {
    const names = [`spec-${name}-prd.md`, `spec-${name}-rfc.md`] as const;
    const prd = { reference: recordReferences["work-item/companion"](meta.owner, "spec-prd"), content: "# Requirements\n" };
    const rfc = { reference: recordReferences["work-item/companion"](meta.owner, "spec-rfc"), content: "# Design\n" };
    const { root, store } = await seededRepository(true, false, {}, [prd, rfc]);
    const before = success(await store.read({ reference: meta }));
    const heldDraft = success(await store.read({ reference: draft }));

    await removeStoreRecord(root, identity, rfc.reference);
    expect(await finalize(root, store)).toMatchObject({
      status: "rejected", reason: expect.stringContaining(names[1]),
      refusal: { code: "not-found", remedy: { argv: ["arc", "save"] } },
    });
    expect(success(await store.read({ reference: meta }))).toEqual(before);
    expect(success(await store.read({ reference: draft }))).toEqual(heldDraft);
    await seedStore(root, identity, [rfc]);

    const result = await finalize(root, { ...store, batch: async input => {
      await removeStoreRecord(root, identity, prd.reference);
      return store.batch(input);
    } });
    expect(result).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
    expect(success(await store.read({ reference: meta }))).toEqual(before);
    expect(success(await store.read({ reference: draft }))).toEqual(heldDraft);
    await seedStore(root, identity, [prd]);

    expect(await finalize(root, store)).toMatchObject({
      status: "ok", design: names.join(", "), removedDraft: `draft-${name}.md`,
    });
    expect(success(await store.read({ reference: meta })).fields).toMatchObject({
      design: names, currentWorkflow: "generate-tasks", nextAction: "[begin current workflow]",
    });
    expect(await store.read({ reference: draft })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    await seedStore(root, identity, [specRecord]);
    expect(await finalize(root, store)).toMatchObject({ status: "ok", design: names.join(", ") });
  });

  it("repoints a work unit that never drafted without removing anything", async () => {
    const { root, store } = await seededRepository(false);

    const result = await finalize(root, store);

    expect(result).toMatchObject({ status: "ok", design: `spec-${name}.md` });
    expect(result).not.toHaveProperty("removedDraft");
  });

  it("refuses when the first draft lands before the batch and retires it on retry", async () => {
    const { root, store } = await seededRepository(false);
    const before = success(await store.read({ reference: meta }));
    const content = `# Draft: ${name}\n`;
    const result = await finalize(root, { ...store, batch: async input => {
      await seedStore(root, identity, [{ reference: draft, content }]);
      return store.batch(input);
    } });

    expect(success(await store.read({ reference: draft })).content).toBe(content);
    expect({ status: result.status, meta: success(await store.read({ reference: meta })) }).toEqual({
      status: "rejected", meta: before,
    });
    expect(result).toMatchObject({ refusal: { code: "version-conflict", remedy: { argv: ["arc", "status", "--json"] } } });

    expect(await finalize(root, store)).toMatchObject({ status: "ok", removedDraft: `draft-${name}.md` });
    expect(await store.read({ reference: draft })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  });

  it("preserves the draft and stage until a missing spec is saved", async () => {
    const { root, store } = await seededRepository(true, false);
    const before = success(await store.read({ reference: meta }));
    const heldDraft = success(await store.read({ reference: draft }));

    const result = await finalize(root, store);

    expect(result.status).toBe("rejected");
    expect(result).toMatchObject({ refusal: { code: "not-found", remedy: { argv: ["arc", "save"] } } });
    expect(success(await store.read({ reference: draft }))).toEqual(heldDraft);
    expect(success(await store.read({ reference: meta }))).toEqual(before);
    await seedStore(root, identity, [specRecord]);
    expect(await finalize(root, store)).toMatchObject({ status: "ok", removedDraft: `draft-${name}.md` });
    expect(success(await store.read({ reference: meta })).fields).toMatchObject({
      design: [`spec-${name}.md`], currentWorkflow: "generate-tasks",
    });
  });

  it("preserves the draft and stage when the saved spec disappears before the batch", async () => {
    const { root, store } = await seededRepository(true);
    const before = success(await store.read({ reference: meta }));
    const heldDraft = success(await store.read({ reference: draft }));
    const result = await finalize(root, { ...store, batch: async input => {
      await removeStoreRecord(root, identity, spec);
      return store.batch(input);
    } });

    expect(result).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
    expect(success(await store.read({ reference: meta }))).toEqual(before);
    expect(success(await store.read({ reference: draft }))).toEqual(heldDraft);
    await seedStore(root, identity, [specRecord]);
    expect(await finalize(root, store)).toMatchObject({ status: "ok", removedDraft: `draft-${name}.md` });
  });

  it("keeps the draft and stage while the draft or the spec holds an open conflict, and finalizes once resolved", async () => {
    const { root, store } = await seededRepository(true);
    const draftConflict = await openConflict(store, draft), specConflict = await openConflict(store, spec);
    const before = success(await store.read({ reference: meta }));
    const heldDraft = success(await store.read({ reference: draft }));

    const result = await finalize(root, store);

    expect(result).toMatchObject({ status: "rejected", refusal: { code: "record-malformed", class: "recoverable",
      rule: "repoint-design.design-conflict", remedy: { argv: ["arc", "save"] } } });
    if (result.status !== "rejected") throw new Error("Expected a refusal");
    expect(result.reason).toContain(`draft-${name}.md`);
    expect(result.reason).toContain(`spec-${name}.md`);
    expect(result.refusal?.remedy?.text).toContain("arc repoint-design spec-finalized");
    expect(success(await store.read({ reference: draft }))).toEqual(heldDraft);
    expect(success(await store.read({ reference: meta }))).toEqual(before);

    await resolveConflict(store, draftConflict);
    expect(await finalize(root, store)).toMatchObject({ status: "rejected", refusal: { rule: "repoint-design.design-conflict" } });
    expect(await store.read({ reference: draft })).toMatchObject({ status: "ok", result: { reference: draft } });
    await resolveConflict(store, specConflict);
    expect(await finalize(root, store)).toMatchObject({ status: "ok", removedDraft: `draft-${name}.md` });
    expect(await store.read({ reference: draft })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  });

  it("keeps the draft when a conflict lands on it before the write, its version unchanged", async () => {
    const { root, store } = await seededRepository(true);
    const original = success(await store.read({ reference: draft }));
    const put = (side: string) => store.write({ action: "put", reference: draft, expected: original.version,
      content: `${original.content}${side} side\n`, provenance: { verb: "edit", lifecycleAction: "edit" } });
    success(await put("stored"));
    const read = success(await store.read({ reference: draft }));
    const before = success(await store.read({ reference: meta }));
    let landed: RecordReference | undefined;
    const result = await finalize(root, { ...store, batch: async input => {
      landed = success(await put("incoming")).conflicts[0];
      return store.batch(input);
    } });

    expect(success(await store.read({ reference: draft }))).toMatchObject({ version: read.version, conflicts: [landed] });
    expect(result).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
    expect(success(await store.read({ reference: meta }))).toEqual(before);
    if (landed === undefined) throw new Error("Expected the conflict to land");
    await resolveConflict(store, landed);
    expect(await finalize(root, store)).toMatchObject({ status: "ok", removedDraft: `draft-${name}.md` });
  });

  it("leaves a later planning checkpoint in place when spec finalization replays", async () => {
    const { root, store } = await seededRepository(false, true, { design: [`spec-${name}.md`],
      currentWorkflow: "generate-tasks", nextAction: "Draft the phase-2 task bodies." });

    expect(await finalize(root, store)).toMatchObject({ status: "ok", design: `spec-${name}.md` });
    expect(success(await store.read({ reference: meta })).fields).toMatchObject({
      design: [`spec-${name}.md`], currentWorkflow: "generate-tasks", nextAction: "Draft the phase-2 task bodies.",
    });
  });

  it("refuses to point an activated work unit's design at a draft", async () => {
    const { root, store } = await seededRepository(false, true, { state: "Active", currentWorkflow: "process-task-loop",
      design: [`spec-${name}.md`] });
    const before = success(await store.read({ reference: meta }));

    const result = await finalize(root, store, "draft-created");

    expect(result).toMatchObject({ status: "rejected" });
    if (result.status !== "rejected") throw new Error("Expected a rejection");
    expect(result.reason).toMatch(/\bPlanning\b/u);
    expect(success(await store.read({ reference: meta }))).toEqual(before);
  });

  it("retires the draft while paused and requires resume for the following set-stage", async () => {
    const { root, store } = await seededRepository(true);
    const ctx = { cwd: root, store, exec: makeGitExec(root), baseBranch: "main" };
    const trackedWrite = () => Promise.reject(new Error("tracked write"));
    const advance = () => runSetStage({ ...ctx, writeCurrentWorkflowField: trackedWrite, writeSoftFields: trackedWrite },
      { name, stage: "generate-tasks", advance: true });
    expect(await runPause(ctx, { name, identity, reason: "Awaiting feedback." })).toMatchObject({ status: "paused" });

    expect(await finalize(root, store)).toMatchObject({ status: "ok", removedDraft: `draft-${name}.md` });
    expect(await advance()).toMatchObject({ status: "rejected", remedy: { argv: ["arc", "resume", name] } });
    expect(success(await store.read({ reference: meta })).fields).toMatchObject({
      state: "Planning", design: [`spec-${name}.md`], currentWorkflow: "generate-tasks",
      nextAction: "[begin current workflow]", pause: { reason: "Awaiting feedback." },
    });
    expect(await store.read({ reference: draft })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(await store.read({ reference: spec })).toMatchObject({ status: "ok" });

    expect(await runResumePaused(ctx, { name })).toMatchObject({ status: "resumed" });
    expect(await advance()).toMatchObject({ status: "ok" });
  });
});
