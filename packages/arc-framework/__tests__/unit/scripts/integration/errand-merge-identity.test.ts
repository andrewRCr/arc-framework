/** which reads of an Errand's records show a change that ends its approval, and which only failed */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { ErrandBaseReconcileInputSchema, runErrandBaseReconcile } from "../../../../src/scripts/integration/errand-base-reconcile.js";
import { selectCurrentErrandMergeIdentity } from "../../../../src/scripts/integration/errand-merge-composition.js";
import { IntegrationBindingChangedError } from "../../../../src/scripts/integration/merge.js";
import { approvedErrand } from "../../../helpers/approved-errand.js";
import { BASE, noNewApproval } from "../../../helpers/approved-merge.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { corruptStoredBytes, removeStoredErrand, terminalStoreFixture } from "../../../helpers/store-terminal-authority.js";
import { recordKey } from "../../../helpers/store/model.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";

type Fixture = Awaited<ReturnType<typeof terminalStoreFixture>>;
type Marker = Awaited<ReturnType<Fixture["io"]["readMarker"]>>;

const repair = "/repo/repair";
const answeringMarker = (h: Fixture, answer: (marker: Marker, cwd: string) => Marker): void => {
  const read = h.io.readMarker;
  h.io.readMarker = async cwd => answer(await read(cwd), cwd);
};
const claimedBy = (createdFor: { slug: string; claimId: string }) => (marker: Marker): Marker => {
  if (marker.kind !== "present") return marker;
  const claimed = { ...marker.marker, createdFor: { kind: "errand", ...createdFor } } as typeof marker.marker;
  return { ...marker, marker: claimed, bytes: Buffer.from(`${JSON.stringify(claimed, null, 2)}\n`) };
};
const unreadableList = (h: Fixture, family: string): void => {
  const list = h.store.list.bind(h.store);
  vi.spyOn(h.store, "list").mockImplementation(async input => input.family === family
    ? { status: "ok", result: { status: "unreadable", condition: `The ${family} index cannot be read.`, remedy: { text: "Restore it, then retry." } } } : list(input));
};

/** list another Errand, so that the list is complete without this one */
const seedOther = (h: Fixture, slug: string) => h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
  JSON.stringify({ ...h.record, slug, branch: `chore/${slug}`, claimId: "c".repeat(32) }), { kind: "active" });

/** an approved Errand whose identity is selected from what the fixture's store and checkouts hold */
async function mergeOver(h: Fixture, betweenReads = () => {}) {
  const { merge, dependencies, request } = approvedErrand();
  dependencies.readCurrentIdentity = async () => {
    const frame = await h.frame();
    betweenReads();
    await selectCurrentErrandMergeIdentity(frame, "repair", h.store);
    return request.identity;
  };
  return merge();
}

describe("an Errand's records", () => {
  it.each([
    { name: "a claims list it cannot read", says: "The claims index cannot be read.", arrange: (h: Fixture) => { unreadableList(h, "claims"); } },
    { name: "an Errand list it cannot read", says: "The work-item index cannot be read.", arrange: (h: Fixture) => { unreadableList(h, "work-item"); } },
    { name: "a record in a format it cannot read", says: "Errand repair", arrange: (h: Fixture) => {
      h.store.state.records.get(recordKey(h.saved.reference))!.formatVersion = 99;
    } },
    { name: "a checkout marker it cannot read", says: "could not be read", arrange: (h: Fixture) => {
      answeringMarker(h, (marker, cwd) => cwd === repair ? { kind: "malformed", message: "bad JSON" } as Marker : marker);
    } },
  ])("keeps the approval on $name", async ({ says, arrange }) => {
    const h = await terminalStoreFixture();
    arrange(h);
    await expect(mergeOver(h)).resolves.toMatchObject({ state: "operation-failed", nextAction: "retry", reason: "identity-observation-failed",
      detail: expect.stringContaining(says), approvalAskedAgain: noNewApproval });
    vi.restoreAllMocks();
    await expect(mergeOver(await terminalStoreFixture())).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it("keeps the approval where the listing missed a record that is still there", async () => {
    const h = await terminalStoreFixture();
    await seedOther(h, "healthy");
    await expect(mergeOver(h, removeStoredErrand(h))).resolves.toMatchObject({ state: "operation-failed", nextAction: "retry",
      reason: "identity-observation-failed", detail: expect.stringContaining("The checkout's Errand could not be read."), approvalAskedAgain: noNewApproval });
    await expect(mergeOver(h)).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
  });

  it.each([
    { name: "a checkout that holds another Errand", arrange: async (h: Fixture) => {
      answeringMarker(h, claimedBy({ slug: "other", claimId: "b".repeat(32) }));
    } },
    { name: "a claim the Errand's record does not carry", arrange: async (h: Fixture) => {
      answeringMarker(h, claimedBy({ slug: "repair", claimId: "b".repeat(32) }));
    } },
    { name: "a checkout that holds another Errand, beside a listing it cannot read in full", arrange: async (h: Fixture) => {
      corruptStoredBytes(h, (await seedOther(h, "broken")).reference, "not JSON");
      answeringMarker(h, claimedBy({ slug: "other", claimId: "b".repeat(32) }));
    } },
    { name: "an Errand whose record is gone", arrange: async (h: Fixture) => {
      await seedOther(h, "healthy");
      removeStoredErrand(h);
    } },
    { name: "a checkout that holds no Errand", arrange: async (h: Fixture) => { answeringMarker(h, () => ({ kind: "absent" })); } },
    { name: "an Errand two checkouts claim", arrange: async (h: Fixture) => {
      const scan = await h.io.scanWorktrees(), read = h.io.readMarker;
      if (!scan.ok) throw new Error("Expected checkouts");
      h.io.scanWorktrees = async () => ({ ok: true, worktrees: [...scan.worktrees, { ...scan.worktrees[1]!, path: "/repo/second" }] });
      h.io.readMarker = async cwd => read(cwd === "/repo/second" ? repair : cwd);
    } },
    { name: "an Errand that was completed", arrange: async (h: Fixture) => {
      await expect(h.store.write({ action: "put", reference: h.saved.reference, expected: h.saved.version, content: JSON.stringify(h.record),
        placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, provenance: { verb: "complete-fixture", lifecycleAction: "complete" } }))
        .resolves.toMatchObject({ status: "ok" });
    } },
  ])("ends the approval on $name", async ({ arrange }) => {
    const h = await terminalStoreFixture();
    await arrange(h);
    await expect(mergeOver(h)).resolves.toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "identity-moved",
      approvalAskedAgain: { value: 1, changed: ["target"] } });
  });
});

it.each([
  { name: "could not be read", error: new Error("The Errand's records timed out.") },
  { name: "names another claim", error: new IntegrationBindingChangedError("identity", "Another claim holds the Errand.") },
])("stops a base merge on the same input where the Errand $name", async ({ error }) => {
  const cwd = await mkdtemp(join(tmpdir(), "arc-errand-reconcile-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\n");
  const input = ErrandBaseReconcileInputSchema.parse({ kind: "reconcile-base", request: approvedErrand().request, expectedBase: BASE, manual: false });
  const stopped = await runErrandBaseReconcile(input, { cwd, store: createReviewHarness().store, identity: "alice",
    exec: scriptGitExec([{ match: ["replace", "--list", "--format=short"], responses: [{ stdout: "", stderr: "" }] }]).exec,
    authority: { readCurrentIdentity: async () => { throw error; }, refreshTarget: async asked => asked } });
  expect(stopped).toMatchObject({ mode: "base-merge", state: "blocked", nextAction: "stop", detail: error.message,
    continuation: { remedy: { stdin: input } } });
});
