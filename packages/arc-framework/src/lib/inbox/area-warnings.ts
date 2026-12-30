/** the warning for a write that names an area the project's own list does not have. it lands all the same, so that a new
 * area costs nobody a refusal. */
import { managedFieldLine, maskComments } from "../store/concurrency/entries.js";
import { readAreas } from "./settings.js";
import type { InboxContext, InboxWarning } from "./types.js";

/** read every area that entries name in their own text, on the field's line or the next
 * @param markdown - one entry or several
 */
export function areasIn(markdown: string): string[] {
  return [...maskComments(markdown).matchAll(new RegExp(managedFieldLine("Area"), "gmu"))].flatMap(([, area]) => area ?? []);
}

/** warn about the areas that a write names and the project does not list. the configuration is read only when it names one.
 * @param named - each area the write names, and undefined for an entry it names none on
 * @param context - names the checkout, whose configuration holds the list
 * @returns one warning, or none when every area is listed or the project keeps no list
 */
export async function unlistedAreaWarnings(named: readonly (string | undefined)[], context: Pick<InboxContext, "checkout">): Promise<InboxWarning[]> {
  const areas = [...new Set(named.flatMap(area => area?.trim() || []))];
  if (areas.length === 0) return [];
  const listed = await readAreas(context);
  if (listed.status === "refused") return [{ code: "areas-unreadable", reason: `Whether ${areas.join(" and ")} is one of the project's areas is not known. ${listed.refusal.condition} ${listed.refusal.remedy.text}` }];
  const unlisted = areas.filter(area => !listed.result.includes(area));
  if (listed.result.length === 0 || unlisted.length === 0) return [];
  return [{ code: "area-not-listed", reason: `${unlisted.join(" and ")} ${unlisted.length === 1 ? "is" : "are"} not on the project's list of areas, and the write landed. `
    + `inbox.areas in arc-config.yml lists: ${listed.result.join(", ")}.` }];
}
