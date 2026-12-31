/** personal answer validation and bounded public discovery */

import { resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { normalizePersonalAddress, readPersonalDecision } from "../../src/lib/store/personal-answer.js";
import { personalVisibility, type PersonalVisibilityRequest } from "../../src/lib/store/personal-visibility.js";
import { timeLimit } from "../helpers/time-limit.js";

it("normalizes network credentials, queries and relative addresses", () => {
  const cwd = resolve("working");
  expect(normalizePersonalAddress("https://me:token@example.test:8443/repo?auth=/data", cwd)).toBe("https://example.test:8443/repo");
  expect(normalizePersonalAddress("https://me:token@example.test?auth=/data", cwd)).toBe("https://example.test");
  expect(normalizePersonalAddress("https://example.test/repo?auth=token#part", cwd)).toBe("https://example.test/repo#part");
  expect(normalizePersonalAddress("file:///srv/state?one", cwd)).toBe("file:///srv/state?one");
  expect(normalizePersonalAddress("person@example.test:repo", cwd)).toBe("example.test:repo");
  expect(normalizePersonalAddress("../repo", cwd)).toBe(resolve(cwd, "../repo"));
});

it.each([
  "{",
  '{"version":2,"answer":"keep"}',
  '{"version":1,"answer":"publish"}',
  '{"version":1,"answer":"publish","address":"https://other.test/repo"}',
])("treats %s as unanswered", async text => {
  const identity = SlugSchema.parse("andrew");
  expect(await readPersonalDecision({ readFile: async () => text }, "git", identity, "https://host.test/repo")).toBe("unanswered");
});

it("treats an unreadable answer as unanswered", async () => {
  expect(await readPersonalDecision({ readFile: async () => { throw new Error("Unreadable"); } }, "git",
    SlugSchema.parse("andrew"), "https://host.test/repo")).toBe("unanswered");
});

it.each([
  "https://example.test:8443/repo",
  "https://user@example.test:8443/repo/",
  "https://user:token@example.test:8443/repo/?auth=token#fragment",
  "https://example.test:8443/repo?auth=token",
])("probes Git discovery on the same HTTPS port once for %s", async address => {
  const request = vi.fn<PersonalVisibilityRequest>().mockResolvedValue({ status: 200, bytes: "001e# service=git-upload-pack\n" });
  const visibility = personalVisibility(request);
  const message = "This address answers without signing in, so treat what you publish there as public.";
  expect(await visibility(address)).toBe(message);
  expect(await visibility(address)).toBe(message);
  expect(await visibility("https://second.test/repo")).toBe("ARC couldn't tell who can read what you publish there.");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]?.[0].href).toBe("https://example.test:8443/repo/info/refs?service=git-upload-pack");
});

it.each([302, 401, 403, 200])("reports unknown for a redirect, sign-in response or HTML page (%i)", async status => {
  const request = vi.fn<PersonalVisibilityRequest>().mockResolvedValue({ status, bytes: "<html>Sign in</html>" });
  expect(await personalVisibility(request)("https://example.test/repo")).toBe("ARC couldn't tell who can read what you publish there.");
  expect(request).toHaveBeenCalledTimes(1);
});

it("ends an unsigned discovery when a server is slow to answer", async () => {
  const request = vi.fn<PersonalVisibilityRequest>().mockImplementation(async (_url, signal) => {
    await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
    return { status: 200, bytes: "001e# service=git-upload-pack\n" };
  });
  expect(await personalVisibility(request)("https://example.test/repo")).toBe("ARC couldn't tell who can read what you publish there.");
  expect(request.mock.calls[0]?.[1].aborted).toBe(true);
}, timeLimit("derived8650ms"));
