import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  env: {
    STORAGE_ENDPOINT: "http://127.0.0.1:9000",
    STORAGE_REGION: "auto",
    STORAGE_BUCKET: "test-bucket",
    STORAGE_ACCESS_KEY_ID: "angel",
    STORAGE_SECRET_ACCESS_KEY: "angelrustfs",
    STORAGE_FORCE_PATH_STYLE: true,
    STORAGE_SIGNED_URL_TTL: 300,
  },
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class {
    send = mocks.send;
  },
  CreateBucketCommand: class {},
  DeleteObjectCommand: class {},
  GetObjectCommand: class {},
  HeadBucketCommand: class {},
  PutObjectCommand: class {},
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(async () => "https://signed.example/document"),
}));

vi.mock("@/lib/env", () => ({
  getEnv: () => mocks.env,
}));

let s3: typeof import("@/lib/storage/s3");

describe("local bucket creation", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.resetAllMocks();
    s3 = await import("@/lib/storage/s3");
  });

  it("treats BucketAlreadyOwnedByYou as success when creating the local bucket", async () => {
    const alreadyOwned = new Error("The bucket already exists and is owned by you");
    alreadyOwned.name = "BucketAlreadyOwnedByYou";
    mocks.send
      .mockRejectedValueOnce(new Error("NotFound")) // HeadBucket
      .mockRejectedValueOnce(alreadyOwned) // CreateBucket
      .mockResolvedValueOnce({}); // PutObject

    await expect(
      s3.putPrivateObject({
        key: "demo/key",
        body: Buffer.from("content"),
        contentType: "application/pdf",
      })
    ).resolves.toBeUndefined();

    expect(mocks.send).toHaveBeenCalledTimes(3);
  });

  it("rethrows other errors from creating the local bucket", async () => {
    mocks.send
      .mockRejectedValueOnce(new Error("NotFound")) // HeadBucket
      .mockRejectedValueOnce(new Error("SomeOtherFailure")); // CreateBucket

    await expect(
      s3.putPrivateObject({
        key: "demo/key",
        body: Buffer.from("content"),
        contentType: "application/pdf",
      })
    ).rejects.toThrow("SomeOtherFailure");

    expect(mocks.send).toHaveBeenCalledTimes(2);
  });
});
