/** one list holds every term of a grant, and what a change to each does */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GRANT_MEMBERS_NO_TERM, GRANT_TERMS } from "../../../../src/lib/autonomy/terms.js";
import { AutonomyGrantSchema, type AutonomyGrant } from "../../../../src/lib/store/kinds/autonomy/index.js";
import { wholeGrant } from "../../../fixtures/autonomy-grant.js";

/** the path to each value the schema stores, with objects followed down to what they hold */
function storedMembers(schema: z.ZodType, path: readonly string[] = []): string[][] {
  return schema instanceof z.ZodObject
    ? Object.entries(schema.shape).flatMap(([member, held]) => storedMembers(held as z.ZodType, [...path, member])) : [[...path]];
}

/** a grant that differs from a whole one in one stored value */
function changedAt(path: readonly string[]): AutonomyGrant {
  const grant: unknown = structuredClone(wholeGrant());
  let at = grant as Record<string, unknown>;
  for (const member of path.slice(0, -1)) at = at[member] as Record<string, unknown>;
  at[path.at(-1) ?? ""] = "changed";
  return grant as AutonomyGrant;
}

describe("the terms of a grant", () => {
  it("covers every stored member with one term, or names it as no term", () => {
    const grant = wholeGrant(), members = storedMembers(AutonomyGrantSchema), named: readonly string[] = GRANT_MEMBERS_NO_TERM;
    const covered = members.map(path => {
      const changed = changedAt(path);
      const terms = GRANT_TERMS.filter(({ read }) => JSON.stringify(read(changed)) !== JSON.stringify(read(grant))).map(({ name }) => name);
      const noTerm = path.some((_, depth) => named.includes(path.slice(0, depth + 1).join(".")));
      return { member: path.join("."), by: noTerm ? [...terms, "no term"] : terms };
    });
    expect(members.length).toBeGreaterThan(20);
    expect(covered.filter(({ by }) => by.length !== 1)).toEqual([]);
    expect(GRANT_TERMS.filter(({ name }) => !covered.some(({ by }) => by[0] === name))).toEqual([]);
  });
  it("reads each term from a grant, and says what a change to it does", () => {
    const { subject, source, coordinates, ...grant } = wholeGrant();
    expect(GRANT_TERMS.map(({ name, change, read }) => [name, change, read(wholeGrant())])).toEqual([
      ["work", "no-grant", { uid: subject.uid, claimId: subject.claimId, entries: source }],
      ["owner", "suspends", coordinates.owner],
      ["concern", "suspends", coordinates.concern],
      ["plan", "measures-run", grant.plan],
      ["acts", "fixed", ["publish", "review"]],
      ["publication", "suspends", { repository: "example/project", baseBranch: "main", changeRequest: 42 }],
      ["review-sources", "suspends", ["delegated-agent"]],
      ["chosen-review-source", "not-compared", "codex-connector"],
      ["pass-ceiling", "cap", 3],
    ]);
  });
});
