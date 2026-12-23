/** a handler call captures only its own output, working directory and exit code, whatever ran before it */
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runHandlerAt, runInProcessAt } from "../../helpers/handler.js";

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

  it("runs nothing for a call whose case was cut while it waited for its turn", async () => {
    const [abandonedRoot, root] = [await folder(), await folder()];
    const started = gate(), finish = gate();
    const abandoned = runHandlerAt(abandonedRoot, async () => { started.open(); await finish.opened; });
    await started.opened;
    const cut = new AbortController();
    let ran = false;
    const late = runHandlerAt(root, async () => { ran = true; process.exitCode = 4; }, { signal: cut.signal });
    cut.abort(new Error("case cut"));
    finish.open();

    await expect(late).rejects.toThrow("case cut");
    await abandoned;
    expect(ran).toBe(false);
    expect(process.cwd()).toBe(startedIn);
    expect(await runHandlerAt(root, async () => {})).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });

  it("starts the next call after one whose handler throws", async () => {
    const root = await folder();
    const failed = runHandlerAt(root, async () => { throw new Error("handler failed"); });
    const next = runHandlerAt(root, async () => { process.stderr.write("next\n"); });

    await expect(failed).rejects.toThrow("handler failed");
    expect(await next).toEqual({ stdout: "", stderr: "next\n", exitCode: 0 });
  });
});

describe("runInProcessAt", () => {
  it("takes the handler queue's turn and restores the working directory and exit code", async () => {
    const [handlerRoot, root] = [await folder(), await folder()];
    const exitCodeBefore = process.exitCode;
    const started = gate(), finish = gate();
    const events: string[] = [];
    const handler = runHandlerAt(handlerRoot, async () => {
      events.push("handler start");
      started.open();
      await finish.opened;
      events.push("handler end");
    });
    await started.opened;
    const call = runInProcessAt(root, async () => {
      events.push("call start");
      process.exitCode = 5;
      const cwd = process.cwd();
      events.push("call end");
      return cwd;
    });
    finish.open();

    await handler;
    expect(await call).toBe(root);
    expect(events).toEqual(["handler start", "handler end", "call start", "call end"]);
    expect(process.cwd()).toBe(startedIn);
    expect(process.exitCode).toBe(exitCodeBefore);
  });

  it("runs nothing once its case's signal has aborted", async () => {
    const root = await folder();
    let ran = false;
    await expect(runInProcessAt(root, async () => { ran = true; }, AbortSignal.abort(new Error("case cut"))))
      .rejects.toThrow("case cut");
    expect(ran).toBe(false);
    expect(process.cwd()).toBe(startedIn);
  });
});
