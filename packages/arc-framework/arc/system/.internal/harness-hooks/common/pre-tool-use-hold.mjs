import { countRefusal, endHold, refusedCalls } from "./claude-recovery-hold.mjs";
import { readHookInput } from "./codex-recovery-marker.mjs";

// the recipe's matcher already keeps these from starting the hook; they pass here too in
// case a harness version reads the matcher differently
const alwaysPass = new Set(["Read", "Grep", "Glob", "ToolSearch"]);

// frees a session that has no way to send the audit, such as one without a shell
const refusalLimit = 5;

const { sessionId, agentId, raw } = readHookInput();
const refusal = agentId === null && sessionId !== null ? refuse(sessionId, JSON.parse(raw)) : null;

if (refusal !== null) {
  process.stdout.write(`${JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: refusal,
    },
  })}\n`);
}

function refuse(session, call) {
  const refused = refusedCalls(session);
  if (refused === null || alwaysPass.has(call.tool_name)) return null;

  // sending the audit is enough. it may stop, fail or be denied, and none of those may
  // leave the session held; shell calls behind it in the same turn wait for it to finish.
  if (sendsAudit(call.tool_input?.command) || refused >= refusalLimit) {
    endHold(session);
    return null;
  }
  if (!countRefusal(session)) return null;

  const arcCommand = process.env.ARC_HOOK_ARC_COMMAND?.trim() || "arc";
  return `ARC recovery is owed after the compaction. Run \`${arcCommand} recover audit\`, then send this call again. `
    + "File reads and searches still work.";
}

// quoted text is emptied first, so a search for the audit's name doesn't count as running
// it. the quotes stay, so the words on either side of them don't join.
function sendsAudit(command) {
  return typeof command === "string" && /\brecover\s+audit\b/u.test(command.replaceAll(/'[^']*'|"(?:\\.|[^"\\])*"/gsu, "''"));
}
