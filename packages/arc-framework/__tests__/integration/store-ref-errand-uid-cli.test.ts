/** UID-selected Errand exits retain their exact owner over real refs and registered commands. */
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { expect, it, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createKindRegistry } from "../../src/lib/store/registry.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { ArchiveQuarterSchema, SlugSchema, type Slug } from "../../src/lib/kernel/index.js";
import { recordReferences, OwnerIdentitySchema, RecordReferenceSchema, type RecordReference } from "../../src/lib/store/identity.js";
import { writeRoutingReceipt } from "../../src/lib/store/kinds/routing-receipt.js";
import { closeHeadLockReceipt } from "../helpers/close-head-lock-receipt.js";
import { entry } from "../helpers/inbox-harness.js";
import { listInbox } from "../../src/lib/inbox/listing.js";
import { TransientIdentityRecordV3Schema, serializeTransientIdentityRecord } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { plantRefPrimary } from "../helpers/store/ref-primary-plant.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { makeGitExec } from "../helpers/integration.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { runDerivedLocusStateProbe } from "../../src/handlers/derived-locus-state-probe.js";
import { createErrandMergeDependencies } from "../../src/scripts/integration/errand-merge-composition.js";
import { defaultMergeLockPort } from "../../src/handlers/review.js";
import { releaseMergeLock } from "../../src/scripts/review-gate/merge-lock.js";
import { IntegrationMergeTargetSchema } from "../../src/scripts/integration/merge.js";
import { seedImportedUserProjection } from "../helpers/store/projection/imported-user.js";
import { timeLimit } from "../helpers/time-limit.js";
const binding = vi.hoisted(() => ({ store: null as Store | null }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => binding.store ?? original.createStore(...args) };
});
const uidA = "abcdef01-2345-4678-9abc-def012345678", uidB = "abcdef02-2345-4678-9abc-def012345678";
async function fixture(protection = "full") {
  const f = await createRefFixture(createKindRegistry(PRODUCTION_REGISTRATIONS)), exec = makeGitExec(f.root);
  await exec("git", ["config", "arc.identity", "test-user"]);
  await mkdir(join(f.root, ".arc/system"), { recursive: true });
  await writeFile(join(f.root, ".arc/system/arc-config.yml"), `branch.base: main\nbranch.protection: ${protection}\nsession.remote_sync: disabled\n`);
  await mkdir(join(f.root, ".arc/user"), { recursive: true });
  await writeFile(join(f.root, ".arc/user/.npmignore"), "*\n");
  await writeFile(join(f.root, ".gitignore"), ".arc-checkouts/\n.arc/system/.internal/\n.arc/user/*/\n");
  await exec("git", ["add", "."]); await exec("git", ["commit", "-m", "Configure Errand fixture"]);
  await exec("git", ["push", "-u", "origin", "main"]);
  const ref = f.reference("project-registry/identity"), content = f.content(ref);
  const project = success(await f.store.write({ action: "put", reference: ref, expected: null, content, provenance: { verb: "seed", lifecycleAction: "create" } }));
  const repository = project.reference.owner.type === "project" ? project.reference.owner.uid : undefined;
  if (repository === undefined) throw new Error("Expected project UID");
  return { ...f, exec, repository };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function invoke(f: Fixture, cwd: string, args: readonly string[]) {
  const previous = process.cwd(), exit = process.exitCode;
  let stdout = "", stderr = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout += String(chunk); return true; });
  const err = vi.spyOn(process.stderr, "write").mockImplementation(chunk => { stderr += String(chunk); return true; });
  try {
    binding.store = f.store; process.chdir(cwd); process.exitCode = undefined;
    await dispatchRegisteredCli(["--no-input", ...args]);
    return { stdout, stderr, exitCode: process.exitCode, result: stdout.trim().startsWith("{") ? JSON.parse(stdout) as unknown : null };
  } finally { binding.store = null; out.mockRestore(); err.mockRestore(); process.chdir(previous); process.exitCode = exit; }
}
async function errand(f: Fixture, uid: string, prefix = "chore", checkout = true, slug = "shared", awaitingHead?: string,
  branch = `${prefix}/${slug}`) {
  const claimId = (uid === uidA ? "a" : "b").repeat(32);
  const state = awaitingHead === undefined ? { state: "open", savedHead: null, changeRequest: null } : { state: "awaiting-merge", savedHead: null,
    changeRequest: { repositoryRef: "owner/repo", hostRef: "github.com", baseRef: "main", headRef: branch, headSha: awaitingHead } };
  const record = TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand", purpose: "errand", slug, claimId,
    intent: "Retain the exact owner", owner: "test-user", branch, createdAt: "2026-10-16T00:00:00Z", updatedAt: "2026-10-16T00:00:00Z",
    origin: "description", originEntry: null, ...state });
  const reference = await plantRefPrimary(f, { kind: "work-item/record", uid, name: slug, content: serializeTransientIdentityRecord(record) });
  const registry = f.ports.registry;
  if (registry === undefined) throw new Error("Expected registry");
  const home = expandStoredPath(reference, { registry });
  const entries = await capturedEntries(f, home.ref);
  const metadata = entries.find(entry => entry.path === `metadata-${uid}.json`);
  if (metadata === undefined) throw new Error("Expected metadata");
  const parsed = JSON.parse((await f.exec("git", ["show", `${home.ref}:${metadata.path}`])).stdout) as { primary: { links?: unknown } };
  parsed.primary.links = { branches: [{ repository: f.repository, ref: branch, linkedAs: "created", excluded: [] }] };
  await plantRef(f.root, home.ref, entries.map(entry => entry === metadata ? { path: entry.path, content: JSON.stringify(parsed) } : entry));
  const holder = join(f.root, ".arc-checkouts", uid);
  if (checkout) {
    await f.exec("git", ["worktree", "add", "-b", branch, holder, "main"]);
    await writeWorktreeMarker(holder, { spawnedByArc: true, spawningIdentity: "test-user", createdAt: record.createdAt,
      parentCheckoutPath: f.root, createdFor: { kind: "errand", slug, claimId }, provisioning: "ready" });
    await seedImportedUserProjection(holder, f.store);
  }
  return { reference, holder, record, claimId, branch };
}

/** A completed record holding the slug: an earlier Errand generation, or a shipped work unit. */
async function completedHolder(f: Fixture, slug: Slug, kind: "errand" | "work-unit", claimId: string) {
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: slug });
  const content = kind === "work-unit" ? makeMetaFixture(slug, { state: "Shipped", owner: "test-user" })
    : serializeTransientIdentityRecord(TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand",
      purpose: "errand", slug, claimId, intent: "An earlier generation", owner: "test-user",
      branch: `chore/${slug}`, createdAt: "2026-10-16T00:00:00Z", updatedAt: "2026-10-16T00:00:00Z", origin: "description",
      originEntry: null, state: "open", savedHead: null, changeRequest: null }));
  return success(await f.store.write({ action: "put", expected: null, content,
    reference: kind === "work-unit" ? recordReferences["work-item/meta"](owner) : recordReferences["work-item/record"](owner),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "seed", lifecycleAction: "create" } })).reference;
}

it.each([["no record holds the slug", []], ["the slug's earlier generation has completed", ["errand"]],
  ["two earlier generations of the slug have completed", ["errand", "errand"]],
  ["a completed work unit held the slug", ["work-unit"]]] as const)(
  "opens a fresh Errand under full protection when %s, its description and record under the UID its open planned",
  async (_case, holders) => {
    const f = await fixture(), slug = SlugSchema.parse("fresh"), ended: RecordReference[] = [];
    for (const [index, kind] of holders.entries()) ended.push(await completedHolder(f, slug, kind, String(index).repeat(32)));
    // The fixture's remote sits untracked in the checkout; excluded, the primary is a clean launchpad on the base.
    await writeFile(join(f.root, ".git", "info", "exclude"), ".arc-fixture/\n");
    const opened = await invoke(f, f.root, ["errand", "open", slug, "--isolate", "--intent", "Open a fresh generation", "--json"]);
    expect(opened, JSON.stringify(opened)).toMatchObject({ result: { outcome: "applied", subject: { kind: "errand", key: slug } } });
    const record = success(await f.store.lookup({ kind: "slug", slug })).reference;
    expect(record).toMatchObject({ kind: "work-item/record", owner: { name: slug, uid: expect.any(String) } });
    for (const reference of ended) expect(record.owner).not.toEqual(reference.owner);
    const description = success(await f.store.read({ reference: recordReferences["work-item/description"](record.owner) }));
    expect(description.content).toContain("Open a fresh generation");
    const registry = f.ports.registry;
    if (registry === undefined) throw new Error("Expected registry");
    const receipts = (await f.exec("git", ["log", "--format=%B", expandStoredPath(record, { registry }).ref])).stdout.split("\n")
      .filter(line => line.startsWith("Arc-Creation-Receipt: "))
      .map(line => JSON.parse(line.slice("Arc-Creation-Receipt: ".length)) as { createdOwners: unknown[] });
    expect(receipts.flatMap(receipt => receipt.createdOwners)).toContainEqual({ kind: "work-item/record", owner: record.owner });
    if (record.owner.type !== "work-item" || record.owner.uid === undefined) throw new Error("Expected Errand owner UID");
    const branch = success(await f.store.read({ reference: record })).links?.branches?.[0]?.ref;
    await f.exec("git", ["show-ref", "--verify", `refs/heads/${branch}`]);
    expect(branch).toBe(`chore/${slug}-${record.owner.uid.slice(0, 8)}`);
  }, timeLimit("derived65685ms"));

it.each([["a shipped work unit alone holds the slug", ["work-unit"]], ["two completed Errand generations hold it", ["errand", "errand"]]] as const)(
  "refuses close rather than reporting a finalized Errand when %s", async (_case, holders) => {
    const f = await fixture(), slug = SlugSchema.parse("fresh");
    for (const [index, kind] of holders.entries()) await completedHolder(f, slug, kind, String(index).repeat(32));
    const closed = await invoke(f, f.root, ["errand", "close", slug, "--json"]);
    expect(closed.stdout).not.toContain("already finalized");
    expect(closed, JSON.stringify(closed)).toMatchObject({ result: { outcome: "refused" } });
  }, timeLimit("derived65685ms"));

it("refuses a write naming a UID no owner holds when the write creates no record for that owner", async () => {
  const f = await fixture(), before = success(await f.store.version());
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "unheld", uid: "abcdef03-2345-4678-9abc-def012345678" });
  expect(await f.store.write({ action: "put", expected: null, reference: recordReferences["work-item/description"](owner),
    content: "## Description\n\n", provenance: { verb: "seed", lifecycleAction: "create" } }))
    .toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  expect(success(await f.store.version())).toBe(before);
}, timeLimit("derived65685ms"));

it.each(["close", "abandon"])("refuses a partial Errand UID before runtime dispatch for %s", async verb => {
  const f = await fixture("partial"), before = success(await f.store.version());
  const result = await invoke(f, f.root, ["errand", verb, uidA, "--json"]);
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "not-found",
    recommendedPromptText: expect.stringContaining(uidA) } });
  expect(JSON.stringify(result.result)).toMatch(/pull/iu);
  expect(success(await f.store.version())).toBe(before);
}, timeLimit("derived65685ms"));

it("closes only the UID-selected Errand and leaves the remaining slug resolvable", async () => {
  const f = await fixture(), selected = await errand(f, uidA, "fix"), other = await errand(f, uidB);
  const before = success(await f.store.read({ reference: other.reference }));
  const frame = await runDerivedLocusStateProbe({ cwd: selected.holder, store: f.store, exec: makeGitExec(selected.holder), identity: "test-user", baseBranch: "main" });
  expect(frame.entering, JSON.stringify(frame)).toMatchObject({ kind: "selected", row: { kind: "transient" } });
  expect(frame.roster.flatMap(row => row.kind === "transient" && row.subject?.kind === "errand" ? [row.subject.claimId] : []).sort())
    .toEqual([selected.claimId, other.claimId]);
  expect(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("shared") })).toMatchObject({ status: "refused", refusal: { code: "ambiguous-match" } });
  const result = await invoke(f, selected.holder, ["errand", "close", uidA.toUpperCase(), "--json"]);
  expect(result, JSON.stringify(result)).toMatchObject({ result: { outcome: "applied" } });
  expect(success(await f.store.read({ reference: selected.reference })).placement?.kind).toBe("completed");
  expect(success(await f.store.read({ reference: other.reference }))).toEqual(before);
  expect(success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("shared") })).reference).toEqual(other.reference);
}, timeLimit("derived65685ms"));

it("keeps the selected Errand merge ready after a second live Errand arrives on its own branch", async () => {
  const f = await fixture(), slug = "shared";
  const head = (await f.exec("git", ["rev-parse", "main"])).stdout.trim();
  const selected = await errand(f, uidA, "chore", true, slug, head, "chore/shared-abcdef01");
  const target = IntegrationMergeTargetSchema.parse({ repository: "owner/repo", pullRequest: 42, baseRef: "main",
    headRef: selected.branch, headSha: head });
  const exec = makeGitExec(selected.holder);
  const hostedRunner = { run: async (args: readonly string[]) => {
    if (args[0] === "repo") return { stdout: JSON.stringify({ nameWithOwner: target.repository, defaultBranchRef: { name: "main" } }), stderr: "" };
    if (args[0] === "api") return { stdout: JSON.stringify({ number: target.pullRequest, state: "open", draft: false,
      head: { ref: selected.branch, sha: head, repo: { full_name: target.repository } },
      base: { repo: { full_name: target.repository } } }), stderr: "" };
    throw new Error(`Unexpected host call: ${args.join(" ")}`);
  } };
  const merge = createErrandMergeDependencies({ cwd: selected.holder, exec,
    identity: "test-user", slug, store: f.store, hostedRunner });
  const lock = defaultMergeLockPort(selected.holder, exec, hostedRunner, { store: f.store });
  const releaseBySlug = () => releaseMergeLock({ schemaVersion: 1, treeRoot: selected.holder,
    target: { repository: target.repository, pullRequest: target.pullRequest, headSha: head },
    vehicle: { kind: "errand", slug } }, lock);
  const identity = await merge.readCurrentIdentity();
  expect(identity).toMatchObject({ slug, claimId: selected.claimId, branch: selected.branch });
  const ready = { state: "no-lock", diagnostics: [], payload: { reason: "lock-disabled" } };
  expect(await merge.releaseLock(target, identity)).toMatchObject(ready);

  const other = await errand(f, uidB, "chore", false, slug, head, "chore/shared-abcdef02");
  expect(await merge.readCurrentIdentity()).toEqual(identity);
  for (const item of [selected, other]) {
    const found = success(await f.store.lookup({ kind: "ref", repository: f.repository, ref: item.branch }));
    expect(found.reference).toEqual(item.reference);
  }
  const standalone = await releaseBySlug();
  const writeLink = async (ref: string) => {
    const record = success(await f.store.read({ reference: other.reference }));
    success(await f.store.write({
      ...recordPut(record, { links: { branches: [{ repository: f.repository, ref, linkedAs: "created", excluded: [] }] } }),
      provenance: { verb: "relink", lifecycleAction: "integrate" },
    }));
  };
  await writeLink(selected.branch);
  const blocked = await releaseBySlug();
  await writeLink(`refs/heads/${selected.branch}`);
  const normalizedTie = await releaseBySlug();
  await writeLink(other.branch);
  const repaired = await releaseBySlug();

  expect(await merge.releaseLock(target, identity)).toMatchObject(ready);
  expect(standalone).toMatchObject(ready);
  expect(repaired).toMatchObject(ready);
  for (const tie of [blocked, normalizedTie]) {
    expect(tie).toMatchObject({ state: "blocked", diagnostics: expect.arrayContaining(
      [uidA, uidB].map(uid => expect.objectContaining({
        code: "unreadable-artifact", message: expect.stringContaining(`arc errand close ${uid}`),
      })),
    ) });
  }

  await writeLink(`refs/heads/${selected.branch}`);
  const retiring = success(await f.store.read({ reference: other.reference }));
  success(await f.store.write({
    ...recordPut(retiring, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
    provenance: { verb: "errand", lifecycleAction: "retire" },
  }));
  const lookup = vi.spyOn(f.store, "lookup");
  try {
    expect(await releaseBySlug()).toMatchObject(ready);
    expect(lookup.mock.calls.filter(([input]) => input.kind === "ref")).toHaveLength(1);
  } finally {
    lookup.mockRestore();
  }
}, timeLimit("derived65685ms"));

it("reports both the missing owner and the open primary conflict at standalone lock release", async () => {
  const f = await fixture(), slug = "shared";
  const head = (await f.exec("git", ["rev-parse", "main"])).stdout.trim();
  const { reference, record, branch } = await errand(f, uidA, "chore", false, slug, head, "chore/shared-abcdef01");
  const primary = success(await f.store.read({ reference }));
  success(await f.store.write({ ...recordPut(primary, { content: JSON.stringify({ ...record, owner: undefined }) }),
    provenance: { verb: "seed", lifecycleAction: "update" } }));
  const conflict = recordReferences["work-item/conflict-record"](reference.owner, "subject-conflict");
  const { content, version, formatVersion, placement, links } = success(await f.store.read({ reference }));
  const time = record.createdAt;
  success(await f.store.write({ action: "put", reference: conflict, expected: null,
    content: JSON.stringify({ record: reference, location: { kind: "record" }, base: null,
      current: { value: { reference, content, version, formatVersion, placement, links }, label: { actor: "alice", time } },
      incoming: { value: null, label: { actor: "bob", time } } }),
    provenance: { verb: "merge", lifecycleAction: "capture" } }));

  const repository = "owner/repo", pullRequest = 42;
  const port = defaultMergeLockPort(f.root, f.exec, { run: async args => {
    if (args[0] === "repo") return { stdout: JSON.stringify({ nameWithOwner: repository, defaultBranchRef: { name: "main" } }), stderr: "" };
    if (args[0] === "api") return { stdout: JSON.stringify({ number: pullRequest, state: "open", draft: false,
      head: { ref: branch, sha: head, repo: { full_name: repository } },
      base: { repo: { full_name: repository } } }), stderr: "" };
    throw new Error(`Unexpected host call: ${args.join(" ")}`);
  } }, { store: f.store });
  const release = () => releaseMergeLock({ schemaVersion: 1, treeRoot: f.root, target: { repository, pullRequest, headSha: head },
    vehicle: { kind: "errand", slug } }, port);

  const conflicted = success(await f.store.read({ reference }));
  expect(conflicted.conflicts).toEqual([conflict]);
  const refused = await release();
  expect(refused).toMatchObject({ state: "blocked", payload: { reason: "readiness-failed" } });
  const messages = refused.diagnostics.map(({ message }) => message).join("\n");
  expect(messages).toContain(JSON.stringify(conflict));
  expect(messages).toMatch(/\bresolve\b[^\n]*\bconflict\b/iu);
  expect(messages).toMatch(/no owner.*restore.*owner/iu);

  success(await f.store.write({ ...recordPut(conflicted, { content: primary.content }),
    provenance: { verb: "restore", lifecycleAction: "update" } }));
  expect(await release()).toMatchObject({ state: "blocked", diagnostics: expect.arrayContaining([
    expect.objectContaining({ message: expect.stringContaining(JSON.stringify(conflict)) }),
  ]) });
  const restored = success(await f.store.read({ reference }));
  success(await f.store.write({ ...recordPut(restored), resolves: [conflict],
    provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
  expect(await release()).toMatchObject({ state: "no-lock", payload: { reason: "lock-disabled" }, diagnostics: [] });
}, timeLimit("derived65685ms"));

it("refuses a clashed branch on the machine holding only the other Errand checkout", async () => {
  const f = await fixture(), selected = await errand(f, uidA, "chore", false), other = await errand(f, uidB);
  const before = success(await f.store.version());
  const result = await invoke(f, f.root, ["errand", "close", uidA, "--json"]);
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "identity-conflict",
    recommendedPromptText: expect.stringMatching(/machine.*holding.*checkout/iu) } });
  expect(success(await f.store.version())).toBe(before);
  expect((await f.exec("git", ["show-ref", "--verify", `refs/heads/${other.branch}`])).stdout).not.toBe("");
  expect(success(await f.store.read({ reference: selected.reference })).placement?.kind).toBe("active");
  await f.exec("git", ["worktree", "remove", other.holder]);
  await f.exec("git", ["worktree", "add", selected.holder, selected.branch]);
  await writeWorktreeMarker(selected.holder, { spawnedByArc: true, spawningIdentity: "test-user", createdAt: selected.record.createdAt,
    parentCheckoutPath: f.root, createdFor: { kind: "errand", slug: "shared", claimId: selected.claimId }, provisioning: "ready" });
  await seedImportedUserProjection(selected.holder, f.store);
  const repaired = await invoke(f, selected.holder, ["errand", "close", uidA, "--json"]);
  expect(repaired, JSON.stringify(repaired)).toMatchObject({ result: { outcome: "applied" } });
  expect(success(await f.store.read({ reference: other.reference })).placement?.kind).toBe("active");
}, timeLimit("derived65685ms"));

it("names the other holder's exit when a left Errand's UID close meets a branch-link tie, and passes the guard after it", async () => {
  const f = await fixture(), head = (await f.exec("git", ["rev-parse", "main"])).stdout.trim();
  const selected = await errand(f, uidA, "chore", false, "shared", head), other = await errand(f, uidB);
  const before = success(await f.store.version());
  const refused = await invoke(f, f.root, ["errand", "close", uidA, "--json"]);
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "identity-conflict",
    recommendedPromptText: expect.stringContaining("left awaiting merge") } });
  const text = JSON.stringify(refused.result);
  expect(text).toContain(`arc errand abandon ${uidB}`);
  expect(text).not.toContain(`arc errand close ${uidA}`);
  expect(text).not.toMatch(/machine holding the selected Errand/iu);
  expect(success(await f.store.version())).toBe(before);
  const exit = await invoke(f, other.holder, ["errand", "abandon", uidB, "--json"]);
  expect(exit, JSON.stringify(exit)).toMatchObject({ result: { outcome: "applied" } });
  const retried = await invoke(f, f.root, ["errand", "close", uidA, "--json"]);
  expect(retried.result, JSON.stringify(retried)).not.toMatchObject({ reason: "identity-conflict" });
  expect(retried.result, JSON.stringify(retried)).toMatchObject({ reason: "change-request-unverifiable" });
  expect(success(await f.store.read({ reference: selected.reference })).placement?.kind).toBe("active");
}, timeLimit("derived65685ms"));

it("abandons only its UID owner and returns its own entries while retaining the other same-slug holder's capture", async () => {
  const f = await fixture(), selected = await errand(f, uidA, "fix"), other = await errand(f, uidB);
  const person = OwnerIdentitySchema.parse({ type: "person", name: "test-user" });
  const description = (owner: typeof selected.reference.owner) => recordReferences["work-item/description"](owner);
  const seed = async (reference: ReturnType<typeof description>, content: string, verb = "errand-open") =>
    success(await f.store.write({ action: "put", reference, content, expected: null, provenance: { verb, lifecycleAction: "open" } }));
  await seed(description(selected.reference.owner), `## Description\n\n${entry("11111111", "Selected entry")}\n\n${entry("33333333", "Held capture")}\n`);
  await seed(description(other.reference.owner), `## Description\n\n${entry("22222222", "Other entry")}\n\n${entry("33333333", "Held capture")}\n`);
  await seed(recordReferences["personal/inbox"](person), "## Errand\n");
  for (const [index, uid] of [uidA, uidB].entries()) await seed(recordReferences["personal/routing-receipt"](person, `move-${index}`),
    writeRoutingReceipt({ entryId: "33333333", source: { list: "personal", identity: "test-user", section: "Errand" },
      destination: { list: uid, section: "Description" }, time: `2026-10-${17 + index}T00:00:00Z` }), "errand-abandon");
  const original = success(await f.store.read({ reference: other.reference }));
  const otherDescription = success(await f.store.read({ reference: description(other.reference.owner) }));
  const result = await invoke(f, selected.holder, ["errand", "abandon", uidA, "--json"]);
  expect(result, JSON.stringify(result)).toMatchObject({ result: { outcome: "applied" } });
  expect(success(await f.store.read({ reference: selected.reference })).placement?.kind).toBe("completed");
  expect(success(await f.store.read({ reference: other.reference }))).toEqual(original);
  expect(success(await f.store.read({ reference: description(other.reference.owner) }))).toEqual(otherDescription);
  expect(await listInbox({ list: "personal" }, { store: f.store, identity: "test-user", now: () => new Date() }))
    .toMatchObject({ entries: [{ id: "11111111" }] });
  expect(success(await f.store.read({ reference: description(selected.reference.owner) })).content).toContain("33333333");
  expect(success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("shared") })).reference).toEqual(other.reference);
}, timeLimit("derived65685ms"));

it("returns a failed start's entry by its own Errand when another of that name arrives meanwhile", async () => {
  const f = await fixture(), { store } = f;
  const inbox = recordReferences["personal/inbox"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
  success(await store.write({ action: "put", reference: inbox, content: `## Errand\n\n${entry("11111111", "Selected entry")}\n`, expected: null,
    provenance: { verb: "seed", lifecycleAction: "create" } }));
  await writeFile(join(f.root, ".git", "info", "exclude"), ".arc-fixture/\n");
  let other: Awaited<ReturnType<typeof errand>> | undefined;
  const batch = store.batch.bind(store);
  const claim = vi.spyOn(store, "batch").mockImplementation(async request => {
    const result = await batch(request);
    const primary = request.writes.find(write => write.reference.kind === "work-item/record" && write.expected === null);
    const branch = primary?.action === "put" ? primary.links?.branches?.[0]?.ref : undefined;
    if (result.status === "ok" && branch !== undefined && other === undefined) {
      const lock = join(f.root, ".git/refs/heads", `${branch}.lock`);
      await mkdir(dirname(lock), { recursive: true });
      await writeFile(lock, "Fixture lock\n");
      other = await errand(f, uidB, "fix", false);
    }
    return result;
  });
  const failed = await invoke(f, f.root, ["errand", "open", "shared", "--from-inbox", "personal:11111111", "--json"]);
  claim.mockRestore();
  expect(failed, JSON.stringify(failed)).toMatchObject({ exitCode: 1, result: { outcome: "error",
    entryRecovery: { entry: "personal:11111111", disposition: "returned" } } });
  expect(success(await store.lookup({ kind: "slug", slug: SlugSchema.parse("shared") })).reference).toEqual(other?.reference);
  expect(await listInbox({ list: "personal" }, { store, identity: "test-user", now: () => new Date() })).toMatchObject({ entries: [{ id: "11111111" }] });
}, timeLimit("derived65685ms"));

it.each(["close", "abandon"])("renders a partial UID's not-found repair as text for %s", async verb => {
  const f = await fixture("partial"), result = await invoke(f, f.root, ["errand", verb, uidA]);
  expect(result.exitCode).toBe(1);
  expect(result.stdout + result.stderr).toContain(uidA);
  expect(result.stdout + result.stderr).toMatch(/pull/iu);
}, timeLimit("derived65685ms"));

it.each(["close", "abandon"])("reports a thrown listing boundary under the %s identity-read stage", async verb => {
  const f = await fixture("partial");
  f.store = createRefStore({ ...f.ports, rawExec: async () => { throw new Error("Injected raw Git failure"); } });
  // Command-entry projection reads the same store first; skip it so the failure reaches the Errand's identity read.
  const result = await invoke(f, f.root, ["--skip-projection", "errand", verb, uidA, "--json"]);
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 1, result: { outcome: "error",
    error: { code: `locus.errand-${verb}.identity-read`, message: expect.stringContaining("Injected raw Git failure") } } });
}, timeLimit("derived65685ms"));

it("closes an unambiguous slug without a local checkout through foreign confirmation", async () => {
  const f = await fixture(), selected = await errand(f, uidA);
  await f.exec("git", ["worktree", "remove", selected.holder]);
  const first = await invoke(f, f.root, ["errand", "close", "shared", "--json"]);
  expect(first, JSON.stringify(first)).toMatchObject({ result: { outcome: "confirmation-required",
    recommendedPromptText: `Retry with: arc errand close shared --confirm-foreign-generation errand-v1/shared/${selected.claimId}` } });
  const next = await invoke(f, f.root, ["errand", "close", "shared", "--confirm-foreign-generation", `errand-v1/shared/${selected.claimId}`, "--json"]);
  expect(next, JSON.stringify(next)).toMatchObject({ result: { outcome: "applied" } });
}, timeLimit("derived65685ms"));

it.each(["close", "abandon"] as const)("repeats the UID in the foreign confirmation %s prints under a slug clash, and the printed retry lands", async verb => {
  const f = await fixture(), selected = await errand(f, uidA, "fix"), other = await errand(f, uidB);
  await f.exec("git", ["worktree", "remove", selected.holder]);
  const otherBefore = success(await f.store.read({ reference: other.reference }));
  const first = await invoke(f, f.root, ["errand", verb, uidA, "--json"]);
  const prompt = `Retry with: arc errand ${verb} ${uidA} --confirm-foreign-generation errand-v1/shared/${selected.claimId}`;
  expect(first, JSON.stringify(first)).toMatchObject({ result: { outcome: "confirmation-required", recommendedPromptText: prompt } });
  const retry = prompt.slice("Retry with: arc ".length).split(" ");
  const next = await invoke(f, f.root, [...retry, "--json"]);
  expect(next, JSON.stringify(next)).toMatchObject({ result: { outcome: "applied" } });
  expect(success(await f.store.read({ reference: selected.reference })).placement?.kind).toBe("completed");
  expect(success(await f.store.read({ reference: other.reference }))).toEqual(otherBefore);
}, timeLimit("derived65685ms"));

it("a finalized UID retry clears its own HEAD receipt and preserves the other same-slug Errand's lock", async () => {
  const f = await fixture(), selected = await errand(f, uidA, "fix"), other = await errand(f, uidB);
  expect(await invoke(f, selected.holder, ["errand", "close", uidA, "--json"])).toMatchObject({ result: { outcome: "applied" } });
  const headPath = async (cwd: string) => {
    const raw = (await f.exec("git", ["rev-parse", "--git-path", "HEAD"], { cwd })).stdout.trim();
    return `${resolve(cwd, raw)}.lock`;
  };
  const ownPath = await headPath(f.root), otherPath = await headPath(other.holder);
  const receipt = closeHeadLockReceipt({ slug: "shared", claimId: other.claimId, checkoutPath: other.holder });
  await writeFile(ownPath, closeHeadLockReceipt({ slug: "shared", claimId: selected.claimId, checkoutPath: f.root }));
  await writeFile(otherPath, receipt);
  try {
    const result = await invoke(f, f.root, ["errand", "close", uidA, "--json"]);
    expect(result, JSON.stringify(result)).toMatchObject({ result: { outcome: "idempotent", recommendedPromptText: expect.stringContaining("shared") } });
    expect(await readFile(ownPath, "utf8").catch(error => (error as NodeJS.ErrnoException).code)).toBe("ENOENT");
    expect(await readFile(otherPath, "utf8")).toBe(receipt);
    expect(success(await f.store.read({ reference: other.reference })).placement?.kind).toBe("active");
  } finally { await rm(ownPath, { force: true }); await rm(otherPath, { force: true }); }
}, timeLimit("derived65685ms"));

it("a close that retires its identity clears a receipt an interrupted earlier close left, and preserves the other same-slug Errand's lock", async () => {
  const f = await fixture(), selected = await errand(f, uidA, "fix"), other = await errand(f, uidB);
  const headPath = async (cwd: string) => {
    const raw = (await f.exec("git", ["rev-parse", "--git-path", "HEAD"], { cwd })).stdout.trim();
    return `${resolve(cwd, raw)}.lock`;
  };
  const ownPath = await headPath(f.root), otherPath = await headPath(other.holder);
  const receipt = closeHeadLockReceipt({ slug: "shared", claimId: other.claimId, checkoutPath: other.holder });
  // an earlier build's close of this Errand was interrupted after locking, before it retired the identity
  await writeFile(ownPath, closeHeadLockReceipt({ slug: "shared", claimId: selected.claimId, checkoutPath: f.root }));
  await writeFile(otherPath, receipt);
  try {
    const result = await invoke(f, selected.holder, ["errand", "close", uidA, "--json"]);
    expect(result, JSON.stringify(result)).toMatchObject({
      result: { outcome: "applied", recommendedPromptText: expect.stringContaining("Removed the HEAD locks") },
    });
    expect(await readFile(ownPath, "utf8").catch(error => (error as NodeJS.ErrnoException).code)).toBe("ENOENT");
    expect(await readFile(otherPath, "utf8")).toBe(receipt);
    expect(success(await f.store.read({ reference: other.reference })).placement?.kind).toBe("active");
  } finally { await rm(ownPath, { force: true }); await rm(otherPath, { force: true }); }
}, timeLimit("derived65685ms"));

const promoteArgs = (slug: string, name: string) => ["errand", "promote", slug, "--name", name, "--type", "feat", "--floor", "derivation", "--class", "Light", "--json"];
it("qualifies a promotion-only alias by the missing prior work-unit rename", async () => {
  const f = await fixture(), selected = await errand(f, uidA);
  expect(await invoke(f, selected.holder, promoteArgs("shared", "grown"))).toMatchObject({ result: { outcome: "applied" } });
  const reference = success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("grown") })).reference;
  const promoted = success(await f.store.read({ reference }));
  expect(promoted.aliases).toContain("shared");
  const retained = promoted.links?.branches?.find(link => link.ref === "chore/shared");
  if (retained === undefined) throw new Error("Expected retained promotion link");
  const holder = await plantRefPrimary(f, { kind: "work-item/meta", uid: uidB, name: "other", content: makeMetaFixture("other") });
  const other = success(await f.store.read({ reference: holder }));
  success(await f.store.write({ ...recordPut(other, { links: { branches: [retained] } }), provenance: { verb: "fixture", lifecycleAction: "link" } }));
  const tie = await f.store.lookup({ kind: "ref", repository: f.repository, ref: retained.ref });
  expect(tie).toMatchObject({ status: "refused", refusal: { remedy: { text: expect.stringContaining("only after a prior design-unit rename") } } });
  await f.exec("git", ["switch", retained.ref], { cwd: selected.holder });
  const before = success(await f.store.version());
  const refused = await invoke(f, selected.holder, ["rename", uidA, "grown", "--json"]);
  expect(refused).toMatchObject({ exitCode: 1, result: { status: "rejected", reason: expect.stringContaining("distinct source and target") } });
  expect(success(await f.store.version())).toBe(before);
  expect(success(await f.store.read({ reference }))).toEqual(promoted);
  expect((await f.exec("git", ["branch", "--show-current"], { cwd: selected.holder })).stdout.trim()).toBe(retained.ref);
}, timeLimit("derived65685ms"));

it("resumes a rename after a promotion that kept the Errand's name", async () => {
  const f = await fixture(), selected = await errand(f, uidA);
  expect(await invoke(f, selected.holder, promoteArgs("shared", "shared"))).toMatchObject({ result: { outcome: "applied" } });
  const promoted = success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("shared") })).reference;
  expect(success(await f.store.read({ reference: promoted })).aliases ?? []).toEqual([]);
  const renamed = await invoke(f, selected.holder, ["rename", uidA, "grown", "--json"]);
  expect(renamed, JSON.stringify(renamed)).toMatchObject({ result: { status: "renamed" } });
  const reference = RecordReferenceSchema.parse({ ...promoted, owner: { ...promoted.owner, name: "grown" } });
  const record = success(await f.store.read({ reference }));
  expect(record.aliases).toEqual(["shared"]);
  const resumed = await invoke(f, selected.holder, ["rename", "grown", "grown", "--json"]);
  expect(resumed, JSON.stringify(resumed)).toMatchObject({ result: { status: "renamed", recordBatch: "existing" } });
  expect(success(await f.store.read({ reference }))).toEqual(record);
}, timeLimit("derived65685ms"));

it("promote preserves the clash repair and takes the remaining Errand after UID close", async () => {
  const f = await fixture(), selected = await errand(f, uidA, "fix"), other = await errand(f, uidB);
  const refused = await invoke(f, other.holder, promoteArgs("shared", "grown"));
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
    recommendedPromptText: expect.stringContaining(`arc errand close ${uidA}`) } });
  expect(await invoke(f, selected.holder, ["errand", "close", uidA, "--json"])).toMatchObject({ result: { outcome: "applied" } });
  const promoted = await invoke(f, other.holder, promoteArgs("shared", "grown"));
  expect(promoted, JSON.stringify(promoted)).toMatchObject({ result: { outcome: "applied", branch: "feat/grown" } });
  const target = success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("grown") })).reference;
  expect(target).toMatchObject({ kind: "work-item/meta", owner: { uid: uidB, name: "grown" } });
}, timeLimit("derived65685ms"));

it("recovers a promotion by its new name after the role write leaves a former-name tie", async () => {
  const f = await fixture(), selected = await errand(f, uidA, "fix"), other = await errand(f, uidB, "chore", true, "other");
  const registry = f.ports.registry;
  if (registry === undefined) throw new Error("Expected registry");
  const home = expandStoredPath(other.reference, { registry }), entries = await capturedEntries(f, home.ref);
  const path = `metadata-${uidB}.json`;
  const metadata = JSON.parse((await f.exec("git", ["show", `${home.ref}:${path}`])).stdout) as { formerSlugs: string[] };
  metadata.formerSlugs = ["shared"];
  await plantRef(f.root, home.ref, entries.map(entry => entry.path === path ? { path, content: JSON.stringify(metadata) } : entry));
  const lock = join(f.root, ".git/refs/heads/feat/grown.lock");
  await mkdir(dirname(lock), { recursive: true }); await writeFile(lock, "External branch lock\n");
  const first = await invoke(f, selected.holder, promoteArgs("shared", "grown"));
  expect(first, JSON.stringify(first)).toMatchObject({ exitCode: 1, result: { outcome: "error", error: { message: expect.stringContaining("grown.lock") } } });
  const target = success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("grown") })).reference;
  const meta = success(await f.store.read({ reference: target }));
  expect(meta.content).toContain(`errand-v1/shared/${selected.claimId}`);
  expect(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("shared") }))
    .toMatchObject({ status: "refused", refusal: { code: "ambiguous-match", tie: { liveness: "live", name: "former" } } });
  await rm(lock);
  const next = await invoke(f, selected.holder, promoteArgs("grown", "grown"));
  expect(next, JSON.stringify(next)).toMatchObject({ result: { outcome: "applied", branch: "feat/grown",
    subject: { slug: "shared", claimId: selected.claimId } } });
  expect(success(await f.store.read({ reference: target }))).toEqual(meta);
  expect((await f.exec("git", ["branch", "--show-current"], { cwd: selected.holder })).stdout.trim()).toBe("feat/grown");
}, timeLimit("derived65685ms"));
