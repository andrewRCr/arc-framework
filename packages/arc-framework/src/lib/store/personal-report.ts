/** personal publication messages for command surfaces */

import { z } from "zod";
import { quoteShellArgument } from "../release/commit-message-retry.js";
import { PERSONAL_FAMILIES, type PersonalChoice, type PersonalFamily } from "./personal-answer.js";
import { unknownPersonalVisibility } from "./personal-visibility.js";

const heldRecords = {
  identity: z.string().min(1),
  families: z.array(z.enum(PERSONAL_FAMILIES)).min(1),
  remote: z.string().min(1),
};

/** personal families waiting for an answer or kept in this clone */
export const PersonalHeldSchema = z.discriminatedUnion("reason", [
  z.strictObject({ ...heldRecords, reason: z.literal("unanswered"), address: z.string().min(1) }),
  z.strictObject({ ...heldRecords, reason: z.literal("keep") }),
]);

/** the personal portion of a publication held in this clone */
export type PersonalHeld = z.infer<typeof PersonalHeldSchema>;

/** what a person calls the records of each family */
const FAMILY_RECORDS: Readonly<Record<PersonalFamily, readonly string[]>> = {
  personal: ["inbox", "working memory", "notes", "queue"], claims: ["claims"], "user-vector": ["direction"],
};

function listRecords(families: readonly PersonalFamily[]): string {
  const names = families.flatMap(family => FAMILY_RECORDS[family]), last = names.at(-1) ?? "";
  return names.length < 2 ? last : `${names.slice(0, -1).join(", ")} and ${last}`;
}

/** every kind of record that belongs to one person, in the words of a question about them all */
export const everyPersonalRecord = listRecords(PERSONAL_FAMILIES);
/** the records included in a personal publication */
export const personalRecords = `your ${everyPersonalRecord}, including earlier versions and deleted entries`;

function command(choice: PersonalChoice, address: string): string {
  return `arc store personal ${choice} --to ${quoteShellArgument(address)}`;
}

/** the personal records awaiting a publication answer for an address */
export type UnansweredPersonalHold = Extract<PersonalHeld, { reason: "unanswered" }>;

/** format the notice for a kept or unanswered personal publication */
export function formatPersonalHeld(held: PersonalHeld, visibility = unknownPersonalVisibility): string {
  if (held.reason === "keep") return `Kept ${held.identity}'s own record changes in this clone.`;
  return `${held.identity}'s own records (${listRecords(held.families)}) were not sent to ${held.remote} (${held.address}). `
    + `This clone has no answer yet about publishing them there. ${visibility} `
    + `To choose, run ${command("publish", held.address)} or ${command("keep", held.address)}.`;
}

/** explain the personal publication question during setup */
export const personalSetupNote = "When you have personal changes to publish, arc sync will ask whether to publish them to the state address or keep them in this clone.";
