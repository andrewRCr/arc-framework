/** explain a handoff refused because the design unit its checkout holds has ended */
import { decodeWorktreeMarkerOwnership, readWorktreeMarker } from "../git/worktree-marker.js";
import { readTerminalWorkUnitLineage } from "../locus/store-terminal-work-unit.js";
import type { Store } from "../store/contract.js";
import { parseLineageRecord } from "../store/kinds/lineage/parser.js";
import { workUnitCheckoutClaim } from "../store/work-unit-claim.js";
import { teardownOperand } from "../work-unit/store-retirement-evidence.js";

const KEEP = "Keep anything the next session needs in a capture or in working memory.";

/**
 * read how the claimed unit ended
 * @returns the refusal's condition and remedy, or null when the store does not show that it ended
 */
export async function describeEndedUnit(input: { cwd: string; store: Store }): Promise<{ condition: string; remedy: string } | null> {
  const marker = await readWorktreeMarker(input.cwd);
  if (marker.kind !== "present" || marker.marker.husk !== undefined) return null;
  const ownership = decodeWorktreeMarkerOwnership(marker.marker);
  if (ownership.kind !== "current" || ownership.subject.kind !== "work-unit" || ownership.subject.uid === undefined) return null;
  const { name, uid } = ownership.subject;
  const held = await input.store.lookup({ kind: "claim", claim: workUnitCheckoutClaim(input.store, name, uid) });
  if (held.status === "ok") {
    const read = await input.store.read({ reference: held.result.reference });
    return read.status !== "ok" || read.result.placement?.kind !== "completed" ? null : {
      condition: `Design unit ${name} is archived, so it takes no handoff. Nothing was written.`,
      remedy: `${KEEP} While its pull request is open, finish the handoff without this write. After it merges, remove this checkout with arc teardown ${await teardownOperand(input.store, read.result.reference.owner)}.`,
    };
  }
  if (held.refusal.code !== "not-found") return null;
  const lineage = await readTerminalWorkUnitLineage(input.store, uid);
  if (lineage === null) return null;
  const ending = parseLineageRecord(lineage.content)?.kind === "decompose" ? "decomposed into other work" : "abandoned";
  return { condition: `Design unit ${name} was ${ending}, so it takes no handoff. Nothing was written.`,
    remedy: `${KEEP} Then remove this checkout with arc teardown ${uid}.` };
}
