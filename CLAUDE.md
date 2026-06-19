
## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend / DB | Convex (real-time, reactive, transactional) |
| Frontend | TanStack Start (Vite, file-based routing, Selective SSR) |
| Hosting | Cloudflare Workers (Selective SSR, ~0ms cold starts) |
| Router | TanStack Router |
| Auth | Better Auth (`@convex-dev/better-auth` — Email/Password, GitHub, Google OAuth) |
| UI | shadcn/ui + Tailwind CSS |
| Object Storage | Cloudflare R2 via `@convex-dev/r2` (presigned URLs, direct browser upload) |
| AI / LLMs | OpenRouter (OpenAI-compatible chat completions) |

## Convex Runtime Rules

| Rule | Detail |
|------|--------|
| **Queries** are reactive | Re-run automatically when data changes. No side effects. |
| **Mutations** are transactional | Read/write DB atomically. No `fetch()` or external calls. |
| **Actions** are for side effects | Call external APIs. Can't directly read/write DB — use `ctx.runQuery()`/`ctx.runMutation()`. |
| **`"use node"` files** | ONLY contain actions. Cannot export queries/mutations. Required for Node.js packages. |
| **Default runtime files** | Contain queries/mutations/actions. No Node.js built-ins (fs, crypto, stream). |
| **Split pattern** | `feature.ts` (queries/mutations) + `featureActions.ts` (actions with `"use node"`). |
| **Action → Action** | Anti-pattern. Inline the logic or use `ctx.scheduler.runAfter()` from a mutation. |
| **New fields on existing tables** | Must use `v.optional()` or existing data breaks the schema push. |

## Architecture

```
wrangler.jsonc                   # Cloudflare Workers deployment config
vite.config.ts                   # Vite + TanStack Start plugin config
.worktreeinclude                 # Copies .env.local to git worktrees

convex/                          # Backend
  schema.ts                      # Tables, indexes, role + fileType + uploadStatus validators + betterAuth tables
  crons.ts                       # Cron jobs — cleanupOrphanedRecords every 30 min
  auth.ts                        # Better Auth setup — authComponent w/ triggers + authFunctions, createAuth w/ crossDomain + convex plugins, conditional socialProviders
  authTriggers.ts                # Re-exports authComponent.triggersApi() so Convex registers onCreate/Update/Delete as deployable internal mutations (referenced from authFunctions in auth.ts)
  auth.config.ts                 # Better Auth JWT config via @convex-dev/better-auth
  authHelpers.ts                 # getCurrentUser (looks up app users by JWT email; self-heals from a MutationCtx if the row is missing)
  functions.ts                   # Custom function builders (userQuery, userMutation, adminQuery, adminMutation)
  http.ts                        # HTTP router — Better Auth routes
  users.ts                       # getCurrentUser query + provisionUser mutation (defensive backstop for the very first authenticated load)
  convex.config.ts               # App definition — registers R2 + Better Auth components
  notes.ts                       # Demo CRUD (delete me)

  email/                         # Email service (deep module)
    send.ts                      # sendEmail, resendEmail (api.email.send.*)
    logs.ts                      # createEmailLog, updateEmailLog, checkIsAdmin, getEmailLogInternal, listEmailLogs
    templates.ts                 # list, get, getInternal, create, update, remove, duplicate (api.email.templates.*)
    actions.ts                   # "use node" — processEmail, getEmailConfig (api.email.actions.*)
    templateActions.ts           # "use node" — previewTemplate (api.email.templateActions.*)
    provider.ts                  # "use node" utility — no function exports
    render.ts                    # "use node" utility — no function exports
    builtinTemplates.tsx         # "use node" utility — React Email templates

  storage/                       # Storage service (deep module)
    files.ts                     # createPendingFile, confirmUpload, getMyFiles, deleteFile, cleanupOrphanedRecords
    r2.ts                        # R2 client + clientApi (api.storage.r2.*)
    downloads.ts                 # "use node" — generateDownloadUrl (api.storage.downloads.*)

  ai/                            # AI service (deep module)
    messages.ts                  # listMessages, saveMessage, clearHistory (api.ai.messages.*)
    chat.ts                      # "use node" — chat action (api.ai.chat.*)

src/
  start.ts                       # TanStack Start config (defaultSsr: false)
  router.tsx                     # TanStack Router instance + route tree

src/routes/                      # Frontend (file-based routing via TanStack Router)
  __root.tsx                     # Root layout: ConvexProvider, ThemeProvider, Toaster
  index.tsx                      # Landing page (/)
  signin.tsx                     # Sign-in (Email/Password + OAuth)
  signup.tsx                     # Sign-up (Email/Password + OAuth)
  forgot-password.tsx            # Forgot password
  reset-password.tsx             # Reset password
  _app.tsx                       # Auth-gated layout (redirects to /signin if unauthenticated)
  _app/                          # Protected routes (children of _app layout)
    dashboard.tsx                # Welcome + demo links
    notes.tsx                    # Demo: CRUD (delete me)
    files.tsx                    # Demo: R2 upload with pending/complete lifecycle (delete me)
    ai-chat.tsx                  # Demo: OpenRouter chat (delete me)
    data-grid-demo.tsx           # Demo: DataGrid component showcase
    settings.tsx                 # User settings: profile + change password
    admin/
      users.tsx                  # Admin: user management + active login methods card
      emails.tsx                 # Admin: email logs
      email-templates.tsx        # Admin: email template editor
      email-settings.tsx         # Admin: provider config view + live send test
  api/auth/$.ts                  # API catch-all — proxies Better Auth requests to Convex
src/components/
  providers.tsx                  # ThemeProvider (next-themes)
  theme-toggle.tsx               # Dark/light mode toggle
  auth/
    user-menu.tsx                # User avatar + sign-out button
  layout/
    app-shell.tsx                # Sidebar + topbar + content area
    sidebar.tsx                  # Nav items array (extend here)
    topbar.tsx                   # UserMenu + ThemeToggle
  ui/                            # All shadcn/ui components + custom data-grid
    data-grid/                   # Custom DataGrid component (8 files)

src/hooks/
  use-mobile.tsx                 # Mobile breakpoint hook (shadcn dependency)

src/lib/
  utils.ts                       # cn() utility
  auth-client.ts                 # Better Auth client with crossDomainClient() + convexClient() plugins (useSession, signIn, signUp, signOut)
  auth-server.ts                 # Better Auth server-side helpers (getToken, handler from @convex-dev/better-auth/react-start)
  auth-errors.ts                 # formatAuthError(err, fallback) — maps Better Auth error codes to user-friendly copy

src/styles/
  globals.css                    # Global CSS (Tailwind + custom properties)

.claude/
  rules/                         # Path-scoped instructions (load only when matching files are touched)
    convex-queries.md            # Always loaded — index-first query rules
    convex-runtime.md            # convex/**  — runtime constraints (no fetch in mutations, split pattern)
    auth-guards.md               # convex/** + src/routes/** — userQuery/userMutation, route placement
    testing.md                   # tests/**   — convex-test helpers, test-at-the-seam conventions
    file-upload.md               # convex/storage/** — two-phase pending/complete lifecycle
    schema-changes.md            # convex/schema.ts — v.optional() for new fields, index ordering

  agents/                        # Subagents with restricted tool access
    code-reviewer.md             # Read-only — reviews against project conventions + auth checklist
    security-auditor.md          # Read-only — finds auth bypasses, data leaks, exposed internals

  hooks/                         # Hook scripts (see Hook System below)
    stop-hook.ts                 # Stop: typecheck + lint + diagram updates (spawns background updater)
    diagram-watches.ts           # Library: content-derived watch resolution (imported by other hooks)
    block-commands.sh            # PreToolUse/Bash: blocks cat/grep/find/ls/npm/rm-rf etc.
    check-convex-env.sh          # PreToolUse/Bash: validates env vars before convex dev
    check-untested-functions.sh  # PreToolUse/Bash: warns about new untested functions on git commit
    check-temporal-coupling.sh   # PreToolUse/Bash: warns about cross-module temporal coupling
    check-diagrams.ts            # PreToolUse/Bash: fixes stale diagrams before git commit
    check-docs-sync.sh           # PreToolUse/Bash: warns about in-flight diagram updates
    convex-query-lint.ts         # PostToolUse: per-chain .withIndex()/.collect() lint
    convex-schema-lint.ts        # PostToolUse: warns about new required fields in schema.ts
    convex-node-lint.ts          # PostToolUse: blocks query/mutation exports from "use node" files

tests/convex/                    # Backend tests (vitest + convex-test)
  setup.ts                       # Module glob for convex-test
  helpers.ts                     # createTest, createTestUser, createAdminUser
  vite-env.d.ts                  # Type declarations for import.meta.glob
  auth.test.ts                   # Auth guard tests (userQuery/adminQuery rejection + acceptance)
  notes.test.ts                  # Notes CRUD + data boundary tests
  users.test.ts                  # Users service tests
  ai/
    messages.test.ts             # Message CRUD + isolation + clear history tests
  storage/
    files.test.ts                # File metadata CRUD + ownership + pending/complete lifecycle tests
  email/
    logs.test.ts                 # Email log CRUD + admin access tests
    templates.test.ts            # Template CRUD + uniqueness + deletion guard tests
    send.test.ts                 # Send flow + resend + auth tests

memory/ai/diagrams/              # Auto-maintained architecture diagrams
  schema.md                      # ER diagram of all tables
  functions.md                   # All Convex functions with auth + table access
  auth-flow.md                   # Authentication sequence diagrams
  data-flow.md                   # Client → Convex → R2/OpenRouter data flow
  greybox.md                     # Deep module boundaries, public APIs vs internals
  hooks-loop.md                  # Hook system change loop + doc alignment flow
```

## Build & Auth Invariants

A few non-obvious constraints. Violating any of them produces failures that
look unrelated to the change — keep them in mind when touching auth or the
build config.

- **Tailwind is wired via `@tailwindcss/vite`, not `@tailwindcss/postcss`.** The
  postcss pipeline produces non-deterministic CSS bytes between the `client`
  and `ssr` Vite environments (because of `ssr.noExternal: true` in
  `vite.config.ts`), so each pass emits a different content hash for
  `globals.css`. The SSR bundle then references a hash that doesn't exist on
  disk and the browser 404s the stylesheet — which also breaks SSR hydration
  (`<link>` mismatch → React #418). The Vite-native plugin runs once per
  environment with byte-identical output. There is **no `postcss.config.mjs`**;
  do not add one.
- **Better Auth lives on `*.convex.site`, the app lives on `SITE_URL`.** That's
  cross-domain, so `convex/auth.ts` registers the `crossDomain` plugin BEFORE
  the `convex` plugin, and `src/lib/auth-client.ts` registers
  `crossDomainClient()` BEFORE `convexClient()`. The server emits a
  `Set-Better-Auth-Cookie` header and the client mirrors it through
  localStorage; without this pair, `/api/auth/get-session` returns null on
  every call and the UI loops `/signin → /dashboard → /signin`.
- **`betterAuth.user` and the app `users` table are kept in sync by
  `triggers.user.onCreate`** registered on `authComponent`. The trigger lives
  in `convex/auth.ts`; the internal-mutation handle that Better Auth calls
  comes from `authComponent.triggersApi()` and is re-exported (with named
  exports, not destructuring — Convex's function scanner only picks up named
  exports) in `convex/authTriggers.ts`. The `users.provisionUser` mutation
  remains as a defensive backstop for any user that exists in
  `betterAuth.user` without an app `users` row (legacy, or out-of-band
  deletes).
- **Login methods are config-driven end to end.** `buildAuthMethods()` in
  `convex/auth.ts` derives the active methods from env (email/password unless
  `AUTH_EMAIL_PASSWORD=false`; github/google/microsoft when both ID and
  secret env vars are present — avoids better-auth's "missing clientId"
  warning when only half a pair is set). The public `api.auth.getAuthMethods`
  query exposes the method names, and the signin/signup UI renders from it
  via `src/components/auth/oauth-buttons.tsx` — **never hardcode provider
  buttons in pages**. Adding a provider = env vars + an entry in the
  `PROVIDERS` registry in that component. `AUTH_ALLOWED_EMAIL_DOMAINS`
  (optional) rejects out-of-domain signups for all methods via a
  `databaseHooks.user.create.before` hook.
- **Auth form errors carry the real cause.** `src/lib/auth-errors.ts` exports
  `formatAuthError(err, fallback)`; signin/signup use it instead of swallowing
  the error in a `catch {}`. When debugging "signup doesn't work", check the
  toast / Network tab error before assuming anything about server state.
- **The better-auth client does NOT throw on auth failures.** `authClient.*`
  calls return `{ data, error }`; a `try/catch` around them only sees network
  failures. Always check the returned `error` (see `src/routes/signin.tsx`) —
  ignoring it means the code happily proceeds (e.g. redirects to /dashboard)
  after a failed signin.
- **Auth-flow emails ride the app email pipeline.** `sendVerificationEmail` /
  `sendResetPassword` in `convex/auth.ts` enqueue via
  `internal.email.logs.createEmailLog` (using `requireRunMutationCtx` to narrow
  the GenericCtx). They render the `email-verification` / `password-reset`
  builtin templates and show up in `/admin/emails` like any other send.

## Design Principles

### The Greybox Principle

Design modules to be **"Accessible but Irrelevant"** — implementation details are accessible when needed, but irrelevant to the rest of the system during standard operation. Full reference: `docs/design/greybox_principle.md`

**Three-Question Checklist** (evaluate every module):

| Question | Test |
|----------|------|
| **Deep?** | Does a simple interface hide significant internal complexity? |
| **Opaque?** | Can you swap internals without touching files that *use* the module? |
| **Outcome-Focused?** | Do tests assert results rather than mocking internal steps? |

**Two Heuristics** for finding broken seams:

- **Change Gravity:** If changing one internal decision requires updating 3+ files, the seam is too thin — move logic deeper.
- **Temporal Coupling:** If files always change together in commits (`git log --name-only`), they belong in the same module boundary.

### Greybox at Planning Time

**When brainstorming or writing implementation plans**, evaluate every proposed module against the Greybox checklist **before finalizing the design**. This is mandatory — do not skip it even for "simple" features.

During the **brainstorming** skill's "Present design" step, for each new module or service:

1. **Define the seam first.** What is the public API? Can you describe it in one sentence?
2. **Run the three questions.** Deep? Opaque? Outcome-focused? If any answer is "no", redesign before proceeding.
3. **Check existing boundaries.** Read `memory/ai/diagrams/greybox.md` to understand current module structure. Does the new feature fit inside an existing deep module, or does it need its own?
4. **Identify the swap test.** Name one internal implementation detail that could change without affecting consumers. If you can't, the module isn't deep enough.

During the **writing-plans** skill, for each task that creates new files:

1. **Annotate public vs internal.** Mark which files are public interface and which are internals.
2. **Plan tests at the seam.** Tests should call the public API, not internal helpers.
3. **Flag cross-module dependencies.** If a task requires importing from another module's internals, the boundary is wrong — redesign the seam.

This catches architectural issues at the cheapest possible moment — before any code is written.

## Browser & UI Verification

Always use the `agent-browser` skill for browser interaction and visual verification. Take screenshots and view them directly — do not pipe screenshots through other AI tools (e.g., Zai MCP `analyze_image`). Direct visual feedback is more valuable than secondhand analysis.

## Security: Auth Guarding Rules

Three layers of defense — all three must be maintained when adding or modifying features.

### Layer 1: Router Auth Gate (`src/routes/_app.tsx`)

- The `_app.tsx` layout route uses `useSession()` from Better Auth client to check auth
- Unauthenticated users are redirected to `/signin` client-side
- All protected pages live under `src/routes/_app/`
- Public routes (`/`, `/signin`, `/signup`, `/forgot-password`, `/reset-password`) are top-level in `src/routes/`
- **Default is deny** — any route under `_app/` requires authentication automatically
- **When adding a new public route**: create it as a top-level file in `src/routes/`, not under `_app/`

### Layer 2: API Auth Proxy (`src/routes/api/auth/$.ts`)

- Server-side route that proxies Better Auth requests to the Convex HTTP backend
- Runs as a TanStack Start server function (same origin, same process)
- No manual auth logic — Better Auth handles session tokens via cookies
- In local dev, Vite's `server.proxy` also forwards `/api/auth` for HMR compatibility

### Layer 3: Convex Backend Guards (`convex/functions.ts` + `convex/authHelpers.ts`)

Auth is enforced **automatically** via custom function builders from `convex/functions.ts`. These use `convex-helpers` to inject `ctx.user` and role checks at the builder level — no manual `requireAuth()` calls needed.

| Builder | Auth | `ctx.user` | Use for |
|---------|------|------------|---------|
| `userQuery` | Authenticated | Yes | Any query needing the current user |
| `userMutation` | Authenticated | Yes | Any mutation needing the current user |
| `adminQuery` | Admin role | Yes | Admin-only reads |
| `adminMutation` | Admin role | Yes | Admin-only writes |
| Raw `query`/`mutation` | **None** | No | Explicitly public endpoints only |

- **Default to `userQuery`/`userMutation`** for new functions
- Raw `query`/`mutation` from `_generated/server` requires an `eslint-disable` comment (ESLint blocks it)
- Actions (`"use node"` files): still use `ctx.auth.getUserIdentity()` null check manually
- `ctx.user` is a full `Doc<"users">` — access `ctx.user._id`, `ctx.user.roles`, etc.
- **Never skip auth checks** — even if the frontend "should" prevent unauthenticated access, the backend must enforce it independently

### Checklist for New Features

- [ ] Page under `src/routes/_app/`? Protected by auth gate automatically
- [ ] New public page? Create as top-level file in `src/routes/` (not under `_app/`)
- [ ] New query/mutation? Use `userQuery`/`userMutation` from `./functions` (auth is automatic)
- [ ] Admin-only query/mutation? Use `adminQuery`/`adminMutation` from `./functions`
- [ ] New action? Add `ctx.auth.getUserIdentity()` null check at top of handler
- [ ] New role? Follow "Adding a Role" section below
- [ ] Tests for new queries/mutations? Add to `tests/convex/<service>/`

## Adding a Feature

1. Add table(s) to `convex/schema.ts` (use `v.optional()` for new fields on existing tables)
2. Create `convex/your-feature.ts` with queries/mutations using `userQuery`/`userMutation` from `./functions`
3. If Node.js packages needed: create `convex/your-featureActions.ts` with `"use node"`
4. Create `src/routes/_app/your-feature.tsx` (use `createFileRoute` wrapper from TanStack Router)
5. Add nav entry in `src/components/layout/sidebar.tsx`
6. Add tests in `tests/convex/<service>/` for new queries/mutations
7. Follow "Greybox at Planning Time" checklist above for new modules

## File Upload Flow

Uploads use a two-phase lifecycle for reliability:

```
Browser → createPendingFile (mutation, status:"pending")
       → uploadFile via @convex-dev/r2 (direct PUT to R2, returns storageKey)
       → confirmUpload (mutation, attaches storageKey, status:"complete")
```

- `getMyFiles` only returns `complete` files (pending uploads are invisible)
- If upload fails or is abandoned, the record stays `pending`
- A cron job (`convex/crons.ts`) runs every 30 minutes to delete stale `pending` records
- Legacy records (no `status` field) are treated as `complete`

## Selective SSR

SSR is **off by default** (`defaultSsr: false` in `src/start.ts`). All routes render client-side unless explicitly opted in.

To enable SSR for a specific route:
```ts
export const Route = createFileRoute("/marketing")({
  ssr: true,
  component: MarketingPage,
});
```

Options: `true` (full SSR), `false` (client-only, default), `"data-only"` (server data fetch, client render).

SSR routes get `beforeLoad` token from the server, so authenticated SSR works automatically via the root route's `getAuth` server function.

## Adding a Role

1. Add the literal to `ROLES` and `roleValidator` in `convex/schema.ts`
2. Update the `roles` field validator in the `users` table
3. Add a guard in `convex/authHelpers.ts` (e.g. `requireEditor`)
4. Update `convex/users.ts` `updateUserRoles` args validator
5. Add a test account row to the **Test Accounts** table below (email: `test<role>@lucystarter.dev`, password: `Test<Role>123!`)

## Removing a Role

1. Remove the literal from `ROLES` and `roleValidator` in `convex/schema.ts`
2. Update the `roles` field validator in the `users` table
3. Remove the guard in `convex/authHelpers.ts`
4. Update `convex/users.ts` `updateUserRoles` args validator
5. Remove the corresponding test account row from the **Test Accounts** table below

## Environment Variables

| Variable | Where | Purpose |
|----------|-------|---------|
| `VITE_CONVEX_URL` | `.env.local` | Convex deployment URL (replaces `NEXT_PUBLIC_CONVEX_URL`) |
| `VITE_CONVEX_SITE_URL` | `.env.local` | Convex HTTP actions URL (for auth proxy) |
| `VITE_SITE_URL` | `.env.local` | Frontend URL (e.g. `http://localhost:3000`) |
| `BETTER_AUTH_SECRET` | Convex dashboard | Secret for Better Auth session signing |
| `SITE_URL` | Convex dashboard | Backend base URL for Better Auth |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | Convex dashboard | GitHub OAuth credentials |
| `AUTH_MICROSOFT_ID` / `AUTH_MICROSOFT_SECRET` | Convex dashboard | Microsoft Entra credentials |
| `AUTH_MICROSOFT_TENANT_ID` | Convex dashboard | Entra tenant GUID for org-only login (default `common`) |
| `AUTH_EMAIL_PASSWORD` | Convex dashboard | `false` disables email/password (OAuth-only mode) |
| `AUTH_ALLOWED_EMAIL_DOMAINS` | Convex dashboard | Comma-separated signup domain allowlist (all methods) |
| `REQUIRE_EMAIL_VERIFICATION` | Convex dashboard | `true` blocks signin until verified; needs an email provider configured |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Convex dashboard | Google OAuth credentials |
| `CONVEX_SITE_URL` | Cloudflare Workers env | Auth proxy target (server function) |

## Test Accounts

Shared dev/test accounts — one per role. Any agent or human can use these to log in.
If login fails (account doesn't exist), create it via `/signup` with the exact credentials below.

| Role | Email | Password |
|------|-------|----------|
| user | `testuser@lucystarter.dev` | `TestUser123!` |
| admin | `testadmin@lucystarter.dev` | `TestAdmin123!` |

**Creating accounts:**
1. Navigate to `/signup`, use the email + password above
2. For the **admin** account, promote after signup from the CLI:
   - `bunx convex run users:promoteToAdmin '{"email":"testadmin@lucystarter.dev"}'`
   - (Or edit `roles` to `["user", "admin"]` in the Convex dashboard `users` table.)

**Important:**
- Dev/local only. Never use these in production.
- Better Auth email/password provider does not require email verification — signup is instant.
- OAuth (GitHub, Google) is available but not used for shared test accounts.
- After a migration, test accounts may need to be recreated via `/signup`.

