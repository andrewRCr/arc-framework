/** Terminal presentation keeps stdout for a machine-readable command's document. */
import { EventEmitter } from "node:events";
import { Writable } from "node:stream";

import { afterEach, describe, expect, it, vi } from "vitest";

import { runWithMachineOutput } from "../../src/lib/machine-output-scope.js";
import * as p from "../../src/lib/terminal.js";

function captureStandardStreams(): { stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    stdout.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderr.push(String(chunk));
    return true;
  });
  return { stdout, stderr };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("terminal presentation", () => {
  it("writes to stdout outside a machine-output scope", () => {
    const streams = captureStandardStreams();

    p.log.error("refused here");

    expect(streams.stdout.join("")).toContain("refused here");
    expect(streams.stderr).toEqual([]);
  });

  it("writes every presentation call to stderr inside a machine-output scope, across awaits", async () => {
    const streams = captureStandardStreams();

    await runWithMachineOutput(async () => {
      await Promise.resolve();
      p.intro("arc command");
      p.log.error("refused here");
      p.log.warn("warned here");
      p.note("note body", "Note title");
      const progress = p.spinner();
      progress.start("Starting");
      progress.stop("progress done");
      p.outro("done here");
    });

    expect(streams.stdout).toEqual([]);
    const written = streams.stderr.join("");
    for (const text of ["arc command", "refused here", "warned here", "note body", "Note title", "progress done", "done here"]) {
      expect(written).toContain(text);
    }
  });

  it.each([true, false])("redraws progress on an output with isTTY=%s", (isTTY) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const writes: string[] = [];
    const output = Object.assign(new Writable({
      write(chunk, _encoding, done) {
        writes.push(String(chunk));
        done();
      },
    }), { isTTY, columns: 20 });
    const progress = p.spinner({ output, delay: 10, withGuide: false });

    try {
      progress.start("Starting");
      vi.advanceTimersByTime(10);
      progress.message("Working across a wrapped line");
      vi.advanceTimersByTime(10);
      progress.message("Last frame");
      vi.advanceTimersByTime(10);
      progress.clear();

      const erases = writes.filter((chunk) => chunk.includes("\u001b[J"));
      expect(erases).toHaveLength(3);
      if (isTTY) {
        expect(erases[0]).toContain("\u001b[1G\u001b[J");
        expect(erases[0]).toContain("Working");
        expect(erases[1]).toContain("\u001b[1A\u001b[1G\u001b[J");
        expect(erases[1]).toContain("Last frame");
        expect(erases[2]).toBe("\u001b[1G\u001b[J\u001b[?25h");
      } else {
        expect(erases).toEqual(["\u001b[J", "\u001b[J", "\u001b[J"]);
      }
    } finally {
      progress.clear();
      vi.useRealTimers();
    }
  });

  it("redraws and handles resize with an immutable output write method", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const readColumns = vi.fn(() => 42);
    const writes: string[] = [];
    const output = new Writable({ write(chunk, _encoding, done) {
      writes.push(String(chunk));
      done();
    } });
    Object.defineProperties(output, {
      isTTY: { value: true },
      columns: { get: readColumns },
      write: { value: output.write },
    });
    const progress = p.spinner({ output, delay: 10, withGuide: false });

    let started = false;
    try {
      progress.start("Starting");
      started = true;
      vi.advanceTimersByTime(10);
      readColumns.mockReturnValue(80).mockClear();
      expect(output.emit("resize")).toBe(true);
      expect(readColumns).toHaveBeenCalled();

      writes.length = 0;
      progress.message("Working");
      vi.advanceTimersByTime(10);
      const redraws = writes.filter((chunk) => chunk.includes("\u001b[J"));
      expect(redraws).toHaveLength(1);
      expect(redraws[0]).toContain("\u001b[1G\u001b[J");
      expect(redraws[0]).toContain("Working");
    } finally {
      try { if (started) progress.clear(); }
      finally { vi.useRealTimers(); }
    }
    expect(output.listenerCount("resize")).toBe(0);
  });

  it("removes a custom stream's upstream resize subscription on each clear", () => {
    const upstream = new EventEmitter();
    const output = Object.assign(new Writable({
      write(_chunk, _encoding, done) { done(); },
    }), { isTTY: true, columns: 40 });
    const resize = () => { output.emit("resize"); };
    const on = output.on.bind(output);
    const removeListener = output.removeListener.bind(output);
    vi.spyOn(output, "on").mockImplementation((event, listener) => {
      if (event === "resize" && output.listenerCount(event) === 0) upstream.on(event, resize);
      return on(event, listener);
    });
    vi.spyOn(output, "removeListener").mockImplementation((event, listener) => {
      const stream = removeListener(event, listener);
      if (event === "resize" && output.listenerCount(event) === 0) upstream.removeListener(event, resize);
      return stream;
    });
    const progress = p.spinner({ output, withGuide: false });

    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        progress.start("Working");
        expect(upstream.listenerCount("resize")).toBe(1);
        progress.clear();
        expect(output.listenerCount("resize")).toBe(0);
        expect(upstream.listenerCount("resize")).toBe(0);
      }
    } finally {
      progress.clear();
    }
  });

  it("cancels progress and leaves the command running its cleanup after SIGINT", () => {
    const streams = captureStandardStreams();
    const onInterrupt = vi.fn();
    const spinner = p.spinner({ onInterrupt, cancelMessage: "Interrupted." });
    const listeners = new Set(process.listeners("SIGINT"));
    const previousExitCode = process.exitCode;
    spinner.start("Running");
    const interrupt = process.listeners("SIGINT").find((listener) => !listeners.has(listener));
    try {
      expect(interrupt).toBeDefined();
      interrupt?.("SIGINT");
      interrupt?.("SIGINT");

      expect(spinner.isCancelled).toBe(true);
      expect(onInterrupt).toHaveBeenCalledOnce();
      expect(process.exitCode).toBe(130);
      expect(streams.stdout.join("")).toContain("Interrupted.");
      expect(process.listeners("SIGINT")).toContain(interrupt);

      spinner.stop();
      expect(process.listeners("SIGINT")).not.toContain(interrupt);
    } finally {
      spinner.clear();
      process.exitCode = previousExitCode;
    }
  });

  it("keeps an output the caller names inside a machine-output scope", () => {
    const named: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, done) {
        named.push(String(chunk));
        done();
      },
    });
    const streams = captureStandardStreams();

    runWithMachineOutput(() => p.log.warn("named output", { output: sink }));

    expect(named.join("")).toContain("named output");
    expect(streams.stdout).toEqual([]);
    expect(streams.stderr).toEqual([]);
  });
});
