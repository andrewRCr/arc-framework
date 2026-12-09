/** User session status wire contracts. */
import { StoreSessionInitUserValueSchema } from "../../lib/session-init/store-user-pull.js";

/** Store pull value in the session-init envelope. */
export const SessionInitUserValueSchema = StoreSessionInitUserValueSchema.nullable();
