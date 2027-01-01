/** a landing removes delivered entries that name the landed unit from both the project's and the acting person's order */
import { documentNamed } from "../inbox/direction-name.js";
import type { OwnerIdentity } from "../store/identity.js";
import { followAct, type ActingContext, type FollowedAct } from "./after-act.js";
import { decideDelivered, judgeDelivery, type UnitListing } from "./delivered.js";

/** remove each entry that names the landed unit when all of the entry's work has shipped
 * @param units - the listing of design units that the landing has read
 * @param landed - the landed design unit's identity
 */
export function followLanding(units: UnitListing, landed: OwnerIdentity, acting: ActingContext): Promise<FollowedAct> {
  return followAct(document => ({ decide: items => decideDelivered(items, judgeDelivery(units, documentNamed(document), landed)), repair: "arc direction tidy", verb: "archive" }), acting);
}
