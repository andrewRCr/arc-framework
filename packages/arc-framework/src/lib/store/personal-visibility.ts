/** one bounded HTTPS check for public Git discovery */

import { get } from "node:https";
import type { IncomingMessage } from "node:http";

interface DiscoveryResponse { status: number; bytes: string }

/** a single discovery request with a command-owned deadline */
export type PersonalVisibilityRequest = (url: URL, signal: AbortSignal) => Promise<DiscoveryResponse>;

/** the access notice when Git discovery did not establish public access */
export const unknownPersonalVisibility = "ARC couldn't tell who can read what you publish there.";
const publicGit = "This address answers without signing in, so treat what you publish there as public.";
const git = /^(?:[\da-f]{4}# service=git-upload-pack\r?\n|(?:[\da-f]{40}|[\da-f]{64})\trefs\/)/iu;

function discover(url: URL, signal: AbortSignal): Promise<DiscoveryResponse> {
  return new Promise((resolve, reject) => {
    get(url, { signal, agent: false }, response => {
      response.on("error", reject);
      readDiscovery(response, resolve);
    }).on("error", reject);
  });
}

function readDiscovery(response: IncomingMessage, resolve: (value: DiscoveryResponse) => void): void {
  const status = response.statusCode ?? 0;
  let bytes = "";
  const finish = () => { resolve({ status, bytes }); response.destroy(); };
  if (status !== 200) { finish(); return; }
  response.on("data", (chunk: Buffer) => {
    bytes += chunk.subarray(0, 512 - bytes.length).toString("latin1");
    if (git.test(bytes) || bytes.length >= 512 || bytes.includes("\n")) finish();
  });
  response.on("end", finish);
}

/** check once per command whether the address answers an unsigned Git discovery request */
export function personalVisibility(request: PersonalVisibilityRequest = discover): (address: string) => Promise<string> {
  let checked: { address: string; result: Promise<string> } | undefined;
  return (address) => {
    checked ??= { address, result: check(address, request) };
    return checked.address === address ? checked.result : Promise.resolve(unknownPersonalVisibility);
  };
}

async function check(address: string, request: PersonalVisibilityRequest): Promise<string> {
  if (!/^https:\/\//iu.test(address)) return unknownPersonalVisibility;
  try {
    const url = new URL(address);
    url.username = url.password = url.hash = "";
    url.search = "?service=git-upload-pack";
    url.pathname = `${url.pathname.replace(/\/+$/u, "")}/info/refs`;
    const signal = AbortSignal.timeout(3_000);
    const response = await new Promise<DiscoveryResponse>((resolve, reject) => {
      const abort = () => { reject(signal.reason as Error); };
      signal.addEventListener("abort", abort, { once: true });
      void request(url, signal).then(resolve, reject).finally(() => { signal.removeEventListener("abort", abort); });
    });
    return response.status === 200 && git.test(response.bytes.slice(0, 512)) ? publicGit : unknownPersonalVisibility;
  } catch { return unknownPersonalVisibility; }
}
