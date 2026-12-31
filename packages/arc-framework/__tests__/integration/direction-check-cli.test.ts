/** the registered `arc direction check` over a store in Git, for a name whose records went through each thing it can say */
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fileDecomposeConflict } from "../fixtures/decompose-conflict.js";
import { NameCheckResultSchema } from "../../src/lib/direction/name-check.js";
import { DirectionResultSchema } from "../../src/lib/direction/result.js";
import { localCalendarDate } from "../../src/lib/local-calendar-date.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { renderMetaFile } from "../../src/lib/store/kinds/meta/writers.js";
import { directionReference, entryText, outcomeText, ownReference } from "../helpers/direction-document.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";
import { nameFixture, saveOn, splitFixture, uidOf, type NameFixture } from "../helpers/store/direction-names.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { configureCommands, readGitTrace, readSessionCli, tipListings } from "../helpers/store/read-session-cli.js";
import { plantRefPrimary } from "../helpers/store/ref-primary-plant.js";
import { success } from "../helpers/store/suite-tools.js";

/** what to do to the store just before the command's read session ends */
const session = vi.hoisted(() => ({ beforeClose: undefined as (() => Promise<unknown>) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>): StoreHandle => {
    const handle = original.createStoreHandle(...args);
    return { ...handle, close: async () => { await session.beforeClose?.(); return handle.close(); } };
  } };
});

/** put an order in a store of named units, one entry for each list of names, and let the commands run there */
async function project<F extends NameFixture>(h: F, ...entries: readonly (readonly string[])[]) {
  const commands = await configureCommands(h), text = entries.map((names, index) => entryText(`a000000${String(index + 1)}`, `Work ${String(index + 1)}`, names)).join("");
  if (entries.length > 0) await h.seed(directionReference, `# Direction\n\n${outcomeText("aaaaaaaa", "Goal")}${text}`);
  return { ...h, ...commands };
}

/** check a name in text and in JSON, both of which answer */
async function check({ root }: { root: string }, name: string) {
  const text = await readSessionCli(root, ["direction", "check", name]), json = await readSessionCli(root, ["direction", "check", name, "--json"]);
  expect([text.exitCode, json.exitCode, text.stderr, json.stderr]).toEqual([0, 0, "", ""]);
  const result = assertSchemaAccepts(NameCheckResultSchema, JSON.parse(json.stdout));
  if (result.state === "refused") throw new Error(result.reason);
  return { text: text.stdout, answer: result.answer, order: result.order, entries: result.order.kind === "readable" ? result.order.entries : [] };
}

describe("a name with one answer", () => {
  it("gives a renamed unit's current name as an edit that settles the flag once it is made, and changes nothing itself", async () => {
    const h = await nameFixture();
    await h.seedMeta("before");
    await h.rename("before", "after");
    const f = await project(h, ["origin", "before"], ["origin"], ["before"]);
    const order = async () => assertSchemaAccepts(DirectionResultSchema, JSON.parse((await readSessionCli(f.root, ["direction", "--json"])).stdout));
    const listed = await order(), refs = async () => (await f.exec("git", ["for-each-ref"])).stdout, before = await refs();
    const { answer, entries, text } = await check(f, "before");
    expect(await refs()).toBe(before);
    expect(answer).toMatchObject({ kind: "former-name", repair: { takeOut: "before", putIn: ["after"] } });
    expect(entries.map(({ id, work }) => ({ id, after: work.after }))).toEqual([{ id: "a0000001", after: "- _Work:_ `origin`, `after`" }, { id: "a0000003", after: "- _Work:_ `after`" }]);
    expect(text).toMatch(/^`before` is a former name of the open design unit `after`\.\nRepair: [^]*\n {3}To this:\n {3}- _Work:_ `origin`, `after`\n/u);
    if (listed.state === "refused" || listed.direction.kind !== "readable") throw new Error("Expected an order");
    const items = listed.direction.groups.flatMap(group => group.entries);
    expect(entries.map(({ id, version, place }) => ({ id, version, place }))).toEqual([items[0], items[2]].map(item => ({ id: item?.id, version: item?.version, place: item?.place })));
    const document = success(await h.store.read({ reference: directionReference }));
    const edited = entries.reduce((content, { work }) => content.replace(`${work.before}\n`, `${work.after ?? ""}\n`), document.content);
    success(await h.store.write({ action: "put", reference: directionReference, expected: document.version, content: edited, provenance: { verb: "save", lifecycleAction: "edit" } }));
    expect(await order()).toMatchObject({ direction: { groups: [{ entries: [{ flags: [] }, { flags: [] }, { flags: [] }] }] } });
  }, 120_000);

  it("gives an edit that settles the flag in a person's own order, from the command that the flag names", async () => {
    const h = await nameFixture();
    await h.seedMeta("before");
    await h.rename("before", "after");
    const f = await project(h, ["before"]), arc = async (...args: string[]): Promise<unknown> => {
      const { exitCode, stdout, stderr } = await readSessionCli(f.root, [...args, "--json"]);
      expect(exitCode ?? 0, `arc ${args.join(" ")}\n${stdout}${stderr}`).toBe(0);
      return JSON.parse(stdout);
    };
    await h.seed(ownReference("test-user"), entryText("b0000001", "Mine", ["origin", "before"]));
    const flags = async () => {
      const own = assertSchemaAccepts(DirectionResultSchema, await arc("direction", "--personal"));
      return own.state === "refused" || own.direction.kind !== "readable" ? expect.fail("Expected an order") : own.direction.groups.flatMap(({ entries }) => entries.flatMap(entry => entry.flags));
    };
    const [flag] = await flags();
    expect(flag).toMatchObject({ code: "name-unmatched", remedy: { argv: ["arc", "direction", "check", "before", "--personal"] } });
    const checked = assertSchemaAccepts(NameCheckResultSchema, await arc(...flag?.remedy.argv?.slice(1) ?? []));
    if (checked.state === "refused" || checked.order.kind !== "readable") throw new Error("Expected an answer");
    const [entry] = checked.order.entries, shared = success(await h.store.read({ reference: directionReference }));
    expect(checked.order.entries).toMatchObject([{ id: "b0000001", work: { after: "- _Work:_ `origin`, `after`" } }]);
    await arc("entry", "edit", entry?.id ?? "", "--in", "personal-direction", "--expected-version", entry?.version ?? "", "--work", entry?.work.after?.replace("- _Work:_ ", "") ?? "");
    expect(await flags()).toEqual([]);
    expect(success(await h.store.read({ reference: directionReference })).version).toBe(shared.version);
  }, 120_000);

  it("puts every unit that a split sent work to in the place of the one it retired", async () => {
    const f = await project(await splitFixture(), ["spare", "origin", "home"]);
    const { answer, entries, text } = await check(f, "origin");
    expect(answer).toMatchObject({ kind: "split", repair: { putIn: ["member-a", "member-b", "home"] } });
    expect(entries).toMatchObject([{ work: { before: "- _Work:_ `spare`, `origin`, `home`", after: "- _Work:_ `spare`, `member-a`, `member-b`, `home`" } }]);
    expect(text).toContain("which a split retired. Its work went to `member-a`, `member-b` and `home`.");
  }, 120_000);
});

describe("a name with no edit", () => {
  it("says when a unit was abandoned, and that no reason is recorded", async () => {
    const h = await nameFixture(), unit = await h.seedMeta("dropped");
    saveOn("2026-03-05T18:00:00Z");
    await h.abandon(unit);
    const { answer, entries, text } = await check(await project(h, ["dropped"]), "dropped");
    expect(answer).toMatchObject({ kind: "abandoned", repair: null, unit: { uid: uidOf(unit), abandonedAt: "2026-03-05T18:00:00.000Z" } });
    expect(entries).toMatchObject([{ work: { before: "- _Work:_ `dropped`", after: null } }]);
    expect(text).toContain(`\`dropped\` is a design unit, which was abandoned on ${localCalendarDate(new Date("2026-03-05T18:00:00Z"))}. ARC records no reason for it.\n`);
  }, 90_000);

  it("lists a cohort's open units, and says that an Errand is one", async () => {
    const h = await nameFixture();
    await h.cohort("group");
    await h.errand("chore");
    const unit = await h.seedMeta("member", { cohort: "group" }), f = await project(h);
    const cohort = await check(f, "group"), errand = await check(f, "chore");
    expect(cohort.answer).toMatchObject({ kind: "cohort", repair: null, cohort: { units: [{ name: "member", uid: uidOf(unit) }] } });
    expect(cohort.text).toContain("`group` is an open cohort, and not a design unit. Its open design units: `member`.\n");
    expect(errand.answer).toMatchObject({ kind: "errand", repair: null });
    expect(errand.text).toContain("`chore` is an open Errand, and not a design unit.\n");
    expect(errand.order).toEqual({ kind: "absent" });
  }, 120_000);

  it("lists each of two open units that have the name, with its UID", async () => {
    const h = await nameFixture(), first = uidOf(await h.seedMeta("shared")), second = "12345678-abcd-4abc-8abc-123456789abc";
    await plantRefPrimary(h, { kind: "work-item/meta", name: "shared", uid: second, placement: { kind: "backlog", commitment: "planned" },
      content: renderMetaFile("shared", { state: "Planning", owner: "test-user", workClass: "Light", currentWorkflow: null }) });
    const { answer, text } = await check(await project(h, ["shared"]), "shared");
    expect(answer).toMatchObject({ kind: "several-open", repair: null, units: { length: 2 } });
    for (const uid of [first, second]) expect(text).toContain(`- an open design unit, UID ${uid}.\n`);
  }, 90_000);

  it("gives the failure and the repair of a unit whose record cannot be read", async () => {
    const h = await nameFixture(), disputed = await h.seedMeta("disputed"), damaged = await h.seedMeta("damaged");
    await fileDecomposeConflict(h.store, disputed);
    await h.plant(damaged.reference, "oversized");
    const f = await project(h, ["disputed", "damaged"]);
    for (const [name, unit] of [["disputed", disputed], ["damaged", damaged]] as const) {
      const { answer, entries, text } = await check(f, name);
      if (answer.kind !== "unreadable") throw new Error(`Expected ${name} to be unreadable`);
      expect(answer).toMatchObject({ repair: null, unit: { name, uid: uidOf(unit) } });
      expect(text).toContain(`\`${name}\` is a design unit, whose record cannot be read. ${answer.unit.condition} ${answer.unit.remedy.text}\n`);
      expect(entries).toMatchObject([{ work: { after: null } }]);
    }
  }, 120_000);

  it("offers none for a name that two retired units had", async () => {
    const h = await nameFixture(), units = [];
    for (let turn = 0; turn < 2; turn += 1) units.push(uidOf(await h.abandon(await h.seedMeta("asked"))));
    const { answer, entries, text } = await check(await project(h, ["asked"]), "asked");
    expect(answer).toMatchObject({ kind: "undecided", repair: null, holders: { length: 2 } });
    expect(entries).toMatchObject([{ work: { after: null } }]);
    for (const uid of units) expect(text).toContain(`- a design unit, UID ${uid}, which was abandoned`);
  }, 90_000);

  it("offers none for a split whose history this clone lacks, and says what is missing", async () => {
    const h = await splitFixture();
    await h.git("update-ref", "-d", `refs/arc/history/work/${uidOf(h.primary)}`);
    const { answer, entries, text } = await check(await project(h, ["origin"]), "origin");
    expect(answer).toMatchObject({ kind: "split", repair: null, gaps: { length: 1 } });
    expect(entries).toMatchObject([{ work: { after: null } }]);
    expect(text).toMatch(/^No repair is offered, because a record that might change the answer is missing or cannot be read\.\nMissing or unreadable: The map of the split that retired design unit origin cannot be read\. /mu);
  }, 120_000);
});

describe("the records as one read", () => {
  it("exits 1 with the reason and the repair when no design unit's record can be read, since the name may be any of theirs", async () => {
    const h = await nameFixture(), f = await project(h, ["origin"]);
    await h.plant(h.primary.reference, "family-unreadable");
    const text = await readSessionCli(f.root, ["direction", "check", "gone"]), json = await readSessionCli(f.root, ["direction", "check", "gone", "--json"]);
    const result = assertSchemaAccepts(NameCheckResultSchema, JSON.parse(json.stdout));
    if (result.state !== "refused") throw new Error("Expected a refusal");
    expect(result).toMatchObject({ code: "namespace-corrupt", reason: expect.stringMatching(/\S/u) as string });
    expect([text.exitCode, json.exitCode, text.stdout, text.stderr]).toEqual([1, 1, "", `Error [namespace-corrupt]: ${result.reason} ${result.remedy.text}\n`]);
  }, 90_000);

  it("looks at one state of the store for the name and for the order", async () => {
    const h = await nameFixture();
    await h.abandon(await h.seedMeta("asked"));
    const f = await project(h, ["asked"]), traceFile = join(f.root, ".git", "check-trace.json");
    expect((await readSessionCli(f.root, ["direction", "check", "asked"], { traceFile })).exitCode).toBe(0);
    expect(tipListings(await readGitTrace(traceFile))).toHaveLength(1);
  }, 90_000);

  it("refuses in its own result when the store moves while it reads", async () => {
    const f = await project(await nameFixture(), ["origin"]);
    session.beforeClose = () => moveReadStore(f.root, f.exec, "default");
    const { stdout, exitCode } = await readSessionCli(f.root, ["direction", "check", "origin", "--json"]).finally(() => { session.beforeClose = undefined; });
    expect(exitCode).toBe(1);
    expect(assertSchemaAccepts(NameCheckResultSchema, JSON.parse(stdout))).toMatchObject({ mode: "direction-check", state: "refused", code: "store-moved", remedy: { text: expect.any(String) as string } });
  }, 90_000);
});
