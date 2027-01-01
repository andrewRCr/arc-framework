/** a run given in real clones: nothing is stored but on an answer to the exact text, and never over a record that changed
 * after the text was read */
import { access, rm } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { ENTRIES, strangeEntry, withEntry } from "../fixtures/autonomy-log.js";
import { wholeGrant } from "../fixtures/autonomy-grant.js";
import type { RefSyncFixture } from "../helpers/store/ref-sync.js";
import { CLONE_IDS, configure, configureClones, descriptionOf, errandRecord, machineIdFile, newerBuild, newerGrant, put, sharedErrand }
  from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { raiseErrandGrant, type RaiseInput, type RaiseResult } from "../../src/lib/autonomy/raise.js";
import { readAutonomyStanding } from "../../src/lib/autonomy/read-standing.js";
import { GRANT_TERMS } from "../../src/lib/autonomy/terms.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker, type WorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences, type Store } from "../../src/lib/store/index.js";
import { writeAutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog } from "../../src/lib/store/kinds/autonomy-log/index.js";

type Client = RefSyncFixture["a"];
const BRANCH = "chore/tidy-imports", CLAIM = "ab".repeat(16), OTHER_CLAIM = "cd".repeat(16);
const WHERE = "A level applies to an open Errand, in a project with branch.protection: full and autonomy.ceiling: merge-ready.";
const ACTIVE = { kind: "active" } as const;
const PLAN = "Use the linter's own fix.";

const hold = (root: string, createdFor: WorktreeMarker["createdFor"] = { kind: "errand", slug: SlugSchema.parse("tidy-imports"), claimId: CLAIM }): Promise<void> =>
  writeWorktreeMarker(root, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(), createdFor,
    ...(createdFor?.kind === "errand" ? { provisioning: "ready" } : {}) } as WorktreeMarker);

/** an Errand that two clones share and each holds in its checkout, with a way to ask for a run in either */
async function errandToRaise() {
  const shared = await sharedErrand(), { h, owner } = shared, log = recordReferences["work-item/autonomy-log"](owner);
  await configureClones(h);
  for (const { root, exec } of [h.a, h.b]) {
    await exec("git", ["checkout", "-q", "-b", BRANCH]);
    await hold(root);
  }
  let drawn = 0;
  const raise = ({ root, exec, store }: Client, changes: Partial<RaiseInput> = {}): Promise<RaiseResult> => raiseErrandGrant({ store, checkoutRoot: root, exec, identity: SlugSchema.parse("andrew"),
    plan: PLAN, reviewSource: null, confirm: null, now: () => new Date("2026-12-24T12:00:00Z"), random: () => (drawn = (drawn + 0.137) % 1), ...changes });
  /** ask for a run and give the ID of its text */
  const idOf = async (client: Client, changes?: Partial<RaiseInput>): Promise<string> => asked(await raise(client, changes)).confirmation.id;
  /** ask, and answer the text as it is */
  const give = async (client: Client, changes: Partial<RaiseInput> = {}) => {
    const given = await raise(client, { ...changes, confirm: await idOf(client, changes) });
    if (given.outcome !== "applied") throw new Error(`No run was given: ${JSON.stringify(given)}`);
    return given;
  };
  const standing = async ({ root, exec, store }: Client) => success(await readAutonomyStanding({ store, owner, checkoutRoot: root, exec, identity: "andrew" }));
  /** both records as they are stored, to see that nothing was written */
  const stored = async ({ store }: Client) => Promise.all([shared.grant, log].map(async reference => {
    const read = await store.read({ reference });
    return read.status === "ok" ? { content: read.result.content, version: read.result.version, conflicts: read.result.conflicts } : null;
  }));
  const add = async ({ store }: Client, id: string, entry: Parameters<typeof withEntry>[2]): Promise<void> => {
    const before = await store.read({ reference: log });
    await put(store, log, withEntry(before.status === "ok" ? before.result.content : null, id, entry));
  };
  return { ...shared, log, raise, idOf, give, standing, stored, add };
}
type ErrandToRaise = Awaited<ReturnType<typeof errandToRaise>>;

function asked(result: RaiseResult): Extract<RaiseResult, { outcome: "confirmation-required" }> {
  if (result.outcome !== "confirmation-required") throw new Error(`No text was given: ${JSON.stringify(result)}`);
  return result;
}
/** the log's entries in their order, each with its ID */
const entriesOf = async ({ stored }: ErrandToRaise, client: Client) => parseAutonomyLog((await stored(client))[1]?.content ?? null).entries;

describe("a run asked for and answered", () => {
  it("is given by the same call with the ID, which stores the grant and the entry its generation names", async () => {
    const errand = await errandToRaise(), { h: { a }, raise } = errand, head = (await a.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
    const first = asked(await raise(a));
    expect(first).toMatchObject({ because: "not-answered", confirmation: { text: expect.stringContaining(PLAN) } });
    expect(await errand.stored(a)).toEqual([null, null]);

    const given = await raise(a, { confirm: first.confirmation.id });
    const entries = await entriesOf(errand, a);
    expect(given).toMatchObject({ outcome: "applied", replaced: null, grant: { giver: { identity: "andrew", at: "2026-12-24T12:00:00.000Z", relayed: true }, level: "merge-ready",
      confirmation: first.confirmation, spanStart: head, clone: CLONE_IDS[0], plan: PLAN, source: null, passCeiling: 2, chosenReviewSource: null, acts: ["publish", "review"],
      generation: entries[0]?.id, subject: { claimId: CLAIM }, coordinates: { publication: { repository: "example/project", baseBranch: "main", changeRequest: null } } } });
    if (given.outcome !== "applied") return;
    expect(entries).toEqual([{ id: given.grant.generation, type: "change", kind: "given", grant: given.grant.id, verb: "arc autonomy set",
      reason: `A person answered the text ${first.confirmation.id}.` }]);
    // the one reader of a grant takes what was stored, and finds it in force in this clone
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[0], here: true }, release: { generation: given.grant.generation } });
  });

  it("makes the clone's ID only when it gives the run", async () => {
    const { h: { a }, primary, raise } = await errandToRaise(), exists = (): Promise<boolean> => access(machineIdFile(a.root, "sam")).then(() => true, () => false);
    // the Errand belongs to sam here, for whom the clone keeps no ID yet
    await put(a.store, primary, errandRecord("Sort the imports.", { owner: "sam" }), ACTIVE);
    const identity = SlugSchema.parse("sam"), { confirmation } = asked(await raise(a, { identity }));
    expect(await exists()).toBe(false);
    const given = await raise(a, { identity, confirm: confirmation.id });
    expect(given).toMatchObject({ outcome: "applied", grant: { giver: { identity: "sam" } } });
    expect(await exists()).toBe(true);
    expect(given).not.toMatchObject({ grant: { clone: CLONE_IDS[0] } });
  });

  it("names the open request without its number, and the commands and settings beside the text", async () => {
    const { h: { a }, primary, raise } = await errandToRaise();
    await put(a.store, primary, errandRecord("Sort the imports.", { state: "awaiting-merge", changeRequest: { repositoryRef: "example/project", hostRef: "github.com",
      baseRef: "main", headRef: BRANCH, headSha: "e".repeat(40) } }), ACTIVE);
    await configure(a.root, { "review.standard_sources": "[some-reader]" });
    await a.exec("git", ["config", "arc.commitInterlock", "sometimes"]);
    await a.exec("git", ["config", "arc.pushInterlock", ""]);
    const { confirmation: { text }, preflight } = asked(await raise(a));
    expect(text).toContain("The Errand's record says that a change request is already open for that branch, and the run goes on in that one.");
    expect(text).toContain("`arc.commitInterlock` is not valid");
    expect(text).toContain("`arc.pushInterlock` is empty");
    expect(preflight.unusable).toMatchObject([{ setting: "arc.commitInterlock", cause: "invalid" }, { setting: "arc.pushInterlock", cause: "empty" },
      { setting: "review.standard_sources", cause: "invalid" }]);
    expect(preflight.commands).toContain("git commit");
  });
});

describe("an answer that no longer fits the text", () => {
  /** one change to each term that can change, made between the text and the answer */
  const CHANGES: readonly (readonly [term: string, change: (errand: ErrandToRaise) => Promise<Partial<RaiseInput>>])[] = [
    ["work", async ({ h: { a }, primary }) => {
      await put(a.store, primary, errandRecord("Sort the imports.", { claimId: OTHER_CLAIM }), ACTIVE);
      await hold(a.root, { kind: "errand", slug: SlugSchema.parse("tidy-imports"), claimId: OTHER_CLAIM });
      return {};
    }],
    ["owner", async ({ h: { a }, primary }) => {
      await put(a.store, primary, errandRecord("Sort the imports.", { owner: "sam" }), ACTIVE);
      return { identity: SlugSchema.parse("sam") };
    }],
    ["concern", async ({ h: { a }, primary }) => { await put(a.store, primary, errandRecord("Sort the exports."), ACTIVE); return {}; }],
    ["concern", async ({ h: { a }, description }) => { await put(a.store, description, descriptionOf("Sort the exports too.")); return {}; }],
    ["plan", () => Promise.resolve({ plan: "Sort them by hand." })],
    ["plan", () => Promise.resolve({ plan: null })],
    ["publication", async ({ h: { a } }) => { await a.exec("git", ["config", "remote.origin.url", "https://github.com/example/fork.git"]); return {}; }],
    ["publication", async ({ h: { a } }) => { await configure(a.root, { "branch.base": "release" }); return {}; }],
    ["review-sources", async ({ h: { a } }) => { await configure(a.root, { "review.standard_sources": "[]" }); return {}; }],
    ["chosen-review-source", () => Promise.resolve({ reviewSource: "delegated-agent" })],
    ["pass-ceiling", async ({ h: { a } }) => { await configure(a.root, { "review.standard_max_passes": "5" }); return {}; }],
  ];
  it.each(CHANGES)("gives the new text and stores nothing, where the %s has changed (case %#)", async (_term, change) => {
    const errand = await errandToRaise(), { h: { a }, raise } = errand, { confirmation } = asked(await raise(a));
    const changes = await change(errand), before = await errand.stored(a), now = asked(await raise(a, { ...changes, confirm: confirmation.id }));
    expect(now.because).toBe("text-changed");
    expect(now.confirmation.id).not.toBe(confirmation.id);
    expect(now.confirmation.text).not.toBe(confirmation.text);
    expect(await errand.stored(a)).toEqual(before);
    expect(await raise(a, { ...changes, confirm: now.confirmation.id })).toMatchObject({ outcome: "applied", grant: { confirmation: now.confirmation } });
  });
  it("covers each term that an answer can outlive", () => {
    // the acts are the same for every run, so no answer can outlive them
    const tested = new Set(CHANGES.map(([term]) => term));
    expect(GRANT_TERMS.map(({ name }) => name).filter(name => !tested.has(name))).toEqual(["acts"]);
  });
  it.each(["sha256:" + "0".repeat(64), "yes"])("takes no other ID: %s", async confirm => {
    const errand = await errandToRaise();
    expect(asked(await errand.raise(errand.h.a, { confirm })).because).toBe("text-changed");
    expect(await errand.stored(errand.h.a)).toEqual([null, null]);
  });
  it("does not take the ID of the grant that it gave as an answer to the next", async () => {
    const errand = await errandToRaise(), { h: { a }, raise } = errand, { grant } = await errand.give(a), before = await errand.stored(a);
    expect(asked(await raise(a, { confirm: grant.confirmation.id })).because).toBe("text-changed");
    expect(await errand.stored(a)).toEqual(before);
  });
});

describe("a run given over what already stands", () => {
  it("ends the grant that stood in the same batch, and leaves what is owed an answer as it was", async () => {
    const errand = await errandToRaise(), { h: { a }, add } = errand, first = await errand.give(a);
    await add(a, "aaaaaaaa", ENTRIES.breakOut);
    const batch = vi.spyOn(a.store, "batch"), second = await errand.give(a, { plan: null });
    expect(batch.mock.calls.map(([{ writes }]) => writes.map(({ reference }) => reference.kind))).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
    expect(second).toMatchObject({ replaced: first.grant.id, owed: { unansweredStops: [{ id: "aaaaaaaa" }] } });
    expect(second.grant.confirmation.text).toContain("A yes ends it and puts this one in its place.");
    expect((await entriesOf(errand, a)).slice(2)).toEqual([
      { id: expect.any(String) as string, type: "change", kind: "ended", grant: first.grant.id, verb: "arc autonomy set", reason: `A new grant replaces it: ${second.grant.id}.` },
      expect.objectContaining({ id: second.grant.generation, kind: "given", grant: second.grant.id })]);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", release: { generation: second.grant.generation }, owed: { unansweredStops: [{ id: "aaaaaaaa" }] } });
  });
  it("ends nothing where the log has ended the grant already", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, first = await errand.give(a);
    await errand.add(a, "aaaaaaaa", { ...ENTRIES.ended, grant: first.grant.id });
    const second = await errand.give(a);
    expect(second).toMatchObject({ replaced: null });
    expect(second.grant.confirmation.text).not.toContain("What this replaces");
    expect((await entriesOf(errand, a)).filter(entry => entry.type === "change").map(({ kind }) => kind)).toEqual(["given", "ended", "given"]);
  });
});

describe("one clone's answer and another's change", () => {
  /** take the first clone's changes to the second */
  const sync = async ({ h }: ErrandToRaise): Promise<void> => { success(await h.a.store.push()); success(await h.b.store.pull()); };
  /** the second clone's store, which hears of a change after its text was read and before its write */
  const hearing = (store: Store, change: () => Promise<void>): Store => new Proxy(store, { get: (target, name) => {
    if (name === "batch") return async (input: Parameters<Store["batch"]>[0]) => { await change(); return target.batch(input); };
    const value: unknown = Reflect.get(target, name);
    return typeof value === "function" ? value.bind(target) as unknown : value;
  } });

  it("is refused by the clone that runs the grant, where that clone gave one first", async () => {
    const errand = await errandToRaise(), { h: { a, b }, raise } = errand;
    await errand.share();
    const confirm = await errand.idOf(b);
    await errand.give(a);
    await sync(errand);
    const before = await errand.stored(b);
    for (const answer of [null, confirm]) expect(await raise(b, { confirm: answer })).toMatchObject({ outcome: "refused", reason: "other-clone",
      condition: expect.stringContaining(`runs in the clone ${CLONE_IDS[0]}`) });
    expect(await errand.stored(b)).toEqual(before);
  });
  it("writes nothing where that clone's grant arrives between the check and the write", async () => {
    const errand = await errandToRaise(), { h: { a, b }, raise } = errand;
    await errand.share();
    const confirm = await errand.idOf(b), { grant } = await errand.give(a);
    const answered = await raise({ ...b, store: hearing(b.store, () => sync(errand)) }, { confirm });
    expect(answered).toMatchObject({ outcome: "refused", reason: "other-clone", condition: expect.stringContaining(CLONE_IDS[0]) });
    expect(await errand.standing(b)).toMatchObject({ run: { clone: CLONE_IDS[0], here: false }, records: { grant: { grant: { id: grant.id }, conflicts: [] } } });
    expect(await entriesOf(errand, b)).toHaveLength(1);
  });
  it("writes nothing where only the log changes before the write, and asks again", async () => {
    const errand = await errandToRaise(), { h: { a, b }, raise } = errand;
    // the store merges what two clones add to a log that both hold, so a write would go through over an entry it never saw
    await errand.add(a, "aaaaaaaa", ENTRIES.signal);
    await errand.share();
    const confirm = await errand.idOf(b), change = async (): Promise<void> => { await errand.add(a, "bbbbbbbb", ENTRIES.breakOut); await sync(errand); };
    const answered = asked(await raise({ ...b, store: hearing(b.store, change) }, { confirm }));
    // the text is the same, since the log is no part of it, and only the write was held
    expect(answered).toMatchObject({ because: "records-changed", confirmation: { id: confirm } });
    expect(await errand.stored(b)).toMatchObject([null, { conflicts: [] }]);
    expect(await entriesOf(errand, b)).toHaveLength(2);
    expect(await raise(b, { confirm })).toMatchObject({ outcome: "applied", grant: { clone: CLONE_IDS[1] }, owed: { unansweredStops: [{ id: "bbbbbbbb" }] } });
  });
  it("settles two grants given apart only in the clone that the standing one runs in", async () => {
    const errand = await errandToRaise(), { h: { a, b }, raise } = errand;
    await errand.share();
    await errand.give(a);
    await errand.give(b);
    await sync(errand);
    success(await b.store.push()); success(await a.store.pull());
    const clash = await errand.standing(b);
    if (clash.run === null) throw new Error("No grant stands");
    expect(clash.state).toBe("in-conflict");
    const [here, elsewhere] = clash.run.here ? [b, a] : [a, b], before = clash.records.grant.status === "whole" ? clash.records.grant.grant : null;
    expect(await raise(elsewhere)).toMatchObject({ outcome: "refused", reason: "other-clone" });

    const settled = await errand.give(here);
    expect(settled.grant.confirmation.text).toContain("Two versions of a grant stand on this Errand");
    expect(settled.replaced).toBe(before?.id);
    expect(await errand.stored(here)).toMatchObject([{ conflicts: [] }, { conflicts: [] }]);
    expect(await errand.standing(here)).toMatchObject({ state: "in-force", run: { here: true }, release: { generation: settled.grant.generation } });
  });
});

describe("where no run can be given", () => {
  const toUnit = { kind: "work-unit", name: SlugSchema.parse("sort-everything"), memberSlug: null } as unknown as WorktreeMarker["createdFor"];
  /** each setup, the reason it gives and part of its words */
  const REFUSED: readonly (readonly [what: string, setup: (errand: ErrandToRaise) => Promise<Partial<RaiseInput>>, reason: string, condition: string])[] = [
    ["a design unit", async ({ h: { a } }) => { await hold(a.root, toUnit); return {}; }, "design-unit", "holds the design unit sort-everything"],
    ["no Errand here", async ({ h: { a } }) => { await rm(resolveWorktreeMarkerPath(a.root)); return {}; }, "no-errand", "holds no open Errand"],
    ["partial protection", async ({ h: { a } }) => { await configure(a.root, { "branch.protection": "partial" }); return {}; }, "full-protection-required", "branch.protection is partial"],
    ["a ceiling of task", async ({ h: { a } }) => { await configure(a.root, { "autonomy.ceiling": "task" }); return {}; }, "ceiling", "autonomy.ceiling is task"],
    ["a ceiling that is not valid", async ({ h: { a } }) => { await configure(a.root, { "autonomy.ceiling": "all" }); return {}; }, "ceiling-unusable", "autonomy.ceiling"],
    ["another owner's Errand", () => Promise.resolve({ identity: SlugSchema.parse("sam") }), "other-owner", "belongs to andrew, and the identity here is sam"],
    ["another branch", async ({ h: { a } }) => { await a.exec("git", ["checkout", "-q", "-b", "side"]); return {}; }, "other-branch", "is on side, and Errand tidy-imports is worked on chore/tidy-imports"],
  ];
  it.each(REFUSED)("says where a level applies: %s", async (_what, setup, reason, condition) => {
    const errand = await errandToRaise(), { h: { a }, raise } = errand, confirm = await errand.idOf(a), changes = await setup(errand);
    for (const answer of [null, confirm]) expect(await raise(a, { ...changes, confirm: answer })).toMatchObject({ outcome: "refused", reason,
      condition: expect.stringContaining(condition), remedy: { text: expect.stringContaining(WHERE) } });
    expect(await errand.stored(a)).toEqual([null, null]);
  });
  it.each<[what: string, setup: (errand: ErrandToRaise) => Promise<Partial<RaiseInput>>, reason: string, remedy: string]>([
    ["a log entry from a newer build", async ({ h: { a }, log }) => { await put(a.store, log, `# Autonomy Log\n\n## Log\n\n${strangeEntry("aaaaaaaa", "{}")}`); return {}; },
      "log-unreadable", "update this checkout's ARC CLI"],
    ["a grant from a newer build", async ({ h: { a }, grant }) => { await put(newerBuild(a), grant, newerGrant(3)); return {}; }, "grant-unreadable", "update this checkout's ARC CLI"],
    ["a source this build does not know", () => Promise.resolve({ reviewSource: "some-reader" }), "unknown-review-source", "Choose one of"],
    ["a source the project does not list", () => Promise.resolve({ reviewSource: "codex-pr" }), "review-source-not-listed", "Choose one of delegated-agent"],
    ["sources that are not valid", async ({ h: { a } }) => { await configure(a.root, { "review.standard_sources": "[delegated-agent" }); return {}; }, "setting-unusable", "Set review.standard_sources"],
    ["a pass ceiling that is not valid", async ({ h: { a } }) => { await configure(a.root, { "review.standard_max_passes": "none" }); return {}; }, "setting-unusable", "Set review.standard_max_passes"],
    ["a remote that is no host's", async ({ h: { a, origin } }) => { await a.exec("git", ["config", "remote.origin.url", origin]); return {}; }, "no-repository", "Point the origin remote"],
  ])("says how to go on: %s", async (_what, setup, reason, remedy) => {
    const errand = await errandToRaise(), { h: { a }, raise } = errand, changes = await setup(errand), before = await errand.stored(a);
    expect(await raise(a, changes)).toMatchObject({ outcome: "refused", reason, remedy: { text: expect.stringContaining(remedy) } });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("refuses a grant given for a claim that has gone only while it runs elsewhere, and takes a new one here", async () => {
    const errand = await errandToRaise(), { h: { a }, grant } = errand;
    await put(a.store, grant, writeAutonomyGrant(wholeGrant({ source: null, clone: CLONE_IDS[1], subject: { ...wholeGrant().subject, claimId: OTHER_CLAIM } })));
    expect(await errand.give(a)).toMatchObject({ replaced: null, grant: { clone: CLONE_IDS[0] } });
  });
});
