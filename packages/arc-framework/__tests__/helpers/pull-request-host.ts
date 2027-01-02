/** a pull request host for a command that opens, reopens or finds its branch's request */
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";

/** one request as the double keeps it */
export interface HostedPull { number: number; url: string; state: "OPEN" | "CLOSED" | "MERGED"; baseRefName: string; headRefName: string; headRefOid: string;
  isDraft: boolean; isCrossRepository: boolean; title: string; body: string }

/** what can go wrong at the host: every call, each conversion, a close, or every call after the create that was just made */
export type HostFault = "down" | "convert" | "ready" | "close-lost" | "down-after-create";

/** a GitHub double that keeps its pull requests in a file and reads heads from the real remote */
export async function installPullRequestHost(bin: string, { origin, repository }: { origin: string; repository: string }) {
  await mkdir(bin, { recursive: true });
  const pulls = join(bin, "pulls.json");
  const faults = join(bin, "faults.json");
  const calls = join(bin, "calls");
  await writeFile(pulls, "[]");
  await writeFile(faults, "[]");
  await writeFile(calls, "");
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
const pulls = JSON.parse(fs.readFileSync(${JSON.stringify(pulls)}, "utf8"));
const faults = JSON.parse(fs.readFileSync(${JSON.stringify(faults)}, "utf8"));
fs.appendFileSync(${JSON.stringify(calls)}, args.slice(0, 2).join(" ") + "\\n");
const save = () => fs.writeFileSync(${JSON.stringify(pulls)}, JSON.stringify(pulls));
const tip = ref => { try { return execFileSync("git", ["--git-dir", ${JSON.stringify(origin)}, "rev-parse", "--verify", "refs/heads/" + ref],
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; } };
// a branch of the same name elsewhere is at a head of its own
const live = pull => pull.state === "OPEN" && !pull.isCrossRepository ? { ...pull, headRefOid: tip(pull.headRefName) ?? pull.headRefOid } : pull;
const pick = (pull, keys) => Object.fromEntries(keys.map(key => [key, live(pull)[key]]));
const find = () => {
  const pull = pulls.find(entry => entry.number === Number(args.slice(2).find(value => /^[0-9]+$/.test(value))));
  if (!pull) process.exit(1);
  return pull;
};
if (faults.includes("down")) { console.error("HTTP 503: Service Unavailable (https://api.github.com/graphql)"); process.exit(1); }
if (args[0] === "pr" && option("--repo") === undefined && ["view", "close", "ready"].includes(args[1])) {
  // reopen names the request by its branch, as gh resolves it from the checkout's repository
  const pull = pulls.filter(entry => entry.headRefName === args[2]).at(-1);
  if (!pull) { console.error("no pull requests found for branch " + args[2]); process.exit(1); }
  if (args[1] === "view") console.log(JSON.stringify(pick(pull, option("--json").split(","))));
  else if (args[1] === "close" && faults.includes("close-lost")) { console.error("connection reset by peer"); process.exit(1); }
  else if (args[1] === "close") { pull.state = "CLOSED"; save(); }
  else if (args.includes("--undo")) { pull.isDraft = true; save(); }
  else { console.error("Unexpected gh arguments:", ...args); process.exit(1); }
  process.exit(0);
}
if (args[0] !== "pr" || option("--repo") !== ${JSON.stringify(repository)}) {
  console.error("Unexpected gh arguments:", ...args); process.exit(1);
}
if (args[1] === "list") {
  const keys = option("--json").split(",");
  const matches = pulls.map(live).filter(pull => option("--head") !== undefined ? pull.headRefName === option("--head")
    : pull.headRefOid === option("--search"));
  console.log(JSON.stringify(matches.map(pull => pick(pull, keys))));
} else if (args[1] === "create") {
  const head = tip(option("--head"));
  if (head === null) { console.error("head branch not found"); process.exit(1); }
  const number = 42 + pulls.length;
  pulls.push({ number, url: "https://github.com/${repository}/pull/" + number, state: "OPEN", baseRefName: option("--base"),
    headRefName: option("--head"), headRefOid: head, isCrossRepository: false, isDraft: args.includes("--draft"), title: option("--title"),
    body: fs.readFileSync(option("--body-file"), "utf8") });
  save();
  if (faults.includes("down-after-create")) fs.writeFileSync(${JSON.stringify(faults)}, JSON.stringify(["down"]));
  console.log("https://github.com/${repository}/pull/" + number);
} else if (args[1] === "reopen") {
  find().state = "OPEN"; save();
} else if (args[1] === "ready" && args.includes("--undo")) {
  if (faults.includes("convert")) { console.error("GraphQL: conversion refused"); process.exit(1); }
  find().isDraft = true; save();
} else if (args[1] === "ready") {
  if (faults.includes("ready")) { console.error("GraphQL: ready for review refused"); process.exit(1); }
  find().isDraft = false; save();
} else if (args[1] === "view") {
  console.log(JSON.stringify(pick(find(), option("--json").split(","))));
} else { console.error("Unexpected gh arguments:", ...args); process.exit(1); }
`;
  await writeFile(join(bin, "gh"), script, { mode: 0o755 });
  await writeFile(join(bin, "gh.cjs"), script);
  if (process.platform === "win32") await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  return {
    env: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GIT_TERMINAL_PROMPT: "0", FORCE_COLOR: undefined },
    pulls: async () => JSON.parse(await readFile(pulls, "utf8")) as HostedPull[],
    /** put requests on the host that no command of a case opened, in place of each one it has */
    show: (shown: readonly HostedPull[]) => writeFile(pulls, JSON.stringify(shown)),
    /** the host calls made so far, each by its first two words */
    calls: async () => (await readFile(calls, "utf8")).split("\n").filter(line => line !== ""),
    /** close a request that its lock release had already marked ready */
    closeReady: async (number: number) => {
      const all = JSON.parse(await readFile(pulls, "utf8")) as { number: number; state: string }[];
      await writeFile(pulls, JSON.stringify(all.map(pull => pull.number === number ? { ...pull, state: "CLOSED", isDraft: false } : pull)));
    },
    fault: (names: readonly HostFault[]) => writeFile(faults, JSON.stringify(names)),
    gh: (argv: readonly string[]) => execFileSync(process.execPath, [join(bin, "gh.cjs"), ...argv], { encoding: "utf8" }),
  };
}
