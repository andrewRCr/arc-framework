import { timeLimit } from "./time-limit.js";

/** the default hook limit for integration projects */
export const INTEGRATION_HOOK_TIMEOUT = timeLimit("derived748183ms");

/** the default hook limit for unit projects */
export const UNIT_HOOK_TIMEOUT = timeLimit("derived748183ms");

/** the default hook limit for the end-to-end project */
export const E2E_HOOK_TIMEOUT = timeLimit("derived748183ms");

/** the default case limit for integration projects */
export const INTEGRATION_CASE_TIMEOUT = timeLimit("derived43790ms");

/** the default case limit for unit projects */
export const UNIT_CASE_TIMEOUT = timeLimit("derived5767ms");

/** the default case limit for the end-to-end project */
export const E2E_CASE_TIMEOUT = timeLimit("derived43790ms");
