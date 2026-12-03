// lib/photoUploadStorage.ts
// WHAT: Reads and writes the parts of an uploaded photo zip in the private R2 bucket
//     `messmass-photo-uploads` (MESSMASS_R2_UPLOADS_BUCKET).
// WHY: An admin uploads a zip of event photos for fanmass to analyse. Vercel caps a
//     request and a response body at 4.5 MB, so the zip travels in 4,000,000-byte parts,
//     each stored as its own object, and fanmass downloads them the same way. The bucket
//     has no public access and no custom domain: these are photos of people, reachable
//     only through the admin and fanmass routes.
// HOW: The same Cloudflare R2 REST call shape and the same account and token as
//     lib/mediaStorage.ts. Keys: uploads/<uploadId>/part-<index, 5 digits>. Server-side only.

import { isValidBucketName, r2Credentials } from './mediaStorage';

const TIMEOUT_MS = 60_000;

type Fetcher = typeof fetch;

export interface PhotoUploadStorageConfig {
  accountId: string;
  apiToken: string;
  bucket: string;
}

export function photoUploadStorageConfig(env: NodeJS.ProcessEnv = process.env): PhotoUploadStorageConfig | null {
  const credentials = r2Credentials(env);
  const bucket = env.MESSMASS_R2_UPLOADS_BUCKET?.trim();
  if (!credentials || !isValidBucketName(bucket)) return null;
  return { ...credentials, bucket };
}

export function uploadPartKey(uploadId: string, index: number): string {
  return `uploads/${uploadId}/part-${String(index).padStart(5, '0')}`;
}

function objectUrl(config: PhotoUploadStorageConfig, key: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/r2/buckets/${encodeURIComponent(config.bucket)}/objects/${key}`;
}

// WHAT: Store one part. Re-sending the same part overwrites the object, so a retry is safe.
// HOW: true only when Cloudflare confirms the same key and the same byte count.
export async function putUploadPart(
  uploadId: string,
  index: number,
  bytes: Buffer,
  options: { fetcher?: Fetcher; config?: PhotoUploadStorageConfig | null } = {}
): Promise<boolean> {
  const { fetcher = fetch } = options;
  const config = options.config !== undefined ? options.config : photoUploadStorageConfig();
  if (!config || bytes.length === 0) return false;
  const key = uploadPartKey(uploadId, index);
  try {
    const res = await fetcher(objectUrl(config, key), {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'private, no-store',
      },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const result = (await res.json().catch(() => null)) as { success?: boolean; result?: { size?: number; key?: string } } | null;
    return result?.success === true && Number(result.result?.size) === bytes.length && result.result?.key === key;
  } catch {
    return false;
  }
}

// WHAT: Read one part back, for fanmass. null when the object is missing or R2 fails.
export async function getUploadPart(
  uploadId: string,
  index: number,
  options: { fetcher?: Fetcher; config?: PhotoUploadStorageConfig | null } = {}
): Promise<Buffer | null> {
  const { fetcher = fetch } = options;
  const config = options.config !== undefined ? options.config : photoUploadStorageConfig();
  if (!config) return null;
  try {
    const res = await fetcher(objectUrl(config, uploadPartKey(uploadId, index)), {
      method: 'GET',
      headers: { Authorization: `Bearer ${config.apiToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.length > 0 ? bytes : null;
  } catch {
    return null;
  }
}
