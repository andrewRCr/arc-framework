/** which overlaps are new to a run's log, and the one break-out that names them */
import { describe, expect, it } from "vitest";
import { findNewOverlaps, stopForOverlaps } from "../../../../src/lib/autonomy/overlap-stop.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { StoredUidSchema } from "../../../../src/lib/store/identity.js";
import { addAutonomyEntry, type AutonomyEntry, type AutonomyStop, type WorkOverlap } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, commit, ENTRIES, logOf, strangeEntry, withEntry } from "../../../fixtures/autonomy-log.js";

const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const;
const work = (workItem: string, uid: number | null, ...paths: string[]): WorkOverlap =>
  ({ workItem: SlugSchema.parse(workItem), ...uid === null ? {} : { uid: StoredUidSchema.parse(`00000000-0000-4000-8000-${String(uid).padStart(12, "0")}`) }, paths });
const stopOver = (...overlap: WorkOverlap[]): AutonomyEntry => ({ ...ENTRIES.overlap, overlap });
const answered = (...overlap: WorkOverlap[]): string => logOf([FIRST, stopOver(...overlap)], [SECOND, answerTo(FIRST, "go-on")]);

describe("an overlap that was found", () => {
  const SORT = work("sort-exports", 1, "a.ts", "b.ts");
  it("is new until the break-out that names it has an answer, and then it is not, whatever that was", () => {
    expect(findNewOverlaps(null, [SORT])).toEqual([SORT]);
    expect(findNewOverlaps(logOf([FIRST, stopOver(SORT)]), [SORT])).toEqual([SORT]);
    for (const choice of ["go-on", "approve"] as const) expect(findNewOverlaps(logOf([FIRST, stopOver(SORT)], [SECOND, answerTo(FIRST, choice)]), [SORT])).toEqual([]);
    expect(findNewOverlaps(logOf([FIRST, stopOver(SORT)], [SECOND, { ...ENTRIES.end, to: FIRST }]), [SORT])).toEqual([]);
  });
  it("is new by its path, so only those that were not named are left", () => {
    expect(findNewOverlaps(answered(SORT), [work("sort-exports", 1, "a.ts", "c.ts")])).toEqual([work("sort-exports", 1, "c.ts")]);
    expect(findNewOverlaps(answered(work("sort-exports", 1, "src")), [work("sort-exports", 1, "src/a.ts")])).toHaveLength(1);
  });
  it("adds up over every stop that was answered", () => {
    const log = logOf([FIRST, stopOver(work("sort-exports", 1, "a.ts"))], [SECOND, answerTo(FIRST, "go-on")], [THIRD, stopOver(work("sort-exports", 1, "b.ts"))], ["44444444", answerTo(THIRD, "go-on")]);
    expect(findNewOverlaps(log, [SORT])).toEqual([]);
  });
  it.each<[string, WorkOverlap]>([["other work", work("name-groups", 2, "a.ts")], ["other work under the same name", work("sort-exports", 2, "a.ts")], ["work whose UID could not be found", work("sort-exports", null, "a.ts")]])(
    "is new at the same path in %s", (_what, other) => { expect(findNewOverlaps(answered(SORT), [other])).toEqual([other]); });
  it("is the same work under another name where the UID is the same, and by the name alone only where neither has one", () => {
    expect(findNewOverlaps(answered(SORT), [work("order-exports", 1, "a.ts")])).toEqual([]);
    expect(findNewOverlaps(answered(work("groom", null, "a.ts")), [work("groom", null, "a.ts"), work("route", null, "a.ts")])).toEqual([work("route", null, "a.ts")]);
  });
  it("is not settled by the answer to another stop, or to an entry this build can't read", () => {
    expect(findNewOverlaps(logOf([FIRST, stopOver(SORT)], [THIRD, ENTRIES.breakOut], [SECOND, answerTo(THIRD, "go-on")]), [SORT])).toEqual([SORT]);
    expect(findNewOverlaps(withEntry(`## Log\n\n${strangeEntry(FIRST, "{\"type\":\"overlap\"}")}`, SECOND, answerTo(FIRST, "go-on")), [SORT])).toEqual([SORT]);
  });
});

describe("the break-out for what is new", () => {
  const AT = { boundary: "commit", level: "merge-ready", head: commit("a") } as const;
  const named = (stop: AutonomyStop): readonly WorkOverlap[] => stop.kind === "break-out" ? stop.overlap ?? [] : [];
  const size = (stop: AutonomyStop) => addAutonomyEntry(null, stop, { at: new Date(), random: Math.random });
  it("names all of it in one stop where an entry holds it", () => {
    const fresh = [work("sort-exports", 1, "a.ts", "b.ts"), work("name-groups", 2, "a.ts")];
    expect(stopForOverlaps(fresh, AT)).toEqual({ type: "stop", kind: "break-out", ...AT, reason: "Other work in flight changes paths that this change touches too.", imposedBy: "arc", decision: true, overlap: fresh });
    expect(stopForOverlaps([work("name-groups", 2, "a.ts")], AT).reason).toBe("Other work in flight changes a path that this change touches too.");
  });
  it("names as many as an entry holds, counts the rest, and leaves each of them new", () => {
    const paths = Array.from({ length: 60 }, (_, index) => `src/generated/<group>/${String(index).padStart(3, "0")}.ts`), fresh = [work("sort-exports", 1, ...paths), work("name-groups", 2, "a.ts")];
    let left: readonly WorkOverlap[] = fresh, log: string | null = null;
    const seen: string[] = [];
    for (let stops = 0; left.length > 0; stops++) {
      const stop = stopForOverlaps(left, AT), here = named(stop).flatMap(one => one.paths.map(path => `${one.workItem} ${path}`)), all = left.flatMap(one => one.paths).length, id = `0000000${stops}`;
      expect(size(stop).status).toBe("added");
      if (here.length < all) {
        expect(stop.reason).toBe(`Other work in flight changes paths that this change touches too. Of these ${all} overlaps, ${here.length} are listed here. The other ${all - here.length} stop the run next, once this has its answer.`);
        // one more path would not have fitted
        const more = left.flatMap(one => one.paths.map(path => ({ ...one, paths: [path] }))).slice(0, here.length + 1);
        expect(size({ ...stop, overlap: [work("sort-exports", 1, ...more.filter(one => one.workItem === "sort-exports").flatMap(one => one.paths))] } as AutonomyStop).status).toBe("refused");
      } else expect(stop.reason).not.toContain("listed here");
      seen.push(...here);
      log = withEntry(withEntry(log, id, stop), `a000000${stops}`, answerTo(id, "go-on"));
      left = findNewOverlaps(log, fresh);
    }
    expect(seen).toEqual([...paths.map(path => `sort-exports ${path}`), "name-groups a.ts"]);
  });
  it("is thrown for a path that no entry can hold, and never left out", () => {
    const long = `${"deep/".repeat(400)}a.ts`;
    expect(() => stopForOverlaps([work("sort-exports", 1, long)], AT)).toThrow(/is too long for an entry of the run's log/u);
    expect(named(stopForOverlaps([work("sort-exports", 1, "a.ts", long)], AT))).toEqual([work("sort-exports", 1, "a.ts")]);
  });
});
