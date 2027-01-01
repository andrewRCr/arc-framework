/**
 * a pull-request reviewer for a landing's fake host: it takes a review request, and once the review is delivered it
 * reports a clean receipt for the head it read. every other host read passes on to the host beneath.
 *
 * @module
 */
import { mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";

/**
 * install the reviewer in front of a host.
 *
 * @param directory - Where the reviewer's `gh` is written.
 * @param below - The directory of the `gh` it passes other reads to, and that host's environment.
 * @param target - The repository and pull request the reviewer answers for.
 * @returns The environment that puts the reviewer first, and the delivery of its review.
 */
export async function installHostedReviewer(directory: string, below: { directory: string; env: { PATH: string } },
  target: { repository: string; pull: number }) {
  await mkdir(directory, { recursive: true });
  const issue = `repos/${target.repository}/issues/${String(target.pull)}/comments`;
  const reviews = `repos/${target.repository}/pulls/${String(target.pull)}/reviews?per_page=100`;
  const url = `https://github.com/${target.repository}/pull/${String(target.pull)}`;
  const delivered = join(directory, "delivered");
  const requests = join(directory, "requests");
  const at = "2026-12-23T16:30:00Z";
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
const print = value => console.log(JSON.stringify(value));
const forward = () => {
  try { process.stdout.write(execFileSync(process.execPath, [${JSON.stringify(join(below.directory, "gh"))}, ...args], { encoding: "utf8" })); }
  catch (error) {
    process.stdout.write(String(error.stdout ?? "")); process.stderr.write(String(error.stderr ?? ""));
    process.exit(error.status ?? 1);
  }
};
const head = () => JSON.parse(execFileSync(process.execPath, [${JSON.stringify(join(below.directory, "gh"))}, "api",
  ${JSON.stringify(`repos/${target.repository}/pulls/${String(target.pull)}`)}], { encoding: "utf8" })).head.sha;
const comment = { node_id: "request-comment", html_url: ${JSON.stringify(`${url}#issuecomment-123`)}, body: "@codex review",
  user: { id: 123 }, created_at: ${JSON.stringify(at)}, updated_at: ${JSON.stringify(at)} };
if (args[0] === "api" && args[1] === "user") print({ id: 123 });
else if (args[0] === "api" && args[1] === ${JSON.stringify(issue)} && args.includes("POST")) {
  const sequence = fs.existsSync(${JSON.stringify(requests)}) ? fs.readFileSync(${JSON.stringify(requests)}, "utf8").length : 0;
  fs.appendFileSync(${JSON.stringify(requests)}, "r");
  print({ ...comment, node_id: comment.node_id + "-" + sequence, html_url: comment.html_url.replace(/123$/, String(123 + sequence)) });
}
else if (args[0] === "api" && args[1] === ${JSON.stringify(`${issue}?per_page=100`)}) {
  print([fs.existsSync(${JSON.stringify(delivered)}) ? [{ ...comment, node_id: "review-receipt",
    html_url: ${JSON.stringify(`${url}#issuecomment-456`)}, body: "Codex Review: Did not find any major issues\\nReviewed commit: " + head(),
    user: { id: 199175422 }, performed_via_github_app: { id: 1144995 } }] : []]);
}
else if (args[0] === "api" && args[1] === ${JSON.stringify(reviews)}) print([[]]);
else if (args[0] === "api" && args[1] === "graphql" && args.some(arg => arg.startsWith("query=") && arg.includes("pullRequest(")))
  print({ data: { repository: { pullRequest: { reviewDecision: null,
  reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }, latestOpinionatedReviews: { nodes: [] } } } } });
else forward();
`;
  await writeFile(join(directory, "gh"), script, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(directory, "gh.cjs"), script);
    await writeFile(join(directory, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  return {
    env: { PATH: `${directory}${delimiter}${below.env.PATH}` },
    /** the reviewer finishes reading the head the pull request names */
    deliver: () => writeFile(delivered, ""),
  };
}
