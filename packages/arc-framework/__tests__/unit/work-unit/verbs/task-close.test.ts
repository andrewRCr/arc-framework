/** Task closure and deferral use checked reference-store batches and scripted Git boundaries. */
import { readFile } from "node:fs/promises";
import { createClashDouble } from "../../../helpers/store/clash-double.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { expect, it } from "vitest";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { scriptGitExec, scriptRawGitExec } from "../../../helpers/git-exec-fake.js";
import { recordReferences, type Links, type Store } from "../../../../src/lib/store/index.js";
import { runTaskClose, runTaskDefer, runTaskUncapture, type TaskVerbContext } from "../../../../src/lib/work-unit/verbs/task-close.js";
import { taskMarkStep } from "../../../../src/lib/store/pre-flip-steps.js";
import { writeMetaNextAction } from "../../../../src/lib/store/kinds/meta/writers.js";

const first = "a".repeat(40), second = "b".repeat(40), base = "c".repeat(40);
const branch = () => ({ repository: "repo", ref: "feat/demo", linkedAs: "created" as const, excluded: [] });
const held = (sha: string) => ({ repository: "repo", sha });
const tasks = (parent = " ", a = " ", b = " ") => `# Task List: demo\n\n### \`[${parent}]\` **1.1 Work**\n\n- _Goal:_ Build the work.\n\n    - \`[${a}]\` **1.1.a First**\n    - \`[${b}]\` **1.1.b Second**\n\n### \`[ ]\` **1.2 Later**\n\n- _Goal:_ Finish.\n`;
function facade(store: Store): Store {
  return { capabilities: store.capabilities, read: (input) => store.read(input), lookup: (input) => store.lookup(input),
    list: (input) => store.list(input), write: (input) => store.write(input), batch: (input) => store.batch(input),
    version: () => store.version(), history: (input) => store.history(input), changes: (input) => store.changes(input), pull: (input) => store.pull(input), push: (input) => store.push(input), maintain: () => store.maintain() };
}
async function harness(content = tasks(), links: Links = { branches: [{ repository: "repo", ref: "feat/demo", linkedAs: "created", excluded: [] }] }, objectType = "commit", outstanding = "", objectIds = [first, second]) {
  const { store, seedMeta, seed } = createLifecycleHarness();
  const meta = await seedMeta("demo", {}, { kind: "active" }, links);
  const taskRef = recordReferences["work-item/task-list"](meta.reference.owner);
  await seed(taskRef, content);
  const git = scriptGitExec([
    { match: ["symbolic-ref", "--quiet", "HEAD"], responses: [{ stdout: "refs/heads/feat/demo\n" }] },
    { match: ["remote"], responses: [{ stdout: "" }] },
    { match: { predicate: (args) => args[1] === "rev-parse" && args[2]?.startsWith("--disambiguate=") === true },
      responses: [({ args }) => ({ stdout: objectIds.filter((sha) => sha.startsWith(args[2]?.slice("--disambiguate=".length) ?? "")).join("\n") })] },
    { match: { prefix: ["--no-replace-objects", "rev-parse"] }, responses: [{ stdout: base }] },
    { match: { prefix: ["--no-replace-objects", "rev-list"] }, responses: [{ stdout: outstanding }] },
    { match: { prefix: ["--no-replace-objects", "cat-file", "-t"] }, responses: [{ stdout: `${objectType}\n` }] },
    { match: { prefix: ["--no-replace-objects", "merge-base"] }, responses: [{ stdout: "" }] },
  ]);
  const raw = scriptRawGitExec([
    { match: ["--no-replace-objects", "cat-file", "--batch"], responses: [({ options }) => ({ stdout: Buffer.from(Buffer.from(options?.input ?? []).toString().trim().split("\n").map((sha) => `${sha} missing\n`).join("")) })] },
  ]);
  const ctx: TaskVerbContext = { store, cwd: "/repo", slug: "demo", baseBranch: "main", projectId: async () => "repo", exec: git.exec, execRaw: raw.exec };
  return { ctx, store, git, taskRef, meta, seedMeta,
    setNextAction: async (nextAction: string) => lifecycleSuccess(await store.write({ action: "put", reference: meta.reference, expected: meta.version,
      content: writeMetaNextAction(meta.content, nextAction), placement: { kind: "active" }, provenance: { verb: "handoff-write", lifecycleAction: "handoff" } })),
    readTasks: async () => lifecycleSuccess(await store.read({ reference: taskRef })),
    readMeta: async () => lifecycleSuccess(await store.read({ reference: meta.reference })),
  };
}
it("preserves task records on an interrupted branch probe and closes after repair", async () => {
  const h = await harness(), beforeTasks = await h.readTasks(), beforeMeta = await h.readMeta();
  const failure = Object.assign(new Error("Branch probe interrupted"), { exitCode: 1, isCanceled: true });
  const original = h.ctx.exec;
  let broken = true;
  h.ctx.exec = async (command, args, options) => {
    if (broken && args[0] === "symbolic-ref") throw failure;
    return original(command, args, options);
  };
  await expect(runTaskClose(h.ctx)).rejects.toBe(failure);
  expect(await h.readTasks()).toEqual(beforeTasks);
  expect(await h.readMeta()).toEqual(beforeMeta);
  broken = false;
  expect(await runTaskClose(h.ctx)).toMatchObject({ status: "closed", ids: ["1.1.a"] });
  expect((await h.readTasks()).content).toBe(tasks(" ", "x", " "));
});

it("bare close closes only the cursor leaf", async () => {
  const h = await harness();
  const result = await runTaskClose(h.ctx);
  expect(result).toMatchObject({ status: "closed", ids: ["1.1.a"] });
  expect((await h.readTasks()).content).toBe(tasks(" ", "x", " "));
});
it("advances the handoff pointer in the same batch as a state-only close", async () => {
  const h = await harness();
  await h.setNextAction("Start Task 1.1.a — First");
  const before = lifecycleSuccess(await h.store.version());
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"], stateOnly: true })).toMatchObject({ status: "closed", captured: [] });
  expect((await h.readMeta()).fields).toMatchObject({ nextAction: "Start Task 1.1.b — Second" });
  expect((await h.readTasks()).content).toBe(tasks(" ", "x", " "));
  const changes = lifecycleSuccess(await h.store.changes({ from: before, to: lifecycleSuccess(await h.store.version()) }));
  expect(changes.map(({ reference }) => reference.kind).sort()).toEqual(["work-item/meta", "work-item/task-list"]);
  const [metaChange, taskChange] = changes;
  expect(metaChange?.provenance).toMatchObject({ verb: "task-close", batchId: expect.any(String) });
  if (metaChange === undefined || !("batchId" in metaChange.provenance)) throw new Error("Missing meta batch provenance");
  expect(taskChange?.provenance).toMatchObject({ verb: "task-close", batchId: metaChange.provenance.batchId });
});
it.each([
  { pointer: "Start Task 1.1.b — Second", close: "1.2" },
  { pointer: "Before closing, confirm the earlier decision.", close: "1.1.a" },
  { pointer: "Start Task 1.1.a — First, after confirming the decision.", close: "1.1.a" },
])("preserves the authored action when closing $close with '$pointer'", async ({ pointer, close }) => {
  const h = await harness();
  await h.setNextAction(pointer);
  const before = await h.readMeta();
  expect(await runTaskClose(h.ctx, { ids: [close], stateOnly: true })).toMatchObject({ status: "closed" });
  expect((await h.readMeta()).content).toBe(before.content);
});
it("advances a pointer to a parent closed by its last child", async () => {
  const h = await harness(tasks(" ", "x", " "));
  await h.setNextAction("Start Task 1.1 — Work");
  expect(await runTaskClose(h.ctx, { ids: ["1.1.b"], stateOnly: true })).toMatchObject({ status: "closed" });
  expect((await h.readMeta()).fields).toMatchObject({ nextAction: "Start Task 1.2 — Later" });
});
it.each([
  { ids: [], skippedMarker: "~" },
  { ids: ["1.1.a", "1.1.b"], skippedMarker: "x" },
])("shows what closing $ids does after the first sibling is skipped", async ({ ids, skippedMarker }) => {
  const h = await harness();
  expect(await runTaskDefer(h.ctx, "1.1.a")).toMatchObject({ status: "deferred" });
  expect((await h.readTasks()).content).toBe(tasks(" ", "~", " "));
  expect(await runTaskClose(h.ctx, { ids })).toMatchObject({ status: "closed", captured: [] });
  expect((await h.readTasks()).content).toBe(tasks("x", skippedMarker, "x"));
});
it("the task loop applies the named deferral after approval and before saving the increment", async () => {
  const loop = await readFile(new URL("../../../../arc/system/workflows/arc/process-task-loop.template.md", import.meta.url), "utf8");
  const approval = loop.indexOf("**MANDATORY STOP**");
  const save = loop.indexOf("arc save", approval);
  expect(approval).toBeGreaterThan(-1);
  expect(save).toBeGreaterThan(approval);
  const afterApproval = loop.slice(approval, save);
  expect(afterApproval, "An approved skip needs a named deferral before save").toContain("`arc task defer <id>`");
  expect(loop.slice(0, approval)).not.toContain("`arc task defer <id>`");
  expect(afterApproval).toMatch(/exclude[^.]+deferred[^.]+clos/isu);
  expect(afterApproval).toMatch(/if[^.]+only deferrals[^.]+save/isu);

  const h = await harness();
  expect(await runTaskDefer(h.ctx, "1.1.a")).toMatchObject({ status: "deferred", ids: ["1.1.a"] });
  expect((await h.readTasks()).content).toBe(tasks(" ", "~", " "));
});
it.each([
  { scope: "an approved batch", approved: ["1.1.a", "1.1.b"], expected: tasks("x", "x", "x") },
  { scope: "a later approved leaf", approved: ["1.1.b"], expected: tasks(" ", " ", "x") },
])("the workflow's state-only close marks $scope", async ({ approved, expected }) => {
  const workflow = await readFile(new URL("../../../../arc/system/workflows/arc/process-task-loop.template.md", import.meta.url), "utf8");
  const afterApproval = workflow.slice(workflow.indexOf("**MANDATORY STOP**"));
  const command = /(?:no tracked (?:file|change)|state-only)[^`.]*`(arc task close\b[^`]*)`/iu.exec(afterApproval)?.[1];
  if (!command) throw new Error("Missing standalone close command in the state-only instruction");
  const args = command.replace(/<ids?>/u, approved.join(" ")).split(/\s+/u).slice(3);
  const params = { ids: args.filter(arg => !arg.startsWith("--")), stateOnly: args.includes("--state-only") };

  const h = await harness(undefined, undefined, undefined, first);
  expect(await runTaskClose(h.ctx, params)).toMatchObject({ status: "closed", captured: [] });
  expect((await h.readTasks()).content).toBe(expected);
});
it("refuses conflicting capture options and closes after an explicit capture is chosen", async () => {
  const h = await harness();
  const beforeTasks = await h.readTasks(), beforeMeta = await h.readMeta();
  const params = { ids: ["1.1.a"], commits: [first], stateOnly: true };
  expect(await runTaskClose(h.ctx, params)).toMatchObject({ status: "refused", code: "capture-options-conflict",
    reason: expect.stringContaining("--state-only and --commit"), remedy: { text: expect.stringContaining("arc task close") } });
  expect(await h.readTasks()).toEqual(beforeTasks);
  expect(await h.readMeta()).toEqual(beforeMeta);
  expect(await runTaskClose(h.ctx, { ids: params.ids, commits: params.commits })).toMatchObject({ status: "closed", captured: [first] });
});
it("named set closes leaves and its cascade parent without capturing the parent", async () => {
  const h = await harness();
  expect((await runTaskClose(h.ctx, { ids: ["1.1.a", "1.1.b"], commits: [first] })).status).toBe("closed");
  expect((await h.readTasks()).content).toBe(tasks("x", "x", "x"));
  expect((await h.readMeta()).links?.taskCaptures).toEqual({ "1.1.a": [{ repository: "repo", sha: first }], "1.1.b": [{ repository: "repo", sha: first }] });
});
it("closing a named parent closes its open subtasks with captures", async () => {
  const h = await harness();
  await runTaskClose(h.ctx, { ids: ["1.1"], commits: [first] });
  expect((await h.readTasks()).content).toBe(tasks("x", "x", "x"));
  expect(Object.keys((await h.readMeta()).links?.taskCaptures ?? {})).toEqual(["1.1", "1.1.a", "1.1.b"]);
});
it("re-close adds a capture and keeps all prior captures; an empty re-close says unchanged", async () => {
  const h = await harness();
  await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [first] });
  await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [second] });
  expect((await h.readMeta()).links?.taskCaptures?.["1.1.a"]).toEqual([{ repository: "repo", sha: first }, { repository: "repo", sha: second }]);
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"] })).toMatchObject({ status: "closed", changed: false, captured: [] });
});
it("deferring the last open subtask closes its parent x when another child was completed", async () => {
  const h = await harness(tasks(" ", "x", " "));
  expect(await runTaskDefer(h.ctx, "1.1.b")).toMatchObject({ status: "deferred" });
  expect((await h.readTasks()).content).toBe(tasks("x", "x", "~"));
  expect((await h.readMeta()).links?.taskCaptures).toBeUndefined();
});
it("deferring a parent defers its open children and closes it ~", async () => {
  const h = await harness(); await runTaskDefer(h.ctx, "1.1");
  expect((await h.readTasks()).content).toBe(tasks("~", "~", "~"));
});
it("a parent deferred over an already completed child closes x", async () => {
  const h = await harness(tasks(" ", "x", " ")); await runTaskDefer(h.ctx, "1.1");
  expect((await h.readTasks()).content).toBe(tasks("x", "x", "~"));
});
it("explicit capture removes every matching exclusion and keeps unrelated branches", async () => {
  const h = await harness(tasks(), { branches: [
    { repository: "repo", ref: "feat/demo", linkedAs: "adopted", excluded: [{ repository: "repo", sha: first }] },
    { repository: "other", ref: "feat/demo", linkedAs: "created", excluded: [{ repository: "other", sha: first }] },
  ] });
  await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [first] });
  expect((await h.readMeta()).links?.branches?.map((branch) => branch.excluded)).toEqual([[], [{ repository: "other", sha: first }]]);
});
it.each(["x", "~"])("defer refuses an already %s task without changes", async (marker) => {
  const h = await harness(tasks(" ", marker, " "));
  const before = await h.readTasks();
  expect(await runTaskDefer(h.ctx, "1.1.a")).toMatchObject({ status: "refused", remedy: { text: expect.stringContaining("new task") } });
  expect(await h.readTasks()).toEqual(before);
});
it("unknown IDs refuse with available IDs before any records change", async () => {
  const h = await harness(); const before = await h.readTasks();
  expect(await runTaskClose(h.ctx, { ids: ["9.9"] })).toMatchObject({ status: "refused", remedy: { text: expect.stringContaining("1.1.a") } });
  expect(await h.readTasks()).toEqual(before);
});
it("no cursor task refuses and names a deferred task's close", async () => {
  const h = await harness(tasks("~", "~", "~").replace("### `[ ]` **1.2", "### `[~]` **1.2"));
  expect(await runTaskClose(h.ctx)).toMatchObject({ status: "refused", remedy: { text: expect.stringContaining("arc task close 1.1") } });
});
it.each(["close", "defer"] as const)("%s refuses unsupported before the flip, naming the hand mark and its commit", async (operation) => {
  const h = await harness(); h.ctx.store = { ...facade(h.store), capabilities: { stateOffBranch: false } };
  const result = operation === "close" ? await runTaskClose(h.ctx) : await runTaskDefer(h.ctx, "1.1");
  expect(result).toMatchObject({ status: "refused", code: "unsupported", remedy: { text: taskMarkStep(operation) } });
});
it.each(["Planning", "Active"] as const)("no branch link on %s names the activation repair", async (state) => {
  const h = await harness(tasks(), {});
  const { writeMetaState, writeMetaCurrentWorkflow } = await import("../../../../src/lib/store/kinds/meta/writers.js");
  lifecycleSuccess(await h.store.write({ action: "put", reference: h.meta.reference, expected: h.meta.version,
    content: writeMetaCurrentWorkflow(writeMetaState(h.meta.content, state), state === "Planning" ? "draft-design" : "process-task-loop"), placement: { kind: "active" }, provenance: { verb: "seed-state", lifecycleAction: "set" } }));
  const result = await runTaskClose(h.ctx);
  expect(result).toMatchObject({ status: "refused", code: "branch-unlinked", remedy: { text: expect.stringContaining(state === "Planning" ? "arc activate" : "arc deactivate demo") } });
});

it.each(["close", "defer", "uncapture"])("%s checks the pause before Git or task mutation", async (operation) => {
  const h = await harness(); const { writeMetaPause } = await import("../../../../src/lib/store/kinds/meta/writers.js");
  lifecycleSuccess(await h.store.write({ action: "put", reference: h.meta.reference, expected: h.meta.version,
    content: writeMetaPause(h.meta.content, { pausedBy: SlugSchema.parse("test-user"), since: "2026-10-14T00:00:00Z", reason: "Waiting", waitsOn: null, open: false, resumeNotes: null }),
    placement: { kind: "active" }, provenance: { verb: "pause", lifecycleAction: "pause" } }));
  const before = await h.readTasks();
  const result = operation === "close" ? await runTaskClose(h.ctx) : operation === "defer" ? await runTaskDefer(h.ctx, "1.1.a")
    : await runTaskUncapture(h.ctx, { ids: ["1.1.a"], commits: [first] });
  expect(result).toMatchObject({ status: "refused", code: "paused", remedy: { argv: ["arc", "resume", "demo"] } });
  expect(await h.readTasks()).toEqual(before);
});
it.each(["close", "defer"] as const)("concurrent metadata changes refuse a %s atomically", async (operation) => {
  const h = await harness();
  await h.setNextAction("Start Task 1.1.a — First");
  const before = await h.readTasks(), meta = await h.readMeta(), original = h.store.batch.bind(h.store);
  let changed = false;
  h.ctx.store = { ...facade(h.store), batch: async (input) => {
    if (!changed) {
      changed = true;
      lifecycleSuccess(await h.store.write({ action: "put", reference: meta.reference, expected: meta.version,
        content: writeMetaNextAction(meta.content, "A newer instruction"), placement: { kind: "active" },
        provenance: { verb: "handoff-write", lifecycleAction: "handoff" } }));
    }
    return original(input);
  } };
  const apply = () => operation === "close" ? runTaskClose(h.ctx, { ids: ["1.1.a"], stateOnly: true }) : runTaskDefer(h.ctx, "1.1.a");
  expect(await apply()).toMatchObject({ status: "refused", code: "version-conflict", refusal: { code: "version-conflict" } });
  expect(await h.readTasks()).toEqual(before);
  expect((await h.readMeta()).fields).toMatchObject({ nextAction: "A newer instruction" });
  expect(await apply()).toMatchObject({ status: operation === "close" ? "closed" : "deferred" });
  expect((await h.readMeta()).fields).toMatchObject({ nextAction: "A newer instruction" });
});
it("a malformed sibling lifecycle record refuses before task writes", async () => {
  const h = await harness(); const before = await h.readTasks();
  const sibling = await h.store.write({ action: "put", reference: recordReferences["work-item/meta"](h.meta.reference.owner), expected: h.meta.version,
    content: h.meta.content, placement: { kind: "active" }, provenance: { verb: "seed", lifecycleAction: "keep" } });
  lifecycleSuccess(sibling);
  const list = h.store.list.bind(h.store);
  h.ctx.store = { ...facade(h.store), read: h.store.read.bind(h.store), lookup: h.store.lookup.bind(h.store), list: async (input) => {
    const result = await list(input);
    if (result.status === "ok" && result.result.status === "complete") return { status: "ok", result: { ...result.result, diagnostics: [{ kind: "malformed", key: "sibling",
      condition: "Sibling metadata is malformed", remedy: { text: "Repair sibling metadata" } }] } };
    return result;
  } };
  expect(await runTaskClose(h.ctx)).toMatchObject({ status: "refused", code: "inventory-incomplete", reason: expect.stringContaining("Repair sibling metadata") });
  expect(await h.readTasks()).toEqual(before);
});

it.each(["detached", "unlinked"])("%s checkout refuses and names its work branch", async (kind) => {
  const h = await harness(); h.ctx.exec = scriptGitExec([{ match: ["symbolic-ref", "--quiet", "HEAD"],
    responses: [kind === "detached" ? { failure: { exitCode: 1 } } : { stdout: "other-branch" }] }]).exec;
  expect(await runTaskClose(h.ctx)).toMatchObject({ status: "refused", code: "branch-unlinked", remedy: { text: expect.stringContaining("git switch feat/demo") } });
});
function emptiedBase(revList: { stdout: string }[]) {
  return scriptGitExec([
    { match: ["symbolic-ref", "--quiet", "HEAD"], responses: [{ stdout: "refs/heads/feat/demo" }] },
    { match: ["remote"], responses: [{ stdout: "origin" }] },
    { match: { prefix: ["fetch"] }, responses: [{ stdout: "" }] },
    { match: { prefix: ["--no-replace-objects", "rev-parse"] }, responses: [{ stdout: base }] },
    { match: { prefix: ["--no-replace-objects", "rev-list"] }, responses: revList },
  ]).exec;
}
it("a base refresh that empties the set refuses and names a plain retry that closes without captures", async () => {
  const h = await harness(); const before = await h.readTasks();
  h.ctx.exec = emptiedBase([{ stdout: first }, { stdout: "" }]);
  const refused = await runTaskClose(h.ctx);
  expect(refused).toMatchObject({ status: "refused", code: "base-emptied-set", reason: expect.stringContaining(first),
    remedy: { text: expect.stringContaining("Otherwise rerun arc task close 1.1.a;") } });
  expect(refused.status === "refused" ? refused.remedy?.text : "").not.toContain("--state-only");
  expect(await h.readTasks()).toEqual(before);
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"] })).toMatchObject({ status: "closed", captured: [] });
});
it("the plain retry captures a commit made after the base refresh emptied the set", async () => {
  const h = await harness();
  h.ctx.exec = emptiedBase([{ stdout: first }, { stdout: "" }, { stdout: second }]);
  expect(await runTaskClose(h.ctx)).toMatchObject({ status: "refused", code: "base-emptied-set" });
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"] })).toMatchObject({ status: "closed", captured: [second] });
  expect((await h.readMeta()).links?.taskCaptures?.["1.1.a"]).toEqual([held(second)]);
});
it("release precheck accepts an emptied precommit set for the new commit to follow", async () => {
  const h = await harness(); const { prepareTaskClose } = await import("../../../../src/lib/work-unit/verbs/task-close.js");
  h.ctx.exec = scriptGitExec([
    { match: ["symbolic-ref", "--quiet", "HEAD"], responses: [{ stdout: "refs/heads/feat/demo" }] },
    { match: ["remote"], responses: [{ stdout: "origin" }] },
    { match: { prefix: ["fetch"] }, responses: [{ stdout: "" }] },
    { match: { prefix: ["--no-replace-objects", "rev-parse"] }, responses: [{ stdout: base }] },
    { match: { prefix: ["--no-replace-objects", "rev-list"] }, responses: [{ stdout: first }, { stdout: "" }] },
  ]).exec;
  expect(await prepareTaskClose(h.ctx, {}, { precommit: true })).toMatchObject({ status: "prepared" });
});


it.each([
  { sha: first, length: 10 },
  { sha: "d".repeat(64), length: 40 },
])("captures unique abbreviated commit IDs as full IDs ($length hex digits)", async ({ sha, length }) => {
  const h = await harness(tasks(), undefined, "commit", "", [sha]);
  const commits = [sha.slice(0, length), sha];
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"], commits })).toMatchObject({ status: "closed", captured: [sha] });
  expect((await h.readMeta()).links?.taskCaptures).toEqual({ "1.1.a": [held(sha)] });
});

it("refuses ambiguous abbreviated commit IDs without closing, then accepts a longer prefix", async () => {
  const similar = first.slice(0, 10) + "e".repeat(30);
  const h = await harness(tasks(), undefined, "commit", "", [first, similar]);
  const beforeTasks = await h.readTasks(), beforeMeta = await h.readMeta();
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [first.slice(0, 10)] })).toMatchObject({
    status: "refused", reason: expect.stringContaining("ambiguous"),
    remedy: { text: expect.stringContaining("longer") },
  });
  expect(await h.readTasks()).toEqual(beforeTasks);
  expect(await h.readMeta()).toEqual(beforeMeta);
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [first.slice(0, 11)] })).toMatchObject({
    status: "closed", captured: [first],
  });
});

it("refuses abbreviated IDs of non-commit objects without closing", async () => {
  const h = await harness(tasks(), undefined, "tag");
  const beforeTasks = await h.readTasks(), beforeMeta = await h.readMeta();
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [first.slice(0, 10)] })).toMatchObject({
    status: "refused", reason: expect.stringContaining("not a commit"),
  });
  expect(await h.readTasks()).toEqual(beforeTasks);
  expect(await h.readMeta()).toEqual(beforeMeta);
});

it("refuses an explicit tag object before changing task marks or captures", async () => {
  const h = await harness(tasks(), undefined, "tag");
  const beforeTasks = await h.readTasks(), beforeMeta = await h.readMeta();
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [first] }))
    .toMatchObject({ status: "refused", reason: expect.stringContaining("not a commit") });
  expect(await h.readTasks()).toEqual(beforeTasks);
  expect(await h.readMeta()).toEqual(beforeMeta);
});

it("closes tasks using its selected metadata pause after a mid-verb name clash", async () => {
  const h = await harness();
  const other = await h.seedMeta("other");
  h.ctx.store = createClashDouble(h.store, { slug: "demo", holders: [h.meta.reference, other.reference], mode: "mid-verb" });
  expect(await runTaskClose(h.ctx)).toMatchObject({ status: "closed", ids: ["1.1.a"] });
  expect((await h.readTasks()).content).toBe(tasks(" ", "x", " "));
  expect(lifecycleSuccess(await h.store.read({ reference: other.reference }))).toEqual(other);
});
it("an explicit capture of a commit another task holds closes and names that holder", async () => {
  const h = await harness(tasks(), { branches: [branch()], taskCaptures: { "1.2": [held(first)] } });
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"], commits: [first] })).toMatchObject({ status: "closed", shared: [{ sha: first, holders: ["1.2"] }] });
  expect((await h.readMeta()).links?.taskCaptures).toEqual({ "1.2": [held(first)], "1.1.a": [held(first)] });
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a", "1.2"], commits: [first] })).toMatchObject({ status: "closed", shared: [] });
});
it("uncapture removes a link and keeps a commit another task still holds out of the exclusions", async () => {
  const h = await harness(tasks("x", "x", "x"), { branches: [branch()], taskCaptures: { "1.1.a": [held(first), held(second)], "1.1.b": [held(first)] } });
  expect(await runTaskUncapture(h.ctx, { ids: ["1.1.a"], commits: [first] })).toEqual({ status: "uncaptured", removed: [{ task: "1.1.a", sha: first }], excluded: [] });
  const links = (await h.readMeta()).links;
  expect(links?.taskCaptures).toEqual({ "1.1.a": [held(second)], "1.1.b": [held(first)] });
  expect(links?.branches?.[0]?.excluded).toEqual([]);
  expect((await h.readTasks()).content).toBe(tasks("x", "x", "x"));
});
it("uncapture excludes a commit no task holds until an explicit close captures it to its task", async () => {
  const h = await harness(tasks(" ", "x", " "), { branches: [branch()], taskCaptures: { "1.1.a": [held(first)] } }, "commit", first);
  expect(await runTaskUncapture(h.ctx, { ids: ["1.1.a"], commits: [first] })).toMatchObject({ status: "uncaptured", excluded: [first] });
  expect((await h.readMeta()).links?.taskCaptures?.["1.1.a"]).toBeUndefined();
  expect((await h.readMeta()).links?.branches?.[0]?.excluded).toEqual([held(first)]);
  expect(await runTaskClose(h.ctx, { ids: ["1.1.b"] })).toMatchObject({ status: "closed", captured: [] });
  expect(await runTaskClose(h.ctx, { ids: ["1.2"], commits: [first] })).toMatchObject({ status: "closed", captured: [first], shared: [] });
  const links = (await h.readMeta()).links;
  expect(links?.taskCaptures).toEqual({ "1.2": [held(first)] });
  expect(links?.branches?.[0]?.excluded).toEqual([]);
});
it("uncapture refuses a task that does not hold the commit, names the holders without choosing one, and then removes the chosen link", async () => {
  const h = await harness(tasks("x", "x", "x"), { branches: [branch()], taskCaptures: { "1.1.b": [held(first)], "1.2": [held(first)] } });
  const before = await h.readMeta();
  expect(await runTaskUncapture(h.ctx, { ids: ["1.1.b", "1.1.a"], commits: [first] })).toMatchObject({ status: "refused", code: "capture-not-held",
    reason: `Task 1.1.a does not hold commit ${first}.`,
    remedy: { text: "Nothing was removed. Tasks holding it: 1.1.b, 1.2. Rerun arc task uncapture with only the tasks whose link is wrong." } });
  expect(await h.readMeta()).toEqual(before);
  expect(await runTaskUncapture(h.ctx, { ids: ["1.1.b"], commits: [first] })).toMatchObject({ status: "uncaptured", removed: [{ task: "1.1.b", sha: first }] });
});
it.each([["1.1.a", "1.1.b"], ["1.1.b", "1.1.a"]])("uncapture from %s then %s keeps the copy key either link records", async (...ids) => {
  const keyed = { ...held(first), copyKey: `v1:${"d".repeat(64)}:${"e".repeat(64)}` };
  const h = await harness(tasks("x", "x", "x"), { branches: [branch()], taskCaptures: { "1.1.a": [held(first)], "1.1.b": [keyed] } });
  expect(await runTaskUncapture(h.ctx, { ids, commits: [first] })).toMatchObject({ status: "uncaptured", excluded: [first] });
  expect((await h.readMeta()).links?.branches?.[0]?.excluded).toEqual([keyed]);
});
it.each<{ links: NonNullable<Links["taskCaptures"]>; holds: string }>([
  { links: { "1.1.a": [held(second)] }, holds: second },
  { links: {}, holds: "no commits" },
])("uncapture of a commit no task holds says the named task holds $holds", async ({ links, holds }) => {
  const h = await harness(tasks("x", "x", "x"), { branches: [branch()], taskCaptures: links });
  expect(await runTaskUncapture(h.ctx, { ids: ["1.1.a"], commits: [first] })).toMatchObject({ status: "refused", code: "capture-not-held",
    remedy: { text: `No task holds it. A link keeps its old SHA after an amend or rebase; Task 1.1.a holds ${holds}.` } });
});
it("uncapture refuses an abbreviated SHA before any record changes", async () => {
  const h = await harness(tasks(), { branches: [branch()], taskCaptures: { "1.1.a": [held(first)] } });
  const before = await h.readMeta();
  expect(await runTaskUncapture(h.ctx, { ids: ["1.1.a"], commits: [first.slice(0, 10)] })).toMatchObject({ status: "refused",
    reason: expect.stringContaining("Invalid commit SHA") });
  expect(await h.readMeta()).toEqual(before);
});
it("a failed subject lookup for the earlier commits writes nothing, and the plain retry captures every commit", async () => {
  const h = await harness(undefined, undefined, undefined, `${second}\n${first}`);
  const beforeTasks = await h.readTasks(), beforeMeta = await h.readMeta(), original = h.ctx.exec;
  const refreshed = { status: "available" as const, commits: [{ sha: first, authorTime: null, committerTime: null }], beforeRefresh: [], baseRefreshed: null, warnings: [] };
  const failure = new Error("log interrupted");
  let broken = true;
  h.ctx.exec = async (command, args, options) => {
    if (!args.includes("log")) return original(command, args, options);
    if (broken) throw failure;
    return { stdout: `${first} earlier work\n`, stderr: "" };
  };
  await expect(runTaskClose(h.ctx, { ids: ["1.1.a"], refreshed })).rejects.toBe(failure);
  expect(await h.readTasks()).toEqual(beforeTasks);
  expect(await h.readMeta()).toEqual(beforeMeta);
  broken = false;
  expect(await runTaskClose(h.ctx, { ids: ["1.1.a"] })).toMatchObject({ status: "closed", changed: true, captured: [second, first] });
});
it.each(["unlinked", "ambiguous"])("uncapture from an %s checkout names its own verb in the refusal", async (kind) => {
  const links: Links = { branches: kind === "ambiguous" ? [branch(), { ...branch(), ref: "refs/heads/feat/demo" }] : [branch()], taskCaptures: { "1.1.a": [held(first)] } };
  const h = await harness(tasks(), links);
  if (kind === "unlinked") h.ctx.exec = scriptGitExec([{ match: ["symbolic-ref", "--quiet", "HEAD"], responses: [{ stdout: "other-branch" }] }]).exec;
  const refused = await runTaskUncapture(h.ctx, { ids: ["1.1.a"], commits: [first] });
  expect(refused).toMatchObject({ status: "refused", code: "branch-unlinked", reason: `Task uncapture requires a linked work branch (${kind}).` });
  if (kind === "ambiguous") expect(refused).toMatchObject({ remedy: { text: expect.stringContaining("retry arc task uncapture") } });
});
