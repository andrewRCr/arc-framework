/** the stored grant of an Errand's work: what it holds, and how it is read and replaced */
export { AutonomyGrantSchema, GRANT_ACTS, type AutonomyGrant } from "./grant-schema.js";
export { decodeAutonomyGrant, readAutonomyGrant, writeAutonomyGrant, type AutonomyGrantReading } from "./grant-codec.js";
export { readStoredAutonomyGrant, replaceAutonomyGrant, type AutonomyGrantChange, type StoredAutonomyGrant } from "./access.js";
