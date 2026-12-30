/** share repeatable Git observations for one review command */
import { resolve } from "node:path";
import { gitSubcommandIndex, type ExecResult, type GitExec, type RawGitExec, type RawGitResult } from "./exec.js";
import { isGitObjectId } from "./object-id.js";

type ReadKind = "fixed" | "object";
type ExecControls = NonNullable<Parameters<GitExec>[2]>;
type RawControls = NonNullable<Parameters<RawGitExec>[1]>;

const exactExpression = /^[0-9a-f]{40}(?:[0-9a-f]{24})?(?:\^\{(?:tree|commit|object)\}|:[^\0]+)?$/u;
const revParseFlags = new Set(["--verify", "--quiet", "--end-of-options"]);
const mergeBaseFlags = new Set(["--all", "-a", "--is-ancestor"]);
const treeFlags = new Set(["-z", "-r", "-t", "-d", "-l", "--full-tree", "--full-name", "--name-only", "--name-status"]);

function commandArguments(args: readonly string[]): readonly string[] {
  return args.slice(gitSubcommandIndex(args));
}

function exactRevision(args: readonly string[]): boolean {
  const revisions = args.filter(value => !revParseFlags.has(value));
  return revisions.length === 1 && exactExpression.test(revisions[0] ?? "");
}

function exactMergeBase(args: readonly string[]): boolean {
  const endpoints = args.filter(value => !mergeBaseFlags.has(value));
  return endpoints.length === 2 && endpoints.every(isGitObjectId);
}

function exactBatch(input: string | undefined): boolean {
  if (!input?.endsWith("\n")) return false;
  return input.slice(0, -1).split("\n").every(isGitObjectId);
}

function exactObjectQuestion(command: string | undefined, args: readonly string[], input: string | undefined): boolean {
  if (command === "rev-parse") return exactRevision(args) || args.length === 1 && args[0] === "--is-shallow-repository";
  if (command === "merge-base") return exactMergeBase(args);
  if (command === "ls-tree") {
    return exactExpression.test(args.find(value => !treeFlags.has(value) && !value.startsWith("--format=")) ?? "");
  }
  if (command !== "cat-file") return false;
  if (args.length === 1 && args[0] === "--batch-check") return exactBatch(input);
  return args.length === 2 && ["-t", "-e"].includes(args[0] ?? "") && exactExpression.test(args[1] ?? "");
}

const fixedQuestions = new Set(["--version", "rev-parse --git-common-dir", "config --null --get arc.identity", "config --get arc.identity"]);

/** identify the Git queries eligible for reuse */
export function reviewGitReadKind(argv: readonly string[], input?: string): ReadKind | undefined {
  const [command, ...args] = commandArguments(argv);
  if (fixedQuestions.has(argv.join(" "))) return "fixed";
  return exactObjectQuestion(command, args, input) ? "object" : undefined;
}

function executionKey(cwd: string, args: readonly string[], options: ExecControls | RawControls | undefined): string {
  const controls = Object.entries(options ?? {}).filter(([key, value]) => key !== "cwd" && value !== undefined);
  const environment = Object.entries(process.env).sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify([resolve(cwd), args, controls.sort(([left], [right]) => left.localeCompare(right)), environment]);
}

function retain<T>(answers: Map<string, Promise<T>>, key: string, read: () => Promise<T>,
  keep?: (answer: T) => boolean): Promise<T> {
  const prior = answers.get(key);
  if (prior !== undefined) return prior;
  const pending = Promise.resolve().then(read);
  answers.set(key, pending);
  const forget = () => { if (answers.get(key) === pending) answers.delete(key); };
  void pending.then(answer => { if (keep !== undefined && !keep(answer)) forget(); }, forget);
  return pending;
}

/** repository reads scoped to a command and suspended by its freshness boundaries */
export class ReviewGitReadSession {
  private readonly fixed = new Map<string, Promise<ExecResult>>();
  private readonly objects = new Map<string, Promise<ExecResult>>();
  private readonly rawObjects = new Map<string, Promise<RawGitResult>>();
  private liveDepth = 0;

  /** invalidate graph and object answers across fetches and fresh observations */
  async withLiveObjects<T>(action: () => Promise<T>): Promise<T> {
    this.clearObjects();
    this.liveDepth++;
    try { return await action(); }
    finally { this.liveDepth--; }
  }

  /** use the command's plain Git adapter */
  wrapExec(exec: GitExec, cwd: string, fetch: <T>(action: () => Promise<T>) => Promise<T>): GitExec {
    return (command, args, options) => {
      const read = () => exec(command, args, options);
      if (command !== "git") return read();
      if (args[gitSubcommandIndex(args)] === "fetch") return this.withLiveObjects(() => fetch(read));
      const kind = reviewGitReadKind(args, options?.input);
      if (!kind || options?.signal !== undefined || (kind === "object" && (this.liveDepth > 0 || options?.freshObject))) return read();
      const key = executionKey(options?.cwd ?? cwd, args, options);
      const batch = args.includes("--batch-check");
      return retain(kind === "fixed" ? this.fixed : this.objects, key, read,
        batch ? answer => !/ missing$/mu.test(answer.stdout) : undefined);
    };
  }

  /** use the command's byte-preserving adapter with the same freshness boundaries */
  wrapRaw(exec: RawGitExec, cwd: string): RawGitExec {
    return (args, options) => {
      const read = () => exec(args, options);
      if (this.liveDepth > 0 || options?.signal || options?.input || options?.inputFile || options?.outputFile
        || options?.batchReader || reviewGitReadKind(args) !== "object") return read();
      return retain(this.rawObjects, executionKey(options?.cwd ?? cwd, args, options), read);
    };
  }

  private clearObjects(): void {
    this.objects.clear();
    this.rawObjects.clear();
  }
}
