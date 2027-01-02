/** a run through the built command: the text, the answer, what is stored, a second run over the first, its move to another clone, its end, where it goes when the Errand is resumed elsewhere, one approved for entries still in the queue, and the start of such an entry */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDefaultStore } from "../../src/handlers/lifecycle-shared.js";
import { readAutonomyStanding } from "../../src/lib/autonomy/read-standing.js";
import { AutonomyEntriesResultSchema, AutonomySetResultSchema } from "../../src/lib/autonomy/set-result.js";
import { ErrandOperationResultSchema } from "../../src/lib/errand/operation-result.js";
import { ErrandQueueResultSchema } from "../../src/lib/inbox/queue.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences, type RecordReference } from "../../src/lib/store/identity.js";
import { AutonomyGrantSchema, entryGrantReference, EntryGrantSchema } from "../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { promotionHost, pullRequest } from "../helpers/errand-pull-request-host.js";
import { makeGitExec } from "../helpers/integration.js";
import { readStoreRecord } from "../helpers/store/seed-store.js";
import { capture, errandRepository, ERRAND_TIMEOUT_MS, listCapture, openErrand, personalInbox, primaryReference, resultJson, type ErrandRepository } from "../helpers/store-errand-fixture.js";
import { runArcNoTty, runArcWithStdin } from "./helpers.js";

const ADDRESS = "https://github.com/example/project.git", PLAN = "Use the linter's own fix.\n\n## Approved\n";

/** a project where a run can be given */
async function runnableProject(): Promise<ErrandRepository> {
  const repo = await errandRepository(), config = join(repo.root, ".arc", "system", "arc-config.yml");
  const kept = (await readFile(config, "utf8")).split("\n").filter(line => !/^(?:autonomy\.ceiling|review\.standard_sources):/u.test(line)).join("\n");
  await writeFile(config, `${kept.trimEnd()}\nautonomy.ceiling: merge-ready\nreview.standard_sources: [delegated-agent]\n`);
  await repo.git(["commit", "-am", "Let a run be given"]);
  await repo.git(["push", "origin", "main"]);
  await repo.git(["config", `url.${repo.remote}.insteadOf`, ADDRESS]);
  await repo.git(["config", "remote.origin.url", ADDRESS]);
  return repo;
}

/** such a project, with an Errand open in it */
async function runnableErrand() {
  const repo = await runnableProject(), { checkout, identity } = await openErrand(repo, "tidy-imports", "--intent", "Sort the imports.");
  if (identity === null || identity.branch === null) throw new Error("The Errand has no stored claim on a branch");
  return { repo, checkout, branch: identity.branch };
}
const setting = (cwd: string) => async (args: string[], exitCode: number) =>
  AutonomySetResultSchema.parse(resultJson(await runArcNoTty(["autonomy", "set", ...args, "--json"], cwd), exitCode));

/** ask for a run with no plan and answer its text */
async function giveRun(checkout: string) {
  const set = setting(checkout), asked = await set(["merge-ready"], 1);
  if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
  const given = await set(["merge-ready", "--confirm", asked.confirmation.id], 0);
  if (given.outcome !== "applied" || given.change !== "given") throw new Error(JSON.stringify(given));
  return given.grant;
}

async function sync(cwd: string): Promise<void> {
  const ran = await runArcNoTty(["sync", "--json"], cwd);
  expect(ran.exitCode, ran.stdout + ran.stderr).toBe(0);
}

/** another clone of the project, which takes what the first one has synced, and goes by the same address on GitHub */
async function cloneProject({ root, remote, git }: ErrandRepository, address: string): Promise<string> {
  const other = join(root, ".git", "other-clone");
  await git(["clone", "-q", remote, other]);
  for (const [key, value] of [["arc.identity", "test-user"], ["user.name", "Test"], ["user.email", "test@example.test"], [`url.${remote}.insteadOf`, address], ["remote.origin.url", address]] as const)
    await git(["config", key, value], other);
  const designated = await runArcNoTty(["store", "remote", "origin", "push"], other);
  expect(designated.exitCode, designated.stdout + designated.stderr).toBe(0);
  await sync(other);
  return other;
}

it("gives a run only on an answer to the text it printed, and replaces it only on another", async () => {
  const { repo, checkout } = await runnableErrand();
  // the command it prints quotes a path that holds a backslash
  const plan = join(repo.root, ".git", "plan.md").replaceAll("\\", "/");
  await writeFile(plan, PLAN);
  const set = ["merge-ready", "--plan"], ask = setting(checkout);
  const { owner } = (await repo.read(primaryReference("tidy-imports"))).reference;
  const stored = async () => ({ grant: AutonomyGrantSchema.parse(JSON.parse((await repo.read(recordReferences["work-item/autonomy-grant"](owner))).content)),
    entries: parseAutonomyLog((await repo.read(recordReferences["work-item/autonomy-log"](owner))).content).entries });

  // without --json a person reads the text, the advice beside it and the call to make on a yes
  const read = await runArcNoTty(["autonomy", "set", ...set, plan], checkout);
  expect(read).toMatchObject({ exitCode: 1, stdout: "" });
  const asked = await ask([...set, plan], 1);
  if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
  expect(asked).toMatchObject({ operation: "autonomy-set", because: "not-answered", subject: { kind: "errand", slug: "tidy-imports" }, checkoutPath: checkout });
  expect(asked.generation).toBe(`errand-v1/tidy-imports/${asked.subject.claimId}`);
  for (const part of [asked.confirmation.text, asked.preflight.text, `arc autonomy set merge-ready --plan ${plan} --confirm ${asked.confirmation.id}`]) expect(read.stderr).toContain(part);
  expect(asked.recommendedPromptText).toContain(`--confirm ${asked.confirmation.id} --json`);
  expect(asked.recommendedPromptText).not.toContain("arc autonomy set task");
  await expect(stored()).rejects.toThrow();

  const given = await ask([...set, plan, "--confirm", asked.confirmation.id], 0), first = await stored();
  expect(given).toMatchObject({ outcome: "applied", change: "given", replaced: null, owed: { stops: 0, decisions: 0, unread: 0 }, grant: { id: first.grant.id, generation: first.grant.generation } });
  expect(first.grant).toMatchObject({ confirmation: asked.confirmation, plan: PLAN, giver: { identity: "test-user", relayed: true },
    spanStart: await repo.git(["rev-parse", "HEAD"], checkout), coordinates: { publication: { repository: "example/project", changeRequest: null } } });
  expect(first.entries).toMatchObject([{ id: first.grant.generation, kind: "given", grant: first.grant.id }]);

  // the first answer is no answer to a second run, and the plan can come on stdin
  const stale = await ask([...set, plan, "--confirm", asked.confirmation.id], 1);
  expect(stale).toMatchObject({ outcome: "confirmation-required", because: "text-changed", confirmation: { text: expect.stringContaining("A yes ends it and puts this one in its place.") } });
  const over = async (args: string[], exitCode: number) => AutonomySetResultSchema.parse(resultJson(await runArcWithStdin(["autonomy", "set", ...set, "-", ...args, "--json"], checkout, "Sort by hand.\n"), exitCode));
  const again = await over([], 1);
  if (again.outcome !== "confirmation-required") throw new Error(JSON.stringify(again));
  expect(again.recommendedPromptText).toContain("with the same plan on stdin");
  // the plan alone keeps the stops the Errand has with no run, so the one that stands has to end
  expect(again.recommendedPromptText).toContain("If they approve the plan alone, run: arc autonomy set task --json");
  expect(await over(["--confirm", again.confirmation.id], 0)).toMatchObject({ outcome: "applied", replaced: first.grant.id });
  const second = await stored();
  expect(second.grant).toMatchObject({ plan: "Sort by hand.\n", confirmation: again.confirmation });
  expect(second.entries).toMatchObject([{ id: first.grant.generation }, { kind: "ended", grant: first.grant.id }, { id: second.grant.generation, kind: "given", grant: second.grant.id }]);

  for (const args of [["everything"], ["task", "--plan", plan], ["task", "--confirm", again.confirmation.id], ["task", "--move"]])
    expect(await ask(args, 1)).toMatchObject({ outcome: "error", error: { code: "locus.autonomy-set.input" } });
  expect(await stored()).toEqual(second);

  // ending takes no answer, and a second call finds nothing to end
  expect(await ask(["task"], 0)).toMatchObject({ outcome: "applied", change: "ended", grants: [second.grant.id], run: { here: true } });
  const ended = await stored();
  expect(ended.entries.at(-1)).toMatchObject({ id: ended.grant.generation, kind: "ended", grant: second.grant.id });
  expect(await ask(["task"], 0)).toMatchObject({ outcome: "idempotent", recommendedPromptText: expect.stringContaining("nothing was written") });
  expect(await stored()).toEqual(ended);
}, ERRAND_TIMEOUT_MS);

it("moves a run to another clone by the steps it prints there, with the commits that the first one pushed", async () => {
  const { repo, checkout, branch } = await runnableErrand(), grant = await giveRun(checkout);
  await repo.git(["commit", "--allow-empty", "-m", "Sort each import"], checkout);
  await repo.git(["push", "origin", branch], checkout);
  await sync(checkout);
  const other = await cloneProject(repo, ADDRESS);

  // asked where no Errand is open yet, the move prints its three steps in order, and each works as printed
  const there = setting(other), unopened = await there(["merge-ready", "--move"], 1);
  if (unopened.outcome !== "refused") throw new Error(JSON.stringify(unopened));
  const steps = [...unopened.remedy.text.matchAll(/^\d\. ([^,\n]+)/gmu)].map(([, step = ""]) => step.replaceAll("<branch>", branch).replaceAll("<slug>", "tidy-imports").split(" "));
  expect(steps.map(([program]) => program)).toEqual(["git", "arc", "arc"]);
  const [fetch = [], open = [], move = []] = steps;
  await repo.git(fetch.slice(1), other);
  const opened = resultJson(await runArcNoTty([...open.slice(1), "--json"], other), 0) as { allocation: { checkoutPath: string } };
  const taken = setting(opened.allocation.checkoutPath);
  expect(await taken(["merge-ready"], 1)).toMatchObject({ outcome: "refused", reason: "other-clone", condition: expect.stringContaining(grant.clone) });
  const moving = await taken(move.slice(3), 1);
  if (moving.outcome !== "confirmation-required") throw new Error(JSON.stringify(moving));
  expect(moving.recommendedPromptText).toContain(`arc autonomy set merge-ready --move --confirm ${moving.confirmation.id} --json`);
  expect(await taken([...move.slice(3), "--confirm", moving.confirmation.id], 0)).toMatchObject({ outcome: "applied", change: "moved", from: grant.clone, replaced: grant.id,
    grant: { spanStart: grant.spanStart } });
  expect(await repo.git(["rev-parse", "HEAD"], opened.allocation.checkoutPath)).toBe(await repo.git(["rev-parse", "HEAD"], checkout));
}, ERRAND_TIMEOUT_MS);

/** put two entries in the person's inbox, and list and set the queue as the command does */
async function entriesToQueue(repo: ErrandRepository, first: string, second: string) {
  const queue = join(repo.root, ".git", "queue.json"), { version } = await repo.read(personalInbox);
  await repo.put(personalInbox, `## Errand\n\n${capture("Tidy imports", first)}\n${capture("Cut the log", second)}`, version);
  const listQueue = async () => {
    const listed = ErrandQueueResultSchema.parse(resultJson(await runArcNoTty(["errand", "queue", "--json"], repo.root)));
    if (listed.state !== "listed") throw new Error(JSON.stringify(listed));
    return { version: listed.version, ids: listed.members.map(({ id }) => id) };
  };
  const setQueue = async (...ids: string[]) => {
    const members = await Promise.all(ids.map(async id => ({ inbox: "personal", id, expectedVersion: (await listCapture(repo, "personal", id)).version })));
    await writeFile(queue, JSON.stringify({ schemaVersion: 1, members, expectedVersion: (await listQueue()).version }));
    expect(resultJson(await runArcNoTty(["errand", "queue", "set", queue], repo.root))).toMatchObject({ state: "set" });
  };
  return { listQueue, setQueue };
}

it("approves the named queue entries on one answer, takes one back in its place, and lets go of the other with its queue entry", async () => {
  const repo = await runnableProject(), [first, second] = ["5e6f7a8b", "6f7a8b9c"] as const, { listQueue, setQueue } = await entriesToQueue(repo, first, second);
  await setQueue(first, second);
  const run = (args: string[]) => runArcNoTty(["autonomy", "set", ...args], repo.root);
  const set = async (args: string[], exitCode: number) => AutonomyEntriesResultSchema.parse(resultJson(await run([...args, "--json"]), exitCode));
  const stored = async (entry: string) => EntryGrantSchema.parse(JSON.parse((await repo.read(entryGrantReference(SlugSchema.parse("test-user"), entry))).content));

  // the answer's command names the same entries in the order they were asked about, which is not the queue's
  const asking = ["merge-ready", "--entries", second, first, "--review-source", "delegated-agent"], read = await run(asking), asked = await set(asking, 1);
  if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
  expect(asked).toMatchObject({ operation: "autonomy-set", subject: null, generation: null, because: "not-answered", entries: [second, first], replaces: [] });
  expect(read).toMatchObject({ exitCode: 1, stdout: "" });
  for (const part of [asked.confirmation.text, asked.preflight.text, `arc autonomy set merge-ready --entries ${second} ${first} --review-source delegated-agent --confirm ${asked.confirmation.id}`])
    expect(read.stderr).toContain(part);
  for (const part of [first, "Tidy imports", "Capture prose for Cut the log."]) expect(asked.confirmation.text).toContain(part);
  await expect(stored(first)).rejects.toThrow();

  const command = /, run: arc autonomy set (.+)$/u.exec(asked.recommendedPromptText)?.[1]?.split(" ") ?? [], given = await run(command);
  expect(given.exitCode, given.stdout + given.stderr).toBe(0);
  const grants = [await stored(second), await stored(first)], applied = AutonomyEntriesResultSchema.parse(JSON.parse(given.stdout));
  expect(applied).toMatchObject({ outcome: "applied", change: "approved", replaced: [], grants: grants.map(({ id, source: [{ entry, version: approved }] }) => ({ entry, version: approved, id, level: "merge-ready" })) });
  expect(grants).toMatchObject([second, first].map(entry => ({ source: [{ entry }], confirmation: asked.confirmation, chosenReviewSource: "delegated-agent", giver: { identity: "test-user" } })));

  // asked again over what stands, the text says so, and the answer that was given is no answer to it
  const again = await set([...asking, "--confirm", asked.confirmation.id], 1);
  expect(again).toMatchObject({ outcome: "confirmation-required", because: "text-changed", replaces: [second, first],
    confirmation: { text: expect.stringContaining(`An approval already stands on entry \`${first}\`.`) } });

  const words = await run(["task", "--entries", first]);
  expect(words).toMatchObject({ exitCode: 0, stderr: "", stdout: expect.stringContaining(`The approval of entry ${first} is taken back`) });
  expect(await set(["task", "--entries", first], 0)).toMatchObject({ outcome: "idempotent", without: [first], recommendedPromptText: expect.stringContaining("nothing was written") });
  await expect(stored(first)).rejects.toThrow();
  expect((await listQueue()).ids).toEqual([first, second]);

  await setQueue(first);
  await expect(stored(second)).rejects.toThrow();
  const dropped = AutonomySetResultSchema.parse(resultJson(await run(["merge-ready", "--entries", second, "--json"]), 1));
  expect(dropped).toMatchObject({ outcome: "refused", reason: "entry-not-queued", subject: null, condition: expect.stringContaining(second) });
}, 180_000);

it("starts an approved entry with its run, and one edited since with none until the question that its open printed is answered", async () => {
  const repo = await runnableProject(), [first, second] = ["5e6f7a8b", "6f7a8b9c"] as const, { setQueue } = await entriesToQueue(repo, first, second);
  await setQueue(first, second);
  const entries = async (args: string[], exitCode: number) =>
    AutonomyEntriesResultSchema.parse(resultJson(await runArcNoTty(["autonomy", "set", "merge-ready", "--entries", first, second, ...args, "--json"], repo.root), exitCode));
  const asked = await entries([], 1);
  if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
  const given = await entries(["--confirm", asked.confirmation.id], 0);
  if (given.outcome !== "applied" || given.change !== "approved") throw new Error(JSON.stringify(given));
  const { version } = await repo.read(personalInbox);
  await repo.put(personalInbox, `## Errand\n\n${capture("Tidy imports", first)}\n${capture("Cut the whole log", second)}`, version);
  const start = async (slug: string, entry: string) => {
    const result = ErrandOperationResultSchema.parse(resultJson(await runArcNoTty(["errand", "open", slug, "--from-inbox", `personal:${entry}`, "--isolate", "--json"], repo.root), 0));
    if (result.outcome !== "applied" || result.allocation === null) throw new Error(JSON.stringify(result));
    return { ...result, checkout: result.allocation.checkoutPath };
  };

  const moved = await start("tidy-imports", first);
  expect(moved).toMatchObject({ approval: { state: "moved", entry: first, grant: { id: given.grants.find(({ entry }) => entry === first)?.id, level: "merge-ready", spanStart: null } } });
  const { approval, checkout, recommendedPromptText } = await start("cut-log", second);
  if (approval?.state !== "not-used" || approval.question === null) throw new Error(JSON.stringify(approval));
  expect(approval).toMatchObject({ because: "changed", changed: ["concern"], report: expect.stringContaining("Capture prose for Cut the log.") });
  for (const entry of [first, second]) await expect(repo.read(entryGrantReference(SlugSchema.parse("test-user"), entry))).rejects.toThrow();
  // the run that came along is the one in force, and the command as printed gives the other Errand its own
  expect(await setting(moved.checkout)(["merge-ready"], 1)).toMatchObject({ outcome: "confirmation-required", confirmation: { text: expect.stringContaining("A yes ends it and puts this one in its place.") } });
  const command = /arc autonomy set (merge-ready --confirm \S+)$/u.exec(recommendedPromptText)?.[1]?.split(" ") ?? [];
  expect(await setting(checkout)(command, 0)).toMatchObject({ outcome: "applied", change: "given", replaced: null, grant: { level: "merge-ready" } });
}, 180_000);

describe("a queue that the person approved", () => {
  const ids = ["5e6f7a8b", "6f7a8b9c"] as const;
  /** a project whose two queued entries are approved, with a way to run each command that a result prints */
  async function approvedQueue() {
    const repo = await runnableProject(), { setQueue } = await entriesToQueue(repo, ...ids);
    await setQueue(...ids);
    const run = async (command: string, exitCode: number, cwd = repo.root): Promise<unknown> =>
      resultJson(await runArcNoTty([...command.split(" ").slice(1), ...command.endsWith(" --json") ? [] : ["--json"]], cwd), exitCode);
    const asked = AutonomyEntriesResultSchema.parse(await run(`arc autonomy set merge-ready --entries ${ids.join(" ")}`, 1));
    if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
    await run(`arc autonomy set merge-ready --entries ${ids.join(" ")} --confirm ${asked.confirmation.id}`, 0);
    const open = async (command: string, exitCode: number) => ErrandOperationResultSchema.parse(await run(command, exitCode));
    return { repo, run, open, next: async () => printedStart(await run("arc errand next", 0)) };
  }
  /** the open that a close or `arc errand next` prints for an entry that needs no ask */
  function printedStart(result: unknown): (slug: string) => string {
    const { nextOffer, recommendedPromptText } = result as { nextOffer: unknown; recommendedPromptText: string };
    expect(nextOffer).toMatchObject({ approved: true });
    const command = /`(arc errand open <slug> [^`]+)`/u.exec(recommendedPromptText)?.[1];
    if (command === undefined) throw new Error(`No start is printed for an approved entry: ${recommendedPromptText}`);
    return slug => command.replace("<slug>", slug);
  }
  const commandsIn = (text: string) => [...text.matchAll(/`(arc [^`]+)`/gu)].map(([, command = ""]) => command);

  it("goes from one Errand to the next by the commands that each result prints, and asks once where an entry has changed", async () => {
    const { repo, run, open } = await approvedQueue(), { checkout } = await openErrand(repo, "first", "--intent", "Nothing to change.");
    const start = printedStart(await run("arc errand close first", 0, checkout))("tidy-imports"), started = await open(start, 0);
    expect(started).toMatchObject({ outcome: "applied", originEntry: `personal:${ids[0]}`, approval: { state: "moved", entry: ids[0] } });
    expect(await open(start, 0)).toMatchObject({ outcome: "idempotent", subject: started.outcome === "applied" ? started.subject : null });

    const { version } = await repo.read(personalInbox);
    await repo.put(personalInbox, `## Errand\n\n${capture("Cut the whole log", ids[1])}`, version);
    const again = printedStart(await run("arc errand close tidy-imports", 0))("cut-log"), asked = await open(again, 1);
    if (asked.outcome !== "refused" || !("condition" in asked)) throw new Error(JSON.stringify(asked));
    expect(asked).toMatchObject({ reason: "approval-not-used", approval: { because: "changed", changed: ["concern"], question: { confirmation: { text: expect.stringContaining("Cut the whole log") } } } });
    const [yes = "", retry = ""] = commandsIn(asked.recommendedPromptText);
    expect(retry).toBe(again);
    expect(await run(yes, 0)).toMatchObject({ outcome: "applied", change: "approved", replaced: [expect.any(String)] });
    expect(await open(retry, 0)).toMatchObject({ outcome: "applied", approval: { state: "moved", entry: ids[1] } });
  }, 180_000);

  it("names a setting that forbids a run, and starts the entry with none on the commands it prints", async () => {
    const { repo, run, open, next } = await approvedQueue(), config = join(repo.root, ".arc", "system", "arc-config.yml");
    await writeFile(config, (await readFile(config, "utf8")).replace("autonomy.ceiling: merge-ready", "autonomy.ceiling: task"));
    await repo.git(["commit", "-am", "Give no more runs"]);
    await repo.git(["push", "origin", "main"]);
    const start = (await next())("tidy-imports"), asked = await open(start, 1);
    if (asked.outcome !== "refused" || !("condition" in asked)) throw new Error(JSON.stringify(asked));
    expect(asked).toMatchObject({ reason: "approval-not-used", condition: expect.stringContaining("autonomy.ceiling is task"), approval: { because: "setting", question: null } });
    const [takenBack = "", named = "", ...more] = commandsIn(asked.recommendedPromptText);
    expect(more).toEqual([]);
    expect(await run(takenBack, 0)).toMatchObject({ outcome: "applied", change: "withdrawn" });
    const started = await open(named, 0);
    expect(started).toMatchObject({ outcome: "applied", originEntry: `personal:${ids[0]}` });
    expect(started).not.toHaveProperty("approval");
  }, 180_000);
});

describe("a run whose Errand was left, resumed in another clone", () => {
  const address = `https://github.com/${new URL(pullRequest.url).pathname.split("/").slice(1, 3).join("/")}.git`;
  /** leave the Errand with its work pushed, and give the other clone its branch */
  async function leftErrand(state: "paused" | "awaiting-merge") {
    const { repo, checkout, branch } = await runnableErrand(), grant = await giveRun(checkout), { owner } = (await repo.read(primaryReference("tidy-imports"))).reference;
    await repo.git(["commit", "--allow-empty", "-m", "Sort each import"], checkout);
    await repo.git(["push", "origin", branch], checkout);
    const host = await promotionHost(repo, branch, await repo.git(["rev-parse", "HEAD"], checkout));
    expect(resultJson(await repo.arc(["errand", "leave", "tidy-imports", "--state", state, "--json"], checkout, host.env))).toMatchObject({ outcome: "applied" });
    await sync(repo.root);
    const other = await cloneProject(repo, address), read = (reference: RecordReference) => readStoreRecord(other, SlugSchema.parse("test-user"), reference);
    /** both records as the other clone stores them */
    const stored = async () => ({ grant: AutonomyGrantSchema.parse(JSON.parse((await read(recordReferences["work-item/autonomy-grant"](owner))).content)),
      entries: parseAutonomyLog((await read(recordReferences["work-item/autonomy-log"](owner))).content).entries });
    return { repo, branch, grant, host, other, owner, stored };
  }

  it("comes along where arc errand materialize resumes it, and goes on there", async () => {
    const { repo, grant, host, other, stored } = await leftErrand("paused"), before = await stored();
    expect(before.grant).toMatchObject({ id: grant.id, clone: grant.clone });
    const resumed = resultJson(await repo.arc(["errand", "materialize", "tidy-imports", "--json"], other, host.env)) as { recommendedPromptText: string; allocation: { checkoutPath: string } };
    expect(resumed.recommendedPromptText).toContain(`Its run is in this clone now, and no longer in the clone ${grant.clone}.`);
    const { grant: carried, entries } = await stored();
    expect(carried).toEqual({ ...before.grant, clone: carried.clone, generation: entries[1]?.id });
    expect(carried.clone).not.toBe(grant.clone);
    expect(entries).toMatchObject([{ kind: "given", grant: grant.id }, { kind: "moved", grant: grant.id, verb: "arc errand materialize", clone: carried.clone }]);
    // the run is this clone's, so it is ended here with nothing said of another
    expect(await setting(resumed.allocation.checkoutPath)(["task"], 0)).toMatchObject({ change: "ended", run: { clone: carried.clone, here: true } });
  }, ERRAND_TIMEOUT_MS);

  it("comes along where arc errand promote resumes it, and ends where the Errand becomes a design unit", async () => {
    const { repo, branch, grant, host, other, owner, stored } = await leftErrand("awaiting-merge"), before = await stored();
    await host.close();
    await repo.git(["fetch", "origin", `${branch}:${branch}`], other);
    const promoted = resultJson(await repo.arc(["errand", "promote", "tidy-imports", "--name", "wider-work", "--type", "feat", "--floor", "scale", "--class", "Light", "--json"], other, host.env)) as { checkoutPath: string };
    expect(promoted).toMatchObject({ outcome: "applied", branch: "feat/wider-work" });
    const { grant: carried, entries } = await stored();
    expect(carried).toEqual({ ...before.grant, clone: carried.clone, generation: entries[2]?.id });
    expect(carried.clone).not.toBe(grant.clone);
    // the promotion's own write ends it, once the resume before it has brought it here
    expect(entries).toMatchObject([{ kind: "given", grant: grant.id }, { kind: "moved", grant: grant.id, verb: "arc errand promote", clone: carried.clone },
      { kind: "ended", grant: grant.id, verb: "arc errand promote" }, { type: "close", end: "promoted" }]);
    expect(await setting(promoted.checkoutPath)(["task"], 1)).toMatchObject({ outcome: "refused", reason: "design-unit" });
    const standing = await readAutonomyStanding({ store: openDefaultStore(other, makeGitExec(other)), owner, checkoutRoot: promoted.checkoutPath, exec: makeGitExec(other), identity: SlugSchema.parse("test-user") });
    expect(standing).toMatchObject({ status: "ok", result: { state: "none", because: "ended", release: null } });
  }, 240_000);
});
