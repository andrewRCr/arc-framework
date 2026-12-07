/** Pin one operation to its store repository without inheriting code-repository configuration. */
import type { ExecResult, GitExec, GitExecOptions } from "../../git/exec.js";
import { isCompletedGitFailure, isGitProcessError } from "../../git/process-error.js";
import { ArcError } from "../../kernel/errors.js";
import type { RefBackendContext } from "./context.js";

/** Bind all executor variants while keeping identity and locks rooted in the code checkout. */
export function bindRefRepository(context: RefBackendContext, commonDir: string, gitDir: string | null): RefBackendContext {
  const source = context.repository?.source ?? context;
  const repository = { commonDir, gitDir, source };
  if (gitDir === null) return { ...source, repository,
    exec: (command, args, options) => command === "git" && args[0] === "commit-tree"
      ? execWithIdentityDiagnostic(source.exec, args, options)
      : source.exec(command, args, options),
  };
  let person: Promise<string[]> | undefined;
  const argsFor = async (args: string[]): Promise<string[]> => [
    `--git-dir=${gitDir}`,
    ...args[0] === "commit-tree" ? await (person ??= codeCommitIdentityArgs(source)) : [],
    ...args,
  ];
  return { ...source, repository,
    exec: async (command, args, options) => source.exec(command, await argsFor(args), { ...options, cwd: source.checkoutRoot }),
    execInput: async (args, input, options) => source.execInput(await argsFor(args), input, { ...options, cwd: source.checkoutRoot }),
    rawExec: async (args, options) => source.rawExec(await argsFor(args), { ...options, cwd: source.checkoutRoot }),
  };
}

/** Render the checkout's resolved author and committer as native commit configuration for its separate state repository. */
export async function codeCommitIdentityArgs(context: RefBackendContext): Promise<string[]> {
  const identities = await Promise.all(["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"].map(async (variable) => {
    const { stdout } = await execWithIdentityDiagnostic(context.exec, ["var", variable], { cwd: context.checkoutRoot });
    const parsed = /^(.*) <([^<>]*)> -?\d+ [+-]\d{4}$/u.exec(stdout.trim());
    if (!parsed) throw new Error(`Git returned an invalid ${variable} for the code repository`);
    return { name: parsed[1] ?? "", email: parsed[2] ?? "" };
  }));
  return identities.flatMap(({ name, email }, index) => {
    const role = index === 0 ? "author" : "committer";
    return ["-c", `${role}.name=${name}`, "-c", `${role}.email=${email}`];
  });
}

/** On either store layout, translate Git's own missing-identity diagnostic at the point it resolves the identity. */
async function execWithIdentityDiagnostic(exec: GitExec, args: string[], options?: GitExecOptions): Promise<ExecResult> {
  try {
    return await exec("git", args, { ...options, diagnosticLocale: "stable" });
  } catch (error) {
    if (isGitProcessError(error) && isCompletedGitFailure(error)
      && /^(?:Author|Committer) identity unknown\r?$/mu.test(error.stderr)) {
      throw new ArcError(
        'Git author or committer identity is missing. In the code checkout, run `git config user.name "Your Name"` and '
          + '`git config user.email "you@example.com"`, then retry.',
        "store.git-identity-missing", { cause: error },
      );
    }
    throw error;
  }
}
