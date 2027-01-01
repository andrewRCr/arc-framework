/** Bind explicit store commands to the invoking checkout's tracked backing pointer. */

import { personalSetupNote } from "../lib/store/personal-report.js";
import { readStorePublisher } from "../lib/store/create.js";
import { readBackingRepository, writeBackingRepository } from "../lib/config/status-reader.js";
import { createDefaultRefStorePorts } from "../lib/store/default-ports.js";
import type { RefStorePorts } from "../lib/store/ports.js";

/** Keep configuration reads outside storage and lazy until a destination decision requests one. */
export function createStoreCommandPorts(checkoutRoot: string): RefStorePorts {
  return createDefaultRefStorePorts({ checkoutRoot, backingRepository: () => readBackingRepository(checkoutRoot),
    writeBackingRepository: value => writeBackingRepository(checkoutRoot, value) });
}

/** report the checkout's current state publisher after setup */
export async function statePublisherNote(checkoutRoot: string): Promise<string> {
  const publisher = await readStorePublisher(createStoreCommandPorts(checkoutRoot));
  const destination = publisher ? `State publishing remote: ${publisher}.` : "No state publishing remote is set.";
  return `${destination} ${personalSetupNote}`;
}
