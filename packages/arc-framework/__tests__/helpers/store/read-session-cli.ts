/** registered CLI fixtures and Git tracing scoped to the command action */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createKindRegistry } from "../../../src/lib/store/registry.js";
import { PRODUCTION_REGISTRATIONS } from "../../../src/lib/store/kinds/registrations.js";
import { createRefFixture, type RefConformanceFixture } from "./ref-fixture.js";
import { success } from "./suite-tools.js";
import { makeGitExec } from "../integration.js";
import { runHandlerAt } from "../handler.js";
import { dispatchRegisteredCli } from "../registered-cli.js";

export async function readSessionFixture() {
  const fixture = await createRefFixture(createKindRegistry(PRODUCTION_REGISTRATIONS));
  return { ...fixture, ...await configureCommands(fixture) };
}

/** make a store's repository one that the registered commands run in */
export async function configureCommands(fixture: Pick<RefConformanceFixture, "root" | "store" | "reference" | "content">) {
  const exec = makeGitExec(fixture.root);
  await exec("git", ["config", "arc.identity", "test-user"]);
  await mkdir(join(fixture.root, ".arc/system"), { recursive: true });
  await writeFile(join(fixture.root, ".arc/system/arc-config.yml"), "branch.base: main\narchive.cadence: manual\n");
  await writeFile(join(fixture.root, ".gitignore"), ".arc-checkouts/\n.arc/system/.internal/\n.arc/user/*/\n");
  await exec("git", ["add", "."]);
  await exec("git", ["commit", "-m", "Configure command fixture"]);
  const reference = fixture.reference("project-registry/identity");
  const identity = fixture.content(reference);
  success(await fixture.store.write({ action: "put", reference, expected: null,
    content: identity, provenance: { verb: "seed", lifecycleAction: "create" } }));
  return { exec, projectId: JSON.parse(identity).projectId as string };
}

interface ReadSessionInvocation {
  traceFile?: string;
  /** runs once the start hook is done, before the command's action */
  beforeAction?: () => Promise<void>;
  beforeEnd?: () => Promise<void>;
  project?: boolean;
}

export async function readSessionCli(cwd: string, args: readonly string[], options: ReadSessionInvocation = {}) {
  const { traceFile, beforeAction, beforeEnd, project } = options;
  const previousTrace = process.env.GIT_TRACE2_EVENT;
  const restoreTrace = () => {
    if (previousTrace === undefined) delete process.env.GIT_TRACE2_EVENT;
    else process.env.GIT_TRACE2_EVENT = previousTrace;
  };
  try {
    return await runHandlerAt(cwd, () => dispatchRegisteredCli(["--no-input",
      ...(project ? [] : ["--skip-projection"]), ...args], program => {
      program.hook("preAction", async () => {
        await beforeAction?.();
        if (traceFile !== undefined) process.env.GIT_TRACE2_EVENT = traceFile;
      });
      program.commands.find(command => command.name() === args[0])?.hook("postAction", async () => {
        try { await beforeEnd?.(); } finally { restoreTrace(); }
      });
    }), { env: { FORCE_COLOR: "0" } });
  } finally {
    restoreTrace();
  }
}

interface TraceEvent { event: string; sid: string; argv?: string[] }

export async function readGitTrace(path: string): Promise<TraceEvent[]> {
  return (await readFile(path, "utf8")).split("\n").filter(Boolean).map(line => JSON.parse(line) as TraceEvent);
}

export function tipListings(events: readonly TraceEvent[]) {
  return events.filter(({ event, argv }) => event === "start" && argv?.includes("for-each-ref")
    && argv.includes("refs/arc/"));
}
