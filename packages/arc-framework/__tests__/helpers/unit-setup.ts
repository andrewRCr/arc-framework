/** isolate projection bindings and the store selection, and enforce native-launch admission */

import { installUnitProcessGuard } from "./unit-process-guard.js";
import { UNIT_PROCESS_ALLOWLIST } from "./unit-process-allowlist.js";
import { beginProjectionCommand, projectionProcessState } from "../../src/lib/store/projection/process-state.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";

// A checkout that selects the in-repo store for its own commands must not select it for the tests it runs.
Reflect.deleteProperty(process.env, IN_REPO_STORE_OVERRIDE);

// Composed stores survive command starts, but each test file owns its checkout bindings.
projectionProcessState().composedCapabilities.clear();
beginProjectionCommand();

await installUnitProcessGuard(UNIT_PROCESS_ALLOWLIST);
