import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/utils";
import { PasswordInput, isPasswordValid } from "@/components/auth/password-input";
import { OAuthButtons, useAuthMethods } from "@/components/auth/oauth-buttons";
import { authClient, useSession } from "@/lib/auth-client";
import { formatAuthError } from "@/lib/auth-errors";

export const Route = createFileRoute("/signup")({ component: SignUpPage });

function SignUpPage() {
  const { data: session } = useSession();
  const isAuthenticated = !!session;
  const authMethods = useAuthMethods();
  // Optimistic default while the query loads — see signin.tsx.
  const emailEnabled = authMethods?.emailPassword ?? true;
  const hasOAuth = (authMethods?.providers.length ?? 0) > 0;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      window.location.href = "/dashboard";
    }
  }, [isAuthenticated]);

  const handlePasswordSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      // The better-auth client reports failures via the returned `error`
      // object — it does not throw. Surface the real cause instead of a
      // generic "email may already be in use" — that message misled
      // debugging here because it fires for ANY signup failure.
      const { error: signUpError } = await authClient.signUp.email({
        email,
        password,
        name,
      });
      if (signUpError) {
        setError(formatAuthError(signUpError, "Could not create account."));
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      setError(formatAuthError(err, "Could not create account."));
    } finally {
      setLoading(false);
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
              ? "Create your account"
              : "Continue with your organization account"}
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
        <form onSubmit={handlePasswordSignUp} className="space-y-4">
          {error && (
            <p className="text-sm text-destructive text-center">{error}</p>
          )}
          <div className="space-y-2">
            <label htmlFor="name" className="text-sm font-medium text-card-foreground">
              Name
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Your name"
            />
          </div>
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
            <label htmlFor="password" className="text-sm font-medium text-card-foreground">
              Password
            </label>
            <PasswordInput
              id="password"
              value={password}
              onChange={setPassword}
              showRequirements
            />
          </div>
          <button
            type="submit"
            disabled={anyLoading || !isPasswordValid(password)}
            className="inline-flex w-full items-center justify-center rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {loading ? "Creating account..." : "Sign Up"}
          </button>
        </form>
        )}

        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link to="/signin" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
