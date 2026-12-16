import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { getSessionToken, verifySession } from "./lib/adminAuth";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const createRouter = t.router;
export const publicQuery = t.procedure;

export const adminQuery = publicQuery.use(async opts => {
  const token = getSessionToken(opts.ctx.req.headers);
  if (token === null) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Admin authentication required" });
  }
  const session = await verifySession(token);
  if (!session) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid or expired session" });
  }
  return opts.next();
});
