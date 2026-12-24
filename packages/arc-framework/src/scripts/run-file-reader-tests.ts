/** run the unit tests that read a changed file from disk, which no import graph shows */
import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { selectFileReaderTests } from "../lib/file-reader-tests.js";
import { parseFocusedTestInput } from "../lib/focused-test-input.js";
import { discoverFocusedVitestSelection } from "../lib/focused-test-selection.js";
import { executeVitestSelection } from "../lib/vitest-execution.js";

try {
  const checkoutRoot = resolve(import.meta.dirname, "../../../..");
  const unitRoot = resolve(import.meta.dirname, "../../__tests__/unit");
  const files = (await readdir(unitRoot, { recursive: true })).filter((file) => file.endsWith(".test.ts")).sort();
  const tests = await Promise.all(files.map(async (file) => ({
    path: relative(checkoutRoot, join(unitRoot, file)).replaceAll("\\", "/"),
    source: await readFile(join(unitRoot, file), "utf8"),
  })));
  const selected = selectFileReaderTests(tests, process.argv.slice(2));
  if (selected.length === 0) console.log("No unit test that reads files names a changed file.");
  else {
    const input = parseFocusedTestInput(checkoutRoot, selected);
    process.chdir(input.packageRoot);
    const selection = await discoverFocusedVitestSelection({ ...input, options: { reporters: ["default"], ...input.options } });
    await executeVitestSelection(selection, { cwd: input.packageRoot, packageRoot: input.packageRoot,
      env: process.env, tier: "focused" });
  }
} catch (error) { console.error(error); process.exitCode ||= 1; }
