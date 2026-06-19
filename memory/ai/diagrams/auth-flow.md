# Authentication Flow

The app and Better Auth run on **different domains**: the app is served from
`SITE_URL` (e.g. `https://{name}.{domain}`), while Better Auth itself lives
inside Convex at `https://{slug}.convex.site`. The `crossDomain` plugin from
`@convex-dev/better-auth/plugins` bridges this — without it, cookies set by
Convex don't reach the app and `/api/auth/get-session` returns null on every
call, putting the UI into a `/signin → /dashboard → /signin` redirect loop.

## Sign-In / Sign-Up Sequence

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as TanStack Start server
    participant CV as Convex (Better Auth)
    participant DB as Convex DB

    B->>S: POST /api/auth/sign-up/email
    S->>CV: proxy request (handler from @convex-dev/better-auth/react-start)
    CV->>DB: insert betterAuth.user + account
    CV->>DB: triggers.user.onCreate → insert app users row
    Note over CV: convex plugin issues a JWT, crossDomain plugin<br/>copies it into a Set-Better-Auth-Cookie header
    CV->>S: 200 + Set-Cookie (convex_jwt) + Set-Better-Auth-Cookie (session)
    S->>B: pass response through unchanged
    B->>B: crossDomainClient stores Set-Better-Auth-Cookie in localStorage

    B->>S: window.location = "/dashboard" (full nav)
    B->>S: GET /api/auth/get-session
    Note over B: Adds Better-Auth-Cookie header from localStorage
    S->>CV: proxy
    CV->>CV: Better Auth finds session via the bridged cookie
    CV->>B: 200 { session, user }
    B->>B: _app.tsx → useQuery(getCurrentUser) → renders /dashboard
```

## Two-Table User Model + onCreate Trigger

Better Auth and the app each own a `users` table:

- `betterAuth.user` lives inside the `@convex-dev/better-auth` component and is
  the source of truth for credentials and sessions.
- The app's `users` table (defined in `convex/schema.ts`) carries app-level
  state — `roles`, optional profile fields, foreign keys from `notes`,
  `fileMetadata`, etc.

A `triggers.user.onCreate` registered on `authComponent` (in `convex/auth.ts`)
inserts the app `users` row the moment Better Auth creates the auth record, so
the very first authenticated query from `/dashboard` can resolve
`getCurrentUser()` without a `NotFoundError`. The bridge is also defended
defensively inside `authHelpers.ts` (`getCurrentUser` self-heals from a
MutationCtx if the row is somehow missing).

```mermaid
graph LR
    SignUp[POST /api/auth/sign-up/email] --> Adapter[adapter.create user]
    Adapter --> BAUser["betterAuth.user row"]:::ba
    Adapter --> Handle["authFunctions.onCreate handle"]
    Handle --> Trigger["authTriggers.onCreate<br/>(via triggersApi)"]
    Trigger --> CB["triggers.user.onCreate callback"]
    CB --> AppUser["app users row<br/>email, name, roles=[user]"]:::app

    classDef ba fill:#1e293b,stroke:#3b82f6,color:#fff
    classDef app fill:#064e3b,stroke:#10b981,color:#fff
```

## Route Protection

```mermaid
graph TD
    request[Incoming Request] --> root["__root.tsx<br/>beforeLoad: getAuth() server fn"]
    root --> ssrToken{Token from server?}
    ssrToken -->|Yes| setAuth["set token on ConvexQueryClient"]
    ssrToken -->|No| noAuth["continue without token"]
    setAuth --> render
    noAuth --> render

    render[render Route] --> isProtected{Under /_app?}
    isProtected -->|No| public["public route — render"]
    isProtected -->|Yes| appLayout["_app.tsx layout"]

    appLayout --> checkSession["useSession()"]
    checkSession --> hasSession{session exists?}
    hasSession -->|No| redirect["window.location = /signin"]
    hasSession -->|Yes| queryUser["useQuery(getCurrentUser)"]
    queryUser --> hasUser{user loaded?}
    hasUser -->|No, null| provision["mutate(provisionUser)<br/>(defensive backstop)"]
    hasUser -->|No, undefined| spinner[loading spinner]
    hasUser -->|Yes| renderApp[render AppShell + children]
```

## Sign-In/Sign-Up Error UX

`src/lib/auth-errors.ts` maps known Better Auth error codes to user-friendly
copy and falls back to the server message for unknown codes. Both `signin.tsx`
and `signup.tsx` import `formatAuthError` and pass the caught error through —
no more "may already be in use" for every failure.

| Code | UI copy |
|---|---|
| `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` | "An account with this email already exists. Try signing in instead." |
| `INVALID_EMAIL_OR_PASSWORD` | "Invalid email or password." |
| `PASSWORD_TOO_SHORT` | "Password must be at least 8 characters." |
| `EMAIL_NOT_VERIFIED` | "Please verify your email address before signing in." |
| `USER_NOT_FOUND` | "No account found for that email." |
| (unknown) | fall back to API `message` if present, else the call-site default |

## Social Providers Are Opt-In

`convex/auth.ts` builds the `socialProviders` map conditionally — a provider
is only registered when both its ID and secret env vars are non-empty. This
avoids the "Social provider X is missing clientId or clientSecret" warning
that Better Auth logs on every auth call when a slot is half-configured.

| Env vars set | Provider registered |
|---|---|
| `AUTH_GITHUB_ID` + `AUTH_GITHUB_SECRET` | GitHub |
| `AUTH_GOOGLE_ID` + `AUTH_GOOGLE_SECRET` | Google |
| (neither) | password-only |

## Backend Auth Layers

```mermaid
graph TD
    subgraph "Function Builders (functions.ts)"
        userQuery["userQuery / userMutation"]
        adminQuery["adminQuery / adminMutation"]
        rawQuery["raw query/mutation (public)"]
    end

    userQuery -->|"getCurrentUser(ctx)"| authHelpers["authHelpers.ts"]
    adminQuery -->|"getCurrentUser(ctx) + role check"| authHelpers
    rawQuery -->|"no auth check"| handler["handler runs directly"]

    authHelpers -->|"ctx.user injected"| handler2["handler receives ctx.user"]
```

## Key Files

| File | Role |
|------|------|
| `convex/auth.ts` | `authComponent` (with triggers + authFunctions) and `createAuth` (with `crossDomain` + `convex` plugins + conditional social providers) |
| `convex/authTriggers.ts` | Re-exports `authComponent.triggersApi()` so Convex picks up `onCreate`/`onUpdate`/`onDelete` as deployable internal mutations |
| `convex/auth.config.ts` | Better Auth JWT auth provider config |
| `convex/authHelpers.ts` | `getCurrentUser` — looks up app `users` by email from JWT identity; self-heals from MutationCtx if the row is missing |
| `convex/functions.ts` | `userQuery` / `userMutation` / `adminQuery` / `adminMutation` builders |
| `convex/users.ts` | `getCurrentUser` query + `provisionUser` mutation (defensive backstop for the very first authenticated load) |
| `src/lib/auth-client.ts` | `authClient` with `crossDomainClient()` + `convexClient()` plugins |
| `src/lib/auth-server.ts` | `convexBetterAuthReactStart` handler — proxies `/api/auth/*` to Convex |
| `src/lib/auth-errors.ts` | `formatAuthError(err, fallback)` — maps codes to user copy |
| `src/routes/__root.tsx` | SSR-time auth token fetch via `beforeLoad` |
| `src/routes/_app.tsx` | Client-side auth gate + `getCurrentUser` query + `provisionUser` backstop |
| `src/routes/api/auth/$.ts` | Server route — delegates to `convexBetterAuthReactStart.handler` |
| `src/routes/signin.tsx` / `signup.tsx` | Email/password + OAuth, use `formatAuthError` |
