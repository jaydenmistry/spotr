import { openRoute } from "@/lib/oneTimeLinkRoutes";
import { openInvite } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Public: what an invite is for. */
export const POST = openRoute(openInvite);
