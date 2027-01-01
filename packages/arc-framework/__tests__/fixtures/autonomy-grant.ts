/** whole grants of an Errand's work and of a queue entry, as the store keeps them */
import { AutonomyGrantSchema, EntryGrantSchema, type AutonomyGrant, type EntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";

/**
 * a grant that holds a value in every member, those that can hold none included
 * @param changes - members to replace, and `concern` or `publication` inside the coordinates as a whole
 */
export function wholeGrant(changes: Record<string, unknown> = {}): AutonomyGrant {
  return AutonomyGrantSchema.parse({
    formatVersion: 1, id: "1a2b3c4d",
    subject: { kind: "errand", slug: "tidy-imports", uid: "00000000-0000-4000-8000-000000000001", claimId: "ab".repeat(16) },
    giver: { identity: "andrew", at: "2026-12-23T00:00:00.000Z", relayed: true },
    level: "merge-ready", acts: ["publish", "review"],
    confirmation: { id: `sha256:${"c".repeat(64)}`, text: "Run tidy-imports to its merge ask?" },
    plan: "Sort each file's imports with the linter's own fix.",
    source: [{ entry: "5e6f7a8b", version: "v1:0123456789abcdef" }],
    spanStart: "d".repeat(40), passCeiling: 3, chosenReviewSource: "codex-connector",
    coordinates: {
      owner: "andrew",
      concern: { text: "Imports are unsorted.", description: [{ entry: "5e6f7a8b", version: "v1:fedcba9876543210" }] },
      publication: { repository: "example/project", baseBranch: "main", changeRequest: 42 },
      reviewSources: ["delegated-agent"],
    },
    clone: "6f1ed002-ab59-4c5c-8d5a-3f0b2c1d4e5f", generation: "2b3c4d5e",
    ...changes,
  });
}

/**
 * the grant a person gave for one queue entry, with the same terms as `wholeGrant`
 * @param changes - members to replace, as a whole
 */
export function wholeEntryGrant(changes: Record<string, unknown> = {}): EntryGrant {
  const { formatVersion, id, giver, level, acts, confirmation, source, passCeiling, chosenReviewSource, coordinates } = wholeGrant();
  return EntryGrantSchema.parse({ formatVersion, id, giver, level, acts, confirmation, plan: null, source, passCeiling, chosenReviewSource,
    coordinates: { ...coordinates, concern: { text: "### **Tidy imports**\n\n- _Id:_ `5e6f7a8b`\n\nImports are unsorted.\n" },
      publication: { ...coordinates.publication, changeRequest: null } },
    ...changes });
}
