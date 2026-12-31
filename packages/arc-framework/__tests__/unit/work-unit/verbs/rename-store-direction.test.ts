/** a rename puts the unit's new name into the project's order, and stands whatever becomes of that */
import { describe, expect, it } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { runStoreRename } from "../../../../src/lib/work-unit/verbs/rename-store.js";
import { directionReference, entryText, outcomeText } from "../../../helpers/direction-document.js";
import { breakAfterAct, DOCUMENT_STATES, expectSaid, readsAtBothSizes, savedDirection, saveDirection } from "../../../helpers/direction-states.js";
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
  const rename = (store: Store = h.store) => runStoreRename({ store, cwd: "/repo", exec: scriptGitExec([]).exec, baseBranch: "main" }, { operand: uid, targetSlug: "target" });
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

it.each(["fresh", "resumed"])("adds the same reads and no listing with 1,000 shipped units as with 10, %s", async state => {
  const { few, many } = await readsAtBothSizes(async () => {
    const p = await project(OLD + OTHER);
    if (state === "resumed") advisoriesOf(await p.rename(breakAfterAct(p.store, "batch")));
    return { store: p.store, act: async store => { advisoriesOf(await p.rename(store)); expect(await p.now()).toBe(NEW + OTHER); } };
  });
  expect(many).toEqual(few);
  expect(few.following).toEqual(["list project-vector/direction"]);
});
