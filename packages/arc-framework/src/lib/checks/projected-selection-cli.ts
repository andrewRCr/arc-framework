/** Spawn and validate the local ARC selection command without composing a store in this process. */
import { execa } from "execa";
import { z } from "zod";
import { environmentForGitCwd } from "../git/process-executor.js";
import { isManagedPath } from "../kernel/index.js";
import type { PathListSelection } from "./path-list.js";

/** Literal local CLI execution boundary. */
export type ProjectedSelectionCommand = (command: string, args: readonly string[], root: string) =>
  Promise<{ exitCode: number; stdout: string; stderr: string }>;

const SelectionPathsSchema = z.strictObject({ paths: z.array(z.string().refine(isManagedPath)) });
const SelectionRefusalSchema = z.object({ status: z.literal("refused"), refusal: z.object({
  code: z.string().min(1), condition: z.string().min(1), remedy: z.object({ text: z.string().min(1) }),
}) });

/** Ask ARC for this checkout's editable projected Markdown paths. */
export async function readProjectedSelectionViaCli(root: string, options: { changed: boolean },
  run: ProjectedSelectionCommand = runSelection): Promise<PathListSelection> {
  return decodeSelection(await run("npx", ["arc", "selection", "--json", ...(options.changed ? ["--changed"] : [])], root));
}

async function runSelection(command: string, args: readonly string[], root: string) {
  const result = await execa(command, args, { cwd: root, env: environmentForGitCwd(root), extendEnv: false, reject: false, stdin: "ignore" });
  return { exitCode: result.exitCode ?? 1, stdout: result.stdout, stderr: result.stderr };
}

function decodeSelection(result: Awaited<ReturnType<ProjectedSelectionCommand>>): PathListSelection {
  let output: unknown;
  try { output = JSON.parse(result.stdout); } catch { /* Preserve process diagnostics before reporting malformed output. */ }
  const refusal = SelectionRefusalSchema.safeParse(output);
  if (refusal.success) return { status: "unavailable",
    reason: `${refusal.data.refusal.code}: ${refusal.data.refusal.condition}\n${refusal.data.refusal.remedy.text}` };
  if (result.exitCode !== 0) return { status: "unavailable", reason: result.stderr.trim() || result.stdout.trim()
    || `arc selection: exited ${result.exitCode}; repair the command failure, then retry.` };
  const selected = SelectionPathsSchema.safeParse(output);
  return selected.success ? { status: "ok", paths: selected.data.paths }
    : { status: "unavailable", reason: "arc selection returned an invalid JSON path list; repair its output, then retry." };
}
