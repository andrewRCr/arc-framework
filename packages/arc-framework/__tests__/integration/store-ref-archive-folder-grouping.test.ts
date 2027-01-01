import { expect, it, vi } from "vitest";

import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { success } from "../helpers/store/suite-tools.js";

const quarter = "2026-q4";
const archive = `refs/arc/archive/${quarter}`;

async function folderComparisons(folderCount: number): Promise<number> {
  const fixture = await createRefFixture();
  const entries = Array.from({ length: folderCount }, (_, index) => {
    const name = `scan-bound-${index}`;
    const sequence = String(index + 1).padStart(2, "0");
    const root = `${sequence}_${name}`;
    const uid = `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
    return [
      { path: `${root}/metadata-${uid}.json`, content: JSON.stringify({
        formatVersion: 1, slug: name, formats: {},
        primary: { role: "work-item/meta", placement: { kind: "completed", quarter } },
      }) },
      { path: `${root}/meta-${name}.md`, content: fixture.content(fixture.reference("work-item/meta", name)) },
    ];
  }).flat();
  await plantRef(fixture.root, archive, [...entries, { path: "stray.md", content: "Outside an owner folder.\n" }]);

  const startsWith = String.prototype.startsWith;
  let comparisons = 0;
  // count only comparisons against the fixture's archive-folder prefixes
  const observer = vi.spyOn(String.prototype, "startsWith").mockImplementation(function (this: string, prefix, position) {
    if (/^\d+_scan-bound-\d+\/$/u.test(prefix)) comparisons += 1;
    return startsWith.call(this, prefix, position);
  });
  const listing = success(await fixture.store.list({ family: "work-item", kind: "work-item/meta" })
    .finally(() => observer.mockRestore()));
  expect(listing).toMatchObject({ status: "complete", diagnostics: [{ kind: "malformed", key: `${archive}:stray.md` }] });
  expect(listing.status === "complete" && listing.records.length).toBe(folderCount);
  return comparisons;
}

it("keeps archive-folder prefix comparisons linear in a quarter listing", async () => {
  const small = await folderComparisons(8);
  expect(small).toBeGreaterThan(0);
  expect(await folderComparisons(16)).toBeLessThanOrEqual(2 * small);
});
