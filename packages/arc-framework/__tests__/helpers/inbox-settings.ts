/** a checkout whose configuration holds what a test of the inbox settings writes in it */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { makeTempRoot } from "./temp-repo.js";

/** a primary checkout as Git's files describe it, with this `arc-config.yml` or none */
export async function configuredCheckout(content?: string): Promise<NonNullable<InboxContext["checkout"]>> {
  const root = await makeTempRoot("arc-inbox-config-");
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".git"));
  await mkdir(join(root, ".arc/system"), { recursive: true });
  if (content !== undefined) await writeFile(join(root, ".arc/system/arc-config.yml"), content);
  return { root, exec: async () => { throw new Error("Git was started"); } };
}
