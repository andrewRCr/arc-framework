/** the installed direction guidance explains the full order and what changes it */
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

async function guidance(root: URL, path: string): Promise<string> {
  return (await readFile(new URL(path, root), "utf8")).replace(/\s+/gu, " ");
}

const planning = "reference/strategies/arc/strategy-planning-module.md";

describe.each([
  { name: "shipped", root: new URL("../../arc/", import.meta.url), quick: "reference/QUICK-REFERENCE.template.md" },
  { name: "checkout", root: new URL("../../../../.arc/", import.meta.url), quick: "reference/QUICK-REFERENCE.md" },
])("$name direction guidance", ({ root, quick }) => {
  it.each([
    "system/methods/discover-next-work.md",
    "reference/strategies/arc/strategy-concurrent-work.md",
  ])("reads the full order before choosing when %s sees a cut group", async path => {
    expect(await guidance(root, path)).toMatch(/`1 more entry` or `N more entries`[^.]*read `arc direction`/u);
  });

  it("illustrates an orchard project with an outcome and entries inside and outside it", async () => {
    const text = await guidance(root, planning);
    expect(text).toMatch(/## Orchard irrigation ready before summer - _Id:_ `[0-9a-f]{8}` - _Why here:_ .+? - _By:_ `\d{4}-\d{2}-\d{2}` - _Done when:_ .+? ### Install drip lines along the west rows - _Id:_ `[0-9a-f]{8}` - _Work:_ `west-row-irrigation` - _Why here:_ .+? ## No outcome ### Label the tool shed shelves - _Id:_ `[0-9a-f]{8}` - _Why here:_/u);
  });

  it("explains confirmation and which edits and removals a merge keeps", async () => {
    const text = await guidance(root, planning);
    expect.soft(text).toMatch(/added, moved or removed sets it unless it reads `unconfirmed`, which only a confirmation clears/u);
    expect.soft(text).toMatch(/A merge keeps each item that neither copy removed\. An edit survives a removal, and a removal wins over a move alone/u);
  });

  it("explains that tidy covers all delivered entries and a landing covers the delivered entries naming its unit", async () => {
    for (const path of [planning, quick]) {
      const text = (await guidance(root, path)).replaceAll(" # ", " ");
      expect.soft(text).toMatch(/each entry that names (?:the|that) (?:shipped )?unit[^.]*every (?:design )?unit[^.]*has shipped/u);
      expect.soft(text).toMatch(/each entry whose named design units have all shipped/u);
    }
  });

  it("points to JSON for an outcome's reason", async () => {
    expect(await guidance(root, quick)).toMatch(/`arc direction --json` also gives each outcome.s reason, which the text form leaves out/u);
  });
});

it("records the scope of landing removal and tidy in the direction decision", async () => {
  const text = await guidance(new URL("../../../../.arc/", import.meta.url), "reference/adr/adr-059-keep-direction-as-an-authored-order.md");
  expect.soft(text).toMatch(/each entry that names that unit[^.]*every design unit[^.]*has shipped/u);
  expect.soft(text).toMatch(/`arc direction tidy` removes every entry whose named design units have all shipped/u);
});
