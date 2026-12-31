/** a landing, a rename and a split in a real repository change the order of the person who acts beside the project's, and leave no
 * trace of it in what others read */
import { describe, expect, it } from "vitest";
import { readDirectionHistory } from "../../src/lib/direction/history.js";
import { runStoreRename } from "../../src/lib/work-unit/verbs/rename-store.js";
import { directionConflict, entryText, fileConflicts, ownReference } from "../helpers/direction-document.js";
import { savedDirection, saveDirection } from "../helpers/direction-states.js";
import { clonesWithUnits, identifyProject, land } from "../helpers/store/direction-acts.js";
import { nameFixture, split } from "../helpers/store/direction-names.js";
import { expectNoTrace } from "../helpers/store/shared-trace.js";
import { success } from "../helpers/store/suite-tools.js";

const TITLE = "Leave the old vendor", REASON = "Their contract ends in spring", ID = "b0000001", WORDS = [ID, TITLE, REASON], TIMEOUT_MS = 90_000;
const own = (...names: string[]): string => entryText(ID, TITLE, names, `- _Why here:_ ${REASON}\n`), shared = (...names: string[]): string => entryText("a0000001", "Shared", names);
const STATES = [["readable", null], ["in conflict", /^Your own direction document was not updated\. A conflict that nobody has settled is stored in it\. [^\n]+$/u]] as const;

describe.each(STATES)("with the person's own order %s", (state, says) => {
  const lines = says === null ? [] : [expect.stringMatching(says)], left = (before: string, after: string): string => says === null ? after : before;

  it("lands, and neither a clone nor the remote has anything of it", async () => {
    const h = await clonesWithUnits(shared("one"), ["one"]), mine = ownReference("andrew");
    await saveDirection(h.a.store, () => own("one"), mine);
    if (state === "in conflict") await fileConflicts(h.a.store, directionConflict("one", ID, mine));
    expect(await land(h.a, "one")).toMatchObject({ status: "archived", warnings: lines });
    expect([await savedDirection(h.a.store), await savedDirection(h.a.store, mine)].map(text => text.trim())).toEqual(["", left(own("one").trim(), "")]);
    // the history of each document says what the landing took out of it, and why
    for (const [document, text] of [["project", shared("one")], ...says === null ? [["personal", own("one")] as const] : []] as const) {
      expect(await readDirectionHistory(h.a.store, { document, identity: "andrew" })).toMatchObject({ versions: [{ changes: [{ kind: "removed", before: text.trimEnd(), removal: { kind: "done", reason: "Shipped: one" } }] }, {}] });
    }
    await expectNoTrace(h.a.root, "andrew", WORDS);
    await expectNoTrace(h.origin, "andrew", WORDS);
    success(await h.b.store.pull());
    await expectNoTrace(h.b.root, "andrew", WORDS);
  }, TIMEOUT_MS);

  it("renames", async () => {
    const h = await clonesWithUnits(shared("source"), ["source"]), mine = ownReference("andrew");
    await saveDirection(h.a.store, () => own("source"), mine);
    if (state === "in conflict") await fileConflicts(h.a.store, directionConflict("one", ID, mine));
    expect(await runStoreRename({ store: h.a.store, cwd: h.a.root, exec: h.a.ports.exec, baseBranch: "main", identity: "andrew" }, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed", advisories: lines });
    expect([await savedDirection(h.a.store), await savedDirection(h.a.store, mine)]).toEqual([shared("target"), left(own("source"), own("target"))]);
    await expectNoTrace(h.a.root, "andrew", WORDS);
  }, TIMEOUT_MS);

  it.each([["execute", ["member-a", "member-b"]], ["extract", ["origin", "member-a"]]] as const)("splits: %s", async (kind, names) => {
    const h = await nameFixture(kind === "extract"), mine = ownReference("test-user");
    await identifyProject(h.store);
    await saveDirection(h.store, () => shared("origin"));
    await saveDirection(h.store, () => own("origin"), mine);
    if (state === "in conflict") await fileConflicts(h.store, directionConflict("one", ID, mine));
    await split(h, kind);
    expect([await savedDirection(h.store), await savedDirection(h.store, mine)]).toEqual([shared(...names), left(own("origin"), own(...names))]);
    await expectNoTrace(h.root, "test-user", WORDS);
  }, TIMEOUT_MS);
});
