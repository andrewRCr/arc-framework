/** a person keeps the project's direction document with an editor and `arc save` alone: a first file, an edited one, and one
 * whose edit meets another's */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WholeRecordConflictSchema } from "../../../../src/lib/store/conflict.js";
import { readSessionDirection } from "../../../../src/lib/direction/session.js";
import { localCalendarDate } from "../../../../src/lib/local-calendar-date.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import { materializeSpawnedProjection } from "../../../../src/lib/store/projection/spawn-materialization.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { command, concern, direction, directionClones, edit, entry, FILE, INBOX, inbox, locate, put, REF, text, tip, worktree, type Clones } from "../../../helpers/store/projection/direction-clones.js";
import { plantRef } from "../../../helpers/store/ref-plant.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";

afterEach(() => { vi.unstubAllEnvs(); beginProjectionCommand(); });

const today = () => localCalendarDate(new Date());
const save = (checkout: string) => command(checkout, undefined, { mode: "save" });
const stored = async (h: Clones) => success(await h.a.store.read({ reference: direction }));
/** the file's text without its stamp */
const shown = async (checkout: string) => parseStampedFile(await text(checkout) ?? "").content;
async function write(checkout: string, content: string): Promise<void> {
  await mkdir(dirname(join(checkout, FILE)), { recursive: true });
  await writeFile(join(checkout, FILE), content);
}

const TOP = "# Direction: the project's order\n\n- _Order confirmed:_ `2026-01-05`\n\n";
const above = "### Above all\n\n- _Id:_ `00000001`\n- _Why here:_ It holds the rest up.\n\n";
const spring = "## Ready by spring\n\n- _Id:_ `aaaaaaaa`\n- _Why here:_ The deadline.\n\n";
const shared = "### A shared inbox\n\n- _Id:_ `00000002`\n- _Why here:_ A must-have.\n- _Work:_ `shared-inbox`\n\n";
const help = "### Tidy the help\n\n- _Id:_ `00000003`\n- _Why here:_ Small.\n\n";
const summer = "## Ready by summer\n\n- _Id:_ `bbbbbbbb`\n\n";
const colors = "### Pick the colors\n\n- _Id:_ `00000004`\n- _Why here:_ Someday.\n\n";
const later = "## No outcome\n\n";
const last = "### Rename the command\n\n- _Id:_ `00000005`\n- _Why here:_ It keeps coming up.\n";
const DOCUMENT = TOP + above + spring + shared + help + summer + colors + later + last;
const dated = (content: string) => content.replace("`2026-01-05`", `\`${today()}\``);

/** a clone whose file holds the document as it is stored */
async function kept() {
  const h = await directionClones();
  await command(h.cloneA, store => put(store, direction, DOCUMENT));
  return h;
}

describe("a file that nobody has stored", () => {
  it("is stored by a save, with an ID for every item and the day on the order", async () => {
    const h = await directionClones();
    await command(h.cloneA);
    await write(h.cloneA, "# Direction: the project's order\n\n## Ready by spring\n\n### A shared inbox\n\n- _Work:_ `shared-inbox`\n\n## No outcome\n\n### Tidy the help\n");
    const { diagnostics } = await save(h.cloneA);
    expect(diagnostics).toEqual([]);
    const { content, reference } = await stored(h);
    const ids = [...content.matchAll(/^- _Id:_ `([0-9a-f]{8})`$/gmu)].map(([, id]) => id);
    expect(new Set(ids).size).toBe(3);
    expect(content).toBe(`# Direction: the project's order\n\n- _Order confirmed:_ \`${today()}\`\n\n## Ready by spring\n- _Id:_ \`${ids[0]}\`\n\n`
      + `### A shared inbox\n\n- _Work:_ \`shared-inbox\`\n- _Id:_ \`${ids[1]}\`\n\n## No outcome\n\n### Tidy the help\n- _Id:_ \`${ids[2]}\`\n`);
    expect(reference).toMatchObject({ kind: "project-vector/direction", owner: { type: "project", uid: expect.any(String) } });
    expect(await shown(h.cloneA)).toBe(content);
    expect(await entry(h.cloneA)).toMatchObject({ kind: "record", pending: false, refused: null });
  });

  it("is stored without an item too, and then reads as an order that nobody has written", async () => {
    const h = await directionClones();
    await command(h.cloneA);
    await write(h.cloneA, "# Direction: the project's order\n");
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect((await stored(h)).content).toBe("# Direction: the project's order\n");
    expect(await readSessionDirection(h.a.store, "shared-inbox", { identity: null })).toBeNull();
    await edit(h.cloneA, content => `${content}\n### A shared inbox\n`);
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect(await readSessionDirection(h.a.store, "shared-inbox", { identity: null })).toMatchObject({ lines: [{ kind: "unnamed" }] });
  });

  it("is kept and refused in a project with no identity, as a new project inbox is", async () => {
    const h = await directionClones();
    await command(h.cloneA, store => put(store, inbox, concern("Concern")));
    await h.a.git(["update-ref", "-d", "refs/arc/project/registry"]);
    await write(h.cloneA, DOCUMENT);
    expect((await save(h.cloneA)).diagnostics).toEqual([{ path: FILE, reason: expect.stringMatching(/identity/iu) }]);
    expect(await text(h.cloneA)).toBe(DOCUMENT);
    expect(await h.a.store.read({ reference: direction })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  });
});

describe("an edited file", () => {
  it.each([
    ["moves", DOCUMENT.replace(help, "").replace(shared, help + shared), true],
    ["adds", DOCUMENT.replace(summer, `${summer}### A new one\n\n- _Id:_ \`00000009\`\n\n`), true],
    ["removes", DOCUMENT.replace(colors, ""), true],
    ["changes only the text of", DOCUMENT.replace("Small.", "Small, and it keeps coming up."), false],
  ])("that %s an item is stored with the right day on the order", async (_change, changed, isDated) => {
    const h = await kept();
    await edit(h.cloneA, content => content.replace(DOCUMENT, changed));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    const expected = isDated ? dated(changed) : changed;
    expect((await stored(h)).content).toBe(expected);
    expect(await shown(h.cloneA)).toBe(expected);
  });

  it("whose last item is gone leaves the document stored with none", async () => {
    const h = await directionClones();
    await command(h.cloneA, store => put(store, direction, TOP + above));
    await edit(h.cloneA, content => content.replace(above, ""));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect((await stored(h)).content).toBe(TOP);
    expect(await readSessionDirection(h.a.store, "shared-inbox", { identity: null })).toBeNull();
    expect(await shown(h.cloneA)).toBe(TOP);
  });

  it("with the last list's heading typed in the middle is stored with that list at the end", async () => {
    const h = await kept();
    await edit(h.cloneA, content => content.replace(DOCUMENT, TOP + above + spring + shared + help + later + last + "\n" + summer + colors));
    await save(h.cloneA);
    // nothing but the heading's place changed, and that is no change of the order
    expect((await stored(h)).content).toBe(DOCUMENT);
    expect(await shown(h.cloneA)).toBe(DOCUMENT);
  });

  it("with a value that does not fit is refused by the item and the field, and goes through once it is repaired", async () => {
    const h = await kept();
    await edit(h.cloneA, content => content.replace("`shared-inbox`", "shared-inbox"));
    const edited = await text(h.cloneA), refused = await save(h.cloneA);
    expect(refused.diagnostics).toEqual([{ path: FILE, reason: expect.stringMatching(/Entry 00000002 \(Ready by spring\).*Work/u) }]);
    expect([await text(h.cloneA), (await stored(h)).content]).toEqual([edited, DOCUMENT]);
    await edit(h.cloneA, content => content.replace("shared-inbox\n", "`shared-inbox-model`\n"));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect((await stored(h)).content).toBe(DOCUMENT.replace("`shared-inbox`", "`shared-inbox-model`"));
  });

  it("with a comment that nobody closed is refused by the item it opens in, and saves whole once it is closed", async () => {
    const h = await kept();
    await edit(h.cloneA, content => content.replace("Small.", "Small. <!-- ask first"));
    const edited = await text(h.cloneA), refused = await save(h.cloneA);
    expect(refused.diagnostics).toEqual([{ path: FILE, reason: expect.stringMatching(/Entry 00000003 \(Ready by spring\).*comment/u) }]);
    expect([await text(h.cloneA), (await stored(h)).content]).toEqual([edited, DOCUMENT]);
    await edit(h.cloneA, content => content.replace("ask first", "ask first -->"));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect((await stored(h)).content).toBe(DOCUMENT.replace("Small.", "Small. <!-- ask first -->"));
  });
});

describe("a stamped file that the checkout's index does not name", () => {
  /** a further worktree whose file holds the document as it was before the last change, laid afresh by another checkout */
  async function forgotten(h: Clones) {
    const linked = await worktree(h.cloneA);
    await command(linked);
    expect(await shown(linked)).toBe(DOCUMENT);
    await rm(join((await locate(linked)).stateDir, "index"));
    await put(h.a.store, direction, DOCUMENT.replace("Someday.", "Next year."));
    await command(h.cloneA, () => materializeSpawnedProjection(linked));
    expect([await shown(linked), await entry(linked)]).toEqual([DOCUMENT, undefined]);
    return linked;
  }

  it("is brought up to date by the checkout's own next command", async () => {
    const h = await kept(), linked = await forgotten(h);
    await command(linked);
    expect(await shown(linked)).toBe(DOCUMENT.replace("Someday.", "Next year."));
    expect(await entry(linked)).toMatchObject({ kind: "record", pending: false, refused: null });
  });

  it("keeps an edit that is not stored yet, and stores it", async () => {
    const h = await kept(), linked = await forgotten(h);
    await edit(linked, content => content.replace("Small.", "Small, and it keeps coming up."));
    await command(linked);
    const both = DOCUMENT.replace("Someday.", "Next year.").replace("Small.", "Small, and it keeps coming up.");
    expect([(await stored(h)).content, await shown(linked)]).toEqual([both, both]);
  });
});

async function plantDirection(h: Clones, content: string): Promise<void> {
  const rows = (await h.a.git(["ls-tree", "-r", REF])).stdout.trim().split("\n");
  const entries = rows.flatMap(row => {
    const [, oid, path] = /^100644 blob (\w+)\t(.+)$/u.exec(row) ?? [];
    return oid === undefined || path === undefined ? [] : [path.endsWith(".md") ? { path, content } : { path, oid, mode: "100644" as const }];
  });
  expect(entries.filter(entry => "content" in entry)).toHaveLength(1);
  await plantRef(h.cloneA, REF, entries, { parents: [await tip(h.cloneA)] });
}

describe("an edit based on a stored list", () => {
  it.each([
    { damage: "an entry without an ID", after: "### Another\n" },
    { damage: "repeated entry ID 00000005", after: "### Another\n\n- _Id:_ `00000005`\n" },
  ])("keeps the file when the current list has $damage and saves the other file", async ({ damage, after }) => {
    const h = await kept();
    await command(h.cloneA, store => put(store, inbox, concern("Issue")));
    await edit(h.cloneA, content => content.replace("Someday.", "Next year."));
    await edit(h.cloneA, content => content.replace("Issue", "Changed"), INBOX);
    const edited = await text(h.cloneA);
    await plantDirection(h, DOCUMENT + "\n" + after);
    let ran = false;
    const { diagnostics } = await command(h.cloneA, async () => { ran = true; });
    expect(ran).toBe(true);
    expect(diagnostics).toEqual([{ path: FILE, reason: expect.stringContaining(damage) }]);
    expect(await text(h.cloneA)).toBe(edited);
    expect(success(await h.a.store.read({ reference: inbox })).content).toContain("Changed");

    const linked = await worktree(h.cloneA);
    await command(linked);
    await edit(linked, content => content.replace(after, "### Another\n\n- _Id:_ `00000009`\n"));
    await save(linked);
    expect((await stored(h)).content).toContain("- _Id:_ `00000009`");
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect((await stored(h)).content).toContain("Next year.");
  });
});

describe("an edit that meets another", () => {
  it.each(["a store write", "a checkout save"])("keeps the whole versions when %s would give an outcome and an entry the same ID", async origin => {
    const h = await kept(), base = await stored(h);
    const current = DOCUMENT + "\n## Launch\n\n- _Id:_ `cccccccc`\n";
    const incoming = DOCUMENT + "\n### Write docs\n\n- _Id:_ `cccccccc`\n";
    await put(h.a.store, direction, current);
    if (origin === "a store write") {
      success(await h.a.store.write({ action: "put", reference: base.reference, expected: base.version, content: incoming, provenance: testProvenance }));
    } else {
      await edit(h.cloneA, content => content.replace(DOCUMENT, incoming));
      await save(h.cloneA);
    }
    const record = await stored(h);
    expect(record.content).toBe(current);
    expect(record.conflicts).toHaveLength(1);
    const [reference] = record.conflicts;
    if (reference === undefined) throw new Error("Expected a whole-record conflict");
    const { location, current: left, incoming: right } = WholeRecordConflictSchema.parse(JSON.parse(success(await h.a.store.read({ reference })).content));
    expect(location).toEqual({ kind: "record" });
    expect(left.value?.content).toBe(current);
    expect(right.value?.content).toBe(origin === "a store write" ? incoming : dated(incoming));
    const settled = current + "\n### Write docs\n\n- _Id:_ `dddddddd`\n";
    success(await h.a.store.write({ action: "put", reference: record.reference, expected: record.version, content: settled, resolves: [reference], provenance: testProvenance }));
    expect(await stored(h)).toMatchObject({ content: settled, conflicts: [] });
  });

  it("shows both whole versions when an unreloaded editor collides with an outcome ID", async () => {
    const h = await kept(), original = await text(h.cloneA) ?? "";
    const buffer = original.replace(summer, "### First edit\n\n" + summer);
    await write(h.cloneA, buffer);
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    const current = (await stored(h)).content.replace(later, "## Launch\n\n- _Id:_ `cccccccc`\n\n" + later);
    await put(h.a.store, direction, current);
    await write(h.cloneA, buffer + "\n### Write docs\n\n- _Id:_ `cccccccc`\n");
    expect((await save(h.cloneA)).diagnostics).toEqual([{ path: FILE, reason: expect.stringContaining("checkout-conflict") }]);
    expect(await stored(h)).toMatchObject({ content: current, conflicts: [] });
    const drawn = await shown(h.cloneA);
    expect(drawn).toMatch(/^<<<<<<<.*\n# Direction:[\s\S]+\n=======\n# Direction:[\s\S]+\n>>>>>>>/u);
    expect(drawn).toContain("## Launch");
    expect(drawn).toContain("### Write docs");
  });

  it("keeps a move beside another save's edit of the same entry", async () => {
    const h = await kept();
    await edit(h.cloneA, content => content.replace(shared, "").replace(colors, colors + shared));
    await put(h.a.store, direction, DOCUMENT.replace("A must-have.", "Everyone asks for it."));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    const both = dated(DOCUMENT.replace(shared, "").replace(colors, colors + shared.replace("A must-have.", "Everyone asks for it.")));
    expect(await stored(h)).toMatchObject({ content: both, conflicts: [] });
    expect(await shown(h.cloneA)).toBe(both);
  });

  it("keeps the day of an order that a first save changed, when an editor that was never reloaded saves a new text", async () => {
    const h = await kept(), buffer = await text(h.cloneA) ?? "";
    const moved = buffer.replace(help, "").replace(shared, help + shared);
    await write(h.cloneA, moved);
    await save(h.cloneA);
    await write(h.cloneA, moved.replace("Someday.", "Next year."));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    const both = dated(DOCUMENT.replace(help, "").replace(shared, help + shared)).replace("Someday.", "Next year.");
    expect(await stored(h)).toMatchObject({ content: both, conflicts: [] });
    expect(await shown(h.cloneA)).toBe(both);
  });

  it("does the same for a first file whose editor was never reloaded", async () => {
    const h = await directionClones(), first = DOCUMENT.replace(/^- _(?:Id|Order confirmed):_.*\n\n?/gmu, "");
    await command(h.cloneA);
    await write(h.cloneA, first);
    await save(h.cloneA);
    const before = (await stored(h)).content;
    expect(before).toContain(`- _Order confirmed:_ \`${today()}\`\n`);
    await write(h.cloneA, first.replace("Someday.", "Next year."));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect((await stored(h)).content).toBe(before.replace("Someday.", "Next year."));
  });

  it("saves again from an editor that still has two identical unstamped entries", async () => {
    const h = await kept(), original = await text(h.cloneA) ?? "";
    const review = "### Review\n\nSame text.\n\n";
    const buffer = original.replace(summer, review + summer + review);
    await write(h.cloneA, buffer);
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    const first = (await stored(h)).content;
    expect(first.match(/### Review\n- _Id:_ `[0-9a-f]{8}`/gu)).toHaveLength(2);
    await write(h.cloneA, buffer.replace("Someday.", "Next year."));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect((await stored(h)).content).toBe(first.replace("Someday.", "Next year."));
  });

  /** a clone whose editor saved a move and was not reloaded, beside another save that changed one line of the shared inbox */
  async function unreloaded() {
    const h = await kept(), moved = (await text(h.cloneA) ?? "").replace(help, "").replace(shared, help + shared);
    await write(h.cloneA, moved);
    await save(h.cloneA);
    await put(h.a.store, direction, (await stored(h)).content.replace("A must-have.", "Everyone asks for it."));
    return { h, moved };
  }

  it("shows both versions of an entry in the file when its second save clashes, though their lines would merge", async () => {
    const { h, moved } = await unreloaded(), before = await stored(h);
    await write(h.cloneA, moved.replace("### A shared inbox", "### One shared inbox"));
    expect((await save(h.cloneA)).diagnostics).toEqual([{ path: FILE, reason: expect.stringContaining("checkout-conflict") }]);
    expect(await stored(h)).toEqual(before);
    const theirs = shared.replace("A must-have.", "Everyone asks for it.").trimEnd(), ours = shared.replace("### A shared inbox", "### One shared inbox").trimEnd();
    const drawn = await shown(h.cloneA);
    expect(drawn.replace(/^(<<<<<<<|>>>>>>>).*$/gmu, "$1")).toBe(before.content.replace(theirs, `<<<<<<<\n${theirs}\n=======\n${ours}\n>>>>>>>`));
    // nothing is taken in while the markers stand
    await save(h.cloneA);
    expect([await shown(h.cloneA), await stored(h)]).toEqual([drawn, before]);
    const settled = before.content.replace("### A shared inbox", "### One shared inbox");
    await edit(h.cloneA, content => content.replace(drawn, settled));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect(await stored(h)).toMatchObject({ content: settled, conflicts: [] });
    expect(await shown(h.cloneA)).toBe(settled);
  });

  it("shows a clash over the text above the first item too", async () => {
    const { h, moved } = await unreloaded(), before = await stored(h);
    await put(h.a.store, direction, before.content.replace("the project's order", "what we do first"));
    await write(h.cloneA, moved.replace("the project's order", "the order"));
    expect((await save(h.cloneA)).diagnostics).toEqual([{ path: FILE, reason: expect.stringContaining("checkout-conflict") }]);
    expect((await shown(h.cloneA)).replace(/^(<<<<<<<|>>>>>>>).*$/gmu, "$1"))
      .toMatch(/^<<<<<<<\n# Direction: what we do first\n=======\n# Direction: the order\n>>>>>>>\n\n- _Order confirmed:_/u);
  });

  /** a clone whose file shows a stored conflict over the shared inbox */
  async function conflicted() {
    const h = await kept();
    await put(h.a.store, direction, DOCUMENT.replace("A must-have.", "Everyone asks for it."));
    await edit(h.cloneA, content => content.replace("A must-have.", "Nobody can do without."));
    await save(h.cloneA);
    const record = await stored(h);
    expect(record.conflicts).toHaveLength(1);
    expect(await shown(h.cloneA)).toMatch(/^<{7} .*\[arc-conflict: "/mu);
    return { h, record };
  }

  it("stores a clash with a version that the file came from, and ends it once it is settled there and saved", async () => {
    const { h, record } = await conflicted();
    expect(record.content).toBe(DOCUMENT.replace("A must-have.", "Everyone asks for it."));
    const settled = DOCUMENT.replace("A must-have.", "Everyone asks for it, and nobody can do without.");
    await edit(h.cloneA, content => content.replace(parseStampedFile(content).content, settled));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect(await stored(h)).toMatchObject({ content: settled, conflicts: [] });
    expect(await shown(h.cloneA)).toBe(settled);
  });

  it("shows the entry's versions, not a merge of their lines, when an editor that was never reloaded saves it again", async () => {
    const h = await kept(), buffer = await text(h.cloneA) ?? "";
    await put(h.a.store, direction, DOCUMENT.replace("A must-have.", "Everyone asks for it."));
    await write(h.cloneA, buffer.replace("A must-have.", "Nobody can do without."));
    await save(h.cloneA);
    const before = await stored(h);
    expect(before.conflicts).toHaveLength(1);
    await write(h.cloneA, buffer.replace("A must-have.", "Nobody can do without.").replace("`shared-inbox`", "`shared-inbox-model`"));
    expect((await save(h.cloneA)).diagnostics).toEqual([{ path: FILE, reason: expect.stringContaining("checkout-conflict") }]);
    expect(await stored(h)).toEqual(before);
    const drawn = await shown(h.cloneA);
    const theirs = shared.replace("A must-have.", "Everyone asks for it.").trimEnd(), ours = shared.replace("A must-have.", "Nobody can do without.").replace("`shared-inbox`", "`shared-inbox-model`").trimEnd();
    expect(drawn.replace(/^(<<<<<<<|>>>>>>>).*$/gmu, "$1")).toBe(before.content.replace(theirs, `<<<<<<<\n${theirs}\n=======\n${ours}\n>>>>>>>`));
  });

  it.each([
    ["a comment that nobody closed", "Small. <!-- ask first", /Entry 00000003 .*comment/u],
    ["a value that does not fit", "Small.\n- _Work:_ nothing yet", /Entry 00000003 .*Work/u],
  ])("is not drawn into a file with %s, which is refused as it stands", async (_what, to, reason) => {
    const { h, moved } = await unreloaded(), before = await stored(h);
    const written = moved.replace("`shared-inbox`", "`shared-inbox-model`").replace("Small.", to);
    await write(h.cloneA, written);
    expect((await save(h.cloneA)).diagnostics).toEqual([{ path: FILE, reason: expect.stringMatching(reason) }]);
    expect([await text(h.cloneA), await stored(h)]).toEqual([written, before]);
  });

  it("brings a file that shows a conflict up to date by lines, with the conflict still in it", async () => {
    const { h, record } = await conflicted(), marked = await shown(h.cloneA);
    await put(h.a.store, direction, record.content.replace("Someday.", "Next year.").replace(above, ""));
    await command(h.cloneA);
    expect(await shown(h.cloneA)).toBe(marked.replace("Someday.", "Next year.").replace(above, ""));
    expect((await stored(h)).conflicts).toEqual(record.conflicts);
    // a change of the lines that the markers stand around waits until they are gone
    const fresh = await text(h.cloneA);
    await put(h.a.store, direction, (await stored(h)).content.replace("`shared-inbox`", "`shared-inbox-model`").replace("Small.", "Tiny."));
    expect((await command(h.cloneA)).diagnostics).toEqual([{ path: FILE, reason: expect.stringContaining("overlaps an unresolved marker set") }]);
    expect(await text(h.cloneA)).toBe(fresh);
  });

  it.each([
    ["an entry under an outcome", shared, "A must-have."], ["an entry above every outcome", above, "It holds the rest up."],
    ["an entry in the last list", last, "It keeps coming up."], ["an outcome", spring, "The deadline."],
  ])("holds back %s whose conflict markers are broken, and saves the others", async (_what, item, reason) => {
    const h = await kept();
    await put(h.a.store, direction, DOCUMENT.replace(reason, "Theirs."));
    await edit(h.cloneA, content => content.replace(reason, "Ours."));
    await save(h.cloneA);
    const record = await stored(h);
    // the file's end of the set is gone, another entry has a new text, and one more is moved
    await edit(h.cloneA, content => content.replace(/^>{7} .*\n?/mu, "").replace("Someday.", "Next year.").replace(help, "").replace(colors.replace("Someday.", "Next year."), found => found + help));
    const broken = await text(h.cloneA), { diagnostics } = await save(h.cloneA);
    expect(diagnostics.map(({ path }) => path)).toContain(FILE);
    expect(diagnostics[0]?.reason).toContain("marker-malformed");
    expect(await text(h.cloneA)).toBe(broken);
    const partly = dated(record.content.replace(help, "").replace(colors, colors.replace("Someday.", "Next year.") + help));
    expect(await stored(h)).toMatchObject({ content: partly, conflicts: record.conflicts });
    expect(partly).toContain(item.trimEnd().replace(reason, "Theirs."));
    // and the item itself goes through once its markers are gone
    await edit(h.cloneA, content => content.replace(parseStampedFile(content).content, partly.replace("Theirs.", "Both.")));
    expect((await save(h.cloneA)).diagnostics).toEqual([]);
    expect(await stored(h)).toMatchObject({ content: partly.replace("Theirs.", "Both."), conflicts: [] });
  });

  // each of these would file entries under another outcome than the one they stand below in the file
  it.each([
    ["are in no item", "- _Order confirmed:_", "<<<<<<< mine\n- _Order confirmed:_"],
    ["are in the last list's own text", "## No outcome\n", "## No outcome\n\n<<<<<<< mine\n\nLater, all of it.\n"],
    ["are in an outcome that became an entry", "## Ready by summer\n", "### Ready by summer\n\n<<<<<<< mine\n"],
    ["are in an outcome that is new", "### Pick the colors\n", "## Ready by fall\n\n<<<<<<< mine\nOnce the rest is done.\n\n### Pick the colors\n"],
  ])("holds the whole file back when the broken markers %s", async (_where, from, to) => {
    const { h, record } = await conflicted();
    await edit(h.cloneA, content => content.replace(from, to).replace("Someday.", "Next year."));
    const broken = await text(h.cloneA);
    expect((await save(h.cloneA)).diagnostics.map(({ reason }) => reason)).toContainEqual(expect.stringContaining("marker-malformed"));
    expect([await text(h.cloneA), await stored(h)]).toEqual([broken, record]);
  });
});
