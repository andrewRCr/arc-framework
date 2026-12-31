/** clone-local answers for personal state publication */

import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { SlugSchema, type Slug } from "../kernel/schema/slug.js";
import type { FamilyId } from "./catalog.js";
import type { RefStorePorts } from "./ports.js";
import { FAMILY_REGISTRY } from "./registry.js";

const answerSchema = z.discriminatedUnion("answer", [
  z.strictObject({ version: z.literal(1), answer: z.literal("keep") }),
  z.strictObject({ version: z.literal(1), answer: z.literal("publish"), address: z.string().min(1) }),
]);

/** an explicit choice for the current identity */
export type PersonalChoice = z.infer<typeof answerSchema>["answer"];

/** the answer for an effective publication address */
export type PersonalDecision = PersonalChoice | "unanswered";

/** normalize an effective Git address without credentials or query parameters */
export function normalizePersonalAddress(address: string, checkout: string): string {
  const url = /^([a-z][a-z\d+.-]*:\/\/)([^/?#]*)(.*)$/isu.exec(address);
  if (url?.[1] !== undefined && url[2] !== undefined && url[3] !== undefined) {
    const authority = url[2];
    // git reads the whole of a file address as a path, so only a network address has a query to leave out
    const rest = /^file:/iu.test(url[1]) ? url[3] : url[3].replace(/^([^?#]*)\?[^#]*/u, "$1");
    return url[1] + authority.slice(authority.lastIndexOf("@") + 1) + rest;
  }
  if (isAbsolute(address)) return resolve(checkout, address);
  if (/^[a-z]:[\\/]/iu.test(address)) return address;
  if (/^[\w+-]+::/u.test(address)) return address;
  const scp = /^(?:[^@/:]+@)?((?:\[[^\]]+\]|[^/:]+):.+)$/u.exec(address);
  return scp?.[1] ?? resolve(checkout, address);
}

/** the identity's answer in the code repository's common Git directory */
export function personalAnswerPath(commonDir: string, identity: Slug): string {
  return join(commonDir, "arc", "personal", `${SlugSchema.parse(identity)}.json`);
}

/** read the identity's stored answer, if it can be validated */
export async function readPersonalAnswer(fs: Pick<RefStorePorts["fs"], "readFile">, commonDir: string, identity: Slug):
  Promise<z.infer<typeof answerSchema> | undefined> {
  try {
    const parsed = answerSchema.safeParse(JSON.parse(await fs.readFile(personalAnswerPath(commonDir, identity))));
    return parsed.success ? parsed.data : undefined;
  } catch { return undefined; }
}

/** read a matching publish answer or a clone-wide keep answer */
export async function readPersonalDecision(fs: Pick<RefStorePorts["fs"], "readFile">, commonDir: string, identity: Slug,
  address?: string): Promise<PersonalDecision> {
  const answer = await readPersonalAnswer(fs, commonDir, identity);
  return answer && (answer.answer === "keep" || answer.address === address) ? answer.answer : "unanswered";
}

/** replace the answer for this identity */
export async function writePersonalAnswer(fs: Pick<RefStorePorts["fs"], "writeFile">, commonDir: string, identity: Slug,
  choice: PersonalChoice, address?: string): Promise<void> {
  const data = answerSchema.parse({ version: 1, answer: choice, ...(choice === "publish" ? { address } : {}) });
  await fs.writeFile(personalAnswerPath(commonDir, identity), JSON.stringify(data) + "\n");
}

/** the families that hold a person's own records, in publication order. one answer covers them all: a person's ref is sent,
 * fetched, asked about and named in a message only where its family stands here */
export const PERSONAL_FAMILIES = ["personal", "claims", "user-vector"] as const satisfies readonly FamilyId[];
/** a family that holds a person's own records */
export type PersonalFamily = (typeof PERSONAL_FAMILIES)[number];

/** the ref that carries one of an identity's publication families, or null for a family that has none */
function personalFamilyRef(identity: string, family: PersonalFamily): string | null {
  const { ref } = FAMILY_REGISTRY[family];
  return ref !== null && "pattern" in ref ? ref.pattern.replace("<id>", identity) : null;
}

/** the refs that carry an identity's publication families */
export function personalFamilyRefs(identity: string): string[] {
  return PERSONAL_FAMILIES.map(family => personalFamilyRef(identity, family)).filter(ref => ref !== null);
}

/** recognize a publication family carried on an identity's refs */
export function personalRefFamily(ref: string, identity: string | null): PersonalFamily | undefined {
  return identity === null ? undefined : PERSONAL_FAMILIES.find(family => ref === personalFamilyRef(identity, family));
}

/** return the identity's changed families in publication order */
export function personalChangedFamilies(refs: readonly string[], identity: string | null): PersonalFamily[] {
  const changed = new Set(refs.map(ref => personalRefFamily(ref, identity)));
  return PERSONAL_FAMILIES.filter(family => changed.has(family));
}
