/** the store's admission of an Errand's grant: a write this build can't read whole is refused */
import { defineKindRegistration } from "../../registry.js";
import { decodeAutonomyGrant } from "./grant-codec.js";

/** install the grant's parser. no checkout lays the record as a file, so it has no link rules */
export const AUTONOMY_GRANT_REGISTRATION = defineKindRegistration({ kind: "work-item/autonomy-grant", parser: decodeAutonomyGrant });
