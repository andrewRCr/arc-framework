/** a handler call captures only its own output, working directory and exit code, whatever ran before it */
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runHandlerAt } from "../../helpers/handler.js";

const roots: string[] = [];
const startedIn = process.cwd();

async function folder(): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "arc-handler-")));
  roots.push(root);
  return root;
}

/** a step a test opens by hand */
function gate(): { opened: Promise<void>; open: () => void } {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { opened, open };
}

afterEach(async () => {
  process.chdir(startedIn);
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("runHandlerAt", () => {
  it("starts a call only once the one an abandoned test left running has ended", async () => {
    const [abandonedRoot, root] = [await folder(), await folder()];
    const started = gate(), finish = gate();
    const abandoned = runHandlerAt(abandonedRoot, async () => {
      process.stdout.write("abandoned start\n");
      started.open();
      await finish.opened;
      process.stdout.write(`abandoned end in ${process.cwd()}\n`);
      process.exitCode = 3;
    }, { env: { ARC_HANDLER_TEST: "abandoned" } });
    await started.opened;

    const next = runHandlerAt(root, async () => {
      process.stdout.write(`next in ${process.cwd()} with ${String(process.env.ARC_HANDLER_TEST)}\n`);
    });
    finish.open();

    expect(await next).toEqual({ stdout: `next in ${root} with undefined\n`, stderr: "", exitCode: 0 });
    expect(await abandoned).toEqual({ stdout: `abandoned start\nabandoned end in ${abandonedRoot}\n`, stderr: "",
      exitCode: 3 });
    expect(process.cwd()).toBe(startedIn);
  });

  it("starts the next call after one whose handler throws", async () => {
    const root = await folder();
    const failed = runHandlerAt(root, async () => { throw new Error("handler failed"); });
    const next = runHandlerAt(root, async () => { process.stderr.write("next\n"); });

    await expect(failed).rejects.toThrow("handler failed");
    expect(await next).toEqual({ stdout: "", stderr: "next\n", exitCode: 0 });
  });
});
