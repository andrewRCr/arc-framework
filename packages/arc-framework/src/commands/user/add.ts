/** Seed an identity's personal records. */

import { openPersonalIdentityStore, preparePersonalIdentitySetup, seedPersonalIdentityRecords } from "../../lib/personal-identity-setup.js";
import type { UserAddOptions } from "./types.js";

/** Prepare the identity's inbox and working memory from the personal record templates. */
export async function runUserAdd(
  options: UserAddOptions,
): Promise<void> {
  const { cwd, io, identity, internalTemplateDir } = options;
  const store = options.store ?? openPersonalIdentityStore(cwd, io.exec, identity);
  const prepared = await preparePersonalIdentitySetup({ ...options, store, command: "add" });
  await seedPersonalIdentityRecords({ prepared: prepared ?? { store }, identity, io, internalTemplateDir });
}
