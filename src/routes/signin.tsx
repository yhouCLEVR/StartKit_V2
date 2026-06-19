import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/utils";
import { PasswordInput } from "@/components/auth/password-input";
import { OAuthButtons, useAuthMethods } from "@/components/auth/oauth-buttons";
import { authClient, useSession } from "@/lib/auth-client";
import { formatAuthError } from "@/lib/auth-errors";

export const Route = createFileRoute("/signin")({ component: SignInPage });

function SignInPage() {
  const { data: session } = useSession();
  const isAuthenticated = !!session;
  const authMethods = useAuthMethods();
  // Optimistic default while the query loads: email/password is the
  // template default, so render its form rather than a blank card.
  const emailEnabled = authMethods?.emailPassword ?? true;
  const hasOAuth = (authMethods?.providers.length ?? 0) > 0;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      window.location.href = "/dashboard";
    }
  }, [isAuthenticated]);

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNeedsVerification(false);
    setLoading(true);
    try {
      // The better-auth client reports failures via the returned `error`
      // object — it does not throw. The catch only covers network failures.
      const { error: signInError } = await authClient.signIn.email({
        email,
        password,
      });
      if (signInError) {
        setNeedsVerification(
          signInError.status === 403 ||
            signInError.code === "EMAIL_NOT_VERIFIED"
        );
        setError(formatAuthError(signInError, "Invalid email or password."));
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      setError(formatAuthError(err, "Invalid email or password."));
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      await authClient.sendVerificationEmail({
        email,
        callbackURL: "/dashboard",
      });
      setVerificationSent(true);
    } catch {
      // Rate limited or transient — the banner copy stays actionable.
    }
  };

  const anyLoading = loading || oauthLoading;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6 rounded-lg border border-border bg-card p-8 shadow-sm">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-card-foreground">{APP_NAME}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {emailEnabled
              ? "Sign in to your account"
              : "Sign in with your organization account"}
          </p>
        </div>

        <OAuthButtons disabled={loading} onLoadingChange={setOauthLoading} />

        {hasOAuth && emailEnabled && (
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">
                Or continue with email
              </span>
            </div>
          </div>
        )}

        {emailEnabled && (
        <form onSubmit={handlePasswordSignIn} className="space-y-4">
          {error && (
            <p className="text-sm text-destructive text-center">{error}</p>
          )}
          {needsVerification && (
            <p className="text-sm text-center text-muted-foreground">
              {verificationSent ? (
                "Verification email sent — check your inbox."
              ) : (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  className="font-medium text-primary hover:underline"
                >
                  Resend verification email
                </button>
              )}
            </p>
          )}
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium text-card-foreground">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="you@example.com"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="password" className="text-sm font-medium text-card-foreground">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-sm text-muted-foreground hover:text-primary hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="password"
              value={password}
              onChange={setPassword}
            />
          </div>
          <button
            type="submit"
            disabled={anyLoading}
            className="inline-flex w-full items-center justify-center rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
        )}

        {emailEnabled && (
          <p className="text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link to="/signup" className="font-medium text-primary hover:underline">
              Sign up
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
