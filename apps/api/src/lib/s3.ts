import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config.js";

let s3Client: S3Client | null = null;

function getS3Client(): S3Client | null {
  if (!config.AWS_ACCESS_KEY_ID || !config.AWS_SECRET_ACCESS_KEY) {
    return null;
  }
  if (!s3Client) {
    s3Client = new S3Client({
      region: config.AWS_REGION,
      ...(config.S3_ENDPOINT ? { endpoint: config.S3_ENDPOINT } : {}),
      credentials: {
        accessKeyId: config.AWS_ACCESS_KEY_ID,
        secretAccessKey: config.AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

export function resolveCdnUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  if (key.startsWith("http://") || key.startsWith("https://") || key.startsWith("/")) {
    return key;
  }
  const base = config.MEDIA_CDN_BASE_URL.replace(/\/+$/, "");
  const cleanKey = key.replace(/^\/+/, "");
  return `${base}/${cleanKey}`;
}

export interface PresignedUploadResult {
  uploadUrl: string;
  objectKey: string;
  cdnUrl: string;
  expiresInSeconds: number;
}

/**
 * Generates a short-lived Presigned S3 PUT URL for direct browser uploads
 * to the private exercise media S3 bucket (served via CloudFront OAC).
 */
export async function createExerciseMediaUploadUrl(params: {
  objectKey: string;
  contentType: string;
  contentLength?: number;
  expiresInSeconds?: number;
}): Promise<PresignedUploadResult> {
  const client = getS3Client();
  if (!client) {
    throw new Error(
      "AWS S3 credentials are not configured (set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, S3_MEDIA_BUCKET in .env)"
    );
  }
  const expiresInSeconds = params.expiresInSeconds ?? 600;
  const command = new PutObjectCommand({
    Bucket: config.S3_MEDIA_BUCKET,
    Key: params.objectKey,
    ContentType: params.contentType,
    ...(params.contentLength !== undefined ? { ContentLength: params.contentLength } : {}),
    CacheControl: "public, max-age=31536000, immutable",
  });
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
  return {
    uploadUrl,
    objectKey: params.objectKey,
    cdnUrl: resolveCdnUrl(params.objectKey)!,
    expiresInSeconds,
  };
}

export async function uploadBufferToS3(params: {
  objectKey: string;
  body: Buffer;
  contentType: string;
}): Promise<{ objectKey: string; cdnUrl: string }> {
  const client = getS3Client();
  if (!client) {
    throw new Error(
      "AWS S3 credentials are not configured (set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, S3_MEDIA_BUCKET in .env)"
    );
  }
  await client.send(
    new PutObjectCommand({
      Bucket: config.S3_MEDIA_BUCKET,
      Key: params.objectKey,
      Body: params.body,
      ContentType: params.contentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );
  return {
    objectKey: params.objectKey,
    cdnUrl: resolveCdnUrl(params.objectKey)!,
  };
}

export async function fetchBufferFromS3(objectKey: string): Promise<{ buffer: Buffer; contentType: string }> {
  const client = getS3Client();
  if (!client) {
    throw new Error("AWS S3 credentials are not configured.");
  }
  const res = await client.send(
    new GetObjectCommand({
      Bucket: config.S3_MEDIA_BUCKET,
      Key: objectKey,
    })
  );
  if (!res.Body) {
    throw new Error(`Empty S3 object: ${objectKey}`);
  }
  const bytes = await res.Body.transformToByteArray();
  return {
    buffer: Buffer.from(bytes),
    contentType: res.ContentType || "image/png",
  };
}
