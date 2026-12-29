/**
 * The scope a command action runs in when its result reads first as text, with its JSON behind `--json`. A command's
 * output boundary reads it to choose between the reading and the JSON result; it lives apart from the renderer so
 * entering it loads no presentation code.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** how one invocation prints its result */
export type ResultOutputFormat = "json" | "reading";

const resultOutput = new AsyncLocalStorage<ResultOutputFormat>();

/**
 * Run a command action whose result prints in the given format.
 *
 * @param format - `json` where the caller passed `--json`, otherwise `reading`.
 * @param action - The action to run; the scope holds across its awaits.
 * @returns The action's own result.
 */
export function runWithResultOutput<Result>(format: ResultOutputFormat, action: () => Result): Result {
  return resultOutput.run(format, action);
}

/** The current invocation's format; a handler called outside a command's scope prints its JSON result. */
export function resultOutputFormat(): ResultOutputFormat {
  return resultOutput.getStore() ?? "json";
}
