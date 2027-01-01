/** a person's own direction document beside the project's: a checkout of its owner's lays and saves each of the two by itself,
 * and no one else's checkout does either with the person's */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { localCalendarDate } from "../../../../src/lib/local-calendar-date.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { makeGitExec } from "../../../helpers/integration.js";
import { command, concern, direction, directionClones, directionOf, edit, entry, FILE, held, inbox, laid, listing, own, OWN_FILE, OWN_REF, put, REF,
  startProcesses, text, tip, worktree, type Clones } from "../../../helpers/store/projection/direction-clones.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";

afterEach(() => { vi.unstubAllEnvs(); beginProjectionCommand(); });

const documents = {
  "the project's": { reference: direction, ref: REF, file: FILE, kind: "project-vector/direction" },
  "the person's": { reference: own, ref: OWN_REF, file: OWN_FILE, kind: "user-vector/direction" },
} as const;
type Document = typeof documents[keyof typeof documents];
const pairs = [["the project's", "the person's"], ["the person's", "the project's"]] as const;

const save = (checkout: string) => command(checkout, undefined, { mode: "save" });
const stored = async (h: Clones, { reference }: Pick<Document, "reference">) => success(await h.a.store.read({ reference })).content;

/** the file reads as the store does, and the checkout knows that it does */
async function expectRight(checkout: string, { file, ref, kind }: Document, word: string): Promise<void> {
  expect(await text(checkout, file)).toContain(`### ${word}\n`);
  expect((await laid(checkout))?.tips[kind]).toBe(await tip(checkout, ref));
  expect(await entry(checkout, file)).toMatchObject({ kind: "record", pending: false, refused: null, copies: [] });
}

/** a clone whose files show both documents as they are stored */
async function both() {
  const h = await directionClones();
  await command(h.cloneA, async store => { await put(store, direction, listing("First")); await put(store, own, listing("Mine first")); });
  return h;
}

/** what a checkout holds of a document alone, without what its record says of the other */
async function alone(checkout: string, { file, ref, kind }: Document) {
  const { record, ...rest } = await held(checkout, file);
  return { ...rest, laid: record?.tips[kind], tip: await tip(checkout, ref) };
}

describe("a checkout of the person's", () => {
  it("lays both documents and records where each one stands", async () => {
    const h = await both();
    await expectRight(h.cloneA, documents["the project's"], "First");
    await expectRight(h.cloneA, documents["the person's"], "Mine first");
    expect(await laid(h.cloneA)).toEqual({ format: 1,
      tips: { "project-vector/direction": await tip(h.cloneA), "user-vector/direction": await tip(h.cloneA, OWN_REF) } });
    const linked = await worktree(h.cloneA);
    await command(linked);
    await expectRight(linked, documents["the person's"], "Mine first");
  });

  it("leaves the state token as it was when the person's changes, and names no new state for it", async () => {
    const h = await both(), before = success(await h.a.store.version());
    await command(h.cloneA, store => put(store, own, listing("Mine second")));
    expect(success(await h.a.store.version())).toBe(before);
    await expectRight(h.cloneA, documents["the person's"], "Mine second");
  });

  it.each(pairs)("lays %s again when another checkout changes it, and leaves %s alone", async (moved, other) => {
    const h = await both(), before = await alone(h.cloneA, documents[other]);
    await put(h.a.store, documents[moved].reference, listing("Second"));
    await command(h.cloneA);
    await expectRight(h.cloneA, documents[moved], "Second");
    expect(await alone(h.cloneA, documents[other])).toEqual(before);
  });

  it.each(pairs)("saves an edit of %s, and leaves %s alone", async (edited, other) => {
    const h = await both(), before = await alone(h.cloneA, documents[other]);
    await edit(h.cloneA, content => `${content}\n### Saved\n`, documents[edited].file);
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect(await stored(h, documents[edited])).toContain("### Saved\n");
    await expectRight(h.cloneA, documents[edited], "Saved");
    expect(await alone(h.cloneA, documents[other])).toEqual(before);
  });

  it.each(pairs)("keeps an edit of %s that can't be saved, and still brings %s up to date", async (edited, other) => {
    const h = await both();
    await edit(h.cloneA, content => content.replace("`shared-inbox`", "shared-inbox"), documents[edited].file);
    const kept = await text(h.cloneA, documents[edited].file);
    for (const { reference } of [documents[edited], documents[other]]) await put(h.a.store, reference, listing("Second"));
    expect((await command(h.cloneA)).diagnostics.map(({ path }) => path)).toEqual([documents[edited].file]);
    expect(await text(h.cloneA, documents[edited].file)).toBe(kept);
    await expectRight(h.cloneA, documents[other], "Second");
  });

  it("stores a first file by a save, with an ID for every item and the day on the order", async () => {
    const h = await directionClones();
    await command(h.cloneA);
    await mkdir(dirname(join(h.cloneA, OWN_FILE)), { recursive: true });
    await writeFile(join(h.cloneA, OWN_FILE), "# Direction: my order\n\n### Learn to weld\n");
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    const content = await stored(h, documents["the person's"]);
    expect(content).toMatch(new RegExp(`^# Direction: my order\\n\\n- _Order confirmed:_ \`${localCalendarDate(new Date())}\`\\n\\n### Learn to weld\\n- _Id:_ \`[0-9a-f]{8}\`\\n$`, "u"));
    expect(parseStampedFile(await text(h.cloneA, OWN_FILE) ?? "").content).toBe(content);
    expect([await text(h.cloneA), await tip(h.cloneA)]).toEqual([null, ""]);
  });
});

describe("a checkout of anyone else's", () => {
  /** a clone that holds one person's document, now used by another */
  async function taken() {
    const h = await both();
    await makeGitExec(h.cloneA)("git", ["config", "arc.identity", "bea"]);
    return h;
  }

  it("lays none of it, and lays the document of the person who uses the checkout", async () => {
    const h = await taken(), beas = ".arc/user/bea/DIRECTION.USER.md";
    await rm(join(h.cloneA, OWN_FILE));
    await command(h.cloneA);
    expect(await laid(h.cloneA)).toEqual({ format: 1, tips: { "project-vector/direction": await tip(h.cloneA) } });
    expect([await text(h.cloneA, OWN_FILE), await text(h.cloneA, beas)]).toEqual([null, null]);
    await command(h.cloneA, store => put(store, directionOf("bea"), listing("Theirs")));
    expect(await text(h.cloneA, beas)).toContain("### Theirs\n");
    expect((await laid(h.cloneA))?.tips["user-vector/direction"]).toBe(await tip(h.cloneA, "refs/arc/user/bea/direction"));
    expect([await text(h.cloneA, OWN_FILE), await stored(h, documents["the project's"])]).toEqual([null, listing("First")]);
  });

  it.each(["left where its owner's checkout laid it", "written there by hand"])("saves no edit of its file, %s", async how => {
    const h = await taken(), before = await tip(h.cloneA, OWN_REF);
    if (how !== "written there by hand") await edit(h.cloneA, content => `${content}\n### Not mine\n`, OWN_FILE);
    else {
      await command(h.cloneA);
      await mkdir(dirname(join(h.cloneA, OWN_FILE)), { recursive: true });
      await writeFile(join(h.cloneA, OWN_FILE), "### Not mine\n");
    }
    await save(h.cloneA);
    expect(await tip(h.cloneA, OWN_REF)).toBe(before);
    expect(await text(h.cloneA, OWN_FILE)).toContain("### Not mine\n");
  });
});

describe("what a command's start costs beside a document that only its owner's name leads to", () => {
  /** the Git processes of a start in a checkout that has settled, each without what it is given */
  async function settled(checkout: string, outcome?: object): Promise<readonly string[]> {
    for (let count = 0; count < 2; count += 1) await startProcesses(checkout, {});
    return (await startProcesses(checkout, outcome)).map(argv => argv.split(" ").filter(word => word !== "--no-lazy-fetch")[1] ?? argv);
  }
  const five = ["for-each-ref", "ls-tree", "rev-parse", "--version", "config"];

  it("is the same five Git processes in a checkout with neither document, with one and with both", async () => {
    const h = await directionClones();
    await command(h.cloneA, store => put(store, inbox, concern("Concern")));
    expect(await settled(h.cloneA)).toEqual(five);
    await command(h.cloneA, store => put(store, direction, listing("First")));
    expect(await settled(h.cloneA)).toEqual(five);
    await command(h.cloneA, store => put(store, own, listing("Mine first")));
    expect(await settled(h.cloneA)).toEqual(five);
    await expectRight(h.cloneA, documents["the person's"], "Mine first");
  });

  it("looks at no archive ref to find the document tips, even with several finished quarters", async () => {
    const h = await both();
    const quarters = ["2024-q1", "2024-q2", "2024-q3", "2024-q4", "2025-q1"];
    for (const [index, quarter] of quarters.entries()) {
      const name = "finished-" + index;
      const reference = recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name }));
      const content = makeMetaFixture(name, { state: "Shipped", owner: "andrew", workClass: "Light", priority: "P1", currentWorkflow: null });
      success(await h.a.store.write({ action: "put", expected: null, reference, content,
        placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse(quarter) }, provenance: testProvenance }));
    }
    await command(h.cloneA);
    const archive = (await h.a.git(["for-each-ref", "--format=%(refname)", "refs/arc/archive/"])).stdout.trim().split("\n");
    expect(archive).toHaveLength(quarters.length);
    const tested: string[] = [], test = RegExp.prototype.test;
    const measure = vi.spyOn(RegExp.prototype, "test").mockImplementation(function (this: RegExp, ref: string) {
      if (typeof ref === "string" && ref.startsWith("refs/arc/archive/") && this.source.includes("direction")) tested.push(ref);
      return test.call(this, ref);
    });
    try { await startProcesses(h.cloneA, {}); }
    finally { measure.mockRestore(); }
    expect(tested).toEqual([]);
    await expectRight(h.cloneA, documents["the project's"], "First");
    await expectRight(h.cloneA, documents["the person's"], "Mine first");
  });

  it("is no more where ARC takes the name from Git's, or finds none and lays nothing", async () => {
    const h = await both(), git = (...args: string[]) => makeGitExec(h.cloneA)("git", ["config", ...args]);
    await git("--unset", "arc.identity");
    await git("user.name", "Andrew");
    expect(await settled(h.cloneA)).toEqual(five);
    await expectRight(h.cloneA, documents["the person's"], "Mine first");
    await git("user.name", "");
    expect(await settled(h.cloneA, { kind: "skipped", skip: { reason: "no-identity" } })).toEqual(five);
  });
});
