import { createAuthClient } from "better-auth/react";
import { convexClient, crossDomainClient } from "@convex-dev/better-auth/client/plugins";

// Pair the crossDomain server plugin (in convex/auth.ts) with its client
// half. The client mirrors the `set-better-auth-cookie` response header
// into localStorage and resends it as a regular Cookie header on
// subsequent /api/auth/* requests — bridging the gap between the app's
// domain and the Convex backend's .convex.site domain so /get-session
// can actually find the session after signin/signup. Without this, the
// page redirects to /signin in a loop because every session check 404s.
export const authClient = createAuthClient({
  plugins: [crossDomainClient(), convexClient()],
});

export const { useSession, signIn, signUp, signOut } = authClient;
