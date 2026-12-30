import { openRoute } from "@/lib/oneTimeLinkRoutes";
import { openReset } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Public: whose password a reset link changes. */
export const POST = openRoute(openReset);
