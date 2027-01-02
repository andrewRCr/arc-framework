/** an act checked and logged in a real store: nothing is admitted past what the grant and the log say, each refusal lifts
 * once its cause is put right, and an entry never lands over records that changed after the check */
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { answerTo, AT, commit, drawing, ENTRIES, strangeEntry, withEntry } from "../fixtures/autonomy-log.js";
import { wholeGrant } from "../fixtures/autonomy-grant.js";
import type { RefSyncFixture } from "../helpers/store/ref-sync.js";
import { CLONE_IDS, configure, configureClones, newerBuild, newerGrant, put, sharedErrand } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { checkAutonomyAct, enterAutonomyAct, type ActAdmission, type ActToEnter } from "../../src/lib/autonomy/act-check.js";
import type { ActRefusal, ActRequest, AutonomyAct, CommitApproval, ReviewAct } from "../../src/lib/autonomy/act-decision.js";
import { parseEntryList, recordReferences, runStoreConflict, type Store, type StoreConflictInput } from "../../src/lib/store/index.js";
import { writeAutonomyGrant, type AutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { MAX_AUTONOMY_ENTRY_CHARS, parseAutonomyLog, type AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";

type Client = RefSyncFixture["a"];
const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const, GENERATION = "2b3c4d5e", NEXT = "9f8e7d6c";
const ALWAYS = { commit: true, push: false };
const provenance = { verb: "user", lifecycleAction: "save" };
const COMMIT = { kind: "commit", target: { parent: commit("a") } } as const satisfies AutonomyAct;
const PUBLISH = { kind: "publish", target: ENTRIES.publish.target } as const satisfies AutonomyAct;
const MERGE = { kind: "merge", target: ENTRIES.mergeAnswered.target } as const satisfies AutonomyAct;
/** a review as it is checked, and the launch that its command stores or finds after that */
const REVIEW = { kind: "review", head: commit("a") } as const satisfies AutonomyAct, { launch: LAUNCH } = ENTRIES.review.target;
/** an act as its entry holds it */
const loggedAs = (act: AutonomyAct): object => act.kind === "review" ? { kind: "review", target: { launch: LAUNCH } } : act;
type AskedWith = Partial<Omit<ActRequest, "act">>;
const heldCommit: AutonomyEntry = { ...ENTRIES.progress, boundary: "commit", head: commit("a") };
const approval: CommitApproval = { to: FIRST, text: "Commit it.", changedDirection: false, surprise: "The order moved." };

/** an Errand two configured clones share, where no setting holds a commit or a push, and the grant the first could be given */
async function errandToAct() {
  const shared = await sharedErrand(), { h, owner, description, grant } = shared, log = recordReferences["work-item/autonomy-log"](owner);
  await configureClones(h);
  const set = ({ exec }: Client, key: string, value: string) => exec("git", ["config", key, value]);
  for (const client of [h.a, h.b]) { await set(client, "arc.commitInterlock", "on-task-approval"); await set(client, "arc.pushInterlock", "on-workflow"); }
  const parsed = parseEntryList(success(await h.a.store.read({ reference: description })).content, "work-item/description");
  const entry = parsed.success ? parsed.data.entries[0] : undefined;
  if (entry?.id === undefined) throw new Error("The description has no entry");
  const given = (changes: Record<string, unknown> = {}): AutonomyGrant => wholeGrant({ source: null, clone: CLONE_IDS[0], generation: GENERATION, coordinates: { owner: "andrew",
    concern: { text: "Sort the imports.", description: [{ entry: entry.id, version: entry.version }] },
    publication: { repository: "example/project", baseBranch: "main", changeRequest: null }, reviewSources: ["delegated-agent"] }, ...changes });
  const give = ({ store }: Client, changes?: Record<string, unknown>) => put(store, grant, writeAutonomyGrant(given(changes)));
  const readLog = async ({ store }: Client): Promise<string | null> => {
    const read = await store.read({ reference: log });
    return read.status === "ok" ? read.result.content : null;
  };
  const add = async (client: Client, id: string, added: AutonomyEntry): Promise<void> => { await put(client.store, log, withEntry(await readLog(client), id, added)); };
  const check = <Act extends AutonomyAct>({ root, exec, store }: Client, act: Act, asked: AskedWith = {}, alwaysOn?: typeof ALWAYS) =>
    checkAutonomyAct({ store, owner, checkoutRoot: root, exec, identity: "andrew" }, { act, namedBy: "arc autonomy boundary", generation: GENERATION, approval: null, ...asked }, alwaysOn);
  let drawn = 0xa0000000;
  const write = ({ store }: Client, entering: ActToEnter) => enterAutonomyAct(entering, { store, provenance, now: () => AT, random: drawing((drawn += 0x10).toString(16)) });
  const enter = (client: Client, admission: ActAdmission<Exclude<AutonomyAct, ReviewAct>>) => write(client, { admission });
  const enterReview = (client: Client, admission: ActAdmission<ReviewAct>, launch: string = LAUNCH) => write(client, { admission, launch });
  /** check an act of any kind and enter it, with what released it */
  const pass = async (client: Client, act: AutonomyAct, asked?: AskedWith) => {
    if (act.kind !== "review") {
      const admission = admitted(await check(client, act, asked));
      return { released: admission.released, entered: await enter(client, admission) };
    }
    const admission = admitted(await check(client, act, asked));
    return { released: admission.released, entered: await enterReview(client, admission) };
  };
  const entries = async (client: Client) => parseAutonomyLog(await readLog(client)).entries;
  const acts = async (client: Client) => (await entries(client)).filter(({ type }) => type === "act");
  return { ...shared, log, set, give, given, add, readLog, check, write, enter, enterReview, pass, entries, acts };
}
type ErrandToAct = Awaited<ReturnType<typeof errandToAct>>;

function admitted<Act extends AutonomyAct>(answer: ActAdmission<Act> | ActRefusal): ActAdmission<Act> {
  if (answer.outcome !== "admitted") throw new Error(`The act was refused: ${JSON.stringify(answer)}`);
  return answer;
}
const refused = (reason: string) => ({ outcome: "refused", reason });
const sync = async (from: Client, to: Client): Promise<void> => { success(await from.store.push()); success(await to.store.pull()); };

describe("an act under a grant", () => {
  it("is logged with its target, what named it and the generation, once for each call that admits it or finds it admitted", async () => {
    const errand = await errandToAct(), { h: { a }, check, enterReview } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.given);
    const before = await errand.readLog(a), grant = success(await a.store.read({ reference: errand.grant }));
    const first = admitted(await check(a, REVIEW));
    expect(first.released).toEqual({ by: "grant", generation: GENERATION });
    expect(await errand.readLog(a)).toBe(before);
    const entered = await enterReview(a, first);
    const logged = { type: "act", kind: "review", target: { launch: LAUNCH }, namedBy: "arc autonomy boundary", generation: GENERATION };
    expect(await errand.acts(a)).toEqual([{ ...logged, id: expect.any(String) as unknown }]);
    expect(entered).toEqual({ outcome: "entered", act: (await errand.acts(a))[0]?.id, approval: null });
    // its command finds the launch stored this time, and enters the same one
    expect(await enterReview(a, admitted(await check(a, REVIEW)))).toMatchObject({ outcome: "entered" });
    expect(await errand.acts(a)).toMatchObject([logged, logged]);
    expect(await errand.readLog(a)).toContain(before?.trimEnd());
    expect(success(await a.store.read({ reference: errand.grant }))).toMatchObject({ content: grant.content, version: grant.version });
  });

  it("is logged in every form an act has, with what each holds beside its target", async () => {
    const errand = await errandToAct(), { h: { a }, check, enter } = errand;
    await errand.give(a);
    const baseMerge = { kind: "base-merge", target: ENTRIES.baseMerge.target, movement: "overlapping" } as const;
    for (const act of [COMMIT, PUBLISH, baseMerge]) expect(await enter(a, admitted(await check(a, act)))).toMatchObject({ outcome: "entered" });
    expect(await errand.acts(a)).toMatchObject([COMMIT, PUBLISH, baseMerge]);
  });

  it("names a publication's open request in the grant with the entry, in one write and with no new generation, and leaves one it names already", async () => {
    const errand = await errandToAct(), { h: { a }, check, write } = errand;
    await errand.give(a);
    const batch = vi.fn(a.store.batch), client = { ...a, store: { ...a.store, batch } };
    const publish = async (changeRequest: number) => write(client, { admission: admitted(await check(client, PUBLISH)), changeRequest });
    expect(await publish(42)).toMatchObject({ outcome: "entered" });
    expect(batch).toHaveBeenCalledTimes(1);
    const named = errand.given({ coordinates: { ...errand.given().coordinates, publication: { repository: "example/project", baseBranch: "main", changeRequest: 42 } } });
    expect(JSON.parse(success(await a.store.read({ reference: errand.grant })).content)).toEqual(named);
    expect(await errand.acts(a)).toMatchObject([PUBLISH]);
    expect(await publish(43)).toMatchObject({ outcome: "entered" });
    expect(JSON.parse(success(await a.store.read({ reference: errand.grant })).content)).toEqual(named);
    expect(await errand.acts(a)).toMatchObject([PUBLISH, PUBLISH]);
  });

  it("names no request where the person's own approval released the publication", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    expect(await errand.write(a, { admission: admitted(await errand.check(a, PUBLISH, { generation: null })), changeRequest: 42 })).toEqual({ outcome: "entered", act: null, approval: null });
    expect([await errand.readLog(a), (await a.store.read({ reference: errand.grant })).status]).toEqual([null, "refused"]);
  });

  it("brings its exact target to its check, but for a review, whose launch is known only at its entry", async () => {
    expectTypeOf<{ kind: "review"; head: string }>().toExtend<AutonomyAct>();
    expectTypeOf<{ kind: "review" }>().not.toExtend<AutonomyAct>();
    expectTypeOf<{ kind: "review"; head: string; target: { launch: string } }>().not.toExtend<AutonomyAct>();
    expectTypeOf<{ kind: "commit" }>().not.toExtend<AutonomyAct>();
    expectTypeOf<{ admission: ActAdmission<ReviewAct>; launch: string }>().toExtend<ActToEnter>();
    expectTypeOf<{ admission: ActAdmission<typeof COMMIT> }>().toExtend<ActToEnter>();
    // an act whose kind is not told apart could be either, and so is entered as neither
    expectTypeOf<{ admission: ActAdmission }>().not.toExtend<ActToEnter>();
    expectTypeOf<{ admission: ActAdmission; launch: string }>().not.toExtend<ActToEnter>();
    // only a publication has a change request
    expectTypeOf<{ admission: ActAdmission<typeof PUBLISH>; changeRequest: number }>().toExtend<ActToEnter>();
    expectTypeOf<{ admission: ActAdmission<typeof COMMIT>; changeRequest: number }>().not.toExtend<ActToEnter>();
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    const review = admitted(await errand.check(a, REVIEW)), held = admitted(await errand.check(a, COMMIT));
    // @ts-expect-error a review is entered with its launch
    await expect(errand.write(a, { admission: review })).rejects.toThrow();
    // @ts-expect-error no other act is entered with one
    await expect(errand.write(a, { admission: held, launch: LAUNCH })).rejects.toThrow();
    expect(await errand.readLog(a)).toBeNull();
  });
});

describe("an act where no grant stands", () => {
  it("is left to the person, and costs an Errand with neither record one read and no write", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    const readMany = vi.fn((input: Parameters<NonNullable<Store["readMany"]>>[0]) => {
      if (a.store.readMany === undefined) throw new Error("The store reads no batch");
      return a.store.readMany(input);
    }), batch = vi.fn<Store["batch"]>(), exec = vi.fn(a.exec), client = { ...a, exec, store: { ...a.store, readMany, batch } };
    for (const act of [COMMIT, PUBLISH, REVIEW, MERGE]) {
      expect(await errand.pass(client, act, { generation: null })).toEqual({ released: { by: "person" }, entered: { outcome: "entered", act: null, approval: null } });
    }
    expect(readMany).toHaveBeenCalledTimes(4);
    expect(exec).not.toHaveBeenCalled();
    expect(batch).not.toHaveBeenCalled();
    expect(await errand.readLog(a)).toBeNull();
  });
  it("is left to the person for a commit and a base merge once a log says the grant ended, and the log is not written", async () => {
    const errand = await errandToAct(), { h: { a } } = errand, baseMerge = { kind: "base-merge", target: ENTRIES.baseMerge.target, movement: "disjoint" } as const;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.ended);
    const before = await errand.readLog(a);
    for (const act of [COMMIT, baseMerge]) expect(await errand.pass(a, act, { generation: null })).toEqual({ released: { by: "person" }, entered: { outcome: "entered", act: null, approval: null } });
    expect(await errand.readLog(a)).toBe(before);
  });
});

describe("a review or a publication of an Errand whose run has ended", () => {
  const PERSON = { generation: null }, UNSEEN = { ...refused("change-gate-owed"), boundary: ["arc", "autonomy", "boundary", "publish"], remedy: { text: expect.stringContaining("Once its stop is answered with approve, run this command again.") } };
  const atHead = (head: string): readonly AutonomyAct[] => [{ kind: "review", head }, { ...PUBLISH, target: { ...PUBLISH.target, head } }];
  /** add a commit to the checkout's branch and give its head */
  const commitOn = async ({ exec, root }: Client, ...args: string[]): Promise<string> => {
    const at = { cwd: root }, parents = args.length === 0 ? ["-p", "HEAD"] : args.flatMap(parent => ["-p", parent]);
    const made = (await exec("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "commit-tree", "HEAD^{tree}", ...parents, "-m", "change"], at)).stdout.trim();
    await exec("git", ["reset", "-q", "--soft", made], at);
    return made;
  };
  const headOf = async ({ exec, root }: Client): Promise<string> => (await exec("git", ["rev-parse", "HEAD"], { cwd: root })).stdout.trim();
  const approve = async ({ add }: ErrandToAct, client: Client, stop: AutonomyEntry): Promise<void> => { await add(client, SECOND, stop); await add(client, THIRD, answerTo(SECOND, "approve")); };

  it.each<[how: string, ends: (errand: ErrandToAct, client: Client) => Promise<unknown>]>([
    ["its log ends it", async ({ give, add }, client) => { await give(client); await add(client, FIRST, ENTRIES.ended); }],
    ["its log is all that is left of it", ({ add }, client) => add(client, FIRST, ENTRIES.given)],
    ["the claim it was given for is not open", ({ give, given }, client) => give(client, { subject: { ...given().subject, claimId: "cd".repeat(16) } })],
  ])("is refused with the boundary that asks for the change, and goes ahead once that is approved: %s", async (_how, ends) => {
    const errand = await errandToAct(), { h: { a } } = errand, head = await headOf(a);
    await ends(errand, a);
    const before = await errand.readLog(a), batch = vi.spyOn(a.store, "batch");
    for (const act of atHead(head)) expect(await errand.check(a, act, PERSON)).toMatchObject({ ...UNSEEN, condition: `The run of this Errand has ended, and no approval covers this ${act.kind === "review" ? "review" : "publication"} at ${head}.` });
    expect(batch).not.toHaveBeenCalled();
    expect(await errand.readLog(a)).toBe(before);
    batch.mockRestore();
    await approve(errand, a, { ...ENTRIES.progress, boundary: "publish", level: "task", head });
    const approved = await errand.readLog(a);
    for (const act of atHead(head)) expect(await errand.pass(a, act, PERSON)).toEqual({ released: { by: "person" }, entered: { outcome: "entered", act: null, approval: null } });
    expect(await errand.readLog(a)).toBe(approved);
  });
  it.each<[what: string, stop: AutonomyEntry]>([["a change gate at its commit", { ...ENTRIES.progress, boundary: "commit", level: "task" }], ["a look's fixes", ENTRIES.findings]])(
    "goes ahead at the head that an approval was given on and at its one commit, and no further: %s", async (_what, stop) => {
      const errand = await errandToAct(), { h: { a } } = errand, shown = await headOf(a);
      await errand.add(a, FIRST, ENTRIES.given);
      await approve(errand, a, { ...stop, head: shown } as AutonomyEntry);
      for (const act of atHead(shown)) admitted(await errand.check(a, act, PERSON));
      const fix = await commitOn(a);
      for (const act of [...atHead(fix), { kind: "review", head: "HEAD" } as const]) admitted(await errand.check(a, act, PERSON));
      const later = await commitOn(a);
      for (const act of [...atHead(later), { kind: "review", head: "HEAD" } as const]) expect(await errand.check(a, act, PERSON)).toMatchObject({ ...UNSEEN, condition: expect.stringContaining(later) });
      // the head that is read counts, and not where the checkout stands
      admitted(await errand.check(a, { kind: "review", head: fix }, PERSON));
    });
  it("is refused where a merge came on top of the approval, since that brings in more than one commit", async () => {
    const errand = await errandToAct(), { h: { a } } = errand, shown = await headOf(a), side = await commitOn(a);
    await a.exec("git", ["reset", "-q", "--soft", shown], { cwd: a.root });
    await errand.add(a, FIRST, ENTRIES.given);
    await approve(errand, a, { ...ENTRIES.findings, head: shown });
    const merge = await commitOn(a, shown, side);
    for (const act of atHead(merge)) expect(await errand.check(a, act, PERSON)).toMatchObject(UNSEEN);
  });
  it("is refused at a head this clone does not hold, and where a publication alone was approved only its review is", async () => {
    const errand = await errandToAct(), { h: { a } } = errand, head = await headOf(a), [review, publication] = atHead(head);
    await errand.add(a, FIRST, ENTRIES.given);
    await approve(errand, a, { ...ENTRIES.progress, boundary: "publish", head });
    for (const act of atHead(commit("f"))) expect(await errand.check(a, act, PERSON)).toMatchObject({ ...UNSEEN, condition: expect.stringContaining(commit("f")) });
    if (review === undefined || publication === undefined) throw new Error("Each head has two acts");
    admitted(await errand.check(a, publication, PERSON));
    expect(await errand.check(a, review, PERSON)).toMatchObject(UNSEEN);
  });
});

/** put one thing wrong, then right. what is right again can have another generation, which the retry then passes */
type Broken = (errand: ErrandToAct, client: Client) => Promise<unknown>;
type Repaired = (errand: ErrandToAct, client: Client) => Promise<AskedWith | undefined>;
const rightly = (repair: Broken): Repaired => async (errand, client) => { await repair(errand, client); return undefined; };
const regiven: Repaired = async (errand, client) => { await errand.give(client, { id: "7a7a7a7a", generation: NEXT }); return { generation: NEXT }; };
const REFUSALS: readonly (readonly [reason: string, what: string, act: AutonomyAct, asked: AskedWith, broken: Broken, repaired: Repaired])[] = [
  ["log-unreadable", "an entry this build does not know", REVIEW, {},
    async ({ log }, { store }) => put(store, log, `# Autonomy Log\n\n## Log\n\n${strangeEntry(SECOND, "{\"type\":\"pause\"}")}`), rightly(async ({ log }, { store }) => put(store, log, withEntry(null, FIRST, ENTRIES.given)))],
  ["stop-unanswered", "a stop with no answer", PUBLISH, {}, ({ add }, client) => add(client, FIRST, ENTRIES.breakOut), rightly(({ add }, client) => add(client, SECOND, answerTo(FIRST)))],
  ["grant-suspended", "a setting that suspends it", COMMIT, {}, (_errand, { root }) => configure(root, { "branch.protection": "partial" }), rightly((_errand, { root }) => configure(root))],
  ["grant-suspended", "a suspension no one answered", COMMIT, {}, ({ add }, client) => add(client, FIRST, ENTRIES.suspended), async ({ add, give }, client) => {
    await add(client, SECOND, { ...ENTRIES.resumed, answers: FIRST });
    await give(client, { generation: SECOND });
    return { generation: SECOND };
  }],
  ["grant-unreadable", "a grant from a newer build", REVIEW, {}, ({ h, grant }) => put(newerBuild(h.a), grant, newerGrant(3)), regiven],
  ["no-grant", "a grant the log ends", PUBLISH, {}, ({ add }, client) => add(client, FIRST, ENTRIES.ended), regiven],
  ["generation-missing", "no generation", REVIEW, { generation: null }, () => Promise.resolve(), () => Promise.resolve({ generation: GENERATION })],
  ["generation-not-in-force", "the generation of a grant since replaced", REVIEW, {}, ({ give }, client) => give(client, { id: "7a7a7a7a", generation: NEXT }), () => Promise.resolve({ generation: NEXT })],
  ["act-not-listed", "a grant that does not list it", REVIEW, {}, ({ give }, client) => give(client, { acts: ["publish"] }), regiven],
  ["held", "a setting that holds commits", COMMIT, {}, ({ set }, client) => set(client, "arc.commitInterlock", "manual"), rightly(({ set }, client) => set(client, "arc.commitInterlock", "on-task-approval"))],
  ["held", "a setting that holds publication, which a person then approves", PUBLISH, {}, ({ set }, client) => set(client, "arc.pushInterlock", "manual"), rightly(async ({ add }, client) => {
    await add(client, FIRST, { ...ENTRIES.progress, boundary: "publish", head: commit("a") });
    await add(client, SECOND, answerTo(FIRST, "approve"));
  })],
];

describe("a refused act", () => {
  it.each(REFUSALS)("is refused as %s for %s, writes nothing, and goes through once that is put right", async (reason, _what, act, asked, broken, repaired) => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    await broken(errand, a);
    const before = await errand.readLog(a), answer = await errand.check(a, act, asked);
    expect(answer).toMatchObject({ ...refused(reason), condition: expect.stringMatching(/\w/u), remedy: { text: expect.any(String) }, boundary: ["arc", "autonomy", "boundary", expect.any(String)] });
    expect(await errand.readLog(a)).toBe(before);
    const again = { ...asked, ...await repaired(errand, a) };
    expect(await errand.pass(a, act, again)).toMatchObject({ entered: { outcome: "entered" } });
    expect(await errand.acts(a)).toMatchObject([{ ...loggedAs(act), generation: again.generation ?? GENERATION }]);
  });

  it("is refused with a generation where no grant was ever given, and goes through on the person's approval alone", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    expect(await errand.check(a, PUBLISH)).toMatchObject(refused("no-grant"));
    expect(admitted(await errand.check(a, PUBLISH, { generation: null })).released).toEqual({ by: "person" });
  });

  it("is refused for a merge while a decision is owed or nobody approved that merge, and goes through once both are there, also where the grant has ended", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.provisional);
    for (const generation of [GENERATION, null]) expect(await errand.check(a, MERGE, { generation })).toMatchObject({ ...refused("decision-owed"), boundary: ["arc", "autonomy", "boundary", "merge"] });
    await errand.add(a, SECOND, answerTo(FIRST, "confirm"));
    expect(await errand.check(a, MERGE)).toMatchObject({ ...refused("merge-not-approved"), boundary: ["arc", "autonomy", "boundary", "merge"] });
    await errand.add(a, THIRD, ENTRIES.mergeAsk);
    await errand.add(a, "44444444", answerTo(THIRD, "approve"));
    expect((await errand.pass(a, MERGE)).released).toEqual({ by: "grant", generation: GENERATION });
    expect(await errand.acts(a)).toMatchObject([{ ...MERGE, generation: GENERATION }]);
    await errand.add(a, "55555555", ENTRIES.ended);
    expect(admitted(await errand.check(a, MERGE, { generation: null })).released).toEqual({ by: "person" });
  });

  it("keeps the store's own code and remedy where a record can't be read, and goes through once it can", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    const refusal = { code: "lock-held", class: "recoverable", lock: "store", condition: "Another command holds the store.", remedy: { text: "Wait for it, then retry." } } as const;
    const locked = { ...a, store: { ...a.store, readMany: (input: { references: readonly unknown[] }) => Promise.resolve(input.references.map(() => ({ status: "refused", refusal } as const))) } };
    expect(await errand.check(locked, COMMIT)).toMatchObject({ ...refused("lock-held"), condition: refusal.condition, remedy: refusal.remedy });
    admitted(await errand.check(a, COMMIT));
  });

  it("is refused at its entry where the entry is too long for the log, and goes through with a shorter one", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    expect(await errand.enter(a, admitted(await errand.check(a, COMMIT, { namedBy: "x".repeat(MAX_AUTONOMY_ENTRY_CHARS) })))).toMatchObject({ ...refused("entry-refused"), remedy: { text: expect.stringContaining("Shorten") } });
    expect(await errand.readLog(a)).toBeNull();
    expect(await errand.enter(a, admitted(await errand.check(a, COMMIT)))).toMatchObject({ outcome: "entered" });
  });
});

describe("an act whose records change between its check and its entry", () => {
  it.each<[string, string, Broken]>([
    ["a stop", "stop-unanswered", ({ add }, client) => add(client, THIRD, ENTRIES.breakOut)],
    ["an end of the grant", "no-grant", ({ add }, client) => add(client, THIRD, ENTRIES.ended)],
    ["a grant that replaced it", "generation-not-in-force", ({ give }, client) => give(client, { id: "7a7a7a7a", generation: NEXT })],
  ])("is refused by %s, which the entry reads again to find", async (_what, reason, change) => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.given);
    const admission = admitted(await errand.check(a, PUBLISH));
    await change(errand, a);
    const before = await errand.readLog(a);
    expect(await errand.enter(a, admission)).toMatchObject(refused(reason));
    expect(await errand.readLog(a)).toBe(before);
  });

  it("is refused where the change would still admit it, and is never logged twice on one check", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    const admission = admitted(await errand.check(a, PUBLISH));
    await errand.add(a, FIRST, ENTRIES.signal);
    expect(await errand.enter(a, admission)).toMatchObject({ ...refused("records-changed"), remedy: { text: expect.stringContaining("again") } });
    expect(await errand.acts(a)).toEqual([]);
    const next = admitted(await errand.check(a, PUBLISH));
    expect(await errand.enter(a, next)).toMatchObject({ outcome: "entered" });
    expect(await errand.enter(a, next)).toMatchObject(refused("records-changed"));
    expect(await errand.acts(a)).toHaveLength(1);
  });

  it("is refused where a log appears that was not there, and where one clone's sync brings a stop from the other", async () => {
    const errand = await errandToAct(), { h } = errand;
    await errand.give(h.a);
    await errand.share();
    const admission = admitted(await errand.check(h.a, REVIEW));
    await errand.add(h.b, FIRST, ENTRIES.breakOut);
    await sync(h.b, h.a);
    expect(await errand.enterReview(h.a, admission)).toMatchObject(refused("stop-unanswered"));
    expect(await errand.acts(h.a)).toEqual([]);
    await errand.add(h.a, SECOND, answerTo(FIRST));
    expect(await errand.enterReview(h.a, admitted(await errand.check(h.a, REVIEW)))).toMatchObject({ outcome: "entered" });
  });

  it("is refused where a sync leaves the grant as it was and puts another version beside it, until that is settled", async () => {
    const errand = await errandToAct(), { h } = errand;
    await errand.give(h.a);
    await errand.share();
    await errand.give(h.a, { generation: NEXT });
    success(await h.a.store.push());
    await errand.give(h.b, { generation: "bbbbbbbb" });
    success(await h.b.store.pull());
    success(await h.b.store.push());
    const asked = { generation: NEXT }, admission = admitted(await errand.check(h.a, REVIEW, asked)), { version } = success(await h.a.store.read({ reference: errand.grant }));
    success(await h.a.store.pull());
    const { version: after, conflicts: [conflict] } = success(await h.a.store.read({ reference: errand.grant }));
    if (conflict?.owner.type !== "work-item" || conflict.owner.uid === undefined) throw new Error("The sync brought no conflict");
    expect(after).toBe(version);
    expect(await errand.enterReview(h.a, admission)).toMatchObject(refused("grant-in-conflict"));
    expect(await errand.acts(h.a)).toEqual([]);
    success(await runStoreConflict(h.a.ports, { uid: conflict.owner.uid, kind: conflict.kind as StoreConflictInput["kind"], id: String(conflict.key), discard: true }));
    expect(await errand.enterReview(h.a, admitted(await errand.check(h.a, REVIEW, asked)))).toMatchObject({ outcome: "entered" });
  });
});

describe("a run that another clone holds", () => {
  it("refuses every act here until the run is this clone's, and then refuses the clone that had it", async () => {
    const errand = await errandToAct(), { h } = errand;
    await errand.give(h.a);
    await errand.share();
    for (const generation of [GENERATION, null]) expect(await errand.check(h.b, REVIEW, { generation })).toMatchObject({ ...refused("other-clone"), condition: expect.stringContaining(CLONE_IDS[0]) });
    await errand.give(h.b, { clone: CLONE_IDS[1], generation: NEXT });
    await errand.add(h.b, FIRST, { ...ENTRIES.moved, clone: CLONE_IDS[1] });
    expect(await errand.enterReview(h.b, admitted(await errand.check(h.b, REVIEW, { generation: NEXT })))).toMatchObject({ outcome: "entered" });
    await sync(h.b, h.a);
    for (const generation of [GENERATION, NEXT, null]) expect(await errand.check(h.a, REVIEW, { generation })).toMatchObject({ ...refused("other-clone"), condition: expect.stringContaining(CLONE_IDS[1]) });
  });
  it("stops releasing once an end that the other clone logged arrives", async () => {
    const errand = await errandToAct(), { h } = errand;
    await errand.give(h.a);
    await errand.share();
    await errand.add(h.b, FIRST, ENTRIES.ended);
    admitted(await errand.check(h.a, PUBLISH));
    await sync(h.b, h.a);
    expect(await errand.check(h.a, PUBLISH)).toMatchObject(refused("no-grant"));
  });
});

describe("a commit call where the commit command is always on", () => {
  it("is refused with no answer and with another stop's, and with its own logs the answer and the act together", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    await errand.set(a, "arc.commitInterlock", "manual");
    await errand.add(a, FIRST, heldCommit);
    const before = await errand.readLog(a);
    expect(await errand.check(a, COMMIT, {}, ALWAYS)).toMatchObject(refused("stop-unanswered"));
    expect(await errand.check(a, COMMIT, { approval: { ...approval, to: SECOND } }, ALWAYS)).toMatchObject(refused("stop-unanswered"));
    expect(await errand.check(a, COMMIT, { approval })).toMatchObject(refused("stop-unanswered"));
    expect(await errand.readLog(a)).toBe(before);
    const batch = vi.fn(a.store.batch.bind(a.store)), entered = await errand.enter({ ...a, store: { ...a.store, batch } }, admitted(await errand.check(a, COMMIT, { approval }, ALWAYS)));
    expect(batch).toHaveBeenCalledTimes(1);
    const [, answer, act] = await errand.entries(a);
    expect(answer).toEqual({ type: "answer", choice: "approve", ...approval, id: expect.any(String) as unknown });
    expect(act).toMatchObject({ type: "act", ...COMMIT, generation: GENERATION });
    expect(entered).toEqual({ outcome: "entered", act: act?.id, approval: answer?.id });
    // the same call again finds the answer in the log, and adds its act alone
    expect(await errand.enter(a, admitted(await errand.check(a, COMMIT, { approval }, ALWAYS)))).toMatchObject({ outcome: "entered", approval: null });
    expect((await errand.entries(a)).map(({ type }) => type)).toEqual(["stop", "answer", "act", "act"]);
  });

  it("logs neither where the log changed first, and both on the next call", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, heldCommit);
    const admission = admitted(await errand.check(a, COMMIT, { approval }, ALWAYS));
    await errand.add(a, SECOND, ENTRIES.breakOut);
    expect(await errand.enter(a, admission)).toMatchObject(refused("stop-unanswered"));
    expect((await errand.entries(a)).map(({ type }) => type)).toEqual(["stop", "stop"]);
    await errand.add(a, THIRD, answerTo(SECOND));
    expect(await errand.enter(a, admitted(await errand.check(a, COMMIT, { approval }, ALWAYS)))).toMatchObject({ act: expect.any(String), approval: expect.any(String) });
  });

  it("goes ahead on the logged answer once this stop and another one each have theirs", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    await errand.set(a, "arc.commitInterlock", "manual");
    await errand.add(a, FIRST, heldCommit);
    await errand.add(a, SECOND, ENTRIES.breakOut);
    for (const asked of [{ approval }, {}]) expect(await errand.check(a, COMMIT, asked, ALWAYS)).toMatchObject({ ...refused("stop-unanswered"), remedy: { text: expect.stringContaining("arc autonomy answer") } });
    await errand.add(a, THIRD, answerTo(FIRST, "approve"));
    expect(await errand.check(a, COMMIT, { approval }, ALWAYS)).toMatchObject(refused("stop-unanswered"));
    await errand.add(a, "44444444", answerTo(SECOND));
    for (const asked of [{ approval }, {}]) expect(await errand.enter(a, admitted(await errand.check(a, COMMIT, asked, ALWAYS)))).toMatchObject({ act: expect.any(String), approval: null });
  });

  it("logs the answer alone where no grant stands, since the stop is still owed one", async () => {
    const errand = await errandToAct(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, heldCommit);
    await errand.add(a, SECOND, ENTRIES.ended);
    const asked = { approval, generation: null };
    expect(await errand.enter(a, admitted(await errand.check(a, COMMIT, asked, ALWAYS)))).toEqual({ outcome: "entered", act: null, approval: expect.any(String) });
    expect((await errand.entries(a)).map(({ type }) => type)).toEqual(["stop", "change", "answer"]);
    expect(await errand.enter(a, admitted(await errand.check(a, COMMIT, asked, ALWAYS)))).toEqual({ outcome: "entered", act: null, approval: null });
  });
});
