/** two clones that each keep the project's direction document by its file, and meet through `arc sync` alone */
import { WholeRecordConflictSchema } from "../../../../src/lib/store/conflict.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleStatus } from "../../../../src/handlers/status.js";
import { runStateLeg } from "../../../../src/handlers/sync-state-leg.js";
import { formatConflictToken } from "../../../../src/lib/status/conflict-token.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { restoreSyncProjection } from "../../../../src/lib/store/projection/sync-materialization.js";
import { runHandlerAt } from "../../../helpers/handler.js";
import { makeGitExec } from "../../../helpers/integration.js";
import { makeInteractionContext } from "../../../helpers/interaction-context.js";
import { convergeFollowers, followFixture } from "../../../helpers/store/follow.js";
import { command, direction, directionClones, edit, put, REF, text, tip, type Clones } from "../../../helpers/store/projection/direction-clones.js";
import { plantRef } from "../../../helpers/store/ref-plant.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { makeCapturingSyncOutput } from "../../../helpers/sync-output.js";

afterEach(() => { vi.unstubAllEnvs(); beginProjectionCommand(); });

const save = (checkout: string) => command(checkout, undefined, { mode: "save" });
/** what `arc sync` does with a checkout's state and files */
async function sync(checkout: string): Promise<void> {
  await command(checkout, async (store, cwd) => {
    await restoreSyncProjection(store, cwd, {});
    const { failed } = await runStateLeg({ store, cwd, context: makeInteractionContext({ noInput: true }), output: makeCapturingSyncOutput().output });
    expect(failed).toBe(false);
  });
}
/** the text that a clone's file shows, without its stamp */
const shown = async (checkout: string) => parseStampedFile(await text(checkout) ?? "").content;
const stored = async (clone: Clones["a"]) => success(await clone.store.read({ reference: direction }));
/** expect both clones to hold the document at one commit and to show it alike */
async function expectAlike(h: Clones, content: string): Promise<void> {
  const [a, b] = [await stored(h.a), await stored(h.b)];
  expect([a.content, b.content, await shown(h.cloneA), await shown(h.cloneB)]).toEqual([content, content, content, content]);
  expect([a.conflicts, b.conflicts]).toEqual([[], []]);
  expect(await tip(h.cloneB)).toBe(await tip(h.cloneA));
}

const top = (confirmed: string) => `# Direction: the project's order\n\n- _Order confirmed:_ \`${confirmed}\`\n\n`;
const spring = "## Ready by spring\n\n- _Id:_ `aaaaaaaa`\n\n", summer = "## Ready by summer\n\n- _Id:_ `bbbbbbbb`\n\n";
const item = (id: number, title: string, reason: string) => `### ${title}\n\n- _Id:_ \`0000000${id}\`\n- _Why here:_ ${reason}\n\n`;
const shared = item(1, "A shared inbox", "A must-have."), help = item(2, "Tidy the help", "Small."), colors = item(3, "Pick the colors", "Someday.");
const later = "## No outcome\n\n", last = item(4, "Rename the command", "It keeps coming up.").replace(/\n$/u, "");
const DOCUMENT = top("2026-01-05") + spring + shared + help + summer + colors + later + last;

/** two clones that both hold the document and show it */
async function kept(): Promise<Clones> {
  const h = await directionClones();
  await command(h.cloneA, store => put(store, direction, DOCUMENT));
  await sync(h.cloneA);
  await sync(h.cloneB);
  return h;
}

/** change both clones' files apart, save each, and sync until each has seen the other's change */
async function meet(h: Clones, ours: (content: string) => string, theirs: (content: string) => string): Promise<void> {
  await edit(h.cloneA, ours);
  await edit(h.cloneB, theirs);
  for (const checkout of [h.cloneA, h.cloneB]) expect((await save(checkout)).diagnostics).toEqual([]);
  for (const checkout of [h.cloneA, h.cloneB, h.cloneA]) await sync(checkout);
}

// each case makes two clones and syncs them five times or more, which takes over half a minute on Windows
describe("two clones", { timeout: 120_000 }, () => {
  it("both hold and show a document that one of them wrote, once each has synced", async () => {
    await expectAlike(await kept(), DOCUMENT);
  });

  it("end with one order and one text when each moved another entry, and say that nobody has confirmed the order", async () => {
    const h = await kept();
    await meet(h, content => content.replace(help, "").replace(shared, help + shared), content => content.replace(`\n${last}`, "\n").replace(colors, `${last}\n${colors}`));
    await expectAlike(h, `${top("unconfirmed")}${spring}${help}${shared}${summer}${last}\n${colors}${later}`);
    // a date that a person types over it is the answer, in both
    await edit(h.cloneB, content => content.replace("`unconfirmed`", "`2026-02-01`"));
    expect((await save(h.cloneB)).diagnostics).toEqual([]);
    for (const checkout of [h.cloneB, h.cloneA]) await sync(checkout);
    expect((await stored(h.a)).content).toContain("- _Order confirmed:_ `2026-02-01`\n");
    expect(await tip(h.cloneB)).toBe(await tip(h.cloneA));
  });

  it("keep a move and another clone's edit of the same entry", async () => {
    const h = await kept(), changed = shared.replace("A must-have.", "Everyone asks for it.");
    await meet(h, content => content.replace(shared, "").replace(colors, colors + shared), content => content.replace(shared, changed));
    const { content } = await stored(h.a), [, confirmed = ""] = /_Order confirmed:_ `([^`]*)`/u.exec(content) ?? [];
    // one clone alone changed the order, so its own date stands
    expect(confirmed).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(confirmed).not.toBe("2026-01-05");
    await expectAlike(h, top(confirmed) + spring + help + summer + colors + changed + later + last);
  });

  it("both show a conflict over one entry, which `arc status --conflicts` lists, until one of them settles it in its file", async () => {
    const h = await kept();
    await meet(h, content => content.replace("A must-have.", "Everyone asks for it."), content => content.replace("A must-have.", "Nobody can do without."));
    const [a, b] = [await stored(h.a), await stored(h.b)];
    expect(a.conflicts).toHaveLength(1);
    expect(b).toMatchObject({ content: a.content, conflicts: a.conflicts });
    expect((await h.a.git(["ls-tree", "-r", "--name-only", REF])).stdout).toMatch(/conflict/u);
    const drawn = await shown(h.cloneA);
    expect(drawn).toBe(await shown(h.cloneB));
    for (const reason of ["Everyone asks for it.", "Nobody can do without."]) expect(drawn).toContain(`- _Why here:_ ${reason}\n`);
    const tokens = a.conflicts.map(formatConflictToken);
    for (const checkout of [h.cloneA, h.cloneB]) expect((await conflictsListed(checkout)).map(({ token }) => token)).toEqual(tokens);
    const settled = DOCUMENT.replace("A must-have.", "Everyone asks for it, and nobody can do without.");
    await edit(h.cloneB, content => content.replace(drawn, settled));
    expect((await save(h.cloneB)).diagnostics).toEqual([]);
    for (const checkout of [h.cloneB, h.cloneA]) await sync(checkout);
    await expectAlike(h, settled);
    for (const checkout of [h.cloneA, h.cloneB]) expect(await conflictsListed(checkout)).toEqual([]);
  });

  it("keeps both whole documents when two clones independently give an outcome and an entry the same ID", async () => {
    const h = await kept();
    await meet(h, content => content + "\n## Launch\n\n- _Id:_ `cccccccc`\n", content => content + "\n### Write docs\n\n- _Id:_ `cccccccc`\n");
    const [a, b] = [await stored(h.a), await stored(h.b)];
    expect(b).toMatchObject({ content: a.content, conflicts: a.conflicts });
    expect(a.content.match(/cccccccc/gu)).toHaveLength(1);
    expect(a.conflicts).toHaveLength(1);
    const [reference] = a.conflicts;
    if (reference === undefined) throw new Error("Expected a whole-record conflict");
    const { current, incoming } = WholeRecordConflictSchema.parse(JSON.parse(success(await h.a.store.read({ reference })).content));
    const sides = [current.value?.content, incoming.value?.content];
    expect(sides).toEqual(expect.arrayContaining([expect.stringContaining("## Launch"), expect.stringContaining("### Write docs")]));
    for (const side of sides) expect(side?.match(/cccccccc/gu)).toHaveLength(1);
  });

  it.each([
    ["two items share an ID", (content: string) => content.replace("`00000003`", "`00000002`")],
    ["an entry has no ID", (content: string) => content.replace("- _Id:_ `00000003`\n", "")],
  ])("keep both whole versions where %s in one of them", async (_what, damage) => {
    const h = await kept(), ours = DOCUMENT.replace("Small.", "Tiny."), theirs = DOCUMENT.replace("A must-have.", "Everyone asks for it.");
    await put(h.a.store, direction, ours);
    await plant(h.cloneA, damage(ours));
    await put(h.b.store, direction, theirs);
    for (const checkout of [h.cloneA, h.cloneB, h.cloneA]) await sync(checkout);
    const [a, b] = [await stored(h.a), await stored(h.b)];
    expect(b).toMatchObject({ content: a.content, conflicts: a.conflicts });
    expect(a.conflicts).toHaveLength(1);
    const { location, current, incoming } = JSON.parse(success(await h.a.store.read({ reference: a.conflicts[0]! })).content) as
      { location: unknown; current: { value: { content: string } }; incoming: { value: { content: string } } };
    expect(location).toEqual({ kind: "record" });
    expect([current.value.content, incoming.value.content]).toEqual([damage(ours), theirs]);
    for (const checkout of [h.cloneA, h.cloneB]) expect(await conflictsListed(checkout)).toHaveLength(1);
  });
});

/** the conflicts that `arc status --conflicts` lists in a checkout */
async function conflictsListed(checkout: string): Promise<{ token: string }[]> {
  const { stdout, stderr, exitCode } = await runHandlerAt(checkout, async () => {
    await handleStatus(undefined, { conflicts: true, json: true }, makeInteractionContext({ noInput: true }));
  });
  expect([exitCode, stderr]).toEqual([0, ""]);
  return (JSON.parse(stdout) as { conflicts: { token: string }[] }).conflicts;
}

/** store a document that no write would let through, as another program could have left it on the ref */
async function plant(checkout: string, content: string): Promise<void> {
  const exec = makeGitExec(checkout), rows = (await exec("git", ["ls-tree", "-r", REF])).stdout.trim().split("\n").map(row => /^(\d+) blob (\w+)\t(.*)$/u.exec(row));
  const entries = rows.flatMap(row => row?.[2] === undefined || row[3] === undefined ? [] : [{ oid: row[2], path: row[3], mode: "100644" as const }]);
  const document = entries.filter(({ path }) => path.endsWith(".md"));
  expect(document).toHaveLength(1);
  await plantRef(checkout, REF, entries.map(entry => entry === document[0] ? { path: entry.path, content } : entry), { parents: [await tip(checkout)] });
}

it("goes along when the project's state moves to another remote, and is kept there from then on", async () => {
  const at = async (directory: string) => (await makeGitExec(directory)("git", ["for-each-ref", "--format=%(objectname)", REF])).stdout.trim();
  let before = "";
  const h = await followFixture(async source => {
    await put(source.store, direction, DOCUMENT);
    success(await source.store.push());
    success(await source.b.store.pull());
    before = await at(source.origin);
  });
  expect(before).toMatch(/^[0-9a-f]+$/u);
  expect(await at(h.destinationDirectory)).toBe(before);
  const [one, other] = await convergeFollowers(h.destinationDirectory, [h.a, h.follower]);
  if (one === undefined || other === undefined) throw new Error("Expected both clones at the new remote");
  await put(other, direction, DOCUMENT.replace("Small.", "Tiny."));
  success(await other.push());
  success(await one.pull());
  expect(success(await one.read({ reference: direction })).content).toBe(DOCUMENT.replace("Small.", "Tiny."));
  const after = await at(h.destinationDirectory);
  expect(after).not.toBe(before);
  // the old remote gets nothing more of it
  expect(await at(h.origin)).not.toBe(after);
}, 120_000);
