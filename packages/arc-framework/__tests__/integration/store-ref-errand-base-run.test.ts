/** a base merge's check, its entry, its stop and its push, on the run of an Errand in a real store */
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerTo, ENTRIES } from "../fixtures/autonomy-log.js";
import { errandToRaise, type Client, type ErrandToRaise } from "../helpers/store/errand-to-raise.js";
import { RELEASE_COMMANDS_ALWAYS_ON } from "../../src/lib/autonomy/level-rule.js";
import type { Store } from "../../src/lib/store/index.js";
import { checkBaseMerge, checkPush, enterBaseMerge, holdsPush, stopAtConflict } from "../../src/scripts/integration/errand-base-run.js";
import { readErrandRun } from "../../src/scripts/integration/errand-run.js";
import { readReviewCheckoutErrandSelection } from "../../src/scripts/review-gate/hosts/local/review-errand.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { readReviewRun } from "../../src/scripts/review-gate/runtime/review-run.js";

const BASE = "b".repeat(40), HEAD = "a".repeat(40), STOPPED = "bbbbbbbb";
const asked = (generation: string | undefined, members: object = {}) => ({ expectedBase: BASE, head: HEAD, plan: { rule: "overlapping", movement: "overlapping" } as const, generation, namedBy: "arc errand merge", ...members });
const conflict = (paths: string[]) => ({ state: "conflict", expectedBase: BASE, expectedHead: HEAD, conflictedPaths: paths }) as unknown as Parameters<typeof stopAtConflict>[1];
/** the run as a command in one clone reads it, with its writes counted */
async function running({ owner }: ErrandToRaise, { root, exec, store }: Client) {
  const batch = vi.fn<Store["batch"]>(input => store.batch(input));
  return { run: await readReviewRun({ cwd: root, exec, store: { ...store, batch }, workItem: owner }), batch };
}
const acts = async (errand: ErrandToRaise) => (await errand.entries(errand.h.a)).filter(({ type }) => type === "act");

describe("a base merge", () => {
  it("is checked first and logged only when it is entered, with the overlap its plan met", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant, { run } = await running(errand, a);
    const admission = await checkBaseMerge(run, asked(generation));
    expect(await acts(errand)).toEqual([]);
    await enterBaseMerge(run, admission);
    expect(await acts(errand)).toEqual([expect.objectContaining({ kind: "base-merge", target: { baseCommit: BASE, head: HEAD }, movement: "overlapping", namedBy: "arc errand merge", generation })]);
  });
  it("says that the overlap is unknown where no plan came with it", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant, { run } = await running(errand, a);
    await enterBaseMerge(run, await checkBaseMerge(run, asked(generation, { plan: undefined })));
    expect(await acts(errand)).toMatchObject([{ movement: "unknown" }]);
  });
  it("is refused at its entry where a stop came after the check, and is not logged", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant, { run } = await running(errand, a), admission = await checkBaseMerge(run, asked(generation));
    await errand.add(a, STOPPED, ENTRIES.breakOut);
    await expect(enterBaseMerge(run, admission)).rejects.toMatchObject({ diagnostics: [{ code: "autonomy-stop-unanswered" }], remedy: { argv: ["arc", "autonomy", "boundary", "merge"] } });
    expect(await acts(errand)).toEqual([]);
  });
  it("is the person's own where no grant stands, and is neither logged nor let through with a generation", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { run, batch } = await running(errand, a);
    await enterBaseMerge(run, await checkBaseMerge(run, asked(undefined)));
    expect(await stopAtConflict(run, conflict(["a.ts"]))).toBeUndefined();
    expect(batch).not.toHaveBeenCalled();
    expect(await errand.stored(a)).toEqual([null, null]);
    await expect(checkBaseMerge(run, asked("2b3c4d5e"))).rejects.toMatchObject({ diagnostics: [{ code: "autonomy-no-grant" }] });
  });
  it("finds the run by the claim of the checkout, and none where the checkout holds no Errand", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant, { root, exec, store } = a;
    expect((await readErrandRun({ cwd: root, exec, store }))?.standing.release).toEqual({ generation });
    expect(await readErrandRun({ cwd: `${root}/elsewhere`, exec, store })).toBeNull();
  });
  it("costs no Git process to find that no grant stands, once the command has read the checkout's Errand", async () => {
    const errand = await errandToRaise(), { root, exec: git } = errand.h.a, exec = vi.fn(git), commands = new ReviewCommandReads(exec);
    await commands.run(async () => {
      const reads = commands.forCheckout(root), input = { cwd: root, exec: reads.exec, store: reads.store, reads };
      expect(await readReviewCheckoutErrandSelection(input)).toMatchObject({ workItem: errand.owner });
      const before = exec.mock.calls.length;
      expect((await readErrandRun(input))?.standing.release).toBeNull();
      expect(exec.mock.calls.slice(before).map(([, args]) => args)).toEqual([]);
    });
  });
});

describe("the stop at a conflict", () => {
  it("names as many paths as fit in one entry, and says how many more there are", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await errand.give(a);
    const paths = Array.from({ length: 400 }, (_, index) => `src/some/long/folder/name/that/takes/room/file-${index}.ts`), { run } = await running(errand, a);
    const stopped = await stopAtConflict(run, conflict(paths));
    expect(stopped?.ask).toContain("in 400 files: src/some/long/folder/name/that/takes/room/file-0.ts,");
    expect(stopped?.ask).toContain("and 388 more that git status lists");
    expect((await errand.entries(a)).filter(({ type }) => type === "stop")).toMatchObject([{ id: stopped?.entry, kind: "break-out" }]);
  });
});

describe("the push of a resolution", () => {
  const { push } = RELEASE_COMMANDS_ALWAYS_ON;
  afterEach(() => { Object.assign(RELEASE_COMMANDS_ALWAYS_ON, { push }); });
  it.each<[grant: "no" | "a" | "a suspended", chosen: "manual" | "on-workflow" | null, alwaysOn: boolean, held: boolean]>([
    ["no", null, false, true], ["no", "on-workflow", false, false], ["no", null, true, true],
    ["a", null, false, true], ["a", "manual", false, true], ["a", "on-workflow", false, false],
    // once the push command is always on, only a setting that someone chose holds a run's push
    ["a", null, true, false], ["a", "manual", true, true], ["a suspended", null, true, true],
  ])("with %s grant, the setting %s and the push command always on: %s, waits for a person: %s", async (grant, chosen, alwaysOn, held) => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    if (chosen !== null) await a.exec("git", ["config", "arc.pushInterlock", chosen]);
    if (grant !== "no") {
      const given = (await errand.give(a)).grant;
      if (grant === "a suspended") await errand.add(a, "aaaaaaaa", { ...ENTRIES.suspended, grant: given.id });
    }
    Object.assign(RELEASE_COMMANDS_ALWAYS_ON, { push: alwaysOn });
    expect(await holdsPush((await running(errand, a)).run, chosen ?? "manual")).toBe(held);
  });

  const at = (headSha: string) => ({ repository: "owner/repo", baseRef: "main", headSha });
  const refusal = (why: string) => ({ diagnostics: [{ code: `autonomy-${why}` }], remedy: { argv: ["arc", "autonomy", "boundary", "publish"] } });
  it("waits for an approval of the change at that head once the run has ended, and for no other ask after it", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, head = (await a.exec("git", ["rev-parse", "HEAD"], { cwd: a.root })).stdout.trim();
    await errand.give(a);
    // the answer at the conflict was to its resolution, and shows nobody what the run did before it
    await errand.add(a, STOPPED, { ...ENTRIES.breakOut, head });
    await errand.add(a, "cccccccc", answerTo(STOPPED, "go-on"));
    await errand.end(a);
    const before = await errand.stored(a), { run, batch } = await running(errand, a);
    await expect(checkPush(run, at(head))).rejects.toMatchObject(refusal("change-gate-owed"));
    expect(batch).not.toHaveBeenCalled();
    expect(await errand.stored(a)).toEqual(before);
    await errand.add(a, "dddddddd", { ...ENTRIES.progress, boundary: "publish", level: "task", head });
    await errand.add(a, "eeeeeeee", answerTo("dddddddd", "approve"));
    await checkPush((await running(errand, a)).run, at(head));
    await expect(checkPush((await running(errand, a)).run, at("f".repeat(40)))).rejects.toMatchObject(refusal("change-gate-owed"));
  });
  it("is refused while the grant is suspended, whatever the setting says", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a);
    await errand.add(a, "aaaaaaaa", { ...ENTRIES.suspended, grant: grant.id });
    await expect(checkPush((await running(errand, a)).run, at(HEAD))).rejects.toMatchObject(refusal("grant-suspended"));
  });
  it("is left to the level while the grant is in force, and to the setting where there never was one, with no Git process and no write", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    for (const given of [false, true]) {
      if (given) await errand.give(a);
      const { run, batch } = await running(errand, a), before = await errand.stored(a), exec = vi.fn(a.exec);
      if (run === null) throw new Error("The Errand's run was not read.");
      await checkPush({ ...run, input: { ...run.input, exec } }, at(HEAD));
      expect([exec.mock.calls, batch.mock.calls]).toEqual([[], []]);
      expect(await errand.stored(a)).toEqual(before);
    }
    await checkPush(null, at(HEAD));
  });
});
