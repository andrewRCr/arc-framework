/** A singleton task list with one terminal verification parent. */
export function verificationTaskList(marker: " " | "x" | "~"): string {
  return `# Task List: Example\n\n## **Phase 1:** Verification\n\n### \`[${marker}]\` **1.1 Verify the result**\n`;
}
