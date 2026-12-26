import { timeLimit } from "./time-limit.js";

/** the default hook limit for integration projects */
export const INTEGRATION_HOOK_TIMEOUT = timeLimit("interim10s");

/** the default hook limit for unit projects */
export const UNIT_HOOK_TIMEOUT = timeLimit("interim10s");

/** the default hook limit for the end-to-end project */
export const E2E_HOOK_TIMEOUT = timeLimit("interim60s");

/** the default case limit for integration projects */
export const INTEGRATION_CASE_TIMEOUT = timeLimit("interim30s");

/** the default case limit for unit projects */
export const UNIT_CASE_TIMEOUT = timeLimit("interim5s");

/** the default case limit for the end-to-end project */
export const E2E_CASE_TIMEOUT = timeLimit("interim30s");
