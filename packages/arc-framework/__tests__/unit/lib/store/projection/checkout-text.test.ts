/** what a save's clash with the stored text looks like in the checkout's own file: every version that a person must choose
 * from is there, and everything else is as the merge has it */
import { describe, expect, it } from "vitest";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import type { MergeTextInput } from "../../../../../src/lib/store/concurrency/line-merge.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { mergeCheckoutText } from "../../../../../src/lib/store/projection/checkout-text.js";
import { scanMarkers } from "../../../../../src/lib/store/projection/marker-scan.js";
import { randomCase } from "../../../../helpers/store/outcome-merge/cases.js";

const record = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "direction.md");
const stored = { actor: "stored", time: "2026-10-01T00:00:00Z" }, edited = { actor: "edited", time: "2026-10-01T01:00:00Z" };
const input = (base: string, current: string, incoming: string): MergeTextInput =>
  ({ record, baseVersion: null, base, current, incoming, currentLabel: stored, incomingLabel: edited });
/** a text without the final line end, which a set of markers adds after its last side */
const trimmed = (text: string) => text.replace(/\r?\n$/u, "");

/** settle every set in a drawing by one side */
function settled({ content, length }: { content: string; length: number }, side: "current" | "incoming"): string {
  const { sets, malformed } = scanMarkers(content, length);
  expect(malformed.filter(({ complete }) => complete !== true)).toEqual([]);
  return trimmed([...sets].reverse().reduce((text, set) => text.slice(0, set.start) + set[side] + text.slice(set.end), content));
}

describe("a clash in a document of outcomes and entries", () => {
  // nine thousand merges take longer than the default limit on a slow machine
  it("is drawn with both versions, whichever documents meet", { timeout: 30_000 }, () => {
    let clashes = 0, around = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const { base, current, incoming } = randomCase(seed), merged = input(base, current, incoming), { content, clash } = mergeCheckoutText(merged, DIRECTION_CONFIG);
      const ours = mergeEntryText(merged, DIRECTION_CONFIG), theirs = mergeEntryText(input(base, incoming, current), DIRECTION_CONFIG);
      expect(content, `seed ${seed}`).toBe(ours.content);
      expect(clash === undefined, `seed ${seed}`).toBe(ours.conflicts.length === 0);
      if (clash === undefined) continue;
      clashes++;
      if (ours.conflicts.some(({ location }) => location.kind === "hunk")) around++;
      expect(settled(clash, "current"), `seed ${seed} by the stored side`).toBe(trimmed(ours.content));
      expect(settled(clash, "incoming"), `seed ${seed} by the edited side`).toBe(trimmed(theirs.content));
    }
    expect([clashes > 200, around > 20], `${clashes} clashes, ${around} of them around the items`).toEqual([true, true]);
  });

  const item = (title: string, reason: string) => `# Direction\n\n## Goal\n\n- _Id:_ \`aaaaaaaa\`\n\n### ${title}\n\n- _Id:_ \`11111111\`\n- _Why here:_ ${reason}\n`;

  it("is left standing where the two versions' lines would merge, since nobody wrote that text", () => {
    const { clash } = mergeCheckoutText(input(item("One", "First."), item("One", "Theirs."), item("Another", "First.")), DIRECTION_CONFIG);
    expect(clash?.content).toContain("### One\n\n- _Id:_ `11111111`\n- _Why here:_ Theirs.\n=======\n### Another\n\n- _Id:_ `11111111`\n- _Why here:_ First.\n>>>>>>>");
  });

  it("shows a text above the items that only one version still has", () => {
    const goal = "## Goal\n\n- _Id:_ `aaaaaaaa`\n";
    const { clash } = mergeCheckoutText(input(`Words.\n\n${goal}`, goal, `Other words.\n\n${goal}`), DIRECTION_CONFIG);
    expect(clash?.content).toContain("Other words.");
  });
});
