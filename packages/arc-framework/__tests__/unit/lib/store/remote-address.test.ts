/** display addresses without HTTP user information */
import { expect, it } from "vitest";
import { displayRemoteAddress } from "../../../../src/lib/store/remote-address.js";

it.each([
  ["HTTPS://n%40me:p%2Fass@example.test/path", "HTTPS://example.test/path"],
  ["'https://o'neil:password@example.test/path'", "'https://example.test/path'"],
  ["http://username@example.test:99/repo?ref=x@y", "http://example.test:99/repo?ref=x@y"],
  ["user@example.test:repo and ssh://user@example.test/repo", "user@example.test:repo and ssh://user@example.test/repo"],
  ['Unable to push to "https://user:password@example.test/repo".', 'Unable to push to "https://example.test/repo".'],
])("renders %s", (input, displayed) => {
  expect(displayRemoteAddress(input)).toBe(displayed);
});
