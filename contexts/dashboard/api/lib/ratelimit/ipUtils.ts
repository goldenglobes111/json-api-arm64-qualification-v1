import type { Context } from "hono";
import { isIP } from "node:net";
import { isTrustedProxy } from "./cidr";

const REQUEST_COST: Record<string, number> = {
  GET: 1,
  HEAD: 1,
  POST: 2,
  PUT: 2,
  PATCH: 2,
  DELETE: 3,
};

export function normalizeIp(ip: string | null | undefined): string {
  if (!ip || ip === "unknown") return "unknown";
  const lower = ip.toLowerCase();
  if (isIP(lower) !== 6) return lower;
  const canonical = new URL(`http://[${lower.split("%")[0]}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(canonical);
  if (mapped) {
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return canonical;
}

export function resolveClientIpFromHeaders(
  forwardedForHeader: string | null,
  remoteAddress: string,
  trustedCidrs?: string[]
): string {
  const remote = normalizeIp(remoteAddress || "");
  const forwardedIpAddresses = (forwardedForHeader || "")
    .split(",")
    .map(ip => normalizeIp(ip.trim()))
    .filter(ip => isIP(ip) !== 0);

  if (!isIP(remote)) return "unknown";

  if (!isTrustedProxy(remote, trustedCidrs)) {
    return remote;
  }

  for (let i = forwardedIpAddresses.length - 1; i >= 0; i--) {
    if (!isTrustedProxy(forwardedIpAddresses[i], trustedCidrs)) {
      return forwardedIpAddresses[i];
    }
  }

  return forwardedIpAddresses[0] || remote;
}

export function getClientIp(c: Context, trustedCidrs?: string[]): string {
  const forwardedForHeader = c.req.header("x-forwarded-for") || null;
  const remoteAddress =
    (c.env as { incoming?: { socket?: { remoteAddress?: string } } | undefined })?.incoming?.socket?.remoteAddress ||
    "";
  return resolveClientIpFromHeaders(forwardedForHeader, remoteAddress, trustedCidrs);
}

export function getRequestCost(method: string): number {
  return REQUEST_COST[method] || 1;
}
