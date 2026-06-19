import { describe, it, expect, vi, afterEach } from "vitest";
import { api } from "../../convex/_generated/api";
import { isEmailDomainAllowed } from "../../convex/authHelpers";
import { createTest, createTestUser, createAdminUser } from "./helpers";

describe("Auth guard: unauthenticated rejection", () => {
  it("notes.list rejects unauthenticated call", async () => {
    const t = createTest();
    await expect(t.query(api.notes.list, {})).rejects.toThrow(
      /[Aa]uthentication/
    );
  });

  it("notes.create rejects unauthenticated call", async () => {
    const t = createTest();
    await expect(
      t.mutation(api.notes.create, {
        title: "Test",
        body: "Body",
        isPublic: false,
      })
    ).rejects.toThrow(/[Aa]uthentication/);
  });
});

describe("Auth guard: authenticated user access", () => {
  it("notes.list succeeds for authenticated user", async () => {
    const t = createTest();
    const { asUser } = await createTestUser(t);
    const result = await asUser.query(api.notes.list, {});
    expect(result).toEqual([]);
  });

  it("notes.create succeeds for authenticated user", async () => {
    const t = createTest();
    const { asUser } = await createTestUser(t);
    const noteId = await asUser.mutation(api.notes.create, {
      title: "Test Note",
      body: "Hello world",
      isPublic: false,
    });
    expect(noteId).toBeDefined();
    expect(typeof noteId).toBe("string");
  });
});

describe("Auth guard: admin-only rejection", () => {
  it("users.getAllUsers rejects non-admin user", async () => {
    const t = createTest();
    const { asUser } = await createTestUser(t, { roles: ["user"] });
    await expect(asUser.query(api.users.getAllUsers, {})).rejects.toThrow(
      /[Aa]dmin/
    );
  });

  it("users.updateUserRoles rejects non-admin user", async () => {
    const t = createTest();
    const { asUser, userId } = await createTestUser(t, { roles: ["user"] });
    await expect(
      asUser.mutation(api.users.updateUserRoles, {
        userId,
        roles: ["admin"],
      })
    ).rejects.toThrow(/[Aa]dmin/);
  });
});

describe("Auth guard: admin access", () => {
  it("users.getAllUsers succeeds for admin", async () => {
    const t = createTest();
    const { asUser } = await createAdminUser(t);
    const result = await asUser.query(api.users.getAllUsers, {});
    expect(result).toBeDefined();
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThanOrEqual(1);
  });

  it("users.updateUserRoles succeeds for admin and updates role", async () => {
    const t = createTest();
    const { asUser: asAdmin } = await createAdminUser(t);
    const { userId: targetUserId } = await createTestUser(t, {
      name: "Target User",
      roles: ["user"],
    });

    // Update the target user's roles to admin
    await asAdmin.mutation(api.users.updateUserRoles, {
      userId: targetUserId,
      roles: ["admin"],
    });

    // Verify the role was updated
    const users = await asAdmin.query(api.users.getAllUsers, {});
    const targetUser = users.find((u) => u._id === targetUserId);
    expect(targetUser).toBeDefined();
    expect(targetUser!.roles).toEqual(["admin"]);
  });
});

describe("Login method configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("getAuthMethods defaults to email/password only", async () => {
    const t = createTest();
    const methods = await t.query(api.auth.getAuthMethods, {});
    expect(methods.emailPassword).toBe(true);
    expect(methods.providers).toEqual([]);
  });

  it("getAuthMethods reflects configured providers", async () => {
    vi.stubEnv("AUTH_GITHUB_ID", "gh-id");
    vi.stubEnv("AUTH_GITHUB_SECRET", "gh-secret");
    vi.stubEnv("AUTH_MICROSOFT_ID", "ms-id");
    vi.stubEnv("AUTH_MICROSOFT_SECRET", "ms-secret");

    const t = createTest();
    const methods = await t.query(api.auth.getAuthMethods, {});
    expect(methods.providers).toEqual(["github", "microsoft"]);
  });

  it("getAuthMethods ignores providers missing their secret", async () => {
    vi.stubEnv("AUTH_GOOGLE_ID", "google-id-without-secret");

    const t = createTest();
    const methods = await t.query(api.auth.getAuthMethods, {});
    expect(methods.providers).toEqual([]);
  });

  it("AUTH_EMAIL_PASSWORD=false disables email/password", async () => {
    vi.stubEnv("AUTH_EMAIL_PASSWORD", "false");

    const t = createTest();
    const methods = await t.query(api.auth.getAuthMethods, {});
    expect(methods.emailPassword).toBe(false);
  });

  it("getAuthConfig rejects non-admin", async () => {
    const t = createTest();
    const { asUser } = await createTestUser(t);
    await expect(asUser.query(api.auth.getAuthConfig, {})).rejects.toThrow(
      /[Aa]dmin/
    );
  });

  it("getAuthConfig reports Microsoft tenant lock for admin", async () => {
    vi.stubEnv("AUTH_MICROSOFT_ID", "ms-id");
    vi.stubEnv("AUTH_MICROSOFT_SECRET", "ms-secret");
    vi.stubEnv("AUTH_MICROSOFT_TENANT_ID", "11111111-2222-3333-4444-555555555555");
    vi.stubEnv("AUTH_ALLOWED_EMAIL_DOMAINS", "clevr.com, Example.org");

    const t = createTest();
    const { asUser: asAdmin } = await createAdminUser(t);
    const config = await asAdmin.query(api.auth.getAuthConfig, {});
    expect(config.providers).toContain("microsoft");
    expect(config.microsoftTenantLocked).toBe(true);
    expect(config.allowedDomains).toEqual(["clevr.com", "example.org"]);
  });
});

describe("isEmailDomainAllowed", () => {
  it("allows everything when no allowlist is set", () => {
    expect(isEmailDomainAllowed("a@anywhere.io", null)).toBe(true);
    expect(isEmailDomainAllowed("a@anywhere.io", [])).toBe(true);
  });

  it("enforces the allowlist case-insensitively", () => {
    const domains = ["clevr.com"];
    expect(isEmailDomainAllowed("nes@clevr.com", domains)).toBe(true);
    expect(isEmailDomainAllowed("nes@CLEVR.COM", domains)).toBe(true);
    expect(isEmailDomainAllowed("nes@gmail.com", domains)).toBe(false);
    expect(isEmailDomainAllowed("not-an-email", domains)).toBe(false);
  });
});
