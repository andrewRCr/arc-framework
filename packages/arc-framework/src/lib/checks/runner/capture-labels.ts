/** say, inside each captured folder, which process made it and which adapter attempt may use it */
import { lstat, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { NATIVE_LEASE_PROCESS } from "../../lease-process.js";

const CAPTURE_PREFIX = "arc-check-source-";
const OWNER_LABEL = "capture-owner.json";
const PLAN_LABEL = "capture-plan.json";
const OwnerLabelSchema = z.strictObject({ version: z.literal(1), pid: z.int().positive(), processScope: z.string().min(1), processInstance: z.string().min(1) });
const PlanLabelSchema = z.strictObject({ version: z.literal(1), planId: z.uuid(), adapter: z.array(z.string()).min(1) });

/** the process that made a captured folder */
export type CaptureOwner = Pick<z.infer<typeof OwnerLabelSchema>, "pid" | "processScope" | "processInstance">;

/** the adapter attempt allowed to use a captured folder, by its plan and the adapter's complete literal argv */
export interface CapturePlan { readonly planId: string; readonly adapter: readonly string[] }

/** a captured folder and the process that made it */
export interface LabelledCapture { readonly directory: string; readonly owner: CaptureOwner }

/** create a private folder for captured inputs, labelled with its owner before anything else is written */
export async function createLabelledCapture(root: string = tmpdir()): Promise<string> {
  const directory = await mkdtemp(join(root, CAPTURE_PREFIX));
  try {
    await writeLabel(directory, OWNER_LABEL, { version: 1, pid: NATIVE_LEASE_PROCESS.pid,
      processInstance: NATIVE_LEASE_PROCESS.processInstance, processScope: await NATIVE_LEASE_PROCESS.resolveProcessScope() });
  } catch (cause) {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw cause;
  }
  return directory;
}

/** record the attempt that may use these folders, which must finish before its adapter can start */
export async function labelCapturePlan(directories: readonly string[], plan: CapturePlan): Promise<void> {
  await Promise.all(directories.map(directory => writeLabel(directory, PLAN_LABEL, { version: 1, planId: plan.planId, adapter: plan.adapter })));
}

/** list the folders whose owner label can be trusted and read; every other folder is left out */
export async function listLabelledCaptures(root: string): Promise<LabelledCapture[]> {
  const names = (await readdir(root)).filter(name => name.startsWith(CAPTURE_PREFIX));
  const found = await Promise.all(names.map(name => readLabelledCapture(join(root, name)).catch(() => undefined)));
  return found.filter(capture => capture !== undefined);
}

/**
 * read the attempt that may use a folder, or nothing when no adapter was started for it or its removal has begun.
 * the owner can still record one while it runs, so only an ended owner's answer is final.
 */
export async function readCapturePlan(directory: string): Promise<CapturePlan | undefined> {
  const label = await readLabel(directory, PLAN_LABEL).catch((cause: unknown) => {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw cause;
  });
  if (label === undefined) return undefined;
  const { planId, adapter } = PlanLabelSchema.parse(label);
  return { planId, adapter };
}

/**
 * remove a folder that nothing can use any more, or do nothing when it is already gone.
 * its plan goes first, since the adapter may have forgotten a plan it settled, and its owner goes last. a removal that
 * was cut short is then recognized and finished by a later command, without asking an adapter.
 */
export async function removeLabelledCapture(directory: string): Promise<void> {
  await rm(join(directory, PLAN_LABEL), { force: true });
  const names = await readdir(directory).catch((cause: unknown) => {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw cause;
  });
  for (const name of names) if (name !== OWNER_LABEL) await rm(join(directory, name), { recursive: true, force: true });
  await rm(directory, { recursive: true, force: true });
}

async function readLabelledCapture(directory: string): Promise<LabelledCapture | undefined> {
  if (!await isPrivateDirectory(directory)) return undefined;
  const { pid, processScope, processInstance } = OwnerLabelSchema.parse(await readLabel(directory, OWNER_LABEL));
  return { directory, owner: { pid, processScope, processInstance } };
}

/** a shared temporary folder can hold folders and links other people made, whose labels prove nothing */
async function isPrivateDirectory(directory: string): Promise<boolean> {
  const stat = await lstat(directory);
  return stat.isDirectory() && (process.getuid === undefined || (stat.uid === process.getuid() && (stat.mode & 0o077) === 0));
}

async function readLabel(directory: string, name: string): Promise<unknown> {
  return JSON.parse(await readFile(join(directory, name), "utf8")) as unknown;
}

async function writeLabel(directory: string, name: string, label: object): Promise<void> {
  await writeFile(join(directory, name), JSON.stringify(label), { flag: "wx", mode: 0o600 });
}
