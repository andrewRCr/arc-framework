/** the command that makes an open again */
import { expect, it } from "vitest";
import { ErrandOpenInputSchema, formatErrandOpenCommand } from "../../../src/lib/errand/open-input.js";

const commandFor = (input: object): string => formatErrandOpenCommand(ErrandOpenInputSchema.parse(input));

it.each<[object, string]>([
  [{ slug: "tidy-imports" }, "arc errand open tidy-imports"],
  [{ slug: "tidy-imports", fromInbox: "personal:11111111", expectedVersion: "v1:0123456789abcdef", fromOffer: true, onApproval: true, json: true },
    "arc errand open tidy-imports --from-inbox personal:11111111 --expected-version v1:0123456789abcdef --from-offer --on-approval --json"],
  [{ slug: "tidy-imports", type: "fix", isolate: true, fromOffer: false }, "arc errand open tidy-imports --type fix --isolate"],
])("says each option that %j had, and no other", (input, command) => {
  expect(commandFor(input)).toBe(command);
});

it("quotes an intent, so that a shell expands nothing in it", () => {
  expect(commandFor({ slug: "tidy-imports", intent: "Don't sort `$HOME`;\n* and the rest" }))
    .toBe("arc errand open tidy-imports --intent 'Don'\"'\"'t sort `$HOME`;\n* and the rest'");
});
