/** a person's own direction document, which goes where and when that person's other records do, by the one answer for them all */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { handleStoreMigrate } from "../../src/commands/store-migrate.js";
import { runStateLeg } from "../../src/handlers/sync-state-leg.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { FAMILY_IDS } from "../../src/lib/store/catalog.js";
import { personalAnswerPath } from "../../src/lib/store/personal-answer.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { FAMILY_REGISTRY } from "../../src/lib/store/registry.js";
import { createRefStore, runStoreRemote, type Store } from "../../src/lib/store/index.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { convergeFollowers, followFixture } from "../helpers/store/follow.js";
import { personalFixture, personalRef, personalTimeout, selectPersonal, writeMixedBatch } from "../helpers/store/personal-publication.js";
import { listing, own, OWN_REF, put } from "../helpers/store/projection/direction-clones.js";
import { identity, personal, projectId, switchFixture } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeCapturingSyncOutput } from "../helpers/sync-output.js";

type Fixture = Awaited<ReturnType<typeof personalFixture>>;

/** the answer's file as ARC wrote it before a person could keep an order of their own */
async function answered(h: Fixture, answer: object): Promise<void> {
  const path = personalAnswerPath(h.commonDir, SlugSchema.parse("andrew"));
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify({ version: 1, ...answer })}\n`);
}

/** run the part of `arc sync` that sends the state, and give what it asked, said and held */
async function sync(h: Fixture, choice: string, noInput = false) {
  const asked: string[] = [], { output, stderr } = makeCapturingSyncOutput();
  const { failed, state } = await runStateLeg({ store: h.a.store, cwd: h.a.root, context: makeInteractionContext({ noInput }), output },
    { renderer: selectPersonal(choice, async message => { asked.push(message); }) });
  expect(failed).toBe(false);
  return { asked, said: stderr.filter(line => line.includes("own record")), held: state.push.personalHeld };
}

const at = async (directory: string, ref: string) => (await makeGitExec(directory)("git", ["for-each-ref", "--format=%(objectname)", ref])).stdout.trim();
const project = (store: Store) => put(store, identity, JSON.stringify({ projectId }));

it("leaves every ref that belongs to a person in the clone until there is an answer, and one answer sends them all", async () => {
  const h = await personalFixture(), owned = FAMILY_IDS.flatMap(id => {
    const { scope, ref } = FAMILY_REGISTRY[id];
    return scope === "identity" && ref !== null && "pattern" in ref ? [{ id, ref: ref.pattern.replace("<id>", "andrew") }] : [];
  }), refs = owned.map(({ ref }) => ref).sort();
  const persons = async (directory: string) => (await makeGitExec(directory)("git", ["for-each-ref", "--format=%(refname)", "refs/arc/user/"])).stdout.trim();
  await writeMixedBatch(h.a.store);
  await put(h.a.store, own, listing("Finish the draft"));
  // a family that this clone holds nothing of would pass unseen
  expect((await persons(h.a.root)).split("\n")).toEqual(refs);
  expect(success(await h.a.store.push()).personalHeld?.families).toEqual(owned.map(({ id }) => id));
  expect(await persons(h.origin)).toBe("");
  expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
  expect(success(await h.a.store.push()).personalHeld).toBeUndefined();
  expect((await persons(h.origin)).split("\n")).toEqual(refs);
}, personalTimeout);

describe("a person's own direction document", () => {
  it("is held with nothing else to hold until its owner answers, and the project's state goes", async () => {
    const h = await personalFixture();
    await project(h.a.store);
    await put(h.a.store, own, listing("Finish the draft"));
    const first = await sync(h, "not-now", true), expected = { identity: "andrew", families: ["user-vector"], remote: "origin", address: h.origin, reason: "unanswered" };
    expect(first).toMatchObject({ asked: [], held: expected, said: [expect.stringContaining(`andrew's own records (direction) were not sent to origin (${h.origin}).`)] });
    expect(await h.remoteTips()).toBe("refs/arc/project/registry");
    // it is all that has changed by now, and it is asked about once
    const second = await sync(h, "not-now");
    expect(second).toMatchObject({ asked: [expect.stringContaining("This sends your inbox, working memory, notes, queue, claims and direction,")], held: expected });
    expect(await h.remoteTips()).toBe("refs/arc/project/registry");
    expect(await sync(h, "publish")).toEqual({ asked: [expect.any(String)], said: [], held: undefined });
    expect(await at(h.origin, OWN_REF)).toBe(await at(h.a.root, OWN_REF));
    await put(h.a.store, own, listing("Finish the second draft"));
    expect(await sync(h, "keep")).toEqual({ asked: [], said: [], held: undefined });
    expect(await at(h.origin, OWN_REF)).toBe(await at(h.a.root, OWN_REF));
  }, personalTimeout);

  it("goes with no new question where its owner chose to publish before it existed, and the owner's other clone has it", async () => {
    const h = await personalFixture();
    await answered(h, { answer: "publish", address: h.origin });
    await project(h.a.store);
    await put(h.a.store, own, listing("Finish the draft"));
    expect(await sync(h, "keep")).toEqual({ asked: [], said: [], held: undefined });
    expect(await at(h.origin, OWN_REF)).toMatch(/^[0-9a-f]+$/u);
    success(await h.b.store.pull());
    expect(success(await h.b.store.read({ reference: own })).content).toBe(listing("Finish the draft"));
    expect(await at(h.b.root, OWN_REF)).toBe(await at(h.origin, OWN_REF));
    // the other way, and with an edit in both
    const spring = "## Ready by spring\n", soon = "## Ready soon\n", first = "### Finish the first draft\n";
    await put(h.b.store, own, listing("Finish the draft").replace(spring, soon));
    success(await h.b.store.push());
    await put(h.a.store, own, listing("Finish the first draft"));
    expect((await sync(h, "keep")).held).toBeUndefined();
    success(await h.b.store.pull());
    for (const { store } of [h.a, h.b]) {
      const { content, conflicts } = success(await store.read({ reference: own }));
      expect([content.includes(soon), content.includes(first), conflicts]).toEqual([true, true, []]);
    }
  }, personalTimeout);

  it.each([["keep", { answer: "keep" }], ["publish to another address", { answer: "publish", address: "/somewhere/else.git" }]])("stays where its owner chose to %s before it existed", async (_what, answer) => {
    const h = await personalFixture();
    await answered(h, answer);
    await project(h.a.store);
    await put(h.a.store, own, listing("Finish the draft"));
    const { asked, held } = await sync(h, "not-now");
    expect(asked).toHaveLength(answer.answer === "keep" ? 0 : 1);
    expect(held).toMatchObject({ families: ["user-vector"], reason: answer.answer === "keep" ? "keep" : "unanswered" });
    expect(await h.remoteTips()).toBe("refs/arc/project/registry");
  }, personalTimeout);

  it("is asked for by a fetch and offered as what the clone has, as the owner's other records are", async () => {
    const h = await personalFixture(), fetches: { args: readonly string[]; input: string }[] = [];
    await project(h.a.store);
    for (const reference of [own, personal]) await put(h.a.store, reference, listing("Finish the draft"));
    const store = createRefStore({ ...h.a.ports, exec: (command, args, options) => {
      if (args.includes("fetch")) fetches.push({ args, input: options?.input ?? "" });
      return h.a.ports.exec(command, args, options);
    } });
    success(await store.pull());
    expect(fetches).toHaveLength(1);
    for (const ref of [OWN_REF, personalRef]) {
      expect(fetches[0]?.args).toContain(`--negotiation-tip=${ref}*`);
      expect(fetches[0]?.input).toContain(`${ref}*:`);
    }
  }, personalTimeout);

  it("is never sent or fetched by another person's clone", async () => {
    const h = await personalFixture(), bea = SlugSchema.parse("bea");
    await answered(h, { answer: "publish", address: h.origin });
    await project(h.a.store);
    await put(h.a.store, own, listing("Finish the draft"));
    await h.a.git(["config", "arc.identity", bea]);
    expect(await sync(h, "publish")).toMatchObject({ asked: [] });
    expect(await h.remoteTips()).toBe("refs/arc/project/registry");
    await h.a.git(["config", "arc.identity", "andrew"]);
    await sync(h, "keep");
    await h.b.git(["config", "arc.identity", bea]);
    success(await h.b.store.pull());
    expect((await h.b.git(["for-each-ref", "--format=%(refname)"])).stdout).not.toContain("user/andrew");
  }, personalTimeout);
});

describe("a move of the state to another remote", () => {
  /** a clone whose own document is on the old remote with its other records */
  async function published() {
    const h = await switchFixture();
    await put(h.store, own, listing("Finish the draft"));
    success(await h.store.push());
    expect(await at(h.origin, OWN_REF)).toMatch(/^[0-9a-f]+$/u);
    return h;
  }

  it("takes a person's own document along once that is answered, and copies nothing before", async () => {
    const h = await published(), before = await Promise.all([OWN_REF, personalRef].map(ref => at(h.origin, ref))), io = { write: () => {}, setExitCode: () => {}, ports: h.ports }, noInput = makeInteractionContext({ noInput: true });
    expect(await handleStoreMigrate({ to: h.to }, noInput, io)).toMatchObject({ status: "refused", refusal: { code: "personal-answer-required" } });
    expect(await at(h.destinationDirectory, "refs/arc/")).toBe("");
    const asked: string[] = [], none = async () => { throw new Error("Unexpected question"); };
    const promptRenderer = { text: none, select: none, multiselect: none, confirm: async (_context: unknown, { message }: { message: string }) => { asked.push(message); return { kind: "answered" as const, value: true }; } };
    expect(await handleStoreMigrate({ to: h.to }, makeInteractionContext(), { ...io, promptRenderer })).toMatchObject({ status: "ok" });
    expect(asked).toEqual([expect.stringContaining("including inbox, working memory, notes, queue, claims and direction with earlier versions and deleted entries, goes there.")]);
    expect(await Promise.all([OWN_REF, personalRef].map(ref => at(h.destinationDirectory, ref)))).toEqual(before);
  }, personalTimeout);

  it("is followed without a question: what the old remote holds by then is copied, and an edit that the owner keeps back stays", async () => {
    const { follower, origin, destinationDirectory } = await followFixture();
    expect(await runStorePersonal(follower.ports, { choice: "keep" })).toMatchObject({ status: "ok" });
    await put(follower.store, own, listing("Finish the draft"));
    // it reaches the old remote after the move, as a push that another clone had under way does
    await follower.exec("git", ["push", origin, `${OWN_REF}:${OWN_REF}`]);
    const sent = await at(origin, OWN_REF);
    await put(follower.store, own, listing("Finish the second draft"));
    expect(await at(destinationDirectory, OWN_REF)).toBe("");
    expect(await runStoreRemote(follower.ports, { remote: "backing", role: "push" })).toMatchObject({ status: "ok" });
    expect(await at(destinationDirectory, OWN_REF)).toBe(sent);
    expect(success(await follower.store.push()).personalHeld).toMatchObject({ families: expect.arrayContaining(["user-vector"]) as string[], reason: "keep" });
    expect(await at(destinationDirectory, OWN_REF)).toBe(sent);
    expect(success(await follower.store.read({ reference: own })).content).toBe(listing("Finish the second draft"));
  }, personalTimeout);

  it("is kept at the new remote by each of its owner's clones from then on", async () => {
    const h = await followFixture(async source => {
      await put(source.store, own, listing("Finish the draft"));
      success(await source.store.push());
      success(await source.b.store.pull());
    });
    const [one, other] = await convergeFollowers(h.destinationDirectory, [h.a, h.follower]);
    if (one === undefined || other === undefined) throw new Error("Expected both clones at the new remote");
    await put(other, own, listing("Finish the second draft"));
    success(await other.push());
    success(await one.pull());
    expect(success(await one.read({ reference: own })).content).toBe(listing("Finish the second draft"));
    expect(await at(h.destinationDirectory, OWN_REF)).not.toBe(await at(h.origin, OWN_REF));
  }, personalTimeout);
});
