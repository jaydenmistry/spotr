import { acceptRoute } from "@/lib/oneTimeLinkRoutes";
import { acceptInvite } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Public: sets a password and creates the account the invite is for. */
export const POST = acceptRoute(acceptInvite);
