import { existsSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { makeTempRoot, removeGitBackedDir, trackTestDirs } from "../helpers/temp-repo.js";

interface CaseValue {
  root: string;
  value: string;
}

describe.sequential("per-case cleanup", () => {
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => { resume = resolve; });
  let continuation: Promise<string> | undefined;
  let firstRoot: string;
  let secondRoot: string;

  beforeEach<CaseValue>(async (context) => {
    const trackDir = trackTestDirs(context);
    context.root = trackDir(await makeTempRoot("arc-case-"));
    context.value = context.root;
  });

  it<CaseValue>("can finish while its body has more work pending", (context) => {
    const trackDir = trackTestDirs(context);
    firstRoot = context.root;
    // model a cut by letting teardown run while the continuation is parked
    continuation = gate.then(async () => {
      context.value = "late value";
      return trackDir(await makeTempRoot("arc-late-case-"));
    });
  });

  it<CaseValue>("keeps its value when the earlier case resumes", async (context) => {
    secondRoot = context.root;
    expect(existsSync(firstRoot)).toBe(false);
    expect(context.value).toBe(secondRoot);
    resume();
    const lateRoot = await continuation;
    expect(lateRoot).toBeDefined();
    expect(context.value).toBe(secondRoot);
  });

  afterAll(async () => {
    resume();
    const lateRoot = await continuation;
    if (lateRoot === undefined) return;
    try {
      expect(existsSync(secondRoot)).toBe(false);
      expect(existsSync(lateRoot), "the second case's teardown removed the late directory").toBe(true);
    } finally {
      await removeGitBackedDir(lateRoot);
    }
  });
});
