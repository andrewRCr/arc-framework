/** Look for saves lost outside ARC, and settle them with the commands a report prints. */
import type { GitExec } from "../../../src/lib/git/exec.js";
import type { StateVersion, Store } from "../../../src/lib/store/index.js";
import { success } from "./suite-tools.js";

/** Look at the store as a checkout's next command does, with the state it last recorded. */
export async function look(store: Store, from: StateVersion | null) {
  const to = success(await store.version());
  if (!store.rollbacks) throw new Error("The ref store reports no rollbacks");
  return success(await store.rollbacks({ from, to }));
}

/** Run the commands a remedy prints under one of its headings. */
export async function follow(side: { exec: GitExec; root: string }, text: string, heading: "Restore" | "Or keep"): Promise<void> {
  const lines = text.slice(text.indexOf(heading)).split("\n").slice(1), end = lines.findIndex((line) => !line.startsWith("git "));
  for (const line of lines.slice(0, end)) {
    const argv = [...line.matchAll(/'([^']*)'|(\S+)/gu)].map((match) => match[1] ?? match[2] ?? "");
    await side.exec("git", argv.slice(1), { cwd: side.root });
  }
}
