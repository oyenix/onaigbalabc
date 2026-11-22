"use client";
import { adminApi } from "./api";

type Kind = "gallery" | "thumbnail" | "video";

/**
 * Upload a file straight from the browser to Supabase Storage.
 * The backend only signs a one-time URL, so big videos never pass
 * through the API server. Resolves to the file's public URL.
 */
export async function uploadFile(
  token: string,
  kind: Kind,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const signed = await adminApi(token).signUpload(kind, file.name);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const url = `${supabaseUrl}/storage/v1/object/upload/sign/${signed.bucket}/${signed.path}?token=${signed.token}`;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = `Upload failed (${xhr.status})`;
      try { msg = JSON.parse(xhr.responseText).message ?? msg; } catch {}
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });

  return signed.public_url;
}