/** explicit inspection and recording of a clone's personal publication answer */

import { z } from "zod";
import type { RefStorePorts } from "./ports.js";
import type { StoreCommandResult } from "./commands.js";
import { normalizePersonalAddress, personalAnswerPath, readPersonalDecision, writePersonalAnswer, type PersonalDecision } from "./personal-answer.js";
import { displayRemoteAddress } from "./remote-address.js";
import { createRefBackendContext, type RefBackendContext } from "./ref/context.js";
import { readRefDesignation, statePublisher } from "./ref/designation.js";
import { EffectiveTransportError } from "./ref/effective-transport.js";
import { personalPushAddress } from "./ref/personal-publication.js";
import { readRefRepository } from "./ref/repository.js";
import type { Slug } from "../kernel/schema/slug.js";

/** the optional answer and address for the current publisher */
export const StorePersonalInputSchema = z.strictObject({
  choice: z.enum(["publish", "keep"]).optional(), to: z.string().min(1).optional(),
});
/** input to personal publication inspection or recording */
export type StorePersonalInput = z.infer<typeof StorePersonalInputSchema>;

/** the answer and publisher shown by the personal command */
export type PersonalAnswerView = { identity: Slug; answer: PersonalDecision } &
  ({ remote: string; address: string } | { remote?: never; address?: never });

/** structured result of inspecting or recording the personal answer */
export type StorePersonalResult = StoreCommandResult<PersonalAnswerView>;

/** show the current answer or replace this identity's answer for the current publisher */
export async function runStorePersonal(ports: RefStorePorts, input: unknown = {}, expectedIdentity?: string): Promise<StorePersonalResult> {
  const parsed = StorePersonalInputSchema.safeParse(input);
  if (!parsed.success) return personalRefusal("Use publish or keep and, optionally, --to <address>.");
  return inspectOrAnswer(ports, parsed.data, expectedIdentity);
}

async function inspectOrAnswer(ports: RefStorePorts, input: StorePersonalInput, expectedIdentity?: string): Promise<StorePersonalResult> {
  const source = createRefBackendContext(ports);
  const identity = await source.identity();
  if (identity === null) return personalRefusal("No arc.identity is configured to answer for.", "Configure arc.identity, then answer again.");
  if (expectedIdentity !== undefined && expectedIdentity !== identity) return personalRefusal("The identity changed before the answer was saved.");
  const physical = await readRefRepository(source);
  const commonDir = physical.repository?.commonDir;
  if (!commonDir) throw new Error("The store repository has no common Git directory");
  if (input.choice === "keep" && input.to === undefined) {
    return await unsavedAnswer(source, commonDir, identity, "keep") ?? { status: "ok", result: { identity, answer: "keep" } };
  }
  const result = await answerForPublisher(physical, commonDir, identity, input);
  if (result.status === "ok" || input.choice !== undefined || input.to !== undefined) return result;
  const answer = await readPersonalDecision(source.fs, commonDir, identity);
  return { status: "ok", result: { identity, answer } };
}

async function answerForPublisher(physical: RefBackendContext, commonDir: string, identity: Slug,
  input: StorePersonalInput): Promise<StorePersonalResult> {
  const remote = statePublisher(await readRefDesignation(physical.repository?.source ?? physical, commonDir));
  if (!remote) return personalRefusal("This clone has no single state publisher to answer for.",
    "Designate one with arc store remote <remote> push, then answer again. arc store personal keep needs no publisher.");
  let effective: Awaited<ReturnType<typeof personalPushAddress>>;
  try { effective = await personalPushAddress(physical, remote); }
  catch (error) {
    if (!(error instanceof EffectiveTransportError)) throw error;
    return personalRefusal(`The push address of ${remote.name} can't be read.`, `Repair the push address of ${remote.name}, then answer again.`);
  }
  if (typeof effective !== "string") return { status: "refused", refusal: { code: "store", refusal: effective } };
  const address = normalizePersonalAddress(effective, physical.checkoutRoot);
  if (input.to !== undefined && normalizePersonalAddress(input.to, physical.checkoutRoot) !== address) {
    return personalRefusal(`The state push address is now ${displayRemoteAddress(address)}. The answer was not saved.`);
  }
  const unsaved = input.choice && await unsavedAnswer(physical, commonDir, identity, input.choice, address);
  if (unsaved) return unsaved;
  const answer = input.choice ?? await readPersonalDecision(physical.fs, commonDir, identity, address);
  return { status: "ok", result: { identity, remote: remote.name, address: displayRemoteAddress(address), answer } };
}

/** save the answer, or refuse with the file that can't be written */
async function unsavedAnswer(context: RefBackendContext, commonDir: string, identity: Slug, choice: "publish" | "keep", address?: string) {
  try { await writePersonalAnswer(context.fs, commonDir, identity, choice, address); }
  catch (error) {
    return personalRefusal(`The answer was not saved: ${error instanceof Error ? error.message : String(error)}.`,
      `Make ${personalAnswerPath(commonDir, identity)} a file ARC can write, then answer again.`);
  }
}

function personalRefusal(condition: string, remedy = "Run arc store personal to see the current address, then answer for that address."):
  Extract<StorePersonalResult, { status: "refused" }> {
  return { status: "refused", refusal: { code: "request-invalid", class: "terminal", condition, remedy: { text: remedy } } };
}
