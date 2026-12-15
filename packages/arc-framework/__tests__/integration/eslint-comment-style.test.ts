/** the final-period rule runs on the files listed as following the house comment style, and nowhere else */

import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const packageRoot = resolve(import.meta.dirname, "../..");
const eslint = new ESLint({ cwd: packageRoot, overrideConfig: [tseslint.configs.disableTypeChecked] });
const text = "/** reads the value. */\n\n/** reads the value */\nexport function read(): number {\n  return 1;\n}\n";

async function ruleIds(path: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(text, { filePath: resolve(packageRoot, path) });
  return (result?.messages ?? []).map(({ ruleId }) => ruleId).filter((ruleId) => ruleId === "arc/comment-final-period");
}

describe("house comment style lint scope", () => {
  it("reports a final period in a listed file", async () => {
    expect(await ruleIds("src/scripts/comment-style-check.ts")).toEqual(["arc/comment-final-period"]);
  });

  it("leaves an unlisted file alone until its area is swept", async () => {
    expect(await ruleIds("src/scripts/portability-verdict.ts")).toEqual([]);
  });
});
