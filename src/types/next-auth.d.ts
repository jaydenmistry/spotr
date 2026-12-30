import type { Role } from "@/lib/roles";

// The role and operator flag ride in the JWT for UI hints (e.g. hiding nav) and
// are refreshed from the database on every session check (src/lib/auth.ts);
// routes re-check them with requireAdmin() and requireOperator().
declare module "next-auth" {
  interface User {
    role?: Role;
    operator?: boolean;
    sessionVersion?: number;
    workspaceId?: string;
  }
  interface Session {
    user?: {
      /** The User row's id (the JWT's `sub`). */
      id?: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role?: Role;
      /** Runs Spotr itself, so sees access requests (User.operator). */
      operator?: boolean;
      workspaceId?: string;
      sessionVersion?: number;
      /** Signed in to the public demo rather than a dealership's workspace. */
      demo?: boolean;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: Role;
    operator?: boolean;
    sessionVersion?: number;
    workspaceId?: string;
    demo?: boolean;
  }
}
