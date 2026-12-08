/**
 * Terminal presentation shared by handlers without exposing question acquisition.
 *
 * Clack writes to stdout unless told otherwise. Inside a machine-output scope every presentation call here writes to
 * stderr instead, so a command's machine-readable document is the only thing on its stdout. An output the caller
 * names explicitly is kept.
 */
import type { Writable } from "node:stream";

import * as clack from "@clack/prompts";

import { inMachineOutputScope } from "./machine-output-scope.js";

/** Point the options argument at stderr inside a machine-output scope, leaving the arguments untouched otherwise. */
function routed<Args extends unknown[]>(args: Args, optionsIndex: number): Args {
  if (!inMachineOutputScope()) return args;
  const options = args[optionsIndex] as { output?: Writable } | undefined;
  if (options?.output !== undefined) return args;
  const next: unknown[] = [...args];
  next[optionsIndex] = { ...options, output: process.stderr };
  return next as Args;
}

/** Clack's log, routed off stdout inside a machine-output scope. */
export const log = {
  message(...args: Parameters<typeof clack.log.message>): void {
    clack.log.message(...routed(args, 1));
  },
  info(...args: Parameters<typeof clack.log.info>): void {
    clack.log.info(...routed(args, 1));
  },
  success(...args: Parameters<typeof clack.log.success>): void {
    clack.log.success(...routed(args, 1));
  },
  step(...args: Parameters<typeof clack.log.step>): void {
    clack.log.step(...routed(args, 1));
  },
  warn(...args: Parameters<typeof clack.log.warn>): void {
    clack.log.warn(...routed(args, 1));
  },
  warning(...args: Parameters<typeof clack.log.warning>): void {
    clack.log.warning(...routed(args, 1));
  },
  error(...args: Parameters<typeof clack.log.error>): void {
    clack.log.error(...routed(args, 1));
  },
};

/** Clack's intro, routed off stdout inside a machine-output scope. */
export function intro(...args: Parameters<typeof clack.intro>): void {
  clack.intro(...routed(args, 1));
}

/** Clack's outro, routed off stdout inside a machine-output scope. */
export function outro(...args: Parameters<typeof clack.outro>): void {
  clack.outro(...routed(args, 1));
}

/** Clack's note, routed off stdout inside a machine-output scope. */
export function note(...args: Parameters<typeof clack.note>): void {
  clack.note(...routed(args, 2));
}

/** Clack's cancel, routed off stdout inside a machine-output scope. */
export function cancel(...args: Parameters<typeof clack.cancel>): void {
  clack.cancel(...routed(args, 1));
}

type SpinnerOptions = NonNullable<Parameters<typeof clack.spinner>[0]> & {
  /** Tell a caller it can stop at its next safe interruption point. */
  onInterrupt?: () => void;
};

/** Present progress while ARC owns Ctrl-C and waits for command cleanup. */
export function spinner(options?: SpinnerOptions): ReturnType<typeof clack.spinner> {
  const { onInterrupt, onCancel, ...presentation } = options ?? {};
  let active = false;
  let interrupted = false;
  const inner = clack.spinner(...routed([{
    ...presentation,
    onCancel: () => {
      detach();
      onCancel?.();
    },
  }], 0));

  function detach(): void {
    if (interrupted) return;
    active = false;
    process.off("SIGINT", interrupt);
  }

  function interrupt(): void {
    if (interrupted) return;
    interrupted = true;
    inner.cancel(presentation.cancelMessage ?? "Canceled");
    // Let operations unwind through their own finally blocks and flush output.
    process.exitCode = 130;
    onInterrupt?.();
    onCancel?.();
  }

  const finish = (method: "stop" | "cancel" | "error" | "clear") => (message?: string) => {
    detach();
    inner[method](message);
  };

  return {
    start(message) {
      if (interrupted || active) return;
      active = true;
      process.on("SIGINT", interrupt);
      inner.start(message);
      // Clack puts stdin in raw mode and handles the Ctrl-C byte with exit(0).
      // In normal terminal mode, Ctrl-C reaches ARC as SIGINT instead.
      if (process.stdin.isRaw) process.stdin.setRawMode(false);
    },
    stop: finish("stop"),
    cancel: finish("cancel"),
    error: finish("error"),
    clear: finish("clear"),
    message(message) { inner.message(message); },
    get isCancelled() { return interrupted || inner.isCancelled; },
  };
}
