/** checking what a move observed finds each record's ref by name, however many history refs the store retains */
import { expect, it, vi } from "vitest";
import { routeEntry } from "../../src/lib/inbox/route.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness } from "../helpers/inbox-race.js";
import { listed, moveRequest } from "../helpers/inbox-route.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const captures = vi.hoisted(() => ({ kinds: new Set<string>(), retained: 0, visited: 0 }));

// every point view gets the tips it would have, in a map that counts the history refs a walk over it visits
vi.mock("../../src/lib/store/ref/view-state.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/ref/view-state.js")>();
  const isHistory = (ref: string) => ref.startsWith("refs/arc/history/");
  class CountedTips extends Map<string, string> {
    override *[Symbol.iterator](): MapIterator<[string, string]> {
      for (const tip of super.entries()) { if (isHistory(tip[0])) captures.visited += 1; yield tip; }
    }
  }
  const captureRefPointViewState: typeof original.captureRefPointViewState = (context, tips, reference) => {
    captures.kinds.add(reference.kind);
    captures.retained = Math.max(captures.retained, [...tips.keys()].filter(isHistory).length);
    return original.captureRefPointViewState(context, new CountedTips(tips.entries()), reference);
  };
  return { ...original, captureRefPointViewState };
});

it("moves an entry between two lists without walking the history of ended work", async () => {
  const h = await createInboxRaceHarness(), id = "12345678", ended = 3;
  for (let index = 0; index < ended; index += 1) {
    const unit = await h.workUnit(`ended-${index}`);
    success(await h.context.store.write({ ...recordPut(unit, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }), provenance: testProvenance }));
  }
  const home = (await h.workUnit("open-home")).reference.owner.name;
  await h.inbox("project", entry(id));
  captures.kinds.clear();
  captures.visited = 0;
  expect(await routeEntry(await moveRequest(h.context, "project", id, home), h.context)).toMatchObject({ state: "routed" });
  expect((await listed(h.context, home)).map(row => row.id)).toEqual([id]);
  expect([...captures.kinds]).toEqual(expect.arrayContaining(["project-inbox/inbox", "work-item/meta"]));
  expect(captures.retained).toBeGreaterThanOrEqual(ended);
  expect(captures.visited).toBe(0);
}, timeLimit("derived147790ms"));
