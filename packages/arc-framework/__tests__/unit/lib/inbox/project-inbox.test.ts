/** the project inbox as its view reads it: each entry's status or why it is set apart, its age and its opening, and what the read costs */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { ProjectInboxResultSchema, readProjectInbox, type ProjectEntry } from "../../../../src/lib/inbox/project-inbox.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { resolveArcPath } from "../../../../src/lib/layout/index.js";
import { writeMetaState } from "../../../../src/lib/store/kinds/meta/writers.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed, listedEntry, moveRequest, saveLateEdit } from "../../../helpers/inbox-route.js";
import { countReads, inPrimaryCheckout } from "../../../helpers/inbox-triage.js";
import { partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { success, update } from "../../../helpers/store/suite-tools.js";
import { makeTempRoot } from "../../../helpers/temp-repo.js";

type Harness = ReturnType<typeof createInboxHarness>;
const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc", D = "dddddddd", E = "eeeeeeee";

/** an entry with these fields beside its ID; `Created` is there unless it is left out by name */
function withFields(id: string, fields: Record<string, string>, prose = "Prose"): string {
  const { Created = "2026-01-01", ...rest } = fields, lines = Object.entries({ ...(Created === "" ? {} : { Created }), ...rest });
  return `### **Entry ${id}**\n${lines.map(([name, value]) => `- _${name}:_ ${name === "Waits on" ? value : `\`${value}\``}\n`).join("")}- _Id:_ \`${id}\`\n\n${prose}`;
}

/** the view's read of a context, checked against its published schema */
async function view(context: InboxContext, reviewAfterDays = 90) {
  const result = assertSchemaAccepts(ProjectInboxResultSchema, JSON.parse(JSON.stringify(await readProjectInbox({ reviewAfterDays }, context))));
  if (result.state !== "listed") throw new Error(`${result.code}: ${result.reason}`);
  return result;
}

const judged = (entry: ProjectEntry): unknown => "status" in entry ? entry.status : entry.setApart;

/** move an entry out of the project inbox, then bring its source back as an edit made from the older copy leaves it */
async function survive(h: Harness, to: string, id = A): Promise<void> {
  const saved = success(await h.context.store.read({ reference: h.fixture.reference("project-inbox/inbox") }));
  expect(await routeEntry(await moveRequest(h.context, "project", id, to, to === "personal" ? { section: "Errand" } : {}), h.context)).toMatchObject({ state: "routed" });
  await saveLateEdit(h.context.store, saved, content => content.replace(`\`${id}\`\n\nProse`, `\`${id}\`\n\nLate edit`));
}

describe("an entry", () => {
  it("has its status, with its wait and what each name on it was found to be", async () => {
    const h = createInboxHarness(), unit = (await h.workUnit()).reference.owner.name;
    await h.inbox("project", [withFields(A, { Kind: "Fix" }), withFields(B, { Kind: "Improve", "Waits on": `the split (\`${unit}\`) and \`2026-01-01\`` }),
      withFields(C, { Kind: "Decide" }), withFields(D, { "Waits on": "a reply" }), withFields(E, { "Waits on": "`2026-01-01`" })].join("\n\n"));
    const { entries } = await view(h.context);
    expect(entries.map(row => [row.id, judged(row)])).toEqual([[A, "ready"], [B, "waiting"], [C, "needs-decision"], [D, "needs-look"], [E, "ready"]]);
    expect(entries.map(({ wait }) => wait)).toEqual([null,
      { line: `the split (\`${unit}\`) and \`2026-01-01\``, values: [{ value: unit, kind: "name", state: "open", found: [{ type: "work-unit", name: unit }], reason: "is an open design unit" },
        { value: "2026-01-01", kind: "date", state: "over", found: [], reason: "is past" }] },
      null, { line: "a reply", values: [] }, { line: "`2026-01-01`", values: [expect.objectContaining({ state: "over" })] }]);
  });

  it("keeps every field the plain listing gives it, in the list's order", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [withFields(C, { Kind: "Decide" }), withFields(A, { Hold: "true" }), withFields(B, {})].join("\n\n"));
    await survive(h, "personal");
    const plain = await listed(h.context, "project"), { entries } = await view(h.context);
    expect(plain.map(({ survivor }) => survivor)).toContainEqual({ home: { list: "personal", identity: "test-user", section: "Errand" } });
    expect(entries).toHaveLength(3);
    expect(entries).toEqual(plain.map(row => expect.objectContaining(row)));
  });

  it("has the first sentence of its opening, or null", async () => {
    const h = createInboxHarness();
    await h.inbox("project", `${withFields(A, {}, "A close loses the edit. It happens rarely.")}\n\n${withFields(B, {}, "- _Observation:_ a list")}`);
    expect((await view(h.context)).entries.map(({ opening }) => opening)).toEqual(["A close loses the edit.", null]);
  });
});

describe("an entry set apart has no status, and says why", () => {
  it("when a partial Errand open in this clone works on it", async () => {
    const h = createInboxHarness(); await h.inbox("project", `${withFields(A, {})}\n\n${withFields(B, {})}`);
    const { version } = await listedEntry(h.context, "project", A);
    const { entries } = await view(await inPrimaryCheckout(h.context, partialErrandMarker("tidy", { originEntry: `project:${A}`, originEntryVersion: version })));
    expect(entries.map(judged)).toEqual([[{ kind: "in-flight", errand: "tidy" }], "ready"]);
    expect(entries[0]).not.toHaveProperty("status");
  });

  it("when it has an open conflict", async () => {
    const h = createInboxHarness(), saved = await h.inbox("project", `${withFields(A, {})}\n\n${withFields(B, {})}`);
    for (const side of ["Local", "Incoming"]) await saveLateEdit(h.context.store, saved, content => content.replace(`Entry ${A}`, `${side} title`));
    expect((await view(h.context)).entries.map(judged)).toEqual([[{ kind: "conflict", reason: expect.stringContaining("unresolved conflict") }], "ready"]);
  });

  it.each([{ state: "Active" as const, apart: true }, { state: "Integrating" as const, apart: false }])("when it was edited after it moved to a design unit that is $state: $apart", async ({ state, apart }) => {
    const h = createInboxHarness(); await h.inbox("project", withFields(A, {}));
    const unit = await h.workUnit(), { name } = unit.reference.owner; await survive(h, name);
    const stored = success(await h.context.store.read({ reference: unit.reference }));
    success(await h.context.store.write(update(h.fixture, stored, writeMetaState(stored.content, state))));
    const [plain] = await listed(h.context, "project"), [row] = (await view(h.context)).entries;
    expect(row === undefined ? null : judged(row)).toEqual(apart ? [{ kind: "survivor", home: expect.objectContaining({ state: "open", type: "work-unit", name }) }] : "ready");
    expect(row?.survivor).toEqual(plain?.survivor);
    expect(row?.survivor === undefined).toBe(!apart);
  });
});

describe("a review is due", () => {
  const previousTimeZone = process.env.TZ;
  beforeAll(() => { process.env.TZ = "America/Chicago"; });
  afterAll(() => { if (previousTimeZone === undefined) delete process.env.TZ; else process.env.TZ = previousTimeZone; });

  it.each([
    ["by the last answer", { Created: "2025-01-01", Reviewed: "2026-01-23" }, 9, false], ["on the day the period ends", { Created: "2025-01-01", Reviewed: "2026-01-22" }, 10, true],
    ["by capture when nobody has answered", { Created: "2026-01-22" }, 10, true], ["by capture, not before the period ends", { Created: "2026-01-23" }, 9, false],
    ["by capture when the last answer is no date", { Created: "2026-01-23", Reviewed: "last spring" }, 9, false], ["by capture when no calendar has the last answer", { Created: "2026-01-22", Reviewed: "2026-02-30" }, 10, true],
    ["at once when nothing dates it", { Created: "" }, null, true], ["not for a day still to come", { Created: "2026-03-01" }, 0, false],
  ])("%s", async (_case, fields, ageDays, due) => {
    const h = createInboxHarness(); await h.inbox("project", withFields(A, fields));
    // still 2026-02-01 in US Central, and already 2026-02-02 in UTC
    expect((await view({ ...h.context, now: () => new Date("2026-02-02T05:59:00Z") }, 10)).entries).toEqual([expect.objectContaining({ ageDays, due })]);
  });
});

it("names a malformed entry as the plain listing does, and warns when the marker cannot be read", async () => {
  const h = createInboxHarness(); await h.inbox("project", `${entry(A)}\n\n${entry(B, "Broken").replace("2026-01-01", "soon")}`);
  const context = await inPrimaryCheckout(h.context, partialErrandMarker("tidy")), plain = await listInbox({ list: "project" }, h.context);
  await writeFile(resolveWorktreeMarkerPath(context.checkout?.root ?? ""), "{ damaged");
  const { malformed, warnings, entries } = await view(context);
  expect(malformed).toEqual("malformed" in plain ? plain.malformed : null);
  expect(malformed).toMatchObject([{ id: B }]);
  expect(entries).toMatchObject([{ id: A, status: "ready" }]);
  expect(warnings).toEqual([{ code: "partial-errand-unread", reason: expect.stringContaining("may hold one of these entries") }]);
});

it("refuses what the plain listing refuses, in the same words", async () => {
  const h = createInboxHarness(); await h.inbox("project", withFields(A, {}));
  const refusal = { code: "refused", class: "terminal", message: "Down", condition: "The store is down.", remedy: { text: "Restore it." } } as const;
  const down: typeof h.context.store = Object.create(h.context.store);
  down.version = async () => ({ status: "refused", refusal });
  for (const context of [{ ...h.context, identity: "" }, { ...h.context, store: down }]) {
    const plain = await listInbox({ list: "project" }, context);
    expect(plain).toMatchObject({ state: "refused" });
    expect(await readProjectInbox({ reviewAfterDays: 90 }, context)).toEqual(plain);
  }
});

describe("what the view reads", () => {
  const LISTING = ["list personal/routing-receipt", "list project-inbox/inbox", "list project-inbox/routing-receipt"];

  it("is no more than the plain listing while no entry waits on a name or an ID", async () => {
    const h = createInboxHarness(); await h.workUnit();
    await h.inbox("project", [withFields(A, { Kind: "Fix" }), withFields(B, { "Waits on": "`2026-03-01`" }), withFields(C, { "Waits on": "a reply" }), withFields(D, { "Waits on": "`a reply`" }), withFields(E, { Kind: "Decide" })].join("\n\n"));
    const plain = countReads(h.context.store), viewed = countReads(h.context.store);
    await listed({ ...h.context, store: plain.store }, "project");
    await view({ ...h.context, store: viewed.store });
    expect([...viewed.reads].sort()).toEqual(LISTING);
    expect([...plain.reads].sort()).toEqual(LISTING);
  });

  it("is open work once, however many entries wait on names and IDs or came back from a move", async () => {
    const h = createInboxHarness(), unit = await h.workUnit(), { name } = unit.reference.owner; await h.workUnit("done", "test-user", "completed");
    await h.inbox("project", [withFields(A, {}), withFields(B, { "Waits on": `\`${name}\` and \`gone-unit\`` }), withFields(C, { "Waits on": `\`${name}\`` }), withFields(D, { "Waits on": `\`${B}\`` }), withFields(E, { "Waits on": "`99999999`" })].join("\n\n"));
    await survive(h, name);
    const { store, reads } = countReads(h.context.store), { entries } = await view({ ...h.context, store });
    expect(entries.map(row => typeof judged(row) === "string" ? judged(row) : "set apart").sort()).toEqual(["needs-look", "set apart", "waiting", "waiting", "waiting"]);
    expect([...reads].sort()).toEqual([...LISTING, "openWork ", "read personal/inbox of test-user", `read work-item/meta of ${name}`].sort());
  });

  it("leaves out what only entries outside the narrowing need", async () => {
    const h = createInboxHarness(), { name } = (await h.workUnit()).reference.owner;
    await h.inbox("project", `${withFields(A, { Kind: "Fix" })}\n\n${withFields(B, { Kind: "Improve", "Waits on": `\`${name}\`` })}`);
    const { store, reads } = countReads(h.context.store);
    expect(await readProjectInbox({ reviewAfterDays: 90, kind: "Fix" }, { ...h.context, store })).toMatchObject({ entries: [{ id: A }] });
    expect([...reads].sort()).toEqual(LISTING);
  });

  it("is the primary checkout's marker once, and not at all while the inbox is empty", async () => {
    const h = createInboxHarness(), { name } = (await h.workUnit()).reference.owner, primary = await makeTempRoot("arc-view-");
    onTestFinished(() => rm(primary, { recursive: true, force: true }));
    await mkdir(join(primary, resolveArcPath({ kind: "arc-root" })), { recursive: true });
    await writeWorktreeMarker(primary, partialErrandMarker("tidy"));
    let lookups = 0;
    // no Git directory leads from this worktree to the primary checkout, so each lookup of the marker asks Git
    const context: InboxContext = { ...h.context, checkout: { root: join(primary, "elsewhere"), exec: async () => {
      lookups += 1;
      return { stdout: `worktree ${primary}\0HEAD ${"a".repeat(40)}\0branch refs/heads/main\0\0`, stderr: "" };
    } } };
    expect((await view(context)).entries).toEqual([]);
    expect(lookups).toBe(0);
    await h.inbox("project", [withFields(A, {}), withFields(B, { "Waits on": "`tidy`" }), withFields(C, { "Waits on": `\`${name}\`` })].join("\n\n"));
    expect((await view(context)).entries.map(judged)).toEqual(["ready", "waiting", "waiting"]);
    expect(lookups).toBe(1);
  });
});
