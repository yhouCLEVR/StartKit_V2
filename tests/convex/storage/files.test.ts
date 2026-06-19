import { describe, it, expect, test } from "vitest";
import { api, internal } from "../../../convex/_generated/api";
import { createTest, createTestUser } from "../helpers";

describe("Storage files", () => {
  it("store and list file metadata", async () => {
    const t = createTest();
    const { asUser } = await createTestUser(t);

    const fileId = await asUser.mutation(api.storage.files.storeFileMetadata, {
      fileName: "photo.png",
      storageKey: "uploads/photo.png",
      mimeType: "image/png",
      size: 12345,
      fileType: "image",
    });

    expect(fileId).toBeDefined();

    const files = await asUser.query(api.storage.files.getMyFiles, {});
    expect(files).toHaveLength(1);
    expect(files[0]._id).toBe(fileId);
    expect(files[0].fileName).toBe("photo.png");
    expect(files[0].storageKey).toBe("uploads/photo.png");
    expect(files[0].mimeType).toBe("image/png");
    expect(files[0].size).toBe(12345);
    expect(files[0].fileType).toBe("image");
  });

  it("users only see their own files", async () => {
    const t = createTest();
    const { asUser: asAlice } = await createTestUser(t, { name: "Alice" });
    const { asUser: asBob } = await createTestUser(t, { name: "Bob" });

    await asAlice.mutation(api.storage.files.storeFileMetadata, {
      fileName: "alice-doc.pdf",
      storageKey: "uploads/alice-doc.pdf",
      mimeType: "application/pdf",
      size: 5000,
      fileType: "document",
    });

    await asBob.mutation(api.storage.files.storeFileMetadata, {
      fileName: "bob-audio.mp3",
      storageKey: "uploads/bob-audio.mp3",
      mimeType: "audio/mpeg",
      size: 80000,
      fileType: "audio",
    });

    const aliceFiles = await asAlice.query(api.storage.files.getMyFiles, {});
    expect(aliceFiles).toHaveLength(1);
    expect(aliceFiles[0].fileName).toBe("alice-doc.pdf");

    const bobFiles = await asBob.query(api.storage.files.getMyFiles, {});
    expect(bobFiles).toHaveLength(1);
    expect(bobFiles[0].fileName).toBe("bob-audio.mp3");
  });

  // Skipped: deleteFile calls r2.deleteObject which requires the R2 component,
  // not available in the convex-test environment.
  test.skip("user cannot delete another user's file", async () => {
    const t = createTest();
    const { asUser: asAlice } = await createTestUser(t, { name: "Alice" });
    const { asUser: asBob } = await createTestUser(t, { name: "Bob" });

    const fileId = await asAlice.mutation(api.storage.files.storeFileMetadata, {
      fileName: "alice-file.png",
      storageKey: "uploads/alice-file.png",
      mimeType: "image/png",
      size: 1000,
      fileType: "image",
    });

    await expect(
      asBob.mutation(api.storage.files.deleteFile, { fileId })
    ).rejects.toThrow(/not authorized/i);
  });

  it("pending files are not visible in getMyFiles", async () => {
    const t = createTest();
    const { asUser } = await createTestUser(t);

    await asUser.mutation(api.storage.files.createPendingFile, {
      fileName: "uploading.png",
      mimeType: "image/png",
      size: 5000,
      fileType: "image",
    });

    const files = await asUser.query(api.storage.files.getMyFiles, {});
    expect(files).toHaveLength(0);
  });

  it("confirmed files are visible in getMyFiles", async () => {
    const t = createTest();
    const { asUser } = await createTestUser(t);

    const fileId = await asUser.mutation(api.storage.files.createPendingFile, {
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      size: 8000,
      fileType: "image",
    });

    await asUser.mutation(api.storage.files.confirmUpload, {
      fileId,
      storageKey: "uploads/photo.jpg",
    });

    const files = await asUser.query(api.storage.files.getMyFiles, {});
    expect(files).toHaveLength(1);
    expect(files[0].fileName).toBe("photo.jpg");
    expect(files[0].storageKey).toBe("uploads/photo.jpg");
    expect(files[0].status).toBe("complete");
  });

  it("only file owner can confirm upload", async () => {
    const t = createTest();
    const { asUser: asAlice } = await createTestUser(t, { name: "Alice" });
    const { asUser: asBob } = await createTestUser(t, { name: "Bob" });

    const fileId = await asAlice.mutation(api.storage.files.createPendingFile, {
      fileName: "alice-file.png",
      mimeType: "image/png",
      size: 1000,
      fileType: "image",
    });

    await expect(
      asBob.mutation(api.storage.files.confirmUpload, {
        fileId,
        storageKey: "uploads/alice-file.png",
      })
    ).rejects.toThrow(/not authorized/i);
  });

  it("download key resolution enforces ownership", async () => {
    const t = createTest();
    const alice = await createTestUser(t, { name: "Alice" });
    const bob = await createTestUser(t, { name: "Bob" });

    const fileId = await alice.asUser.mutation(api.storage.files.storeFileMetadata, {
      fileName: "alice-doc.pdf",
      storageKey: "uploads/alice-doc.pdf",
      mimeType: "application/pdf",
      size: 5000,
      fileType: "document",
    });

    // Owner resolves the key
    const ownKey = await t.query(internal.storage.files.getOwnedStorageKey, {
      fileId,
      userEmail: alice.email,
    });
    expect(ownKey).toBe("uploads/alice-doc.pdf");

    // Another user gets null — generateDownloadUrl rejects on null
    const otherKey = await t.query(internal.storage.files.getOwnedStorageKey, {
      fileId,
      userEmail: bob.email,
    });
    expect(otherKey).toBeNull();
  });

  it("existing records without status still appear in getMyFiles", async () => {
    const t = createTest();
    const { asUser, userId } = await createTestUser(t);

    // Insert a legacy record directly (no status field)
    await t.run(async (ctx) => {
      await ctx.db.insert("fileMetadata", {
        fileName: "legacy.pdf",
        storageKey: "uploads/legacy.pdf",
        mimeType: "application/pdf",
        size: 2000,
        fileType: "document",
        createdBy: userId,
        createdAt: Date.now(),
      });
    });

    const files = await asUser.query(api.storage.files.getMyFiles, {});
    expect(files).toHaveLength(1);
    expect(files[0].fileName).toBe("legacy.pdf");
  });
});
