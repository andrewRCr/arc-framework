/** the project's inbox settings, as commands read them from the checkout's configuration */
import { getArcConfigField, TEXT_LIST_FORM, textListNames } from "../config/schema.js";
import { readConfigSettings } from "../config/status-reader.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** read how many days an entry may go without a person's answer before it is due for review
 * @param context - names the checkout, whose configuration is read; without one the default holds
 * @returns the number of days, and the default for a value that `arc config validate` refuses
 */
export async function readReviewAfterDays({ checkout }: Pick<InboxContext, "checkout">): Promise<number> {
  const { schema, defaultValue } = getArcConfigField("inbox.review_after_days");
  const value = checkout === undefined ? defaultValue : (await readConfigSettings(checkout.root)).settings["inbox.review_after_days"];
  return Number(schema.safeParse(value).success ? value : defaultValue);
}

/** read the areas the project sorts its work into
 * @param context - names the checkout, whose configuration is read; without one there are none
 * @returns the areas, none when the project lists none, or a refusal that says how to write the list
 */
export async function readAreas({ checkout }: Pick<InboxContext, "checkout">): Promise<InboxOutcome<string[]>> {
  if (checkout === undefined) return { status: "ok", result: [] };
  const value = (await readConfigSettings(checkout.root)).settings["inbox.areas"];
  if (getArcConfigField("inbox.areas").schema.safeParse(value).success) return { status: "ok", result: textListNames(value) };
  return failure("areas-unreadable", `inbox.areas in arc-config.yml is not a list of areas: '${value}'.`, `Write it as ${TEXT_LIST_FORM}.`);
}
