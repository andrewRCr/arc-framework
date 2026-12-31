/** renames whose old name another unit has or had, in one repository and from two clones, and what each does to the project's order */
import { describe, expect, it } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { runStoreRename } from "../../src/lib/work-unit/verbs/rename-store.js";
import { entryText } from "../helpers/direction-document.js";
import { breakAfterAct, savedDirection, saveDirection } from "../helpers/direction-states.js";
import { raceWrites } from "../helpers/inbox-race.js";
import { clonesWithUnits, makeUnit, unitId, type Clone } from "../helpers/store/direction-acts.js";
import { success } from "../helpers/store/suite-tools.js";

const OLD = entryText("a0000001", "Named", ["first", "source"]), NEW = OLD.replace("`source`", "`target`"), OTHER = entryText("a0000002", "Other", ["source-two"]), TIMEOUT_MS = 60_000;
const DOUBT = /^The project's direction document was not updated\. [^\n]*`source`[^\n]*`arc direction check source`[^\n]*$/u;
const completed = (quarter: string) => ({ kind: "completed", quarter: ArchiveQuarterSchema.parse(quarter) }) as const;

async function rename({ root, ports, store: own }: Clone, operand: string, store: Store = own, targetSlug = "target"): Promise<readonly string[]> {
  const result = await runStoreRename({ store, cwd: root, exec: ports.exec, baseBranch: "main" }, { operand, targetSlug });
  if (result.status !== "renamed") throw new Error(JSON.stringify(result));
  return result.advisories ?? [];
}

it("puts the new name in, which the other clone then gets", async () => {
  const h = await clonesWithUnits(OLD + OTHER, ["source"]);
  expect(await rename(h.a, "source")).toEqual([]);
  success(await h.a.store.push());
  success(await h.b.store.pull());
  for (const { store } of [h.a, h.b]) expect(await savedDirection(store)).toBe(NEW + OTHER);
}, TIMEOUT_MS);

it("keeps what another session wrote between the rename's look at the document and its write", async () => {
  const h = await clonesWithUnits(OLD + OTHER, ["source"]);
  // the first write is the rename's own
  const raced = raceWrites(h.a.store, { on: "every", rival: async attempt => { if (attempt === 2) await saveDirection(createRefStore(h.a.ports), text => text.replace("### Other", "### Another")); } });
  expect(await rename(h.a, "source", raced.store)).toEqual([]);
  expect(await savedDirection(h.a.store)).toBe(NEW + OTHER.replace("### Other", "### Another"));
  expect(raced.writes.map(({ landed }) => landed)).toEqual([true, false, true]);
}, TIMEOUT_MS);

describe("an old name that another unit has too", () => {
  it("is left where it stands when that one is open, made in another clone at the same time", async () => {
    const h = await clonesWithUnits(OTHER, []), mine = await makeUnit(h.a.store, "source", { kind: "backlog", commitment: "planned" });
    await makeUnit(h.b.store, "source", { kind: "backlog", commitment: "planned" });
    await saveDirection(h.a.store, () => OLD);
    success(await h.b.store.push());
    success(await h.a.store.pull());
    expect(await rename(h.a, unitId(mine))).toContainEqual(expect.stringMatching(DOUBT));
    expect(await savedDirection(h.a.store)).toBe(OLD);
  }, TIMEOUT_MS);

  it("is left where it stands when that one arrives before the rename is resumed", async () => {
    const h = await clonesWithUnits(OTHER, []), mine = await makeUnit(h.a.store, "source", { kind: "backlog", commitment: "planned" });
    await makeUnit(h.b.store, "source", { kind: "backlog", commitment: "planned" });
    await saveDirection(h.a.store, () => OLD);
    expect(await rename(h.a, "source", breakAfterAct(h.a.store, "batch"))).toEqual([expect.stringContaining("bad object")]);
    success(await h.b.store.push());
    success(await h.a.store.pull());
    expect(await rename(h.a, unitId(mine))).toContainEqual(expect.stringMatching(DOUBT));
    expect(await savedDirection(h.a.store)).toBe(OLD);
  }, TIMEOUT_MS);

  it("is left where it stands when both have shipped and that one did so later", async () => {
    const h = await clonesWithUnits(OLD, []), earlier = await makeUnit(h.a.store, "source", completed("2026-q1"));
    await makeUnit(h.a.store, "source", completed("2026-q3"));
    expect(await rename(h.a, unitId(earlier))).toContainEqual(expect.stringMatching(DOUBT));
    expect(await savedDirection(h.a.store)).toBe(OLD);
  }, TIMEOUT_MS);

  it("is replaced when that one gave the name up before, in another clone", async () => {
    const h = await clonesWithUnits(OLD, []), mine = await makeUnit(h.a.store, "source", { kind: "backlog", commitment: "planned" });
    await makeUnit(h.b.store, "source", { kind: "backlog", commitment: "planned" });
    await rename(h.b, "source", undefined, "renamed-before");
    // the name the other clone's rename put in would leave nothing here to change
    await saveDirection(h.b.store, () => OLD);
    success(await h.b.store.push());
    success(await h.a.store.pull());
    expect((await rename(h.a, unitId(mine))).filter(line => line.includes("direction"))).toEqual([]);
    expect(await savedDirection(h.a.store)).toBe(NEW);
  }, TIMEOUT_MS);

  it.each(["at once", "when it is resumed"])("is replaced %s when that one has shipped and the renamed one is open", async when => {
    const h = await clonesWithUnits(OLD, []);
    await makeUnit(h.a.store, "source", completed("2026-q1"));
    const open = await makeUnit(h.a.store, "source");
    if (when === "when it is resumed") {
      expect(await rename(h.a, unitId(open), breakAfterAct(h.a.store, "batch"))).toContainEqual(expect.stringContaining("bad object"));
      expect(await savedDirection(h.a.store)).toBe(OLD);
    }
    expect((await rename(h.a, unitId(open))).filter(line => line.includes("direction"))).toEqual([]);
    expect(await savedDirection(h.a.store)).toBe(NEW);
  }, TIMEOUT_MS);
});
