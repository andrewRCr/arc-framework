/** `arc direction`'s result: when the order is due to be confirmed, what is read for it, and what refuses it */
import { describe, expect, it } from "vitest";
import { judgeConfirmation, readDirectionResult } from "../../../../src/lib/direction/result.js";
import type { Direction } from "../../../../src/lib/direction/schema.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { directionReference, entryText } from "../../../helpers/direction-document.js";
import { createProject } from "./project-fixture.js";

const TODAY = "2026-12-30", NOON = new Date(2026, 11, 30, 12);
const confirmed = (orderConfirmed: string | null): Direction => ({ kind: "readable", version: "v1:document", orderConfirmed, flags: [], groups: [], unnamed: { running: [], ready: 0 } });
const refusal = { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "It is damaged.", remedy: { text: "Repair it." } } as const;

/** a store that counts its listings */
function counted(project: ReturnType<typeof createProject>, change: Partial<Store> = {}) {
  const listed: string[] = [], store = Object.assign(Object.create(project.store) as Store, { list: (input: Parameters<Store["list"]>[0]) => { listed.push(input.family); return project.store.list(input); } }, change);
  return { store, listed };
}

describe("whether the order is due to be confirmed", () => {
  it.each([
    { date: "2026-12-01", due: { due: false } }, { date: "2026-11-30", due: { due: true, reason: "age" } }, { date: "2020-01-01", due: { due: true, reason: "age" } },
    { date: TODAY, due: { due: false } }, { date: "2027-06-01", due: { due: false } },
    { date: "unconfirmed", due: { due: true, reason: "unconfirmed" } }, { date: null, due: { due: true, reason: "undated" } },
  ])("answers $due for $date, from the thirtieth day on", ({ date, due }) => {
    expect(judgeConfirmation(confirmed(date), TODAY)).toEqual(due);
  });

  it("counts whole days, also over a change of the clock", () => {
    expect(judgeConfirmation(confirmed("2026-03-01"), "2026-03-30")).toEqual({ due: false });
    expect(judgeConfirmation(confirmed("2026-03-01"), "2026-03-31")).toEqual({ due: true, reason: "age" });
  });

  it("is never due while nobody has written an order", () => {
    expect(judgeConfirmation({ kind: "absent" }, TODAY)).toEqual({ due: false });
  });
});

describe("the whole order", () => {
  it("is worked out from the stored document and the project's units, on the local day of the caller's clock", async () => {
    const project = createProject(), document = await project.seed(directionReference, `# Direction\n\n- _Order confirmed:_ \`2026-12-01\`\n\n${entryText("a0000001", "Work", ["one", "two"])}`);
    await project.add("one", "designing");
    await project.add("two", "planned", { dependsOn: ["one"] });
    const read = (now: Date) => readDirectionResult({ document: "project" }, { store: project.store, cwd: "/project", now });
    expect(await read(new Date(2026, 11, 30, 23, 59))).toMatchObject({ schemaVersion: 1, mode: "direction", state: "read", confirmation: { due: false },
      direction: { kind: "readable", version: document.version, groups: [{ entries: [{ label: "now", names: [{ state: { kind: "in-design" } }, { state: { kind: "waiting", unmet: ["one"] } }] }] }] } });
    expect(await read(new Date(2026, 11, 31, 0, 1))).toMatchObject({ confirmation: { due: true, reason: "age" } });
  });

  it("is absent when nobody has written it, without listing a unit, and when it holds no item", async () => {
    const project = createProject(), { store, listed } = counted(project), absent = { schemaVersion: 1, mode: "direction", state: "read", direction: { kind: "absent" }, confirmation: { due: false } };
    expect(await readDirectionResult({ document: "project" }, { store, cwd: "/project", now: NOON })).toEqual(absent);
    expect(listed).toEqual([]);
    await project.seed(directionReference, "# Direction\n\n- _Order confirmed:_ `unconfirmed`\n\n## No outcome\n");
    const broken = counted(project, { list: async () => ({ status: "refused", refusal }) });
    expect(await readDirectionResult({ document: "project" }, { store: broken.store, cwd: "/project", now: NOON })).toEqual(absent);
    expect(await readDirectionResult({ document: "project" }, { store, cwd: "/project", now: NOON })).toEqual(absent);
    expect(listed).toEqual([]);
  });

  it("counts as never confirmed when its stored date cannot be read", async () => {
    const project = createProject(), document = await project.seed(directionReference, entryText("a0000001", "Work"));
    const { store } = counted(project, { read: async () => ({ status: "ok", result: { ...document, content: `- _Order confirmed:_ soon\n\n${document.content}` } }) });
    expect(await readDirectionResult({ document: "project" }, { store, cwd: "/project", now: NOON })).toMatchObject({ state: "read", confirmation: { due: true, reason: "undated" },
      direction: { kind: "readable", orderConfirmed: null, groups: [{ entries: [{ title: "Work" }] }] } });
  });

  it("lists the units' metas and no design, whose text it does not show", async () => {
    const project = createProject(), kinds: unknown[] = [];
    await project.seed(directionReference, entryText("a0000001", "Work", ["one"]));
    await project.add("one", "planned");
    const { store } = counted(project, { list: input => { kinds.push(input.kind); return project.store.list(input); } });
    expect(await readDirectionResult({ document: "project" }, { store, cwd: "/project", now: NOON })).toMatchObject({ state: "read" });
    expect(kinds).toEqual(["work-item/meta"]);
  });

  it("refuses with the reason and the repair when the document or the units cannot be read", async () => {
    const project = createProject(), refused = { schemaVersion: 1, mode: "direction", state: "refused", reason: refusal.condition, remedy: refusal.remedy };
    await project.seed(directionReference, entryText("a0000001", "Work"));
    expect(await readDirectionResult({ document: "project" }, { store: counted(project, { read: async () => ({ status: "refused", refusal }) }).store, cwd: "/project", now: NOON })).toEqual({ ...refused, code: "direction-unreadable" });
    expect(await readDirectionResult({ document: "project" }, { store: counted(project, { list: async () => ({ status: "refused", refusal }) }).store, cwd: "/project", now: NOON })).toEqual({ ...refused, code: "namespace-corrupt" });
  });
});
