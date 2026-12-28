/** the session's listing categories and their canonical JSON */

import { compareText } from "./arithmetic.js";

const categories = [
  ["comeDown", "what could come down"],
  ["hangs", "suspected hangs"],
  ["stopLimits", "helper and hook limits a stop reached"],
  ["runErrors", "time limits that ended no test"],
  ["conflicts", "cases too slow for the ceiling and changes the script could not make consistent"],
  ["unmapped", "rows it could not map"],
  ["held", "cases held off the come-down list"],
  ["defaults", "the project defaults' cases that need a class of their own"],
  ["other", "other diagnostics"],
] as const;

type CategoryLists = Partial<Record<(typeof categories)[number][0], readonly unknown[]>>;

/** the completed categories, including those with no items */
export type DerivationLists = CategoryLists & {
  /** items collected for categories still unavailable */
  reached?: CategoryLists;
};

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function orderedJson(value: JsonValue): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(orderedJson).join(",")}]`;
  // serializing an object would put integer keys back in numeric order
  const entries = Object.entries(value).sort(([left], [right]) => compareText(left, right));
  return `{${entries.map(([key, member]) => `${JSON.stringify(key)}:${orderedJson(member)}`).join(",")}}`;
}

/** serialize a JSON value with sorted object keys */
export function canonicalJson(value: unknown): string {
  const json = JSON.stringify(value) as string | undefined;
  if (json === undefined) throw new Error("A derivation listing must be a JSON value.");
  return orderedJson(JSON.parse(json) as JsonValue);
}

/** encode the categories in command order, with each category's items in stable order */
export function listingLines(lists: Readonly<DerivationLists>): string[] {
  return categories.map(([key, name]) => {
    const complete = lists[key];
    const status = complete === undefined ? "unavailable" : "listed";
    const sorted = (complete ?? lists.reached?.[key] ?? []).map(canonicalJson).sort(compareText);
    return `{"category":${JSON.stringify(name)},"status":"${status}","items":[${sorted.join(",")}]}`;
  });
}
