/** finish, after each test file, the removals its teardowns left because something still used the path */
import { afterAll } from "vitest";
import { installRemovalSweep } from "./temp-repo.js";
import { timeLimit } from "./time-limit.js";

const SWEEP_FINISH_LIMIT = timeLimit("derived98527ms");
const sweep = installRemovalSweep();

// a setup file's hook registers before the test file's own, and closing hooks run in reverse, so this one runs last.
// its limit stays above the time the sweep allows itself, which names each path still in use.
afterAll(sweep.finish, SWEEP_FINISH_LIMIT);
