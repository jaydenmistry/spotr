import { acceptRoute } from "@/lib/oneTimeLinkRoutes";
import { acceptReset } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Public: sets a new password and signs out whoever was using the old one. */
export const POST = acceptRoute(acceptReset);
