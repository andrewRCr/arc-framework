/** a rename puts the unit's new name into the project's order and that of the person who acts, and stands whatever becomes of that */
import { describe, expect, it } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { runStoreRename } from "../../../../src/lib/work-unit/verbs/rename-store.js";
import { directionReference, entryText, outcomeText, ownReference } from "../../../helpers/direction-document.js";
import { ACTOR, breakAfterAct, DOCUMENT_STATES, MINE, expectSaid, readsAtBothSizes, savedDirection, saveDirection } from "../../../helpers/direction-states.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { createClashDouble } from "../../../helpers/store/clash-double.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";

const ID = "a0000001", BACKLOG = { kind: "backlog", commitment: "planned" } as const, STUB = { state: "Planning", currentWorkflow: null } as const;
const OLD = entryText(ID, "Named", ["source"]), NEW = OLD.replace("`source`", "`target`"), OTHER = entryText("a0000002", "Other", ["source-two", "other"]);
const said = (what: string) => expect.stringMatching(new RegExp(`^The project's direction document was not updated\\. [^\\n]*${what}[^\\n]*$`, "u"));

/** a project that holds the planned unit `source`, with the document given */
async function project(content?: string) {
  const h = createLifecycleHarness(), { reference } = await h.seedMeta("source", STUB, BACKLOG), uid = "uid" in reference.owner ? String(reference.owner.uid) : "";
  if (content !== undefined) await saveDirection(h.store, () => content);
  const rename = (store: Store = h.store, identity?: string) => runStoreRename({ store, cwd: "/repo", exec: scriptGitExec([]).exec, baseBranch: "main", ...identity === undefined ? {} : { identity } }, { operand: uid, targetSlug: "target" });
  /** give a store that finds the old name on this unit and on another open one */
  const clashing = async (): Promise<Store> => {
    const other = await h.seedMeta("other", STUB, BACKLOG), clash = await createClashDouble(h.store, { slug: "source", holders: [reference, other.reference] }).lookup({ kind: "slug", slug: SlugSchema.parse("source") });
    return Object.assign(Object.create(h.store) as Store, { read: (input: Parameters<Store["read"]>[0]) => {
      const { owner } = input.reference;
      return owner.name === "source" && !("uid" in owner && owner.uid !== undefined) ? Promise.resolve(clash) : h.store.read(input);
    } });
  };
  return { ...h, clashing, reference, repair: `arc rename ${uid} target`, rename, now: () => savedDirection(h.store),
    named: async () => lifecycleSuccess(await h.store.read({ reference })).reference.owner.name };
}
function advisoriesOf(result: Awaited<ReturnType<typeof runStoreRename>>): readonly string[] {
  if (result.status !== "renamed") throw new Error(JSON.stringify(result));
  return result.advisories ?? [];
}

describe("a rename", () => {
  it("puts the new name in place of the old one in every entry that lists it exactly, and leaves the rest of each line", async () => {
    const before = [outcomeText("aaaaaaaa", "`source` is ready"), entryText(ID, "About source", ["first", "source", "last"]), OTHER, entryText("a0000003", "Third", ["source"])].join("");
    const p = await project(before);
    expect(advisoriesOf(await p.rename())).toEqual([]);
    expect(await p.now()).toBe(before.replace("`first`, `source`, `last`", "`first`, `target`, `last`").replace("_Work:_ `source`\n", "_Work:_ `target`\n"));
    const [last] = lifecycleSuccess(await p.store.history({ reference: directionReference }));
    expect(last?.provenance).toMatchObject({ verb: "rename", lifecycleAction: "edit" });
  });

  it("repeats no name that is on the line already", async () => {
    for (const before of [["target", "last", "source"], ["source", "last", "target"]]) {
      const p = await project(entryText(ID, "Named", before));
      expect(advisoriesOf(await p.rename())).toEqual([]);
      expect(await p.now()).toBe(entryText(ID, "Named", ["target", "last"]));
    }
  });

  it("changes the document in a write of its own, after its own, and writes nothing there when no entry names the unit", async () => {
    for (const [content, expected] of [[OLD, [["work-item/meta"], ["project-vector/direction"]]], [OTHER, [["work-item/meta"]]]] as const) {
      const p = await project(content), batches: string[][] = [];
      advisoriesOf(await p.rename(Object.assign(Object.create(p.store) as Store, { batch: (input: Parameters<Store["batch"]>[0]) => { batches.push(input.writes.map(({ reference: { kind } }) => kind)); return p.store.batch(input); } })));
      expect(batches).toEqual(expected);
    }
  });

  it("finishes, when it is resumed, what an interrupted one missed, and then finds nothing to do", async () => {
    const p = await project(OLD + OTHER);
    expect(advisoriesOf(await p.rename(breakAfterAct(p.store, "batch")))).toEqual([said("bad object")]);
    expect(await p.now()).toBe(OLD + OTHER);
    expect(advisoriesOf(await p.rename())).toEqual([]);
    expect(await p.now()).toBe(NEW + OTHER);
    const version = lifecycleSuccess(await p.store.version());
    expect(advisoriesOf(await p.rename())).toEqual([]);
    expect(lifecycleSuccess(await p.store.version())).toBe(version);
  });
});

describe("a rename of a unit whose old name meant another one, or may have", () => {
  const DOUBT = "`source`[^\\n]*`arc direction check source`[^\\n]*`target`[^\\n]*`arc entry edit <id> --in project-direction --expected-version <version> --work <names>`";

  it("leaves every entry and says so once, with how to correct each", async () => {
    const p = await project(OLD + entryText("a0000003", "Third", ["source"])), before = await p.now();
    expect(advisoriesOf(await p.rename(await p.clashing()))).toContainEqual(said(DOUBT));
    expect(await p.now()).toBe(before);
    expect(await p.named()).toBe("target");
  });

  it("says nothing when no entry lists that name", async () => {
    const p = await project(OTHER);
    expect(advisoriesOf(await p.rename(await p.clashing()))).not.toContainEqual(expect.stringContaining("direction document"));
  });

  it("asks again when it is resumed, and leaves an entry that may mean the unit that has the name since", async () => {
    const p = await project(OLD);
    advisoriesOf(await p.rename(breakAfterAct(p.store, "batch")));
    expect(advisoriesOf(await p.rename(await p.clashing()))).toEqual([said(DOUBT)]);
    expect(await p.now()).toBe(OLD);
  });

  it.each([["is refused", () => Promise.resolve({ status: "refused", refusal: { code: "record-unreadable", class: "blocking", condition: "Its record cannot be read.", remedy: { text: "Repair the record." } } })],
    ["fails", () => Promise.reject(new Error("git ended with 128"))]] as const)("leaves the entry when that question %s", async (_, answer) => {
    const p = await project(OLD);
    advisoriesOf(await p.rename(breakAfterAct(p.store, "batch")));
    const store: Store = Object.assign(Object.create(p.store) as Store, { read: (input: Parameters<Store["read"]>[0]) => input.reference.kind === "work-item/meta" && input.reference.owner.name === "source" ? answer() : p.store.read(input) });
    expect(advisoriesOf(await p.rename(store))).toEqual([said(_ === "fails" ? "git ended with 128" : "Its record cannot be read\\.")]);
    expect(await p.now()).toBe(OLD);
  });
});

describe("a rename that cannot change the document", () => {
  it.each(DOCUMENT_STATES)("stands with the document $state", async state => {
    const p = await project(), store = await state.arrange(p.store, OLD + OTHER, ID);
    expectSaid(state, advisoriesOf(await p.rename(store)), p.repair);
    expect(await p.named()).toBe("target");
    if (state.state === "readable") expect(await p.now()).toBe(NEW + OTHER);
    else if (state.state !== "absent") expect(await p.now()).not.toContain("`target`");
  });

  it.each(["list", "batch"] as const)("stands when the store throws in the document's %s", async operation => {
    const p = await project(OLD), store = breakAfterAct(p.store, operation, (landed, input) => landed > 0 && (operation === "batch" || JSON.stringify(input).includes("project-vector")));
    expect(advisoriesOf(await p.rename(store))).toEqual([said(`bad object[^\\n]*\`${p.repair}\``)]);
    expect(await p.named()).toBe("target");
  });
});

describe("the order of the person who acts", () => {
  const OWN = entryText("b0000001", "Mine", ["source", "last"]), RENAMED = entryText("b0000001", "Mine", ["target", "last"]);

  it.each(DOCUMENT_STATES)("is changed beside the project's, in a write and with a result of its own, when it is $state", async state => {
    const p = await project(OLD), store = await state.arrange(p.store, OWN, "b0000001", MINE);
    expectSaid(state, advisoriesOf(await p.rename(store, ACTOR)), p.repair, "Your own direction document");
    expect(await p.now()).toBe(NEW);
    if (state.state === "readable") expect(await savedDirection(p.store, MINE)).toBe(RENAMED);
    else if (state.state !== "absent") expect(await savedDirection(p.store, MINE)).not.toContain("`target`");
  });

  it("does not wait for the project's while that one is in conflict", async () => {
    const p = await project(), [state] = DOCUMENT_STATES.filter(each => each.state === "in conflict");
    await state?.arrange(p.store, OLD, ID);
    await saveDirection(p.store, () => OWN, MINE);
    expect(advisoriesOf(await p.rename(undefined, ACTOR))).toEqual([said("A conflict")]);
    expect([await p.now(), await savedDirection(p.store, MINE)]).toEqual([OLD, RENAMED]);
  });

  it("is that person's alone, and is left without a word when nobody is known to act", async () => {
    const p = await project(OLD), theirs = ownReference("alice");
    for (const document of [MINE, theirs]) await saveDirection(p.store, () => OWN, document);
    expect(advisoriesOf(await p.rename())).toEqual([]);
    expect([await p.now(), await savedDirection(p.store, MINE)]).toEqual([NEW, OWN]);
    expect(advisoriesOf(await p.rename(undefined, ACTOR))).toEqual([]);
    expect([await savedDirection(p.store, MINE), await savedDirection(p.store, theirs)]).toEqual([RENAMED, OWN]);
  });

  it("keeps an old name that may mean another unit, and says how to correct each entry of that document", async () => {
    const p = await project(OTHER);
    await saveDirection(p.store, () => OWN, MINE);
    const lines = advisoriesOf(await p.rename(await p.clashing(), ACTOR)).filter(line => line.includes("direction document"));
    expect(lines).toEqual([expect.stringMatching(/^Your own direction document was not updated\. [^\n]*`source`[^\n]*`arc direction check source --personal`[^\n]*`arc entry edit <id> --in personal-direction --expected-version <version> --work <names>`[^\n]*$/u)]);
    expect(lines[0]).not.toContain("project-direction");
    expect(await savedDirection(p.store, MINE)).toBe(OWN);
  });
});

it.each([["fresh", false], ["resumed", false], ["fresh", true], ["resumed", true]])("adds the same reads and no other listing with 1,000 shipped units as with 10, %s, with a person's own order: %s", async (state, isBoth) => {
  const { few, many } = await readsAtBothSizes(async () => {
    const p = await project(OLD + OTHER);
    if (isBoth) await saveDirection(p.store, () => entryText("b0000001", "Mine", ["source"]), MINE);
    if (state === "resumed") advisoriesOf(await p.rename(breakAfterAct(p.store, "batch"), isBoth ? ACTOR : undefined));
    return { store: p.store, act: async store => { advisoriesOf(await p.rename(store, isBoth ? ACTOR : undefined)); expect(await p.now()).toBe(NEW + OTHER); } };
  });
  expect(many).toEqual(few);
  expect(few.following).toEqual(["list project-vector/direction", ...isBoth ? ["read user-vector/direction"] : []]);
});
