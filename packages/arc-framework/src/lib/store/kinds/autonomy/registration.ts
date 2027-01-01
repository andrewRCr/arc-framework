/** the store's admission of a grant, of an Errand or of a queue entry: a write this build can't read whole is refused */
import { defineKindRegistration } from "../../registry.js";
import { decodeAutonomyGrant, decodeEntryGrant } from "./grant-codec.js";

/** install the grant's parser. no checkout lays the record as a file, so it has no link rules */
export const AUTONOMY_GRANT_REGISTRATION = defineKindRegistration({ kind: "work-item/autonomy-grant", parser: decodeAutonomyGrant });
/** install the parser of a queue entry's grant, which no checkout lays as a file either */
export const ENTRY_GRANT_REGISTRATION = defineKindRegistration({ kind: "personal/autonomy-grant", parser: decodeEntryGrant });
