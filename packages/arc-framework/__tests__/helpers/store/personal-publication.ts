/** native fixtures for personal publication answers and sync questions */

import { readStoreGitDirectories } from "../../../src/lib/store/checkout-location.js";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import type { PromptRenderer } from "../../../src/lib/command-input/prompter.js";
import { RecordReferenceSchema } from "../../../src/lib/store/index.js";
import type { Store } from "../../../src/lib/store/index.js";
import { identity, personal, projectId, provenance } from "./remote-move.js";
import { clearPersonalAnswer } from "./personal-answer.js";
import { refSyncFixture } from "./ref-sync.js";
import { success } from "./suite-tools.js";
import { timeLimit } from "../time-limit.js";

export const personalRef = "refs/arc/user/andrew/personal";
export const claimRef = "refs/arc/user/andrew/claims";
export const claim = RecordReferenceSchema.parse({ kind: "claims/groom", key: "draft", owner: { type: "person", name: "andrew" } });
export const personalTimeout = timeLimit("derived147790ms");

/** use an answer-free checkout with a real code or backing receiver */
export async function personalFixture(layout: "default" | "separate" = "default") {
  const h = await refSyncFixture(layout);
  const commonDir = (await readStoreGitDirectories(h.a.ports)).commonDir;
  await clearPersonalAnswer(commonDir);
  const directory = join(h.a.root, ".arc", "system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "");
  return { ...h, commonDir, remoteTips: async () => (await h.remote("git", ["for-each-ref", "--format=%(refname)", "refs/arc/"])).stdout };
}

/** a project write and two identity writes in one native store batch */
export async function writeMixedBatch(store: Store): Promise<void> {
  success(await store.batch({ provenance, writes: [
    { action: "put", reference: identity, expected: null, content: JSON.stringify({ projectId }) },
    { action: "put", reference: personal, expected: null, content: "Working notes.\n" },
    { action: "put", reference: claim, expected: null, content: "{}" },
  ] }));
}

/** the terminal renderer chooses a named option after observing the question */
export function selectPersonal(choice: string, observe: (message: string) => Promise<void> = async () => {}): PromptRenderer {
  return {
    confirm: async () => { throw new Error("Unexpected confirmation"); },
    text: async () => { throw new Error("Unexpected text question"); },
    multiselect: async () => { throw new Error("Unexpected multiselect"); },
    select: async (_context, question) => {
      await observe(question.message);
      expect(question.initialValue).toBe("not-now");
      const option = question.options.find(candidate => candidate.value === choice);
      if (!option) throw new Error("Expected a personal publication option");
      return { kind: "answered", value: option.value };
    },
  };
}
