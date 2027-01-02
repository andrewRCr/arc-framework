/** what the whole overlap read finds in other work in flight, over real repositories and checkouts */
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { addBareRemote, createTempRepo, cleanupTempDir } from "../helpers/integration.js";
import { createOverlapFixture, writeIn } from "../helpers/in-flight-overlap-fixture.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";

const SHARED = "src/shared.ts";

it("is clean, with the number of items read, when no other item changes the paths", async () => {
  const f = await createOverlapFixture();
  await f.errand("first", { files: { "src/other.ts": "changed\n" } });
  await f.errand("second", { held: "a checkout" });
  expect(await f.read([SHARED])).toEqual({ state: "clean", items: 2, fetch: { status: "none" } });
});

it("finds a path committed on another item's local branch", async () => {
  const f = await createOverlapFixture();
  await f.errand("other", { files: { [SHARED]: "changed\n" } });
  expect(await f.read([SHARED, "src/other.ts"])).toEqual({ state: "overlap", missing: [], fetch: { status: "none" },
    overlaps: [{ kind: "errand", workItem: "other", owner: "test-user", branch: "chore/other", paths: [SHARED] }] });
});

it("finds a path committed only at a remote copy that is ahead of the local branch", async () => {
  const f = await createOverlapFixture();
  await addBareRemote(f.root);
  const other = await f.errand("other");
  const ahead = await f.commitTo(other.branch, { [SHARED]: "changed\n" });
  await f.exec("git", ["update-ref", `refs/remotes/origin/${other.branch}`, ahead]);
  await f.exec("git", ["branch", "-f", other.branch, "main"]);
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ workItem: "other", paths: [SHARED] }] });
});

it("finds an uncommitted edit in another item's checkout", async () => {
  const f = await createOverlapFixture();
  const other = await f.errand("other", { held: "a checkout" });
  await writeIn(other.path, SHARED, "changed\n");
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ worktreePath: other.path, paths: [SHARED] }] });
});

it("finds a path among more of them than one command line can hold", async () => {
  const f = await createOverlapFixture();
  await f.errand("committed", { files: { [SHARED]: "changed\n" } });
  const other = await f.errand("uncommitted", { held: "a checkout" });
  await writeIn(other.path, "src/other.ts", "changed\n");
  await writeIn(other.path, "docs/new/page.md", "new\n");
  await writeIn(other.path, "docs/unasked.md", "new\n");
  const many = Array.from({ length: 12_000 }, (_, index) => `src/${"a-long-name-".repeat(16)}${index}.ts`);
  const read = await f.read([...many, SHARED, "src/other.ts", "docs/new/page.md"]);
  expect(read).toMatchObject({ state: "overlap", missing: [] });
  expect(read.state === "overlap" && Object.fromEntries(read.overlaps.map(({ workItem, paths }) => [workItem, paths])))
    .toEqual({ committed: [SHARED], uncommitted: ["src/other.ts", "docs/new/page.md"] });
});

it("finds an untracked file that the person's settings keep out of git status", async () => {
  const f = await createOverlapFixture();
  const other = await f.errand("other", { held: "a checkout" });
  await writeIn(other.path, "docs/new/page.md", "new\n");
  await f.exec("git", ["config", "status.showUntrackedFiles", "no"]);
  expect(await f.read(["docs/new/page.md"])).toMatchObject({ state: "overlap", overlaps: [{ paths: ["docs/new/page.md"] }] });
});

it("finds a file inside an untracked folder that is itself asked about", async () => {
  const f = await createOverlapFixture();
  const other = await f.errand("other", { held: "a checkout" });
  await writeIn(other.path, "docs/new/page.md", "new\n");
  expect(await f.read(["docs/", "docs/new/page.md", "docs/new/absent.md"]))
    .toMatchObject({ state: "overlap", overlaps: [{ paths: ["docs/", "docs/new/page.md"] }] });
});

it.each(["skip-worktree", "assume-unchanged"])("finds an edit that the %s mark hides", async mark => {
  const f = await createOverlapFixture();
  const other = await f.errand("other", { held: "a checkout" });
  await f.exec("git", ["update-index", `--${mark}`, SHARED], { cwd: other.path });
  await writeIn(other.path, SHARED, "changed\n");
  expect((await f.exec("git", ["status", "--porcelain"], { cwd: other.path })).stdout).toBe("");
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ paths: [SHARED] }] });
});

it.each(["committed", "staged"])("finds both ends of a %s rename", async mode => {
  const f = await createOverlapFixture();
  const other = await f.errand("other", { held: "a checkout" });
  await f.exec("git", ["config", "diff.renames", "true"]);
  await f.exec("git", ["mv", SHARED, "src/moved.ts"], { cwd: other.path });
  if (mode === "committed") await f.exec("git", ["commit", "-qm", "rename"], { cwd: other.path });
  expect(await f.read([SHARED, "src/moved.ts"])).toMatchObject({ state: "overlap", overlaps: [{ paths: [SHARED, "src/moved.ts"] }] });
});

it.each(["committed", "uncommitted"])("finds %s paths that Git quotes or reads as a pattern", async mode => {
  const f = await createOverlapFixture();
  // Windows allows neither a quote nor a colon in a file name
  const paths = process.platform === "win32" ? ["docs/café.md", "docs/[draft].md"] : ["docs/café \"menu\".md", "docs/[draft].md", ":!odd.md"];
  const other = await f.errand("other", { held: "a checkout" });
  await f.exec("git", ["config", "core.quotePath", "true"]);
  for (const path of paths) await writeIn(other.path, path, "changed\n");
  if (mode === "committed") {
    await f.exec("git", ["add", "-A"], { cwd: other.path });
    await f.exec("git", ["commit", "-qm", "odd names"], { cwd: other.path });
  }
  expect(await f.read([...paths, SHARED])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ paths }] });
});

it.each(["committed", "uncommitted"])("finds the %s change of a submodule that every setting ignores", async mode => {
  const f = await createOverlapFixture();
  const library = await createTempRepo("arc-overlap-submodule-");
  onTestFinished(() => cleanupTempDir(library));
  await f.exec("git", ["commit", "-q", "--allow-empty", "-m", "one"], { cwd: library });
  await f.exec("git", ["-c", "protocol.file.allow=always", "submodule", "--quiet", "add", library, "vendor/library"]);
  await f.exec("git", ["commit", "-qam", "add a submodule"]);
  await f.exec("git", ["commit", "-q", "--allow-empty", "-m", "two"], { cwd: library });
  const other = await f.errand("other", { held: "a checkout" });
  await f.exec("git", ["-c", "protocol.file.allow=always", "submodule", "--quiet", "update", "--init"], { cwd: other.path });
  await f.exec("git", ["-c", "protocol.file.allow=always", "pull", "-q", "origin", "main"], { cwd: join(other.path, "vendor/library") });
  if (mode === "committed") await f.exec("git", ["commit", "-qam", "move the submodule"], { cwd: other.path });
  await f.exec("git", ["config", "diff.ignoreSubmodules", "all"]);
  await f.exec("git", ["config", "submodule.vendor/library.ignore", "all"]);
  expect((await f.exec("git", ["diff", "--name-only", "main"], { cwd: other.path })).stdout).toBe("");
  expect(await f.read(["vendor/library"])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ paths: ["vendor/library"] }] });
});

it("finds another owner's work and names the owner", async () => {
  const f = await createOverlapFixture();
  await f.errand("other", { owner: "bob", files: { [SHARED]: "changed\n" } });
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", overlaps: [{ workItem: "other", owner: "bob", paths: [SHARED] }] });
});

it("reads a paused design unit and not one that is parked in the backlog", async () => {
  const f = await createOverlapFixture();
  const links = (ref: string) => ({ branches: [{ repository: f.project, ref, linkedAs: "created" as const, excluded: [] }] });
  for (const name of ["paused", "parked"]) {
    await f.exec("git", ["branch", `feat/${name}`, "main"]);
    await f.commitTo(`feat/${name}`, { [SHARED]: `${name}\n` });
  }
  await f.seedMeta("parked", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" }, links("feat/parked"));
  const paused = await f.seedMeta("paused", {}, { kind: "active" }, links("feat/paused"));
  lifecycleSuccess(await f.store.write({ action: "put", reference: paused.reference, expected: paused.version,
    content: `${paused.content}\n## Pause\n\n- **Paused By:** \`test-user\`\n- **Since:** \`2026-10-15T00:00:00Z\`\n- **Reason:** Waiting for review\n`,
    placement: { kind: "active" }, links: paused.links, provenance: { verb: "pause", lifecycleAction: "update" } }));
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", missing: [],
    overlaps: [{ kind: "work-unit", workItem: "paused", branch: "feat/paused", paths: [SHARED] }] });
});

it("compares a change that touches only .arc files as it does any other", async () => {
  const f = await createOverlapFixture(), config = ".arc/system/arc-config.yml";
  await f.errand("other", { files: { [config]: "branch.base: main\n# changed\n" } });
  expect(await f.read([config])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ workItem: "other", paths: [config] }] });
});

it("finds an uncommitted edit in a checkout that holds an item's branch without its claim", async () => {
  const f = await createOverlapFixture();
  const other = await f.errand("other", { held: "an unclaimed checkout" });
  await writeIn(other.path, SHARED, "changed\n");
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ workItem: "other", paths: [SHARED] }] });
});

it("finds a commit in the checkout of a design unit that has no branch yet", async () => {
  const f = await createOverlapFixture();
  const planning = await f.seedMeta("planning", { state: "Planning", currentWorkflow: "draft-design" }), path = await f.checkout("planning");
  await writeWorktreeMarker(path, { spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-10-15T00:00:00Z",
    createdFor: boundWorkUnitSubject(planning) });
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 1 });
  await writeIn(path, SHARED, "changed\n");
  await f.exec("git", ["commit", "-qam", "detached"], { cwd: path });
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", missing: [], overlaps: [{ workItem: "planning", paths: [SHARED] }] });
});

it("never reads the Errand that asks, even where a second checkout carries its claim", async () => {
  const f = await createOverlapFixture();
  await writeIn(f.asking.path, SHARED, "changed\n");
  await f.exec("git", ["commit", "-qam", "own change"], { cwd: f.asking.path });
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 0 });
  await f.claim(await f.checkout("copied"), f.asking.slug, f.asking.claimId);
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 0 });
});

it("reads the design unit that an Errand was launched from", async () => {
  const f = await createOverlapFixture();
  await f.exec("git", ["branch", "feat/parent", "main"]);
  await f.commitTo("feat/parent", { [SHARED]: "changed\n" });
  await f.seedMeta("parent", {}, { kind: "active" }, { branches: [{ repository: f.project, ref: "feat/parent", linkedAs: "created", excluded: [] }] });
  expect(await f.read([SHARED])).toMatchObject({ state: "overlap", overlaps: [{ workItem: "parent", paths: [SHARED] }] });
});

it("takes a change made on the base since an item left it as no change of the item's", async () => {
  const f = await createOverlapFixture();
  await f.errand("one", { files: { "src/other.ts": "one\n" } });
  await writeIn(f.root, SHARED, "changed on the base\n");
  await f.exec("git", ["commit", "-qam", "move the base"]);
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 1 });
  await f.exec("git", ["branch", "chore/two", "main~1"]);
  await f.commitTo("chore/two", { "src/other.ts": "two\n" });
  await f.errand("two", { branch: false });
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 2 });
});
