/** disposable checkout-local records of successful check executions */
import { join } from "node:path";
import type { GitExec } from "../git/exec.js";
import { resolveCheckoutGitDir } from "../git/exec.js";
import { classifyFilesystemAccessFault, type FilesystemAccessFault } from "../fs.js";
import { z } from "zod";

const CheckPassKeySchema = z.string().regex(/^[0-9a-f]{64}$/u);
const CheckPassRecordSchema = z.strictObject({
  schemaVersion: z.literal(1), id: z.string(), key: CheckPassKeySchema, outcome: z.literal("passed"), output: z.string(),
});

/** complete successful execution payload stored under its content key */
export interface CheckPassRecord {
  schemaVersion: 1;
  id: string;
  key: string;
  outcome: "passed";
  output: string;
}

/** directory and filesystem boundaries for disposable pass storage */
export interface CheckPassStoreIO {
  directory(): Promise<string>;
  readFile(path: string): Promise<string>;
  createFile(path: string, content: string): Promise<void>;
}

/** whether a pass is available for later gates to reuse; `directory` is named once it resolved */
export type CheckPassWrite =
  | { status: "recorded" }
  | { status: "unavailable"; cause: FilesystemAccessFault | "other"; directory?: string };

/** best-effort pass lookup and create-only publication */
export interface CheckPassStore {
  get(key: string, id: string): Promise<CheckPassRecord | null>;
  put(record: CheckPassRecord): Promise<CheckPassWrite>;
}

/**
 * bind disposable pass storage to one checkout
 * @param io - injectable directory and complete-file boundaries
 * @returns a pass store whose faults never authorize a hit or refuse execution
 */
export function createCheckPassStore(io: CheckPassStoreIO): CheckPassStore {
  const get = async (key: string, id: string): Promise<CheckPassRecord | null> => {
    if (!CheckPassKeySchema.safeParse(key).success) return null;
    try {
      const directory = await io.directory();
      const parsed = CheckPassRecordSchema.safeParse(JSON.parse(await io.readFile(join(directory, `${key}.json`))));
      return parsed.success && parsed.data.key === key && parsed.data.id === id ? parsed.data : null;
    } catch {
      return null;
    }
  };
  const put = async (record: CheckPassRecord): Promise<CheckPassWrite> => {
    const parsed = CheckPassRecordSchema.safeParse(record);
    if (!parsed.success) return { status: "unavailable", cause: "other" };
    let directory: string;
    try {
      directory = await io.directory();
    } catch {
      return { status: "unavailable", cause: "other" };
    }
    try {
      await io.createFile(join(directory, `${parsed.data.key}.json`), `${JSON.stringify(parsed.data)}\n`);
      return { status: "recorded" };
    } catch (error) {
      // an earlier writer's pass under the same key serves later gates equally; an occupied path alone does not
      if (await get(parsed.data.key, parsed.data.id) !== null) return { status: "recorded" };
      return { status: "unavailable", cause: classifyFilesystemAccessFault(error) ?? "other", directory };
    }
  };
  return { get, put };
}

/**
 * resolve the private execution-record directory for one checkout
 * @param git - injectable Git process boundary
 * @param cwd - repository root
 * @returns the worktree's own check-record directory
 */
export async function checkRecordDirectory(git: GitExec, cwd: string): Promise<string> {
  return join(await resolveCheckoutGitDir(git, cwd), "arc-checks");
}
