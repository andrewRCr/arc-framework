/** seed one fixture answer for its original publication address */

import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { SlugSchema } from "../../../src/lib/kernel/schema/slug.js";
import { normalizePersonalAddress, personalAnswerPath } from "../../../src/lib/store/personal-answer.js";

/** grant fixture publication for one address and identity */
export async function seedPersonalAnswer(checkout: string, commonDir: string, identity: string, address: string): Promise<void> {
  const path = personalAnswerPath(commonDir, SlugSchema.parse(identity));
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify({ version: 1, answer: "publish", address: normalizePersonalAddress(address, checkout) }));
}

/** clear a fixture identity's answer */
export async function clearPersonalAnswer(commonDir: string, identity = "andrew"): Promise<void> {
  await rm(personalAnswerPath(commonDir, SlugSchema.parse(identity)), { force: true });
}
