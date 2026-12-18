/** serialized, operation-owned Git ref transactions over one native process */
import { execa } from "execa";
import { resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { gitExecutable } from "./executable.mjs";
import { assertGitNotCanceled, bindGitProcessCancellation } from "./process-cancellation.js";
import { GitProcessError, normalizeGitRejection, type GitInvocation } from "./process-error.js";

interface RefUpdateInvocation {
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  maxBuffer: number;
  input: string;
  signal?: AbortSignal;
}

/** own a lazily opened ref-update process and drain admitted transactions on close */
export class GitRefUpdateSession {
  private process?: RefUpdateProcess;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;

  /** submit one complete start, prepare, and commit exchange */
  run(input: RefUpdateInvocation): Promise<string> {
    if (this.closed) return Promise.reject(new Error("The Git ref update session is closed"));
    const pending = this.queue.then(() => this.transact(input));
    this.queue = pending.catch(() => undefined);
    return pending;
  }

  /** end stdin and wait for Git to release its handles */
  async close(): Promise<void> {
    this.closed = true;
    const pending = this.queue.then(() => this.closeProcess());
    this.queue = pending.catch(() => undefined);
    await pending;
  }

  private async closeProcess(): Promise<void> {
    const child = this.process;
    this.process = undefined;
    await child?.close();
  }

  private async transact(input: RefUpdateInvocation): Promise<string> {
    assertGitNotCanceled(input.signal, { command: "git", args: input.args });
    const cwd = resolve(input.cwd ?? ".");
    const env = input.env ?? { ...process.env };
    const key = JSON.stringify([cwd, input.args, Object.entries(env).sort(([a], [b]) => a.localeCompare(b)), input.maxBuffer]);
    if (this.process && this.process.key !== key) {
      await this.closeProcess();
      // a cancellation during the close must stop the transaction before the replacement process receives it
      assertGitNotCanceled(input.signal, { command: "git", args: input.args });
    }
    const child = this.process ??= new RefUpdateProcess({ ...input, cwd, env }, key);
    try {
      return await child.transact(input);
    } catch (error) {
      this.process = undefined;
      await child.close(true);
      throw error;
    }
  }
}

const replies = ["start: ok", "prepare: ok", "commit: ok"];

class RefUpdateProcess {
  private readonly child;
  private readonly completion: Promise<GitProcessError | undefined>;
  private readonly invocation: GitInvocation;
  private readonly stdout: Readable;
  private readonly stdin: Writable;
  private exchange?: RefUpdateExchange;
  private exited = false;

  constructor(input: RefUpdateInvocation, readonly key: string) {
    this.invocation = { command: "git", args: input.args };
    const child = this.child = execa(gitExecutable(input.env), input.args, {
      cwd: input.cwd, env: input.env, extendEnv: false, buffer: false,
    });
    this.stdout = child.stdout;
    this.stdin = child.stdin;
    // Git's exit and diagnostics identify a refusal even when the write meets a closed pipe
    this.stdin.on("error", () => undefined);
    this.stdout.setEncoding("utf8").on("data", (text: string) => this.exchange?.receiveStdout(text));
    child.stderr.setEncoding("utf8").on("data", (text: string) => this.exchange?.receiveStderr(text));
    const closed = child.pid === undefined ? Promise.resolve()
      : new Promise<void>((resolve) => { child.nodeChildProcess.once("close", () => { resolve(); }); });
    this.completion = child.then(() => undefined, (error: unknown) => normalizeGitRejection(error, this.invocation))
      .then(async (error) => {
        await closed;
        this.exited = true;
        this.exchange?.finish();
        return error;
      });
  }

  async transact(input: RefUpdateInvocation): Promise<string> {
    const exchange = this.exchange = new RefUpdateExchange(input.maxBuffer, () => this.child.kill("SIGKILL"));
    const cancellation = { requested: false, descendantsUnconfirmed: false };
    const dispose = bindGitProcessCancellation(this.child, input.signal, () => { cancellation.requested = true; },
      (unconfirmed) => {
        cancellation.descendantsUnconfirmed = unconfirmed;
        this.stdout.destroy();
        this.child.stderr.destroy();
      });
    try {
      if (this.exited) exchange.finish();
      // send commit with prepare so Git never holds a prepared lock while waiting on the caller
      else this.stdin.write(input.input);
      const result = await exchange.reply;
      await dispose();
      if (cancellation.requested) {
        const exit = await this.completion;
        throw new GitProcessError({ ...this.invocation, kind: "canceled", isCanceled: true,
          exitCode: exit?.exitCode, signal: exit?.signal,
          descendantsUnconfirmed: cancellation.descendantsUnconfirmed, stdout: exchange.stdout, stderr: exchange.stderr });
      }
      if (result && !exchange.unexpected && !exchange.overflowed) return exchange.stdout;
      throw await this.failure(exchange);
    } finally {
      this.exchange = undefined;
      await dispose();
    }
  }

  private async failure(exchange: RefUpdateExchange): Promise<GitProcessError> {
    const error = await this.completion;
    const { stdout, stderr } = exchange;
    if (exchange.overflowed) {
      return new GitProcessError({ ...this.invocation, kind: "output-limit", isMaxBuffer: true, stdout, stderr });
    }
    if (exchange.unexpected) {
      return new GitProcessError({ ...this.invocation, kind: "unexpected", stdout, stderr });
    }
    return new GitProcessError({ ...this.invocation, kind: error?.kind ?? "unexpected",
      exitCode: error?.exitCode, signal: error?.signal, stdout, stderr, cause: error });
  }

  async close(force = false): Promise<void> {
    if (force) {
      this.child.kill("SIGKILL");
      this.stdout.destroy();
      this.child.stderr.destroy();
    } else {
      this.stdin.end();
    }
    const error = await this.completion;
    if (error && !force) throw error;
  }
}

class RefUpdateExchange {
  private readonly output: string[] = [];
  private readonly diagnostics: string[] = [];
  private outputLength = 0;
  private diagnosticLength = 0;
  private pendingLine = "";
  private nextReply = 0;
  private settle!: (value: boolean) => void;
  readonly reply = new Promise<boolean>((resolve) => { this.settle = resolve; });
  overflowed = false;
  unexpected = false;

  constructor(private readonly maxBuffer: number, private readonly stop: () => void) {}

  get stdout(): string { return this.output.join(""); }
  get stderr(): string { return this.diagnostics.join(""); }

  receiveStdout(text: string): void {
    this.output.push(text.slice(0, Math.max(0, this.maxBuffer - this.outputLength)));
    this.outputLength += text.length;
    if (this.outputLength > this.maxBuffer) {
      this.overflow();
      return;
    }
    const lines = (this.pendingLine + text).split("\n");
    this.pendingLine = lines.pop() ?? "";
    for (const line of lines) {
      if (line.replace(/\r$/u, "") !== replies[this.nextReply]) {
        this.unexpected = true;
        this.stop();
        return;
      }
      this.nextReply += 1;
    }
    if (this.nextReply === replies.length) {
      if (this.pendingLine === "") this.settle(true);
      else {
        this.unexpected = true;
        this.stop();
      }
    }
  }

  receiveStderr(text: string): void {
    this.diagnostics.push(text.slice(0, Math.max(0, this.maxBuffer - this.diagnosticLength)));
    this.diagnosticLength += text.length;
    if (this.diagnosticLength > this.maxBuffer) this.overflow();
  }

  finish(): void { this.settle(false); }

  private overflow(): void {
    this.overflowed = true;
    this.stop();
  }
}
