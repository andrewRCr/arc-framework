/** one list holds every term of a grant, whichever work it is for, and what a change to each does */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AUTONOMY_COORDINATES, GRANT_MEMBERS_NO_TERM, GRANT_TERMS } from "../../../../src/lib/autonomy/terms.js";
import { AutonomyGrantSchema, EntryGrantSchema } from "../../../../src/lib/store/kinds/autonomy/index.js";
import { wholeEntryGrant, wholeGrant } from "../../../fixtures/autonomy-grant.js";

/** the path to each value the schema stores, with objects followed down to what they hold */
function storedMembers(schema: z.ZodType, path: readonly string[] = []): string[][] {
  return schema instanceof z.ZodObject
    ? Object.entries(schema.shape).flatMap(([member, held]) => storedMembers(held as z.ZodType, [...path, member])) : [[...path]];
}

/** a copy of a whole grant that differs from it in one stored value */
function changedAt<Grant>(whole: Grant, path: readonly string[]): Grant {
  const grant = structuredClone(whole);
  let at = grant as Record<string, unknown>;
  for (const member of path.slice(0, -1)) at = at[member] as Record<string, unknown>;
  at[path.at(-1) ?? ""] = "changed";
  return grant;
}

describe("the terms of a grant", () => {
  it.each([
    { of: "an Errand", grant: wholeGrant(), members: storedMembers(AutonomyGrantSchema) },
    { of: "a queue entry", grant: wholeEntryGrant(), members: storedMembers(EntryGrantSchema) },
  ])("cover every member that the grant of $of stores, or name it as no term", ({ grant, members }) => {
    const named: readonly string[] = GRANT_MEMBERS_NO_TERM;
    const covered = members.map(path => {
      const changed = changedAt(grant, path);
      const terms = GRANT_TERMS.filter(({ read }) => JSON.stringify(read(changed)) !== JSON.stringify(read(grant))).map(({ name }) => name);
      const noTerm = path.some((_, depth) => named.includes(path.slice(0, depth + 1).join(".")));
      return { member: path.join("."), by: noTerm ? [...terms, "no term"] : terms };
    });
    expect(members.length).toBeGreaterThan(15);
    expect(covered.filter(({ by }) => by.length !== 1)).toEqual([]);
    expect(GRANT_TERMS.filter(({ name }) => !covered.some(({ by }) => by[0] === name))).toEqual([]);
  });
  it("are read from an Errand's grant, and say what a change to each does", () => {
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
  it("give the names a suspension takes, with the two settings that suspend as well. stored logs hold these names", () => {
    expect(AUTONOMY_COORDINATES).toEqual(["owner", "concern", "publication", "review-sources", "ceiling", "protection"]);
  });
  it("are read from a queue entry's grant, under the same names and with the same effects", () => {
    const { source, coordinates } = wholeEntryGrant(), grants = [wholeGrant(), wholeEntryGrant()];
    const [errand, entry] = grants.map(grant => Object.fromEntries(GRANT_TERMS.map(({ name, read }) => [name, read(grant)])));
    expect(entry).toEqual({ ...errand, work: { entries: source }, concern: { text: coordinates.concern.text }, plan: null,
      publication: { repository: "example/project", baseBranch: "main", changeRequest: null } });
  });
});
