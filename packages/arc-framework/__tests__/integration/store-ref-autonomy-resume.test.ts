/** a suspended run that goes on once everything is as it was, and a run that one real clone takes over from another */
import { describe, expect, it, vi } from "vitest";
import { ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { asked, BRANCH, errandToRaise, PLAN, type Client, type ErrandToRaise } from "../helpers/store/errand-to-raise.js";
import { CLONE_IDS, configure, descriptionOf, newerBuild, newerGrant, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { readErrandInHand } from "../../src/lib/autonomy/errand-in-hand.js";
import type { RaiseInput, RaiseResult } from "../../src/lib/autonomy/raise.js";
import { resumeErrandGrant, type PersonsWords } from "../../src/lib/autonomy/resume.js";
import type { AutonomyCoordinate } from "../../src/lib/autonomy/terms.js";

const [SUSPENDED, STOPPED, OTHER] = ["aaaaaaaa", "bbbbbbbb", "cccccccc"] as const;
/** the bare call, which asks for the run that stands to go on */
const BARE: Partial<RaiseInput> = { plan: null };

/** log that a grant was suspended, and the stop that showed it to the person */
async function suspend({ add }: ErrandToRaise, client: Client, grant: string, ...coordinates: AutonomyCoordinate[]): Promise<void> {
  await add(client, SUSPENDED, { ...ENTRIES.suspended, grant, coordinates });
  await add(client, STOPPED, ENTRIES.suspension);
}
const lower = (root: string) => configure(root, { "autonomy.ceiling": "task" });

describe("a suspended run with everything back as it was", () => {
  it("goes on under the same grant with no new confirmation, in one batch that answers what was open", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    await errand.add(a, OTHER, { ...ENTRIES.suspended, grant: grant.id, coordinates: ["owner"] });
    expect(await errand.standing(a)).toMatchObject({ state: "suspended", changed: [] });
    const batch = vi.spyOn(a.store, "batch"), resumed = await errand.raise(a, BARE);
    expect(resumed).toMatchObject({ outcome: "resumed", suspensions: [SUSPENDED, OTHER], stops: [STOPPED], owed: { unansweredStops: [] } });
    expect(batch.mock.calls.map(([{ writes }]) => writes.map(({ reference }) => reference.kind))).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
    const added = (await errand.entries(a)).slice(4), last = added.at(-1);
    expect(added).toMatchObject([{ type: "answer", to: STOPPED, choice: "resume", text: "Resumed with arc autonomy set merge-ready.", changedDirection: false, surprise: null },
      { type: "change", kind: "resumed", grant: grant.id, answers: SUSPENDED, verb: "arc autonomy set", reason: "Everything the grant was given for is as it was, so the run goes on." }, { type: "change", kind: "resumed", grant: grant.id, answers: OTHER }]);
    // the grant is the one the person gave, at the generation of the entry that resumed it
    expect(resumed).toMatchObject({ grant: { ...grant, generation: last?.id } });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", release: { generation: last?.id }, records: { grant: { grant: { ...grant, generation: last?.id } } } });
  });
  it("leaves every other stop owed, and another grant's suspension alone", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    await errand.add(a, OTHER, ENTRIES.breakOut);
    await errand.add(a, "dddddddd", { ...ENTRIES.suspended, grant: "eeeeeeee", coordinates: ["owner"] });
    expect(await errand.raise(a, BARE)).toMatchObject({ outcome: "resumed", suspensions: [SUSPENDED], stops: [STOPPED], owed: { unansweredStops: [{ id: OTHER }], openSuspensions: [{ id: "dddddddd" }] } });
  });
  it.each<[what: string, changes: Partial<RaiseInput>]>([["a plan", { plan: PLAN }], ["a reviewer", { plan: null, reviewSource: "delegated-agent" }],
    ["the ID of some text", { plan: null, confirm: "sha256:" + "0".repeat(64) }]])("is asked for anew where the call brings %s", async (_what, changes) => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    const before = await errand.stored(a);
    expect(await errand.raise(a, changes)).toMatchObject({ outcome: "confirmation-required" });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("is asked for anew where it was never suspended", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await errand.give(a);
    expect(asked(await errand.raise(a, BARE)).confirmation.text).not.toContain("What has changed");
  });
  it("writes nothing where a record changes before the write, and never tries again by itself", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    const batch = a.store.batch.bind(a.store), store = new Proxy(a.store, { get: (target, name) => {
      if (name === "batch") return async (input: Parameters<typeof batch>[0]) => { await errand.end(a); return batch(input); };
      const value: unknown = Reflect.get(target, name);
      return typeof value === "function" ? value.bind(target) as unknown : value;
    } });
    expect(await errand.raise({ ...a, store }, BARE)).toMatchObject({ outcome: "refused", reason: "records-changed", remedy: { text: "Run the same command again." } });
    expect(await errand.standing(a)).toMatchObject({ state: "none", because: "ended" });
  });
});

describe("a run with something still changed", () => {
  it("takes a new confirmation that names the change, and ends the grant that stood", async () => {
    const errand = await errandToRaise(), { h: { a }, description } = errand, { grant } = await errand.give(a);
    await put(a.store, description, descriptionOf("Sort the exports too."));
    await suspend(errand, a, grant.id, "concern");
    const { confirmation } = asked(await errand.raise(a, BARE));
    expect(confirmation.text).toMatch(/\*\*What has changed\.\*\*.*\n\n- Entry `5e6f7a8b` has been edited\./u);
    expect(await errand.raise(a, { ...BARE, confirm: confirmation.id })).toMatchObject({ outcome: "applied", replaced: grant.id, grant: { plan: null }, owed: { unansweredStops: [{ id: STOPPED }] } });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force" });
  });
  it("is refused with the setting that decides it, where that is what changed", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    await lower(a.root);
    expect(await errand.raise(a, BARE)).toMatchObject({ outcome: "refused", reason: "ceiling" });
    await configure(a.root);
    expect(await errand.raise(a, BARE)).toMatchObject({ outcome: "resumed", grant: { id: grant.id } });
  });
});

describe("a resume with the person's own words", () => {
  const SAID: PersonsWords = { text: "Yes, go on. I had not meant to lower it.", changedDirection: true, surprise: "The ceiling holds a run that stands." };
  async function resume(errand: ErrandToRaise, client: Client, said = SAID) {
    const { root, exec, store } = client, held = await readErrandInHand({ store, checkoutRoot: root, exec: (command, args, options) => exec(command, args, { ...options, cwd: root }), identity: "andrew" });
    if (held.status === "none") throw new Error(held.condition);
    return resumeErrandGrant({ errand: held, standing: await errand.standing(client) }, said, { store, verb: "arc autonomy answer", ...errand.drawing });
  }
  it("keeps them as the answer to the stop, and names the command that took them", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    expect(await resume(errand, a)).toMatchObject({ outcome: "resumed", stops: [STOPPED] });
    expect((await errand.entries(a)).slice(3)).toMatchObject([{ type: "answer", to: STOPPED, ...SAID }, { kind: "resumed", verb: "arc autonomy answer" }]);
  });
  it("writes nothing where the words are longer than an entry holds, and says to shorten them", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    const before = await errand.stored(a);
    expect(await resume(errand, a, { ...SAID, text: "x".repeat(3_000) })).toMatchObject({ outcome: "refused", reason: "words-too-long", remedy: { text: expect.stringContaining("Shorten") } });
    expect(await errand.stored(a)).toEqual(before);
  });
  it.each<[what: string, setup: (errand: ErrandToRaise, grant: string) => Promise<unknown>, reason: string, words: string]>([
    ["nothing is suspended", () => Promise.resolve(), "not-suspended", "is not suspended"],
    ["no grant stands", async ({ end, h: { a } }) => end(a), "not-suspended", "is not suspended"],
    ["something is still changed", async (errand, grant) => { await suspend(errand, errand.h.a, grant, "ceiling"); await lower(errand.h.a.root); }, "still-changed", "the project's autonomy.ceiling"],
    ["the grant is a newer build's", ({ h: { a }, grant }) => put(newerBuild(a), grant, newerGrant(3)), "grant-unreadable", "can't be read whole"],
    ["the log holds a newer build's entry", async ({ h: { a }, log, stored }) => put(a.store, log, `${(await stored(a))[1]?.content ?? ""}\n${strangeEntry("ffffffff", "{}")}`), "log-unreadable", "does not know"],
  ])("is refused, with nothing written, where %s", async (_what, setup, reason, words) => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await setup(errand, grant.id);
    const before = await errand.stored(a);
    expect(await resume(errand, a)).toMatchObject({ outcome: "refused", reason, condition: expect.stringContaining(words) });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("is refused in the clone that the grant does not name", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    await errand.sync(a, b);
    expect(await resume(errand, b)).toMatchObject({ outcome: "refused", reason: "other-clone", condition: expect.stringContaining(CLONE_IDS[0]) });
  });
});

/** a commit made in a clone on the Errand's branch, as the run there makes one */
async function commit({ exec }: Client, subject: string): Promise<string> {
  await exec("git", ["commit", "-q", "--allow-empty", "-m", subject]);
  return (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
}
/** run each numbered command of a refusal's remedy but the last, as a person would in a shell */
async function follow({ exec }: Client, refused: RaiseResult): Promise<string[]> {
  const steps = refused.outcome === "refused" ? [...refused.remedy.text.matchAll(/^\d\. (.+?)(?:, where .*)?$/gmu)].map(([, step = ""]) => step) : [];
  for (const command of steps.slice(0, -1).flatMap(step => step.split(" && "))) {
    const [program = "", ...args] = command.split(" ");
    expect(program).toBe("git");
    await exec("git", args);
  }
  return steps;
}

describe("a run in another clone", { timeout: TWO_CLONES_MS }, () => {
  it("takes no raise and no resume here, and names that clone and how the run comes here", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await errand.sync(a, b);
    const refused = { outcome: "refused", reason: "other-clone", condition: expect.stringContaining(`runs in the clone ${CLONE_IDS[0]}`), remedy: { text: expect.stringContaining("arc autonomy set merge-ready --move") } };
    expect(await errand.raise(b)).toMatchObject(refused);
    await suspend(errand, a, grant.id, "ceiling");
    await errand.sync(a, b);
    const before = await errand.stored(b);
    expect(await errand.raise(b, BARE)).toMatchObject(refused);
    expect(await errand.stored(b)).toEqual(before);
  });
  it("comes here on an answer to the text that names both clones, with the first clone's pushed commits, by the steps printed", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a), pushed = await commit(a, "Sort each import");
    await a.exec("git", ["push", "-q", "origin", BRANCH]);
    // the base has moved since, so the branch that this clone started is not behind the first one's
    await b.exec("git", ["checkout", "-q", "main"]);
    await commit(b, "Move the base");
    await b.exec("git", ["checkout", "-q", "-B", BRANCH]);
    await errand.sync(a, b);
    const steps = await follow(b, await errand.raise(b));
    expect(steps).toEqual([`git fetch origin ${BRANCH} && git reset --keep FETCH_HEAD`, "arc autonomy set merge-ready --move"]);
    expect((await b.exec("git", ["rev-parse", BRANCH])).stdout.trim()).toBe(pushed);
    const { confirmation } = asked(await errand.raise(b, { move: true }));
    expect(confirmation.text).toContain(`from the clone \`${CLONE_IDS[0]}\` to this one, \`${CLONE_IDS[1]}\``);
    const moved = await errand.raise(b, { move: true, confirm: confirmation.id });
    expect(moved).toMatchObject({ outcome: "applied", replaced: grant.id, movedFrom: CLONE_IDS[0], grant: { clone: CLONE_IDS[1], spanStart: grant.spanStart } });
    if (moved.outcome !== "applied") return;
    expect(await errand.entries(b)).toMatchObject([{ kind: "given", grant: grant.id }, { kind: "ended", grant: grant.id, reason: expect.stringContaining(CLONE_IDS[1]) },
      { id: moved.grant.generation, kind: "given", grant: moved.grant.id }]);
    expect(await errand.standing(b)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: true }, release: { generation: moved.grant.generation } });
  });
  it("is brought down by a pull where this clone has commits of its own on the branch", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    await errand.give(a);
    await commit(a, "Sort each import");
    await a.exec("git", ["push", "-q", "origin", BRANCH]);
    await b.exec("git", ["pull", "-q", "origin", BRANCH]);
    const pushed = await commit(a, "Sort the rest");
    await a.exec("git", ["push", "-q", "origin", BRANCH]);
    await errand.sync(a, b);
    expect(await follow(b, await errand.raise(b))).toEqual([`git pull --ff-only origin ${BRANCH}`, "arc autonomy set merge-ready --move"]);
    expect((await b.exec("git", ["rev-parse", BRANCH])).stdout.trim()).toBe(pushed);
  });
  it("is not moved on an answer to the plain text, nor is a plain run given on the answer to a move", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    await errand.give(a);
    await errand.sync(a, b);
    const confirm = await errand.idOf(a), before = await errand.stored(b);
    expect(asked(await errand.raise(b, { move: true, confirm })).because).toBe("text-changed");
    expect(await errand.stored(b)).toEqual(before);
    expect(asked(await errand.raise(a, { confirm: await errand.idOf(b, { move: true }) })).because).toBe("text-changed");
  });
  it.each<[what: string, setup: (errand: ErrandToRaise) => Promise<unknown>, reason: string]>([
    ["the run is here already", ({ give, h: { a } }) => give(a), "runs-here"], ["no grant stands", () => Promise.resolve(), "no-grant"],
    ["the grant has ended", async ({ give, end, h: { a } }) => { await give(a); await end(a); }, "no-grant"],
  ])("is not asked about where %s", async (_what, setup, reason) => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await setup(errand);
    const before = await errand.stored(a);
    expect(await errand.raise(a, { move: true })).toMatchObject({ outcome: "refused", reason, remedy: { text: expect.stringContaining("arc autonomy set merge-ready") } });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("lists each step in order where no Errand is open here yet", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { rm } = await import("node:fs/promises"), { resolveWorktreeMarkerPath } = await import("../../src/lib/git/worktree-marker.js");
    await rm(resolveWorktreeMarkerPath(a.root));
    const refused = await errand.raise(a, { move: true });
    expect(refused).toMatchObject({ outcome: "refused", reason: "no-errand" });
    expect(refused.outcome === "refused" ? refused.remedy.text : "").toMatch(/\n1\. git fetch origin <branch>:<branch>.*\n2\. arc errand open <slug>\n3\. arc autonomy set merge-ready --move/u);
  });
});

describe.each([["first", 0], ["second", 1]] as const)("a run moved without leaving the first clone, the %s one syncing first", { timeout: TWO_CLONES_MS }, (_order, leader) => {
  const order = ({ h: { a, b } }: ErrandToRaise): [Client, Client] => leader === 0 ? [a, b] : [b, a];
  it("keeps what the first clone had not synced, owes its stop an answer, and never brings the old grant back", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    await errand.sync(a, b);
    // the first clone goes on after the person took it to be finished with
    await errand.add(a, OTHER, ENTRIES.breakOut);
    const moved = await errand.give(b, { move: true });
    await errand.sync(...order(errand));
    for (const client of [a, b]) {
      const standing = await errand.standing(client);
      expect(standing).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: client === b }, records: { grant: { grant: { id: moved.grant.id }, conflicts: [] } },
        owed: { endedGrants: [grant.id], unansweredStops: [{ id: STOPPED }, { id: OTHER }] } });
    }
  });
  it("ends in no grant but the new one where the first clone resumed the old one meanwhile", async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant } = await errand.give(a);
    await suspend(errand, a, grant.id, "ceiling");
    await errand.sync(a, b);
    const moved = await errand.give(b, { move: true });
    expect(await errand.raise(a, BARE)).toMatchObject({ outcome: "resumed" });
    await errand.sync(...order(errand));
    const standing = await errand.standing(a);
    expect(standing).toMatchObject({ state: "in-conflict", owed: { endedGrants: [grant.id] } });
    // the way on that the conflict prints holds in each clone, whichever version the store kept
    const here = standing.run?.here === true ? a : b, { grant: next } = await errand.give(here);
    await errand.sync(...order(errand));
    for (const client of [a, b]) expect(await errand.standing(client)).toMatchObject({ state: "in-force", records: { grant: { grant: { id: next.id } } }, owed: { endedGrants: [grant.id, moved.grant.id].sort() } });
  });
});
