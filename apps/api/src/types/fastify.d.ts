import type { TenantBootstrap } from "@trainengine/shared";
import type { AuthUser } from "../middleware/auth.js";

declare module "fastify" {
  interface FastifyRequest {
    tenant: TenantBootstrap | null;
    authUser: AuthUser | null;
  }
}
