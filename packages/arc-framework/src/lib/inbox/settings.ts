/** the project's inbox settings, as commands read them from the checkout's configuration */
import { getArcConfigField } from "../config/schema.js";
import { readConfigSettings } from "../config/status-reader.js";
import type { InboxContext } from "./types.js";

/** read how many days an entry may go without a person's answer before it is due for review
 * @param context - names the checkout, whose configuration is read; without one the default holds
 * @returns the number of days, and the default for a value that `arc config validate` refuses
 */
export async function readReviewAfterDays({ checkout }: Pick<InboxContext, "checkout">): Promise<number> {
  const { schema, defaultValue } = getArcConfigField("inbox.review_after_days");
  const value = checkout === undefined ? defaultValue : (await readConfigSettings(checkout.root)).settings["inbox.review_after_days"];
  return Number(schema.safeParse(value).success ? value : defaultValue);
}
