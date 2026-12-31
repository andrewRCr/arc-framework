/** the one list of families that the question about a person's own records covers, and all that goes by it */
import { describe, expect, it } from "vitest";
import { SlugSchema } from "../../../../src/lib/kernel/schema/slug.js";
import { FAMILY_IDS } from "../../../../src/lib/store/catalog.js";
import { PERSONAL_FAMILIES, personalChangedFamilies, personalFamilyRefs, personalRefFamily } from "../../../../src/lib/store/personal-answer.js";
import { formatPersonalHeld, PersonalHeldSchema, personalRecords } from "../../../../src/lib/store/personal-report.js";
import { FAMILY_REGISTRY } from "../../../../src/lib/store/registry.js";

const ada = SlugSchema.parse("ada");
/** every family with a ref of its own that belongs to one person, with that ref */
const owned = FAMILY_IDS.flatMap(id => {
  const { scope, ref } = FAMILY_REGISTRY[id];
  return scope === "identity" && ref !== null && "pattern" in ref ? [{ id, ref: ref.pattern.replace("<id>", ada) }] : [];
});
const held = (families: readonly string[]) => PersonalHeldSchema.safeParse({ identity: ada, families, remote: "origin", address: "host:repo", reason: "unanswered" });
/** what the notice says of these families that it holds back */
const said = (families: readonly string[]) => {
  const { success, data } = held(families);
  return success ? /own records \(([^)]*)\)/u.exec(formatPersonalHeld(data))?.[1] : undefined;
};

describe("the families that the question covers", () => {
  it("are every family that belongs to one person, so that none is sent without it", () => {
    expect(owned.map(({ id }) => id)).toContain("user-vector");
    expect([...PERSONAL_FAMILIES]).toEqual(owned.map(({ id }) => id));
    expect(personalFamilyRefs(ada)).toEqual(owned.map(({ ref }) => ref));
  });

  it.each(owned)("cover $id, by the ref of its owner alone", ({ id, ref }) => {
    expect(personalRefFamily(ref, ada)).toBe(id);
    expect(personalRefFamily(ref, "bea")).toBeUndefined();
    expect(personalChangedFamilies([ref, "refs/arc/project/direction"], ada)).toEqual([id]);
    expect(held([id]).success).toBe(true);
    expect(said([id])).toMatch(/^[a-z ,]+$/u);
  });

  it("leave out what is not one of a person's, which no answer decides", () => {
    expect(personalRefFamily("refs/arc/user/ada/scratch", ada)).toBeUndefined();
    expect(personalRefFamily("refs/arc/project/direction", ada)).toBeUndefined();
    expect(held(["project-vector"]).success).toBe(false);
  });
});

it("names in each text what it holds back, with the direction among a person's own records", () => {
  expect(personalRecords).toBe("your inbox, working memory, notes, queue, claims and direction, including earlier versions and deleted entries");
  expect([said(["personal"]), said(["claims"]), said(["user-vector"]), said(["personal", "claims"]), said(["personal", "user-vector"]), said(["personal", "claims", "user-vector"])]).toEqual([
    "inbox, working memory, notes and queue", "claims", "direction", "inbox, working memory, notes, queue and claims",
    "inbox, working memory, notes, queue and direction", "inbox, working memory, notes, queue, claims and direction"]);
});
