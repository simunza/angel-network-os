import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv } from "@/lib/env";

let cachedClient: S3Client | null = null;
let verifiedBucket: string | null = null;

function getStorageConfig() {
  const env = getEnv();
  if (
    !env.STORAGE_ENDPOINT ||
    !env.STORAGE_BUCKET ||
    !env.STORAGE_ACCESS_KEY_ID ||
    !env.STORAGE_SECRET_ACCESS_KEY
  ) {
    throw new Error(
      "Storage is not configured. Set STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_ACCESS_KEY_ID, and STORAGE_SECRET_ACCESS_KEY."
    );
  }

  const isLocalEndpoint =
    env.STORAGE_ENDPOINT.includes("127.0.0.1") ||
    env.STORAGE_ENDPOINT.includes("localhost");

  return {
    endpoint: env.STORAGE_ENDPOINT,
    region: env.STORAGE_REGION,
    bucket: env.STORAGE_BUCKET,
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
    forcePathStyle: env.STORAGE_FORCE_PATH_STYLE || isLocalEndpoint,
    isLocalEndpoint,
    signedUrlTtl: env.STORAGE_SIGNED_URL_TTL,
  };
}

function getS3Client(): S3Client {
  if (cachedClient) return cachedClient;
  const cfg = getStorageConfig();
  cachedClient = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: cfg.forcePathStyle,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  return cachedClient;
}

async function ensureLocalBucketExists(): Promise<void> {
  const cfg = getStorageConfig();
  if (!cfg.isLocalEndpoint || verifiedBucket === cfg.bucket) return;

  const client = getS3Client();
  try {
    await client.send(new HeadBucketCommand({ Bucket: cfg.bucket }));
  } catch {
    try {
      await client.send(new CreateBucketCommand({ Bucket: cfg.bucket }));
    } catch (err) {
      // The bucket can already exist and be owned by this account even
      // though the head request failed, so treat that response as success.
      if (!(err instanceof Error && err.name === "BucketAlreadyOwnedByYou")) {
        throw err;
      }
    }
  }
  verifiedBucket = cfg.bucket;
}

export async function putPrivateObject(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  const cfg = getStorageConfig();
  await ensureLocalBucketExists();
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );
}

/**
 * Builds a Content-Disposition header value that survives non-ASCII file
 * names. The ASCII filename is a safe fallback for old clients; the
 * filename* parameter carries the real name, percent-encoded.
 */
export function contentDisposition(
  type: "inline" | "attachment",
  fileName: string
): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(fileName.toWellFormed()).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export async function getSignedDownloadUrl(params: {
  key: string;
  fileName: string;
  ttlSeconds?: number;
  disposition?: "inline" | "attachment";
}): Promise<string> {
  const cfg = getStorageConfig();
  const command = new GetObjectCommand({
    Bucket: cfg.bucket,
    Key: params.key,
    ResponseContentDisposition: contentDisposition(
      params.disposition ?? "inline",
      params.fileName
    ),
  });
  return getSignedUrl(getS3Client(), command, {
    expiresIn: params.ttlSeconds ?? cfg.signedUrlTtl,
  });
}

export async function deletePrivateObject(key: string): Promise<void> {
  const cfg = getStorageConfig();
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
    })
  );
}
