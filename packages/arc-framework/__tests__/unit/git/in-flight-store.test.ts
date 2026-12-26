/** Store migration behavior through production store and runtime boundaries. */
import { expect, it } from "vitest";
import { deriveStoreInFlight } from "../../../src/lib/git/in-flight-store.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";
import { OwnerIdentitySchema, recordReferences } from "../../../src/lib/store/identity.js";
import { ProjectIdentityError } from "../../../src/lib/store/project-identity.js";
import { ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../../src/lib/errand/identity-record.js";
it("derives branchless and paused work from active placement, retaining local tips and old refs only as residue", async () => {
  const h = createLifecycleHarness();
  await h.seedMeta("planning", { state: "Planning", currentWorkflow: "draft-design" });
  const paused = await h.seedMeta("paused", {}, { kind: "active" },
    { branches: [{ repository: "project", ref: "feat/paused", linkedAs: "created", excluded: [] }] });
  lifecycleSuccess(await h.store.write({ action: "put", reference: paused.reference, expected: paused.version,
    content: `${paused.content}\n## Pause\n\n- **Paused By:** \`test-user\`\n- **Since:** \`2026-10-15T00:00:00Z\`\n- **Reason:** Waiting\n`,
    placement: { kind: "active" }, provenance: { verb: "test", lifecycleAction: "pause" } }));
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout:
    `refs/heads/feat/paused\t${"a".repeat(40)}\nrefs/remotes/origin/plan/shipped\t${"b".repeat(40)}\n` }] }]);
  const result = await deriveStoreInFlight({ store: h.store, exec: fake.exec, identity: "test-user", teamMode: false, projectId: async () => "project" });
  expect(result.entries).toEqual(expect.arrayContaining([expect.objectContaining({ name: "planning", remoteOnly: false }),
    expect.objectContaining({ name: "paused", branch: "feat/paused", scheduling: "paused" })]));
  expect(result.entries.find((entry) => entry.kind === "work-unit" && entry.name === "planning")).not.toHaveProperty("branch");
  expect(result.snapshot.refs["feat/paused"]).toBe("a".repeat(40));
  expect(result.residue).toContainEqual(expect.objectContaining({ branch: "plan/shipped" }));
});
it("filters foreign owners, retains active Errands with missing branch residue, and reports malformed active metadata", async () => {
  const h = createLifecycleHarness();
  await h.seedMeta("foreign", { owner: "bob" });
  const record = TransientIdentityRecordV3Schema.parse({ version: 3, slug: "fix-it", claimId: "a".repeat(32), createdAt: "2026-10-14T00:00:00Z", updatedAt: "2026-10-14T00:00:00Z",
    kind: "errand", purpose: "errand", owner: "alice", intent: "Fix", branch: "chore/fix-it", state: "open", savedHead: null, changeRequest: null, origin: "description", originEntry: null });
  if (record.kind !== "errand" || record.purpose !== "errand") throw new Error("Expected ordinary Errand");
  await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: record.slug })),
    serializeTransientIdentityRecord(record), { kind: "active" },
    { branches: [{ repository: "project", ref: record.branch, linkedAs: "created", excluded: [] }] });
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] }]);
  const result = await deriveStoreInFlight({ store: h.store, exec: fake.exec, identity: "alice", teamMode: true, projectId: async () => "project" });
  expect(result.entries).toHaveLength(1); expect(result.entries[0]).toMatchObject({ kind: "errand", slug: "fix-it", owner: "alice" });
  expect(result.residue).toContainEqual({ branch: "chore/fix-it", slug: "fix-it", reason: "errand-record-without-branch" });
});
it("names an unlinked suffixed Errand branch's residue by the slug before its suffix", async () => {
  const h = createLifecycleHarness();
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: [
    `refs/heads/chore/fix-it-0a1b2c3d\t${"a".repeat(40)}`, `refs/heads/feat/fix-it-0a1b2c3d\t${"b".repeat(40)}`,
    `refs/heads/fix/plain\t${"c".repeat(40)}`, ""].join("\n") }] }]);
  const result = await deriveStoreInFlight({ store: h.store, exec: fake.exec, identity: "test-user", teamMode: false, projectId: async () => "project" });
  expect(result.residue).toEqual(expect.arrayContaining([
    { branch: "chore/fix-it-0a1b2c3d", slug: "fix-it", reason: "no-active-work" },
    { branch: "feat/fix-it-0a1b2c3d", slug: "fix-it-0a1b2c3d", reason: "no-active-work" },
    { branch: "fix/plain", slug: "plain", reason: "no-active-work" },
  ]));
});
it("reports an unlinked suffixed hotfix branch as residue with an inspection warning", async () => {
  const { store } = createLifecycleHarness();
  const branch = "hotfix/fix-it-0a1b2c3d";
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [
    { stdout: `refs/heads/${branch}\t${"a".repeat(40)}\n` },
  ] }]);
  const result = await deriveStoreInFlight({ store, exec: fake.exec, identity: "test-user", teamMode: false, projectId: async () => "project" });
  expect(result).toMatchObject({
    residue: [{ branch, slug: "fix-it", reason: "no-active-work" }],
    warnings: [{ branch, code: "branch-residue" }],
  });
});
it("keeps the full post-prefix name of nested branch residue", async () => {
  const { store } = createLifecycleHarness();
  const branch = "fix/team/widget-deadbeef";
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [
    { stdout: `refs/heads/${branch}\t${"a".repeat(40)}\n` },
  ] }]);
  const result = await deriveStoreInFlight({ store, exec: fake.exec, identity: "test-user", teamMode: false, projectId: async () => "project" });
  expect(result.residue).toEqual([{ branch, slug: "team/widget-deadbeef", reason: "no-active-work" }]);
});
it("says a branch's work may have ended, whether an Errand or a design unit that has ended links it", async () => {
  const h = createLifecycleHarness();
  const ended = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;
  const link = (ref: string) => ({ branches: [{ repository: "project", ref, linkedAs: "created" as const, excluded: [] }] });
  await h.seedMeta("shipped", { state: "Shipped" }, ended, link("feat/shipped"));
  const record = TransientIdentityRecordV3Schema.parse({ version: 3, slug: "fix-it", claimId: "a".repeat(32), createdAt: "2026-10-14T00:00:00Z", updatedAt: "2026-10-14T00:00:00Z",
    kind: "errand", purpose: "errand", owner: "test-user", intent: "Fix", branch: "fix/fix-it-0a1b2c3d", state: "open", savedHead: null, changeRequest: null, origin: "description", originEntry: null });
  await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" })),
    serializeTransientIdentityRecord(record), ended, link("fix/fix-it-0a1b2c3d"));
  const branches = ["feat/shipped", "fix/fix-it-0a1b2c3d"];
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [
    { stdout: branches.map(branch => `refs/heads/${branch}\t${"a".repeat(40)}\n`).join("") },
  ] }]);
  const result = await deriveStoreInFlight({ store: h.store, exec: fake.exec, identity: "test-user", teamMode: false, projectId: async () => "project" });
  expect(result.entries).toEqual([]);
  expect(result.residue).toEqual([{ branch: "feat/shipped", slug: "shipped", reason: "no-active-work" },
    { branch: "fix/fix-it-0a1b2c3d", slug: "fix-it", reason: "no-active-work" }]);
  expect(result.warnings).toEqual(branches.map(branch => ({ code: "branch-residue", branch, rendered: `Branch ${branch} has no active `
    + "work item or claim of yours. Its work may have ended with commits kept on purpose, so check before deleting it." })));
});
it.each(["project identity", "design unit", "Errand", "claim"] as const)("cannot call a branch leftover when the %s is unreadable", async (unread) => {
  const h = createLifecycleHarness();
  const branch = "fix/fix-it-0a1b2c3d";
  const links = { branches: [{ repository: "project", ref: branch, linkedAs: "created" as const, excluded: [] }] };
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" });
  if (unread === "project identity" || unread === "design unit") await h.seedMeta("fix-it", {}, { kind: "active" }, links);
  if (unread === "design unit") for (const saved of h.store.state.records.values()) saved.content = "not a design unit";
  if (unread === "Errand") await h.seed(recordReferences["work-item/record"](owner), "not an Errand", { kind: "active" }, links);
  if (unread === "claim") {
    await h.seed(recordReferences["claims/groom"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }), "groom-fix-it"), "not a claim");
  }
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: `refs/heads/${branch}\t${"a".repeat(40)}\n` }] }]);
  const result = await deriveStoreInFlight({ store: h.store, exec: fake.exec, identity: "test-user", teamMode: false, projectId: async () => {
    if (unread !== "project identity") return "project";
    throw new ProjectIdentityError({ status: "unavailable", reason: "Project identity record is missing.", remedy: { text: "Run arc join." } });
  } });
  expect(result.residue).toEqual([{ branch, slug: "fix-it", reason: "classification-unavailable", marks: ["degraded"] }]);
  expect(result.warnings.length).toBeGreaterThan(1);
  expect(result.warnings.at(-1)).toEqual({ code: "branch-residue", branch, rendered: `ARC cannot tell yet whether active work uses branch ${branch}, `
    + "because some work could not be read. Repair the reported problem, then retry before deleting the branch." });
});
it("speaks only for the current person's claims, and still names a leftover branch when only a checkout's location is unknown", async () => {
  const h = createLifecycleHarness();
  const claim = TransientIdentityRecordV3Schema.parse({ version: 3, slug: "groom-widget", claimId: "c".repeat(32), createdAt: "2026-10-14T00:00:00Z", updatedAt: "2026-10-14T00:00:00Z",
    kind: "groom", protection: "full", anchorStub: "widget", members: ["widget"], openedBaseHead: "d".repeat(40), branch: "chore/groom-widget", state: "open", changeRequest: null });
  await h.seed(recordReferences["claims/groom"](OwnerIdentitySchema.parse({ type: "person", name: "alice" }), "groom-widget"), serializeTransientIdentityRecord(claim));
  const readAs = (identity: string) => {
    const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [
      { stdout: ["chore/groom-widget", "fix/old"].map(branch => `refs/heads/${branch}\t${"a".repeat(40)}\n`).join("") },
    ] }]);
    return deriveStoreInFlight({ store: h.store, exec: fake.exec, identity, teamMode: false, projectId: async () => "project" });
  };
  const old = { branch: "fix/old", slug: "old", reason: "no-active-work" };
  const alice = await readAs("alice"), bob = await readAs("bob");
  expect(alice).toMatchObject({ entries: [{ slug: "groom-widget", branch: "chore/groom-widget" }], marks: ["degraded"] });
  expect(alice.residue).toEqual([old]);
  expect(bob.entries).toEqual([]);
  expect(bob.residue).toEqual([{ branch: "chore/groom-widget", slug: "groom-widget", reason: "no-active-work" }, old]);
  expect(bob.warnings[0]?.rendered).toContain("no active work item or claim of yours.");
});
