/** stop a CLI process right after one of its review record writes lands, to test the restart that follows */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export const interruptedExit = 87;

/**
 * the environment that makes the next CLI process exit after its nth successful write, alone or in a batch, of one
 * record kind.
 *
 * the write itself lands; only the process stops, as a crash between two writes would leave it.
 */
export async function interruptedReviewWrite(cwd: string, recordKind: string, nth = 1): Promise<NodeJS.ProcessEnv> {
  const preload = join(cwd, ".git", "interrupt-review-write.cjs");
  await writeFile(preload, `
const { registerHooks } = require("node:module");
const target = "function createRefBackend(ports) {";
function afterWrite(store, kind, nth) {
  const write = store.write.bind(store);
  const batch = store.batch.bind(store);
  let landed = 0;
  const stop = () => {
    process.exitCode = ${String(interruptedExit)};
    throw new Error("Interrupted after " + kind);
  };
  store.write = async input => {
    const result = await write(input);
    if (input.reference.kind === kind && result.status === "ok" && ++landed === nth) stop();
    return result;
  };
  store.batch = async input => {
    const result = await batch(input);
    if (result.status === "ok" && input.writes.some(entry => entry.reference.kind === kind) && ++landed === nth) stop();
    return result;
  };
  return store;
}
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.endsWith("/dist/cli.js")) return loaded;
    const source = Buffer.from(loaded.source).toString("utf8");
    if (source.split(target).length !== 2) throw new Error("Cannot interrupt the ref backend");
    const kind = process.env.ARC_TEST_INTERRUPT_REVIEW_WRITE;
    const nth = Number(process.env.ARC_TEST_INTERRUPT_REVIEW_WRITE_NTH);
    return { ...loaded, source: source.replace(target, () =>
      "function createRefBackend(ports) { return (" + afterWrite.toString()
        + ")(createObservedRefBackend(ports), " + JSON.stringify(kind) + ", " + String(nth) + "); }\\nfunction createObservedRefBackend(ports) {") };
  },
});
`);
  return { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${JSON.stringify(preload)}`,
    ARC_TEST_INTERRUPT_REVIEW_WRITE: recordKind, ARC_TEST_INTERRUPT_REVIEW_WRITE_NTH: String(nth) };
}
