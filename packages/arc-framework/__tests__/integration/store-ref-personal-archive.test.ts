/** archive publication of project state through both pushes with a personal hold */

import { expect, it, vi } from "vitest";
import { RecordReferenceSchema } from "../../src/lib/store/index.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { renderMetaFile } from "../../src/lib/store/kinds/meta/writers.js";
import type { ExecuteTransitionContext } from "../../src/lib/work-unit/lifecycle-executor.js";
import { runArchive } from "../../src/lib/work-unit/verbs/archive.js";
import { personalFixture, personalRef, personalTimeout } from "../helpers/store/personal-publication.js";
import { identity, personal, projectId, provenance } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";

it.each(["unanswered", "keep"])("reports archive publication for the %s decision", async answer => {
  const h = await personalFixture();
  if (answer === "keep") expect(await runStorePersonal(h.a.ports, { choice: "keep" })).toMatchObject({ status: "ok" });
  const cohort = RecordReferenceSchema.parse({ kind: "cohort/document", owner: { type: "cohort", name: "group" } });
  const work = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "example" } });
  const content = renderMetaFile("example", { state: "Active", owner: "andrew", workClass: "Light", currentWorkflow: "process-task-loop", cohort: "group" });
  success(await h.a.store.write({ action: "put", reference: identity, expected: null, content: JSON.stringify({ projectId }), provenance }));
  success(await h.a.store.write({ action: "put", reference: cohort, expected: null, content: "# Cohort: group\n\n**Purpose:** Complete the work.\n", provenance }));
  success(await h.a.store.write({ action: "put", reference: work, expected: null, content, placement: { kind: "active" }, provenance }));
  success(await h.a.store.write({ action: "put", reference: personal, expected: null, content: "Personal notes.\n", provenance }));
  const holder = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "holder" } });
  const active = { state: "Active", owner: "andrew", workClass: "Light", currentWorkflow: "process-task-loop" } as const;
  const written = success(await h.a.store.write({ action: "put", reference: holder, expected: null,
    content: renderMetaFile("holder", { ...active, cohort: "group" }), placement: { kind: "active" }, provenance }));
  const held = success(await h.a.store.read({ reference: written.reference }));
  const push = vi.fn<typeof h.a.store.push>((input) => h.a.store.push(input)).mockImplementationOnce(async input => {
    const result = await h.a.store.push(input);
    success(await h.a.store.write({ action: "put", reference: held.reference, expected: held.version,
      content: renderMetaFile("holder", active), placement: held.placement, provenance }));
    return result;
  });
  const store = { ...h.a.store, push };
  const blocked = async (): Promise<never> => { throw new Error("Archive uses stored state."); };
  const executor: ExecuteTransitionContext = { cwd: h.a.root, store, indexFs: { readdir: blocked, readFile: blocked }, setPhase: blocked,
    relocateArtifacts: blocked, reconcileBranch: blocked, reconcileWorkUnitWorktree: blocked, writeSoftFields: blocked,
    writeBranchField: blocked, writeDesignField: blocked, writeCurrentWorkflowField: blocked };
  const archived = await runArchive({ executor, fs: { readdir: blocked }, clock: () => new Date("2026-10-14T12:00:00Z") }, { name: "example" });
  expect(archived, JSON.stringify(archived)).toMatchObject({ status: "archived", cohortSwept: expect.stringContaining("cohort-group") });
  expect(push).toHaveBeenCalledTimes(2);
  if (archived.status !== "archived") throw new Error("Expected archive completion");
  expect(archived.warnings.filter(message => message.includes("andrew's own record"))).toEqual(answer === "keep" ? [] : [
    `andrew's own records (inbox, working memory, notes, queue and approvals) were not sent to origin (${h.origin}). This clone has no answer yet about publishing them there. ARC couldn't tell who can read what you publish there. To choose, run arc store personal publish --to '${h.origin}' or arc store personal keep --to '${h.origin}'.`,
  ]);
  expect(await h.remoteTips()).toContain("refs/arc/archive/2026-q4");
  expect(await h.remoteTips()).not.toContain(personalRef);
}, personalTimeout);
