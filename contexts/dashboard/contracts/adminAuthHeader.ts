export const DEFAULT_ADMIN_AUTH_HEADER = "X-Dashboard-Session";

export function validAdminAuthHeader(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[A-Za-z]/.test(value) &&
    !/[^A-Za-z0-9-]/.test(value) &&
    !/^(?:accept|accept-encoding|access-control-.*|connection|content-.*|cookie|host|origin|referer|sec-.*|proxy-.*|transfer-encoding|upgrade|user-agent|te|trailer|expect|date|dnt|keep-alive|via|set-cookie|range|x-http-method-override|x-http-method|x-method-override|x-forwarded-.*|forwarded|x-real-ip)$/i.test(
      value
    )
  );
}
