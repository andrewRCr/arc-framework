/** what a landing changes in the project's order and that of the person who lands: every entry whose work has now all shipped
 * leaves it */
import { documentNamed } from "../inbox/direction-name.js";
import { followAct, type ActingContext, type FollowedAct } from "./after-act.js";
import { decideDelivered, judgeDelivery, type UnitListing } from "./delivered.js";

/** take delivered entries out by the decision that `arc direction tidy` makes, so that a landing and a tidy never disagree
 * @param units - the listing of design units that the landing has read
 */
export function followLanding(units: UnitListing, acting: ActingContext): Promise<FollowedAct> {
  return followAct(document => ({ decide: items => decideDelivered(items, judgeDelivery(units, documentNamed(document))), repair: "arc direction tidy", verb: "archive" }), acting);
}
