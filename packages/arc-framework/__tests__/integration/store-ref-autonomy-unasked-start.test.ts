/** a start that nobody was asked about: it goes ahead on the approval its queued entry has, and otherwise opens nothing and asks once */
import { describe, expect, it, vi } from "vitest";
import { entry } from "../helpers/inbox-harness.js";
import { raceWrites } from "../helpers/inbox-race.js";
import { approvedStarts, fromInbox, opened, SLUG, type ApprovedStarts, type Client } from "../helpers/store/approved-starts.js";
import { clash, grantReference, inboxOf, ONE, openConflicts, personalInbox, standingOf, takeBack, THREE, TWO } from "../helpers/store/queued-entries.js";
import { configure, newerBuild, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { wholeEntryGrant } from "../fixtures/autonomy-grant.js";
import type { ErrandOperationResult } from "../../src/lib/errand/operation-result.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/index.js";
import { writeEntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";

/** edit the entry that was approved */
const edit = ({ store }: Client, text = "Imports repeat.") => put(store, personalInbox, inboxOf(entry(ONE, "Tidy imports", text)));
/** the same clone in another session */
const session = ({ ports, ...client }: Client): Client => ({ ...client, ports, store: createRefStore(ports) });

/** the entry the queue offers now, at its version */
async function offered(s: ApprovedStarts, client: Client) {
  const next = await s.next(client);
  if (next.state !== "available" || next.nextOffer.version === undefined) throw new Error(JSON.stringify(next));
  const { key, version, approved } = next.nextOffer;
  return { key, version, approved };
}
type Offer = Awaited<ReturnType<typeof offered>>;
/** start from an offer as its continuation does, with nobody asked */
const unasked = (s: ApprovedStarts, client: Client, { key, version }: Offer, slug = SLUG, through?: Client["store"]) =>
  s.open(client, { fromInbox: key, expectedVersion: version, fromOffer: true, onApproval: true }, slug, through);

/** everything a start could change: the store, the branches and the checkouts */
const stateOf = async ({ store, exec }: Client): Promise<unknown> =>
  [success(await store.version()), (await exec("git", ["for-each-ref", "refs/heads"])).stdout, (await exec("git", ["worktree", "list"])).stdout, (await exec("git", ["branch", "--show-current"])).stdout];
/** run a start that is to be refused, and see that it changed nothing */
async function refused(client: Client, start: () => Promise<ErrandOperationResult>) {
  const before = await stateOf(client), result = await start();
  if (result.outcome !== "refused" || !("condition" in result)) throw new Error(`The start was not refused: ${JSON.stringify(result)}`);
  expect(await stateOf(client)).toEqual(before);
  return result;
}
/** the ask of a start that could not use its approval, with the two commands it prints for each answer */
async function asked(client: Client, start: () => Promise<ErrandOperationResult>) {
  const { reason, approval, recommendedPromptText } = await refused(client, start), printed = [...recommendedPromptText.matchAll(/`(arc [^`]+)`/gu)].map(([, command = ""]) => command);
  expect(reason).toBe("approval-not-used");
  if (approval === undefined) throw new Error(`Nothing was asked: ${recommendedPromptText}`);
  return { approval, recommendedPromptText, run: printed.slice(0, -2), withoutRun: printed.slice(-2) };
}
/** give one of the two answers by its commands as they were printed, and see that the last of them opens the Errand */
async function answer(s: ApprovedStarts, client: Client, commands: readonly string[]) {
  expect(commands).toHaveLength(2);
  const [set = "", open = ""] = commands;
  expect(await s.perform(client, set)).toMatchObject({ outcome: "applied" });
  return opened(await s.perform(client, open) as ErrandOperationResult);
}

describe("a start with nobody asked, of an entry whose approval holds", { timeout: TWO_CLONES_MS }, () => {
  it("opens the Errand with the entry's grant", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE);
    expect(await unasked(s, a, await offered(s, a))).toMatchObject({ outcome: "applied", approval: { state: "moved", entry: ONE, grant: { id: given?.id } } });
    expect(await s.standing(a)).toMatchObject({ state: "in-force", run: { here: true } });
    expect(await s.queued(a)).toEqual([TWO, THREE]);
  });
  it.each([["ended just after its claim", true, false], ["ran to its end", false, false], ["ran to its end in a checkout of its own", false, true]] as const)("resumes that Errand when it is run again after one that %s, though the next entry is approved too", async (_what, dies, isolate) => {
    const s = await approvedStarts(), { h: { a } } = s, options = { onApproval: true, fromOffer: true, isolate };
    await s.approve(a, ONE, TWO);
    const { key, version: offeredAt } = await offered(s, a), start = () => s.open(a, { fromInbox: key, expectedVersion: offeredAt, ...options }, SLUG);
    let checkout = a.root;
    if (dies) {
      const batch = vi.spyOn(a.store, "batch"), land = session(a).store.batch;
      batch.mockImplementationOnce(async input => { success(await land(input)); throw new Error("The session ended"); });
      expect(await start()).toMatchObject({ outcome: "error" });
      batch.mockRestore();
    } else checkout = opened(await start()).checkout;
    const before = await s.standing(a), version = success(await a.store.version());
    expect(before).toMatchObject({ state: "in-force", run: { here: true } });
    const again = opened(await start());
    expect(again.checkout).toBe(checkout);
    expect(again.subject.claimId).toBe(before.records.grant.status === "whole" ? before.records.grant.grant.subject.claimId : null);
    expect(again).not.toHaveProperty("approval");
    expect(success(await a.store.version())).toBe(version);
    expect(await s.standing(a)).toEqual(before);
    expect(await s.queued(a)).toEqual([TWO, THREE]);
    expect(await standingOf(a, TWO)).toMatchObject({ status: "usable" });
  });
  it.each<[whose: string, take: (s: ApprovedStarts, client: Client) => Promise<unknown>, entry: string]>([
    ["an Errand from no entry", async (s, client) => opened(await s.open(client, { intent: "Something else.", isolate: true }, "other")), ONE],
    ["the one that the entry before it was started as", async (s, client) => {
      const { key, version } = await offered(s, client);
      opened(await s.open(client, { fromInbox: key, expectedVersion: version, fromOffer: true, onApproval: true, isolate: true }, "other"));
    }, TWO],
  ])("is refused under the slug of %s, and goes ahead under another", async (_whose, take, entryId) => {
    const s = await approvedStarts(), { h: { a } } = s, given = await s.approve(a, ONE, TWO);
    await take(s, a);
    const offer = await offered(s, a), taken = await refused(a, () => unasked(s, a, offer, "other"));
    expect(offer.key).toBe(fromInbox(entryId));
    expect(taken).toMatchObject({ reason: "slug-taken", remedy: { text: expect.stringContaining("nobody has to be asked") } });
    expect(taken).not.toHaveProperty("approval");
    expect(await unasked(s, a, offer)).toMatchObject({ outcome: "applied", approval: { state: "moved", entry: entryId, grant: { id: given[entryId === ONE ? 0 : 1]?.id } } });
  });
});

describe("a start with nobody asked, where the queue has moved on since its offer", { timeout: TWO_CLONES_MS }, () => {
  it("changes nothing where another entry is first now, and that one starts on its own approval", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [, second] = await s.approve(a, ONE, TWO), offer = await offered(s, a);
    await s.queue(a, TWO, ONE, THREE);
    const left = await refused(a, () => unasked(s, a, offer));
    expect(left).toMatchObject({ reason: "offer-changed", currentOffer: { key: fromInbox(TWO), approved: true }, remedy: { text: expect.stringContaining("Read arc errand next --json again") } });
    expect(left).not.toHaveProperty("approval");
    expect(await unasked(s, a, await offered(s, a))).toMatchObject({ outcome: "applied", originEntry: fromInbox(TWO), approval: { state: "moved", grant: { id: second?.id } } });
    expect(await standingOf(a, ONE)).toMatchObject({ status: "usable" });
  });
  it("changes nothing where the entry was edited, and the start from the next offer asks once, with what changed", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const offer = await offered(s, a);
    await edit(a);
    const now = await offered(s, a), left = await refused(a, () => unasked(s, a, offer));
    expect(left).toMatchObject({ reason: "offer-changed", currentOffer: now, remedy: { text: expect.stringContaining("Read arc errand next --json again") } });
    expect(left).not.toHaveProperty("approval");
    expect(now).toMatchObject({ key: offer.key, approved: true });
    expect((await asked(a, () => unasked(s, a, now))).approval).toMatchObject({ because: "changed", changed: ["concern"], question: { confirmation: { text: expect.stringContaining("Imports repeat.") } } });
    // one that the person names opens, as it does without a queue
    expect(await s.open(a, { fromInbox: now.key, expectedVersion: now.version }, SLUG)).toMatchObject({ outcome: "applied", approval: { state: "not-used", because: "changed" } });
  });
  it("starts on the newer approval where the entry was edited and approved again", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const offer = await offered(s, a);
    await edit(a);
    const [newer] = await s.approve(a, ONE);
    expect(await refused(a, () => unasked(s, a, offer))).toMatchObject({ reason: "offer-changed" });
    const again = await offered(s, a);
    expect(again.version).not.toBe(offer.version);
    expect(await unasked(s, a, again)).toMatchObject({ outcome: "applied", approval: { state: "moved", grant: { id: newer?.id } } });
  });
  it("changes nothing where the approval was taken back, and the entry is then offered without one", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const offer = await offered(s, a);
    await takeBack(a, ONE);
    const left = await refused(a, () => unasked(s, a, offer));
    expect(left).toMatchObject({ reason: "approval-gone", remedy: { text: expect.stringContaining("Read arc errand next --json again") } });
    expect(left).not.toHaveProperty("approval");
    expect(await offered(s, a)).toEqual({ key: offer.key, version: offer.version, approved: undefined });
  });
  it.each<[what: string, rival: (s: ApprovedStarts, client: Client) => Promise<unknown>, reason: string]>([
    ["is taken back", (_, client) => takeBack(client, ONE), "approval-gone"],
    ["is given anew", (s, client) => s.approve(client, ONE), "approval-changed"],
    ["loses its place to another entry", (s, client) => s.queue(client, TWO, ONE, THREE), "offer-changed"],
  ])("writes nothing where the approval %s between its read and its write", async (_what, rival, reason) => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const offer = await offered(s, a), { store, writes } = raceWrites(a.store, { rival: () => rival(s, session(a)) });
    expect(await unasked(s, a, offer, SLUG, store)).toMatchObject({ outcome: "refused", reason });
    expect(writes).toMatchObject([{ landed: false }]);
    expect(await a.store.lookup({ kind: "slug", slug: SlugSchema.parse(SLUG) })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(await s.inboxIds(a)).toContain(ONE);
  });
});

/** send the project's changes to another base branch */
const rebase = async ({ root, exec }: Client): Promise<void> => {
  await exec("git", ["checkout", "-q", "-b", "develop"]);
  await exec("git", ["push", "-q", "-u", "origin", "develop"]);
  await configure(root, { "branch.base": "develop" });
};

describe("a start with nobody asked, of an entry whose approval no longer fits", { timeout: TWO_CLONES_MS }, () => {
  const CASES: readonly [what: string, change: (s: ApprovedStarts) => Promise<unknown>, because: string, changed: string[], said: string[], asks: string][] = [
    ["the entry was edited", ({ h }) => edit(h.b), "changed", ["concern"], [`Entry \`${ONE}\` has been edited. You approved it at version \`v1:`, "Imports are unsorted."], "Imports repeat."],
    ["the base branch is another", ({ h }) => rebase(h.b), "changed", ["publication"], ["It was to publish to `example/project`, into `main`."], "To `example/project`, into `develop`"],
    ["it is in conflict", s => clash(s, ONE, "grant"), "in-conflict", [], ["Two versions of it stood"], "Two versions of an approval stand on entry"],
    ["it is in conflict with no approval beside it", s => clash(s, ONE, "nothing"), "in-conflict", [], ["Two versions of it stood"], "Two versions of an approval stand on entry"],
  ];
  /** an approval in the second clone that the change has left behind, and the ask of a start from it */
  async function askedAbout(change: (s: ApprovedStarts) => Promise<unknown>) {
    const s = await approvedStarts(), { h: { a, b } } = s;
    await s.approve(a, ONE);
    await s.share();
    await change(s);
    const offer = await offered(s, b);
    expect(offer).toMatchObject({ key: fromInbox(ONE), approved: true });
    return { s, b, ...await asked(b, () => unasked(s, b, offer)) };
  }
  it.each(CASES)("opens nothing and asks with what changed where %s, and a yes starts it with its run", async (_what, change, because, changed, said, asks) => {
    const { s, b, approval, run } = await askedAbout(change);
    expect(approval).toMatchObject({ state: "not-used", entry: ONE, because, changed, question: { preflight: { commands: expect.arrayContaining(["git commit"]) } } });
    for (const part of [...said, "Nothing has been opened.", "You can also have it started with no run"]) expect(approval.report).toContain(part);
    const { id, text } = approval.question?.confirmation ?? { id: "", text: "" };
    expect(text).toContain(asks);
    expect(text).toContain("**Do you approve this run to the merge ask?**");
    expect(run[0]).toBe(`arc autonomy set merge-ready --entries ${ONE} --confirm ${id}`);
    expect(await answer(s, b, run)).toMatchObject({ outcome: "applied", approval: { state: "moved", entry: ONE } });
    expect(await s.standing(b)).toMatchObject({ state: "in-force", run: { here: true }, records: { grant: { grant: { confirmation: { id, text } } } } });
    expect(await openConflicts(b.store)).toBe(0);
  });
  it.each(CASES)("starts it with no run on the other answer where %s, and asks nothing more", async (_what, change) => {
    const { s, b, withoutRun } = await askedAbout(change);
    expect(withoutRun[0]).toBe(`arc autonomy set task --entries ${ONE}`);
    expect(await answer(s, b, withoutRun)).not.toHaveProperty("approval");
    expect(await s.standing(b)).toMatchObject({ state: "none", because: "no-record" });
    expect(await standingOf(b, ONE)).toEqual({ status: "none" });
    expect(await openConflicts(b.store)).toBe(0);
  });
  it("says what stands in the way where no question about a run can be put yet, and can start it with none", async () => {
    const s = await approvedStarts(), { h: { a, origin } } = s;
    await s.approve(a, ONE);
    await a.exec("git", ["config", "remote.origin.url", origin]);
    const offer = await offered(s, a), { approval, recommendedPromptText, withoutRun } = await asked(a, () => unasked(s, a, offer));
    expect(approval).toMatchObject({ because: "changed", changed: ["publication"], question: null, report: expect.stringContaining("The remote origin names no repository on a host") });
    expect(recommendedPromptText).toContain("Point the origin remote at the repository");
    expect(recommendedPromptText).not.toContain("--confirm");
    expect(await answer(s, a, withoutRun)).not.toHaveProperty("approval");
  });
  it("asks for an update where this build can't read the approval, and starts it with no run once it is off the queue", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await put(newerBuild(a), grantReference(ONE), JSON.stringify({ ...JSON.parse(writeEntryGrant(wholeEntryGrant({ source: [{ entry: ONE, version: "v1:0123456789abcdef" }] }))) as object, formatVersion: 2 }));
    const offer = await offered(s, a);
    expect(offer).toMatchObject({ key: fromInbox(ONE), approved: true });
    const { approval, recommendedPromptText, withoutRun } = await asked(a, () => unasked(s, a, offer));
    expect(approval).toMatchObject({ because: "unreadable", question: null, report: expect.stringContaining("update ARC here first") });
    expect(recommendedPromptText).not.toContain("arc autonomy set");
    expect(withoutRun[0]).toBe("arc errand queue set");
    await s.queue(a, TWO, THREE);
    expect(opened(await s.perform(a, withoutRun[1] ?? "") as ErrandOperationResult)).not.toHaveProperty("approval");
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
  });
  it("names the open it ran in words where its command is too long to print twice", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await edit(a);
    const { key, version } = await offered(s, a);
    const { recommendedPromptText } = await asked(a, () => s.open(a, { fromInbox: key, expectedVersion: version, fromOffer: true, onApproval: true, intent: "Sort. ".repeat(500) }, SLUG));
    expect(recommendedPromptText).toContain("and then this same command. For a start with no run");
    expect(recommendedPromptText).toContain("and then this same command without --on-approval, which asks nothing more.");
  });
});

describe("a start with nobody asked, where a setting forbids a run", { timeout: TWO_CLONES_MS }, () => {
  const SETTINGS = [["the ceiling is task", { "autonomy.ceiling": "task" }, "This project's autonomy.ceiling is task"], ["protection is not full", { "branch.protection": "partial" }, "This project's branch.protection is partial"]] as const;
  it.each(SETTINGS.flatMap(([what, settings, said]) => [[what, settings, said, false, false], [`${what} and the entry was edited`, settings, said, true, false],
    [`${what}, and is put back before the start`, settings, said, false, true]] as const))("opens nothing, names the setting and has no text to confirm where %s", async (_what, settings, said, editing, restored) => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await configure(a.root, settings);
    if (editing) await edit(a);
    const offer = await offered(s, a), { approval, recommendedPromptText, withoutRun } = await asked(a, () => unasked(s, a, offer));
    expect(offer).toMatchObject({ key: fromInbox(ONE), approved: true });
    expect(approval).toMatchObject({ because: "setting", changed: [], question: null });
    for (const part of [said, `**Do you want entry \`${ONE}\` started with no run?**`]) expect(approval.report).toContain(part);
    for (const part of [said, "There is no text to confirm"]) expect(recommendedPromptText).toContain(part);
    expect(recommendedPromptText).not.toMatch(/--confirm|merge-ready --entries/u);
    if (restored) await configure(a.root);
    const started = await answer(s, a, withoutRun);
    expect(started).not.toHaveProperty("approval");
    expect(await s.queued(a)).toEqual([TWO, THREE]);
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
    if (restored || !("branch.protection" in settings)) expect(await s.standing(a)).toMatchObject({ state: "none", because: "no-record" });
  });
  it.each([["closes", "task", "merge-ready"], ["starts", "merge-ready", "task"]] as const)("goes by the checkout that starts where only the one that %s is under a ceiling of task", async (_what, closing, starting) => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const { checkout } = opened(await s.open(a, { intent: "Nothing to change.", isolate: true }, "first"));
    await configure(checkout, { "autonomy.ceiling": closing });
    await configure(a.root, { "autonomy.ceiling": starting });
    const closed = await s.close(a, "first", checkout);
    if ((closed.outcome !== "applied" && closed.outcome !== "idempotent") || closed.nextOffer?.version === undefined) throw new Error(JSON.stringify(closed));
    const { nextOffer: { key, version, approved } } = closed, offer = { key, version, approved };
    expect(offer).toMatchObject({ key: fromInbox(ONE), approved: true });
    if (starting === "task") expect((await asked(a, () => unasked(s, a, offer))).approval).toMatchObject({ because: "setting" });
    else expect(await unasked(s, a, offer)).toMatchObject({ outcome: "applied", approval: { state: "moved", entry: ONE } });
  });
});

describe("what an unasked start takes", { timeout: TWO_CLONES_MS }, () => {
  it.each([[{}], [{ fromOffer: true }], [{ fromOffer: true, fromInbox: fromInbox(ONE) }], [{ fromInbox: fromInbox(ONE), expectedVersion: "v1:0123456789abcdef" }]])("refuses --on-approval with no more than %j", async options => {
    const s = await approvedStarts(), { h: { a } } = s;
    expect(await refused(a, () => s.open(a, { ...options, onApproval: true }, SLUG))).toMatchObject({ reason: "invalid-input", condition: expect.stringContaining("with --on-approval") });
  });
  it("prints the ask for a person as they are to read it, below the session's own words", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await edit(a);
    const { key, version } = await offered(s, a), options = { fromInbox: key, expectedVersion: version, fromOffer: true, onApproval: true };
    const { approval } = await asked(a, () => s.open(a, options, SLUG)), printed = await s.run(a, "open", options);
    expect(printed.endsWith(`\n\n${approval.question?.confirmation.text ?? ""}\n\n---\n\n${approval.question?.preflight.text ?? ""}\n`)).toBe(true);
    expect(printed.indexOf(approval.report)).toBeGreaterThan(printed.indexOf("arc autonomy set task --entries"));
    await configure(a.root, { "autonomy.ceiling": "task" });
    const setting = await asked(a, () => s.open(a, options, SLUG));
    expect((await s.run(a, "open", options)).endsWith(`${setting.approval.report}\n`)).toBe(true);
  });
});
