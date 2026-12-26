import { timeLimit } from "./time-limit.js";

/** the default hook limit for integration projects */
export const INTEGRATION_HOOK_TIMEOUT = timeLimit("interim10s");

/** the default hook limit for unit projects */
export const UNIT_HOOK_TIMEOUT = timeLimit("interim10s");

/** the default hook limit for the end-to-end project */
export const E2E_HOOK_TIMEOUT = timeLimit("interim60s");
