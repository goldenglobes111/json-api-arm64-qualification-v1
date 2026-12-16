import "dotenv/config";
import { DEFAULT_ADMIN_AUTH_HEADER, validAdminAuthHeader } from "../../contracts/adminAuthHeader";

const configuredHeader = process.env.HEADER_ADMIN_AUTHENTICATION || DEFAULT_ADMIN_AUTH_HEADER;
if (!validAdminAuthHeader(configuredHeader)) {
  throw new Error("Invalid HEADER_ADMIN_AUTHENTICATION");
}

export const adminAuthHeader = configuredHeader;
