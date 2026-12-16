import { createTRPCVue } from "@trpc-vue-query/client";
import { TRPCUntypedClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../../api/router";
import { getAuthToken } from "../lib/authToken";
import { validAdminAuthHeader } from "../../contracts/adminAuthHeader";

let headerPromise: Promise<string> | undefined;
function getAdminAuthHeader(): Promise<string> {
  headerPromise ??= globalThis
    .fetch("/api/config", { credentials: "include", cache: "no-store", redirect: "error" })
    .then(async response => {
      if (!response.ok) throw new Error("Cannot load application configuration");
      const config: { adminAuthHeader?: unknown } = await response.json();
      if (!validAdminAuthHeader(config.adminAuthHeader)) throw new Error("Invalid application configuration");
      return config.adminAuthHeader;
    })
    .catch(error => {
      headerPromise = undefined;
      throw error;
    });
  return headerPromise;
}

export const trpcClient = new TRPCUntypedClient<AppRouter>({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      async headers() {
        const authToken = getAuthToken();
        if (!authToken) return {};
        const header = await getAdminAuthHeader();
        return { [header]: header.toLowerCase() === "authorization" ? "Bearer " + authToken : authToken };
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

export const trpc = createTRPCVue<AppRouter>();
