/** an Errand started from an approved queue entry: it takes exactly the grant the person gave, in its claim's own write, or none and the reason */
import { describe, expect, it, vi } from "vitest";
import { entry } from "../helpers/inbox-harness.js";
import { raceWrites } from "../helpers/inbox-race.js";
import { approvedStarts, fromInbox, opened, SLUG, type ApprovedStarts, type Client } from "../helpers/store/approved-starts.js";
import { approve, clash, grantReference, inboxOf, ONE, openConflicts, personalInbox, standingOf, takeBack, THREE, TWO, writtenTogether } from "../helpers/store/queued-entries.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { CLONE_IDS, configure, newerBuild, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { wholeEntryGrant } from "../fixtures/autonomy-grant.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, recordReferences } from "../../src/lib/store/index.js";
import { entryGrantReference, writeEntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";

/** the kinds of record that a start writes for its entry, the queue among them where the entry was in it */
const STARTED = ["personal/errand-queue", "personal/inbox", "personal/routing-receipt", "work-item/description", "work-item/record"];
/** the same clone in another session */
const session = ({ ports, ...client }: Client): Client => ({ ...client, ports, store: createRefStore(ports) });

describe("a start from an approved entry where nothing has changed", { timeout: TWO_CLONES_MS }, () => {
  it("gives the Errand the entry's grant under its own claim and this clone, and takes the entry's away, in the claim's own write", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE, TWO);
    if (given === undefined) throw new Error("No grant was given");
    let result: Awaited<ReturnType<typeof s.start>> | undefined;
    // the intent labels the claim, and the concern stays the entry's text as it was approved
    const written = await writtenTogether(a, async () => { result = await s.start(a, ONE, { intent: "Something else." }); });
    expect(written).toEqual(["personal/autonomy-grant", ...STARTED, "work-item/autonomy-grant", "work-item/autonomy-log"].sort());
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
    expect(await standingOf(a, TWO)).toMatchObject({ status: "usable" });
    const standing = await s.standing(a), [entered, ...more] = await s.logged(a), { uid } = await s.ownerOf(a) as { uid: string };
    const claimId = result?.subject.claimId, grant = { ...given, subject: { kind: "errand", slug: SLUG, uid, claimId }, clone: CLONE_IDS[0], generation: entered?.id, spanStart: null,
      coordinates: { ...given.coordinates, concern: { text: given.coordinates.concern.text, description: [{ entry: ONE, version: expect.stringMatching(/^v1:/u) }] } } };
    expect(more).toEqual([]);
    expect(entered).toMatchObject({ type: "change", kind: "given", grant: given.id, verb: "arc errand open", reason: expect.stringContaining(given.confirmation.id) });
    expect(standing.records.grant).toMatchObject({ status: "whole", conflicts: [], grant });
    expect(given.coordinates.concern.text).toContain("Imports are unsorted.");
    // the first read after the start finds nothing changed
    expect(standing).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[0], here: true }, release: { generation: entered?.id } });
    expect(result).toMatchObject({ outcome: "applied", approval: { state: "moved", entry: ONE, grant: { id: given.id, level: "merge-ready", clone: CLONE_IDS[0], generation: entered?.id, spanStart: null } } });
  });
  it("is not stopped by another pass ceiling, which the grant keeps as it was approved", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await configure(a.root, { "review.standard_max_passes": "5" });
    await s.start(a, ONE);
    expect(await s.standing(a)).toMatchObject({ state: "in-force", records: { grant: { grant: { passCeiling: 2 } } } });
  });
  it("finds the concern changed once the description is edited afterwards", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await s.start(a, ONE);
    const description = recordReferences["work-item/description"](await s.ownerOf(a)), { content } = success(await a.store.read({ reference: description }));
    await put(a.store, description, content.replace("Imports are unsorted.", "Imports repeat."));
    expect(await s.standing(a)).toMatchObject({ state: "suspended", changed: ["concern"], release: null });
  });
  it("resumes the Errand with its grant when it is run again with no version", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    // the first run ends just after its claim has landed, before it has a checkout
    const batch = vi.spyOn(a.store, "batch"), land = batch.getMockImplementation() ?? session(a).store.batch;
    batch.mockImplementationOnce(async input => { success(await land(input)); throw new Error("The session ended"); });
    expect(await s.errand(a, "open", { fromInbox: fromInbox(ONE) })).toMatchObject({ outcome: "error" });
    const before = await s.standing(a), version = success(await a.store.version());
    expect(before).toMatchObject({ state: "in-force", run: { here: true } });
    const again = await s.start(a, ONE);
    expect(again).not.toHaveProperty("approval");
    expect(again.subject.claimId).toBe(before.records.grant.status === "whole" ? before.records.grant.grant.subject.claimId : null);
    expect(success(await a.store.version())).toBe(version);
    expect(await s.standing(a)).toEqual(before);
  });
  it("takes the grant that came from the giver's other clone, and the run is where the entry was started", async () => {
    const s = await approvedStarts(), { h: { a, b } } = s, [given] = await s.approve(a, ONE);
    await s.share();
    await s.start(b, ONE);
    await s.share(b, a);
    expect(await s.standing(b)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: true }, records: { grant: { grant: { id: given?.id } } } });
    expect(await s.standing(a)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: false }, release: null });
    for (const client of [a, b]) expect(await standingOf(client, ONE)).toEqual({ status: "none" });
  });
  it("takes an entry of the project's inbox with its grant as well", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, THREE);
    await s.start(a, THREE);
    expect(await s.standing(a)).toMatchObject({ state: "in-force", records: { grant: { grant: { source: [{ entry: THREE }] } } } });
    expect(await standingOf(a, THREE)).toEqual({ status: "none" });
  });
});

/** nothing of an Errand is stored, and the entry is where it was */
async function expectNothingStarted(s: ApprovedStarts, client: Client, id: string): Promise<void> {
  expect(await client.store.lookup({ kind: "slug", slug: SlugSchema.parse(SLUG) })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  expect(await s.inboxIds(client)).toContain(id);
}

describe("an approval that changes between the start's first read and its claim", { timeout: TWO_CLONES_MS }, () => {
  it.each<[what: string, approved: boolean, rival: (s: ApprovedStarts, a: Client) => Promise<unknown>, next: object | null]>([
    ["is taken back", true, (_, a) => takeBack(a, ONE), null],
    ["is replaced", true, (_, a) => approve(a, ONE, 5), { state: "not-used", because: "changed", changed: ["concern"] }],
    ["goes with the entry's place in the queue", true, (s, a) => s.queue(a, TWO, THREE), null],
    ["is given where none stood", false, (s, a) => s.approve(a, ONE), { state: "moved" }],
  ])("refuses the whole open where it %s, and the next open goes by what stands then", async (_what, approved, rival, next) => {
    const s = await approvedStarts(), { h: { a } } = s;
    if (approved) await s.approve(a, ONE);
    const { store, writes } = raceWrites(a.store, { rival: () => rival(s, session(a)) });
    const refused = await s.errand(a, "open", { fromInbox: fromInbox(ONE) }, store);
    expect(refused).toMatchObject({ outcome: "refused", reason: "approval-changed", remedy: { text: expect.stringContaining("Run the same command again") } });
    expect(writes).toMatchObject([{ landed: false }]);
    await expectNothingStarted(s, a, ONE);
    const { approval } = await s.start(a, ONE);
    if (next === null) expect(approval).toBeUndefined();
    else expect(approval).toMatchObject(next);
  });
  it("refuses the whole open where a sync puts it in conflict", async () => {
    const s = await approvedStarts(), { h: { a, b } } = s;
    await s.approve(a, ONE);
    await s.share();
    await s.approve(b, ONE);
    await s.approve(a, ONE);
    const { store } = raceWrites(a.store, { rival: async () => { success(await b.store.push()); success(await session(a).store.pull()); } });
    expect(await s.errand(a, "open", { fromInbox: fromInbox(ONE) }, store)).toMatchObject({ outcome: "refused", reason: "approval-changed" });
    await expectNothingStarted(s, a, ONE);
    expect(await standingOf(a, ONE)).toMatchObject({ status: "in-conflict" });
  });
  it("is moved all the same where only another entry reached the inbox", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE);
    const { store, writes } = raceWrites(a.store, { rival: () => put(session(a).store, personalInbox, `${inboxOf()}\n${entry("44444444", "Another", "Came in late.")}\n`) });
    await s.start(a, ONE, {}, store);
    expect(writes.map(({ landed }) => landed)).toEqual([false, true]);
    expect(await s.standing(a)).toMatchObject({ state: "in-force", records: { grant: { grant: { id: given?.id } } } });
    expect(await s.logged(a)).toHaveLength(1);
    expect(await s.inboxIds(a)).toEqual([TWO, "44444444"]);
  });
});

const edited = inboxOf(entry(ONE, "Tidy imports", "Imports repeat."));
/** edit the entry that was approved */
const edit = ({ store }: Client) => put(store, personalInbox, edited);

describe("a start from an approved entry where a term has changed", { timeout: TWO_CLONES_MS }, () => {
  it.each<[what: string, change: (client: Client) => Promise<unknown>, changed: string[], said: string[], asks: string]>([
    ["the entry was edited", edit, ["concern"], [`Entry \`${ONE}\` has been edited. You approved it at version \`v1:`, "You approved this text of the entry:", "Imports are unsorted."], "Imports repeat."],
    ["the base branch is another", async ({ root, exec }) => {
      await exec("git", ["checkout", "-q", "-b", "develop"]);
      await exec("git", ["push", "-q", "-u", "origin", "develop"]);
      await configure(root, { "branch.base": "develop" });
    }, ["publication"], ["It was to publish to `example/project`, into `main`."], "To `example/project`, into `develop`"],
    ["the remote names another repository", async ({ exec }) => {
      await exec("git", ["config", `url.${(await exec("git", ["remote", "get-url", "origin"])).stdout.trim()}.insteadOf`, FORK]);
      await exec("git", ["config", "remote.origin.url", FORK]);
    }, ["publication"], ["It was to publish to `example/project`, into `main`."], "To `example/fork`, into `main`"],
    ["the configured sources are others", ({ root }) => configure(root, { "review.standard_sources": "[codex-pr, delegated-agent]" }), ["review-sources"],
      ["It was to be reviewed by `delegated-agent`."], "`codex-pr`, `delegated-agent`"],
  ])("opens with no grant where %s, and one answer to a new question gives it one", async (_what, change, changed, said, asks) => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await change(a);
    const { approval, recommendedPromptText } = await s.start(a, ONE);
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
    expect(await s.standing(a)).toMatchObject({ state: "none", because: "no-record" });
    expect(await s.logged(a)).toEqual([]);
    expect(approval).toMatchObject({ state: "not-used", entry: ONE, because: "changed", changed });
    if (approval?.state !== "not-used" || approval.question === null) throw new Error(JSON.stringify(approval));
    for (const part of said) expect(approval.report).toContain(part);
    const { question: { confirmation: { id, text }, preflight } } = approval;
    expect(text).toContain(`a run of Errand \`${SLUG}\``);
    expect(text).toContain(asks);
    expect(preflight.commands).toContain("git commit");
    expect(recommendedPromptText).toContain(`arc autonomy set merge-ready --confirm ${id}`);
    expect(await s.raise(a, { confirm: id })).toMatchObject({ outcome: "applied", grant: { confirmation: { id, text }, source: null } });
    expect(await s.standing(a)).toMatchObject({ state: "in-force", run: { here: true } });
  });
  it("says what holds the question up where the Errand can be given none yet", async () => {
    const s = await approvedStarts(), { h: { a, origin } } = s;
    await s.approve(a, ONE);
    await a.exec("git", ["config", "remote.origin.url", origin]);
    expect(await s.start(a, ONE)).toMatchObject({ outcome: "applied", approval: { state: "not-used", changed: ["publication"], question: null },
      recommendedPromptText: expect.stringContaining("The remote origin names no repository on a host") });
  });
  it("names the reviewer the person had chosen, whom the new question does not", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE);
    await put(a.store, grantReference(ONE), writeEntryGrant(wholeEntryGrant({ ...given, chosenReviewSource: "delegated-agent" })));
    await edit(a);
    expect(await s.start(a, ONE)).toMatchObject({ approval: { report: expect.stringContaining("You had chosen `delegated-agent` to review it."),
      question: { confirmation: { text: expect.stringContaining("**A reviewer chosen for this run.** None.") } } } });
  });
});

const FORK = "https://github.com/example/fork.git";

describe("a start from an approved entry where a setting forbids a run", { timeout: TWO_CLONES_MS }, () => {
  const SETTINGS = [["the ceiling is task", { "autonomy.ceiling": "task" }, "This project's autonomy.ceiling is task"], ["the ceiling is not valid", { "autonomy.ceiling": "all" }, "autonomy.ceiling: 'all' is not valid"],
    ["protection is partial", { "branch.protection": "partial" }, "This project's branch.protection is partial"]] as const;
  it.each(SETTINGS.flatMap(([what, settings, said]) => [[what, settings, said, false], [`${what} and the entry was edited`, settings, said, true]] as const))(
    "opens with no grant, names the setting and asks nothing, where %s", async (_what, settings, said, editing) => {
      const s = await approvedStarts(), { h: { a } } = s;
      await s.approve(a, ONE);
      await configure(a.root, settings);
      if (editing) await edit(a);
      const { approval, recommendedPromptText } = await s.start(a, ONE);
      expect(approval).toMatchObject({ state: "not-used", entry: ONE, because: "setting", changed: [], question: null, report: expect.stringContaining(said) });
      expect(recommendedPromptText).toContain(said);
      expect(recommendedPromptText).toContain("No new question is put");
      expect(recommendedPromptText).not.toContain("--confirm");
      expect(await standingOf(a, ONE)).toEqual({ status: "none" });
      expect(await s.queued(a)).toEqual([TWO, THREE]);
      // a setting put back later brings nothing of it back
      await configure(a.root);
      if (!("branch.protection" in settings)) expect(await s.standing(a)).toMatchObject({ state: "none", because: "no-record" });
    });
});

describe("a start from an entry whose approval does not count", { timeout: TWO_CLONES_MS }, () => {
  it.each([["beside the grant that stands", "grant"], ["with no grant beside it", "nothing"]] as const)("asks again where it is in conflict %s, and leaves neither version behind", async (_what, keeps) => {
    const s = await approvedStarts(), { h: { b } } = s;
    await clash(s, ONE, keeps);
    const { approval } = await s.start(b, ONE);
    if (approval?.state !== "not-used" || approval.question === null) throw new Error(JSON.stringify(approval));
    expect(approval).toMatchObject({ because: "in-conflict", changed: [], report: expect.stringContaining("Two versions of it stood") });
    expect(await standingOf(b, ONE)).toEqual({ status: "none" });
    expect(await openConflicts(b.store)).toBe(0);
    expect(await s.raise(b, { confirm: approval.question.confirmation.id })).toMatchObject({ outcome: "applied" });
  });
  it("asks again where only a newer build can read it, and leaves nothing behind", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await put(newerBuild(a), grantReference(ONE), JSON.stringify({ ...JSON.parse(writeEntryGrant(wholeEntryGrant({ source: [{ entry: ONE, version: "v1:0123456789abcdef" }] }))) as object, formatVersion: 2 }));
    expect(await s.start(a, ONE)).toMatchObject({ approval: { because: "unreadable", report: expect.stringContaining("This version of ARC can't read it"), question: { confirmation: { id: expect.any(String) } } } });
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
  });
  it("says so and asks nothing where its entry had left the queue some other way", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await seedQueue(s.contextOf(a), [{ inbox: "personal", id: TWO }]);
    expect(await s.start(a, ONE)).toMatchObject({ approval: { because: "left-queue", question: null }, recommendedPromptText: expect.stringContaining("no longer in your queue") });
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
    expect(await s.standing(a)).toMatchObject({ state: "none" });
  });
  it("says so and asks nothing where another identity gave it", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE);
    await put(a.store, grantReference(ONE), writeEntryGrant(wholeEntryGrant({ ...given, giver: { ...given?.giver, identity: "beth" } })));
    expect(await s.start(a, ONE)).toMatchObject({ approval: { because: "another-identity", question: null, report: expect.stringContaining("beth gave it, and the identity here is andrew") } });
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
  });
  it("is no approval to another identity, whose start neither sees it nor takes it away", async () => {
    const s = await approvedStarts(), { h: { a } } = s, beth = SlugSchema.parse("beth");
    await s.approve(a, THREE);
    const before = await standingOf(a, THREE);
    await a.exec("git", ["config", "arc.identity", "beth"]);
    const store = createRefStore({ ...a.ports, identity: async () => beth });
    expect(await s.start({ ...a, store }, THREE)).not.toHaveProperty("approval");
    await a.exec("git", ["config", "arc.identity", "andrew"]);
    expect(await s.standing(a)).toMatchObject({ state: "none", because: "no-record" });
    expect(await standingOf(a, THREE)).toEqual(before);
    expect(entryGrantReference(beth, THREE)).not.toEqual(grantReference(THREE));
  });
});

describe("an Errand that gets its grant another way", { timeout: TWO_CLONES_MS }, () => {
  it("is opened with no entry, and takes one once it is open", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    const open = await s.errand(a, "open", { intent: "Sort the imports." });
    expect(open).toMatchObject({ outcome: "applied" });
    expect(open).not.toHaveProperty("approval");
    expect(await s.give(a)).toMatchObject({ grant: { source: null } });
    expect(await s.standing(a)).toMatchObject({ state: "in-force" });
  });
});

describe("an approved entry that is linked to an open Errand", { timeout: TWO_CLONES_MS }, () => {
  it.each([["suspends the grant that one has", true, { state: "suspended", changed: ["concern"] }], ["leaves one that has none at the stops it has", false, { state: "none", because: "no-record" }]] as const)(
    "%s, and its own approval moves nowhere", async (_what, granted, expected) => {
      const s = await approvedStarts(), { h: { a } } = s;
      await s.approve(a, TWO);
      opened(await s.errand(a, "open", { intent: "Sort the imports." }));
      if (granted) await s.give(a);
      expect((await s.standing(a)).state).toBe(granted ? "in-force" : "none");
      const before = await standingOf(a, TWO);
      expect(await writtenTogether(a, async () => {
        const linked = await s.errand(a, "link", { fromInbox: fromInbox(TWO) });
        expect(linked).toMatchObject({ outcome: "applied" });
        expect(linked).not.toHaveProperty("approval");
      })).toEqual(STARTED);
      expect(await s.standing(a)).toMatchObject(expected);
      expect(await standingOf(a, TWO)).toEqual(before);
    });
});
