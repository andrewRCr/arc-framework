/** Global execute-bound continuation. */

import { describe, expect, it } from "vitest";

import {
  resolveExecutionNextOffer,
  resolveExecutionStartupOffer,
} from "../../../src/lib/user-sync/execution-offer.js";

const MARKED_INBOX = `# User Inbox

## Errand

### \`[ ]\` **First**

- _Disposition:_ \`execute-bound\`

- _Observation:_ first.

### \`[ ]\` **Second**

- _Disposition:_ \`execute-bound\`

- _Observation:_ second.
`;

describe("execute-bound next offer", () => {
  it("refuses executable startup while any queue entry is malformed", () => {
    const corrupted = MARKED_INBOX.replace("### `[ ]` **First**", "### `[ ]` First");

    expect(resolveExecutionStartupOffer({
      content: corrupted,
      parentCheckoutPath: null,
    })).toMatchObject({
      kind: "refused",
      reason: expect.stringMatching(/^Malformed Errand queue\. .*Malformed INBOX\.USER entry heading/u),
    });
  });

  it("returns no offer for an empty execute-bound queue", () => {
    expect(resolveExecutionNextOffer({
      content: MARKED_INBOX.replaceAll("- _Disposition:_ `execute-bound`\n\n", ""),
      completedTitle: null,
      parentCheckoutPath: "/repo-wu",
    })).toEqual({ kind: "resolved", nextOffer: null });
  });

  it("selects the stable first sibling with its warm or cold parent", () => {
    expect(resolveExecutionNextOffer({
      content: MARKED_INBOX, completedTitle: null, parentCheckoutPath: "/repo-wu",
    })).toMatchObject({
      kind: "resolved",
      nextOffer: { key: "First", parentCheckoutPath: "/repo-wu" },
    });
  });

  it("refuses a completed subject that remains marked and malformed queue state", () => {
    expect(resolveExecutionNextOffer({
      content: MARKED_INBOX, completedTitle: "First", parentCheckoutPath: null,
    })).toMatchObject({ kind: "refused", reason: "Completed capture 'First' is still queued." });
    expect(resolveExecutionNextOffer({
      content: MARKED_INBOX.replace("- _Disposition:_ `execute-bound`", "- _Disposition:_ broken"),
      completedTitle: null, parentCheckoutPath: null,
    })).toMatchObject({ kind: "refused", reason: expect.stringContaining("Malformed") });
  });
});
