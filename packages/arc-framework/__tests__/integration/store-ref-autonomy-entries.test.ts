/** one answer approves the queue entries it listed, each at the text it showed, and an approval taken back leaves its entry queued */
import { describe, expect, it, vi } from "vitest";
import { entry } from "../helpers/inbox-harness.js";
import { newerBuild, configure, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { andrew, approve, clash, grantReference, inboxOf, ONE, openConflicts, personalInbox, queuedEntries, standingOf, takeBack, THREE, TWO, writtenTogether, type QueueClient }
  from "../helpers/store/queued-entries.js";
import { success } from "../helpers/store/suite-tools.js";
import { wholeEntryGrant } from "../fixtures/autonomy-grant.js";
import { raiseEntryGrants, withdrawEntryGrants, type EntriesRaiseInput, type EntriesRaiseResult } from "../../src/lib/autonomy/entry-grants.js";
import { listInbox } from "../../src/lib/inbox/listing.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, type Store } from "../../src/lib/store/index.js";
import { writeEntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import type { RefSyncFixture } from "../helpers/store/ref-sync.js";

type Client = RefSyncFixture["a"];
const WHERE = "A level applies to an open Errand, in a project with branch.protection: full and autonomy.ceiling: merge-ready.";

/** a queue in two clones, with a way to ask for its entries in either */
async function entriesToApprove() {
  const q = await queuedEntries();
  let drawn = 0;
  const raise = ({ root, exec, store }: Client, entries: readonly string[], changes: Partial<EntriesRaiseInput> = {}): Promise<EntriesRaiseResult> => raiseEntryGrants({ store, checkoutRoot: root,
    exec, identity: andrew, entries, reviewSource: null, confirm: null, now: () => new Date("2027-01-01T12:00:00Z"), random: () => (drawn = (drawn + 0.137) % 1), ...changes });
  const ask = async (client: Client, entries: readonly string[], changes: Partial<EntriesRaiseInput> = {}) => asked(await raise(client, entries, changes));
  /** ask, and answer the text as it is */
  const give = async (client: Client, ...entries: string[]) => {
    const given = await raise(client, entries, { confirm: (await ask(client, entries)).confirmation.id });
    if (given.outcome !== "applied") throw new Error(`Nothing was given: ${JSON.stringify(given)}`);
    return given;
  };
  const withdraw = ({ store }: QueueClient, ...entries: string[]) => withdrawEntryGrants({ store, identity: andrew, entries });
  return { ...q, raise, ask, give, withdraw, version: async ({ store }: QueueClient) => success(await store.version()),
    /** the version at which an entry stands in its inbox */
    versionOf: async (client: QueueClient, id: string): Promise<string> => {
      const listed = await listInbox({ list: id === THREE ? "project" : "personal" }, q.contextOf(client));
      const found = listed.state === "refused" ? undefined : listed.entries.find(each => each.id === id)?.version;
      if (found === undefined) throw new Error(`Entry ${id} was not listed`);
      return found;
    } };
}
type Entries = Awaited<ReturnType<typeof entriesToApprove>>;

function asked(result: EntriesRaiseResult): Extract<EntriesRaiseResult, { outcome: "confirmation-required" }> {
  if (result.outcome !== "confirmation-required") throw new Error(`No text was given: ${JSON.stringify(result)}`);
  return result;
}
/** a client whose store hears of a change after the text was read and before the write */
const hearing = (client: Client, change: () => Promise<unknown>): Client => ({ ...client, store: new Proxy(client.store, { get: (target, name) => {
  if (name === "batch") return async (input: Parameters<Store["batch"]>[0]) => { await change(); return target.batch(input); };
  const value: unknown = Reflect.get(target, name);
  return typeof value === "function" ? value.bind(target) as unknown : value;
} }) });
/** the same clone in another session */
const session = (client: Client): Client => ({ ...client, store: createRefStore(client.ports) });

describe("queue entries approved in one answer", () => {
  it("are listed by ID, title and concern in the order named, and stored by the same call with the ID, in one write", async () => {
    const e = await entriesToApprove(), { h: { a } } = e, before = await e.version(a), first = await e.ask(a, [THREE, ONE]), { text, id } = first.confirmation;
    expect(first).toMatchObject({ because: "not-answered", replaces: [], preflight: { commands: expect.arrayContaining(["arc errand open", "git commit"]) } });
    for (const part of [THREE, "Name the cache", "Two caches share a name.", ONE, "Tidy imports", "Imports are unsorted."]) expect(text).toContain(part);
    expect(text.indexOf(THREE)).toBeLessThan(text.indexOf(ONE));
    expect(text).not.toContain(TWO);
    expect(await e.version(a)).toBe(before);

    let given: EntriesRaiseResult | undefined;
    expect(await writtenTogether(a, async () => { given = await e.raise(a, [THREE, ONE], { confirm: id }); })).toEqual(["personal/autonomy-grant", "personal/autonomy-grant"]);
    if (given?.outcome !== "applied") throw new Error(JSON.stringify(given));
    expect(given.replaced).toEqual([]);
    expect(given.grants).toMatchObject(await Promise.all([THREE, ONE].map(async each => ({ source: [{ entry: each, version: await e.versionOf(a, each) }], plan: null, level: "merge-ready",
      giver: { identity: "andrew", at: "2027-01-01T12:00:00.000Z", relayed: true }, confirmation: { id, text }, passCeiling: 2, acts: ["publish", "review"],
      coordinates: { owner: "andrew", reviewSources: ["delegated-agent"], publication: { repository: "example/project", baseBranch: "main", changeRequest: null } } }))));
    expect(given.grants[1]?.coordinates.concern.text).toContain("Imports are unsorted.");
    expect(new Set(given.grants.map(grant => grant.id)).size).toBe(2);
    for (const [at, each] of [THREE, ONE].entries()) expect(await standingOf(a, each)).toMatchObject({ status: "usable", grant: given.grants[at] });
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
    expect(await e.queued(a)).toEqual([ONE, TWO, THREE]);
  });
  it("get no grant at all where one of them can't be given its own", async () => {
    const e = await entriesToApprove(), { h: { a } } = e, { confirmation: { id } } = await e.ask(a, [ONE, TWO]);
    const answered = asked(await e.raise(hearing(a, () => approve(session(a), TWO)), [ONE, TWO], { confirm: id }));
    expect(answered).toMatchObject({ because: "records-changed", replaces: [TWO] });
    expect(answered.confirmation.id).not.toBe(id);
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
    expect(await standingOf(a, TWO)).toMatchObject({ status: "usable", grant: { id: wholeEntryGrant().id } });
  });
});

describe("an answer that no longer fits", () => {
  it.each<[what: string, change: (e: Entries) => Promise<unknown>, asks: { entries?: string[]; changes?: Partial<EntriesRaiseInput> }]>([
    ["the text of an entry has changed", ({ h: { a } }) => put(a.store, personalInbox, inboxOf(undefined, entry(TWO, "Cut the log", "The log repeats itself."))), {}],
    ["an entry has a new label", ({ h: { a } }) => put(a.store, personalInbox, inboxOf(undefined, entry(TWO, "Trim the log", "The log repeats each line."))), {}],
    ["another entry is named with them", () => Promise.resolve(), { entries: [ONE, TWO, THREE] }],
    ["one is left out", () => Promise.resolve(), { entries: [ONE] }],
    ["they are named in another order", () => Promise.resolve(), { entries: [TWO, ONE] }],
    ["another source is chosen for review", () => Promise.resolve(), { changes: { reviewSource: "delegated-agent" } }],
    ["the project's pass ceiling has changed", ({ h: { a } }) => configure(a.root, { "review.standard_max_passes": "5" }), {}],
    ["an entry was approved in another session", ({ h: { a } }) => approve(session(a), TWO), {}],
  ])("gives nothing, and asks again, where %s", async (_what, change, { entries = [ONE, TWO], changes = {} }) => {
    const e = await entriesToApprove(), { h: { a } } = e, { confirmation: { id } } = await e.ask(a, [ONE, TWO]);
    await change(e);
    const before = await e.version(a), now = asked(await e.raise(a, entries, { ...changes, confirm: id }));
    expect(now.because).toBe("text-changed");
    expect(now.confirmation.id).not.toBe(id);
    expect(await e.version(a)).toBe(before);
    expect(await e.raise(a, entries, { ...changes, confirm: now.confirmation.id })).toMatchObject({ outcome: "applied", grants: entries.map(each => ({ source: [{ entry: each }] })) });
  });
  it("gives nothing where an entry leaves the queue between the check and the write", async () => {
    const e = await entriesToApprove(), { h: { a } } = e, { confirmation: { id } } = await e.ask(a, [ONE, TWO]);
    expect(await e.raise(hearing(a, () => e.queue(session(a), ONE, THREE)), [ONE, TWO], { confirm: id })).toMatchObject({ outcome: "refused", reason: "entry-not-queued", condition: expect.stringContaining(TWO) });
    for (const each of [ONE, TWO]) expect(await standingOf(a, each)).toEqual({ status: "none" });
  });
  it("does not take the ID of the approval that it gave as an answer to the next", async () => {
    const e = await entriesToApprove(), { h: { a } } = e, { grants } = await e.give(a, ONE), before = await e.version(a);
    expect(asked(await e.raise(a, [ONE], { confirm: grants[0]?.confirmation.id ?? null }))).toMatchObject({ because: "text-changed", replaces: [ONE] });
    expect(await e.version(a)).toBe(before);
  });
});

describe("an approval given over one that stands", () => {
  it("puts the new one in its place, and says which entries had one", async () => {
    const e = await entriesToApprove(), { h: { a } } = e, first = await e.give(a, TWO);
    expect(await e.ask(a, [ONE, TWO])).toMatchObject({ replaces: [TWO], confirmation: { text: expect.stringContaining(`An approval already stands on entry \`${TWO}\`.`) } });
    const second = await e.give(a, ONE, TWO);
    expect(second.replaced).toEqual([TWO]);
    expect(second.grants[1]?.id).not.toBe(first.grants[0]?.id);
    expect(await standingOf(a, TWO)).toMatchObject({ status: "usable", grant: { id: second.grants[1]?.id } });
  });
  it.each(["grant", "nothing"] as const)("settles two clones' clash in both of them, where the change that stays left %s", { timeout: TWO_CLONES_MS }, async keeps => {
    const e = await entriesToApprove(), { h: { a, b } } = e;
    await clash(e, TWO, keeps);
    expect(await e.ask(b, [ONE, TWO])).toMatchObject({ replaces: [TWO], confirmation: { text: expect.stringContaining(`Two versions of an approval stand on entry \`${TWO}\``) } });
    await e.give(b, ONE, TWO);
    await e.share(b, a);
    for (const client of [a, b]) {
      expect(await standingOf(client, TWO)).toMatchObject({ status: "usable" });
      expect(await openConflicts(client.store)).toBe(0);
    }
  });
});

describe("where no entry can be approved", () => {
  it.each<[what: string, entries: string[], setup: (e: Entries) => Promise<unknown>, reason: string, words: string, remedy: string]>([
    ["one is not in the queue", [ONE, TWO], ({ h: { a }, queue }) => queue(a, ONE, THREE), "entry-not-queued", `Entry ${TWO} is not in your Errand queue`, "Queue it with arc errand queue set"],
    ["several are not", [ONE, "44444444", "55555555"], async () => {}, "entry-not-queued", "Entries 44444444, 55555555 are not in your Errand queue", "leave it out"],
    ["one is in another person's queue", [ONE], async ({ h: { a } }) => ({ identity: SlugSchema.parse("beth"),
      store: createRefStore({ ...a.ports, identity: async () => SlugSchema.parse("beth") }) }), "entry-not-queued", `Entry ${ONE} is not in your Errand queue`, "Queue it"],
    ["one is named twice", [ONE, TWO, ONE], async () => {}, "entry-repeated", `Entry ${ONE} is named more than once`, "Name each entry once"],
    ["none is named", [], async () => {}, "no-entry", "No entry is named", "Name each entry by its ID"],
    ["one has left its inbox", [ONE, TWO], async ({ h: { a } }) => { await put(a.store, personalInbox, `## Work Unit\n\n${entry(ONE, "Tidy imports", "Imports are unsorted.")}\n`); }, "entry-gone", `personal:${TWO}`, ""],
    ["a newer build gave one its grant", [ONE, TWO], async ({ h: { a } }) => { await put(newerBuild(a), grantReference(TWO), JSON.stringify({ ...JSON.parse(writeEntryGrant(wholeEntryGrant())) as object, formatVersion: 2 })); },
      "grant-unreadable", `Entry ${TWO}`, "update this checkout's ARC CLI"],
    ["protection is partial", [ONE], ({ h: { a } }) => configure(a.root, { "branch.protection": "partial" }), "full-protection-required", "branch.protection is partial", WHERE],
    ["the ceiling is task", [ONE], ({ h: { a } }) => configure(a.root, { "autonomy.ceiling": "task" }), "ceiling", "autonomy.ceiling is task", WHERE],
    ["the ceiling is not valid", [ONE], ({ h: { a } }) => configure(a.root, { "autonomy.ceiling": "all" }), "ceiling-unusable", "autonomy.ceiling", WHERE],
    ["the sources are not valid", [ONE], ({ h: { a } }) => configure(a.root, { "review.standard_sources": "[delegated-agent" }), "setting-unusable", "review.standard_sources", "Set review.standard_sources"],
    ["the pass ceiling is not valid", [ONE], ({ h: { a } }) => configure(a.root, { "review.standard_max_passes": "none" }), "setting-unusable", "review.standard_max_passes", "Set review.standard_max_passes"],
    ["the remote is no host's", [ONE], async ({ h: { a, origin } }) => { await a.exec("git", ["config", "remote.origin.url", origin]); }, "no-repository", "", "Point the origin remote"],
    ["the chosen source is not listed", [ONE], async () => ({ reviewSource: "codex-pr" }), "review-source-not-listed", "codex-pr", "Choose one of delegated-agent"],
  ])("refuses the whole answer and says how to go on, where %s", async (_what, entries, setup, reason, words, remedy) => {
    const e = await entriesToApprove(), { h: { a } } = e, { confirmation: { id } } = await e.ask(a, [ONE, TWO]), changes = await setup(e) as Partial<EntriesRaiseInput> | undefined, before = await e.version(a);
    for (const confirm of [null, id]) expect(await e.raise(a, entries, { ...changes, confirm })).toMatchObject({ outcome: "refused", reason, errand: null,
      condition: expect.stringContaining(words), remedy: { text: expect.stringContaining(remedy) } });
    expect(await e.version(a)).toBe(before);
  });
});

describe("an approval taken back", () => {
  it("leaves its entry queued at its place with no grant, and says which had none", async () => {
    const e = await entriesToApprove(), { h: { a } } = e;
    await e.give(a, ONE, TWO);
    expect(await writtenTogether(a, async () => { expect(await e.withdraw(a, THREE, TWO, TWO)).toEqual({ outcome: "applied", withdrawn: [TWO], without: [THREE] }); })).toEqual(["personal/autonomy-grant"]);
    expect(await e.queued(a)).toEqual([ONE, TWO, THREE]);
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
    expect(await standingOf(a, ONE)).toMatchObject({ status: "usable" });
  });
  it("writes nothing where no entry had one", async () => {
    const e = await entriesToApprove(), { h: { a } } = e, batch = vi.spyOn(a.store, "batch");
    expect(await e.withdraw(a, ONE, THREE)).toEqual({ outcome: "applied", withdrawn: [], without: [ONE, THREE] });
    expect(batch).not.toHaveBeenCalled();
  });
  it("is asked about under no setting, and for an entry that has left the queue", async () => {
    const e = await entriesToApprove(), { h: { a } } = e;
    await e.give(a, ONE, TWO);
    await configure(a.root, { "autonomy.ceiling": "task", "branch.protection": "partial", "review.standard_sources": "[oops" });
    expect(await e.withdraw(a, ONE)).toMatchObject({ outcome: "applied", withdrawn: [ONE] });
    await put(a.store, personalInbox, "## Work Unit\n");
    expect(await e.withdraw(a, TWO)).toMatchObject({ outcome: "applied", withdrawn: [TWO] });
  });
  it.each([
    ["each entry's conflict has a grant beside it", ["grant", "grant"], "autonomy-set"],
    ["one has a grant beside it and one has none", ["nothing", "grant"], "autonomy-set"],
    ["neither has a grant beside it", ["nothing", "nothing"], "resolve"],
  ] as const)("takes every conflict with it in one write that reaches the other clone, where %s", { timeout: TWO_CLONES_MS }, async (_case, keeps, verb) => {
    const e = await entriesToApprove(), { h: { a, b } } = e;
    for (const [at, each] of [ONE, TWO].entries()) await clash(e, each, keeps[at] ?? "grant");
    const from = await e.version(b), batch = vi.spyOn(b.store, "batch");
    expect(await e.withdraw(b, ONE, TWO)).toEqual({ outcome: "applied", withdrawn: [ONE, TWO], without: [] });
    expect(batch.mock.calls.map(([{ provenance }]) => provenance.verb)).toEqual([verb]);
    expect(await e.version(b)).not.toBe(from);
    await e.share(b, a);
    for (const client of [a, b]) {
      for (const each of [ONE, TWO]) expect(await standingOf(client, each)).toEqual({ status: "none" });
      expect(await openConflicts(client.store)).toBe(0);
      expect(await e.queued(client)).toEqual([ONE, TWO, THREE]);
    }
  });
  it.each([["approves the entry again", (client: Client) => approve(client, ONE, 6)], ["takes it back", (client: Client) => takeBack(client, ONE)]] as const)(
    "is gone all the same where another session %s first", async (_case, change) => {
      const e = await entriesToApprove(), { h: { a } } = e;
      await e.give(a, ONE, TWO);
      let heard = false;
      const racing = hearing(a, async () => { if (!heard) { heard = true; await change(session(a)); } });
      expect(await e.withdraw(racing, ONE, TWO)).toMatchObject({ outcome: "applied", withdrawn: expect.arrayContaining([TWO]) });
      for (const each of [ONE, TWO]) expect(await standingOf(a, each)).toEqual({ status: "none" });
    });
  it.each<[what: string, entries: string[], setup: (e: Entries) => Promise<unknown>, reason: string, words: string, remedy: string]>([
    ["a name is no ID", [ONE, `personal:${TWO}`], async () => {}, "entry-malformed", `personal:${TWO}`, "arc errand queue --json"],
    ["none is named", [], async () => {}, "no-entry", "No entry is named", "arc errand queue --json"],
    ["a newer build gave one its grant", [ONE, TWO], ({ h: { a } }) => put(newerBuild(a), grantReference(TWO), JSON.stringify({ ...JSON.parse(writeEntryGrant(wholeEntryGrant())) as object, formatVersion: 2 })),
      "grant-unreadable", `Entry ${TWO}`, "update this checkout's ARC CLI"],
  ])("is refused with nothing written, where %s", async (_what, entries, setup, reason, words, remedy) => {
    const e = await entriesToApprove(), { h: { a } } = e;
    await e.give(a, ONE);
    await setup(e);
    const before = await e.version(a);
    expect(await e.withdraw(a, ...entries)).toMatchObject({ outcome: "refused", reason, condition: expect.stringContaining(words), remedy: { text: expect.stringContaining(remedy) } });
    expect(await e.version(a)).toBe(before);
  });
  it("is another person's to take back nowhere", async () => {
    const e = await entriesToApprove(), { h: { a } } = e;
    await e.give(a, ONE);
    const before = await e.version(a), asBeth = createRefStore({ ...a.ports, identity: async () => SlugSchema.parse("beth") });
    expect(await withdrawEntryGrants({ store: asBeth, identity: SlugSchema.parse("beth"), entries: [ONE] })).toEqual({ outcome: "applied", withdrawn: [], without: [ONE] });
    expect(await withdrawEntryGrants({ store: asBeth, identity: andrew, entries: [ONE] })).toMatchObject({ withdrawn: [] });
    expect(await e.version(a)).toBe(before);
  });
});

describe("an approved entry that is edited", () => {
  it("keeps its grant where it is put back exactly, and has one for another text where its label is new", async () => {
    const e = await entriesToApprove(), { h: { a } } = e;
    await e.give(a, TWO);
    const fits = async (): Promise<boolean> => {
      const standing = await standingOf(a, TWO);
      return standing.status === "usable" && standing.grant.source[0].version === await e.versionOf(a, TWO);
    };
    expect(await fits()).toBe(true);
    await put(a.store, personalInbox, inboxOf(undefined, entry(TWO, "Cut the log", "The log repeats itself.")));
    expect(await fits()).toBe(false);
    await put(a.store, personalInbox, inboxOf());
    await e.queue(a, TWO, ONE, THREE);
    expect(await fits()).toBe(true);
    await put(a.store, personalInbox, inboxOf(undefined, entry(TWO, "Trim the log", "The log repeats each line.")));
    expect(await fits()).toBe(false);
  });
});
