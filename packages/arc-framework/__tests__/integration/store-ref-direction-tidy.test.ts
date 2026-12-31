/** `arc direction tidy` over a store in Git: records that cannot be read, and sessions that write meanwhile */
import { describe, expect, it } from "vitest";
import { tidyDirections } from "../../src/lib/direction/tidy.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { PlantKind } from "../helpers/store/fixture-contract.js";
import { directionReference, entryText } from "../helpers/direction-document.js";
import { raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";
import { nameFixture } from "../helpers/store/direction-names.js";
import { success } from "../helpers/store/suite-tools.js";

const SHIPPED = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;

/** a real store in which `one` and `two` have shipped, with an entry for each */
async function project() {
  const h = await nameFixture(), text = entryText("a0000001", "First", ["one"]) + entryText("a0000002", "Second", ["two"]);
  // every initialized project has this record, and without it a record of the project has no generation to compare
  const identity = h.reference("project-registry/identity");
  await h.seed(identity, h.content(identity));
  for (const name of ["one", "two"]) await h.seedMeta(name, { state: "Shipped", currentWorkflow: null }, SHIPPED);
  await h.seed(directionReference, `# Direction\n\n${text}`);
  const tidy = (store: Store = h.store) => tidyDirections({ store, identity: "test-user", now: () => new Date() } satisfies InboxContext);
  return { ...h, tidy, now: async () => success(await h.store.read({ reference: directionReference })).content };
}

describe("a unit whose record cannot be read", () => {
  it.each(["unreadable", "oversized", "unknown-format-version", "malformed"] satisfies PlantKind[])("keeps the entry that names it, though an older unit of that name has shipped, when its record is %s", async fault => {
    const p = await project(), open = await p.seedMeta("one", { state: "Planning", currentWorkflow: "draft-design" });
    expect(await tidyDirectionsOf(p)).toMatchObject({ removed: [{ id: "a0000002" }], left: [{ id: "a0000001", code: "not-shipped" }] });
    await p.plant(open.reference, fault);
    const { removed, left } = await tidyDirectionsOf(p);
    expect({ removed, left: left.map(({ id }) => id) }).toEqual({ removed: [], left: ["a0000001"] });
    expect(["name-unsettled", "units-unread"]).toContain(left[0]?.code);
    expect(await p.now()).toContain("First");
  }, 90_000);

  it("keeps every entry when the names of the units themselves cannot be read, and says why", async () => {
    const p = await project(), open = await p.seedMeta("open", { state: "Planning", currentWorkflow: "draft-design" });
    await p.plant(open.reference, "family-unreadable");
    const before = await p.now(), result = await p.tidy();
    expect(await p.now()).toBe(before);
    if (result.state === "refused") throw new Error(result.reason);
    expect(result.documents).toMatchObject([{ removed: [] }, { document: "personal-direction", removed: [] }]);
    expect(result.documents.flatMap(each => each.state === "tidied" ? each.left.map(({ code }) => code) : [])).toEqual(["units-unread", "units-unread"]);
    expect(result.warnings).toMatchObject([{ code: "units-unread", reason: expect.stringMatching(/refs\/arc\/work\/\S+ cannot be parsed\. Repair /u) as string }]);
  }, 90_000);
});

async function tidyDirectionsOf({ tidy }: Awaited<ReturnType<typeof project>>) {
  const result = await tidy();
  if (result.state === "refused" || result.documents[0]?.state !== "tidied") throw new Error(JSON.stringify(result));
  return result.documents[0];
}

describe("another session that writes meanwhile", () => {
  it("keeps the entry that it has just given open work, and the rest goes", async () => {
    const p = await project(), other = p.reopen();
    await p.seedMeta("open", { state: "Planning", currentWorkflow: "draft-design" });
    const { store, writes } = raceWrites(p.store, { rival: () => saveList(other, directionReference, content => content.replace("`one`", "`one`, `open`")) });
    expect(await p.tidy(store)).toMatchObject({ documents: [{ state: "tidied", removed: [{ id: "a0000002" }], left: [{ id: "a0000001", code: "not-shipped" }] }, { document: "personal-direction" }] });
    expect(writes).toMatchObject([{ landed: false }, { landed: true, merged: [] }]);
    expect(await p.now()).toBe(`# Direction\n\n${entryText("a0000001", "First", ["one", "open"])}`);
  }, 90_000);

  it("leaves the document as it is when it changes on every try, and the same command finishes later", async () => {
    const p = await project(), other = p.reopen();
    const { store, writes } = raceWrites(p.store, { on: "every", rival: attempt => saveList(other, directionReference, content => content.replace(/^# Direction.*$/mu, `# Direction ${String(attempt)}`)) });
    expect(await p.tidy(store)).toMatchObject({ state: "settled", documents: [{ state: "not-updated", code: "version-conflict", reason: expect.stringContaining("nothing was written") as string, remedy: { text: expect.stringContaining("`arc direction tidy`") as string } }, { document: "personal-direction", state: "tidied" }] });
    expect(writes).toHaveLength(3);
    expect(await p.now()).toContain("Second");
    expect(await p.tidy()).toMatchObject({ documents: [{ state: "tidied", removed: [{ id: "a0000001" }, { id: "a0000002" }], left: [] }, { document: "personal-direction" }] });
  }, 90_000);
});
