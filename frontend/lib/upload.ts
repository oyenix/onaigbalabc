"use client";
import { adminApi, memberApi } from "./api";

type Kind = "gallery" | "thumbnail" | "video";
type Signed = { bucket: string; path: string; token: string; public_url: string };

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
  await putSigned(signed, file, onProgress);
  return signed.public_url;
}

/**
 * Member uploads their own profile photo, then submits it for admin approval.
 * Max 5 MB, images only.
 */
export async function uploadMemberPhoto(
  token: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<void> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Photo is too large — please use one under 5 MB.");
  const member = memberApi(token);
  const signed = await member.signPhotoUpload(file.name);
  await putSigned(signed, file, onProgress);
  await member.submitPhoto(signed.path);
}

/** PUT the file to a one-time signed Supabase Storage URL. */
function putSigned(signed: Signed, file: File, onProgress?: (percent: number) => void): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const url = `${supabaseUrl}/storage/v1/object/upload/sign/${signed.bucket}/${signed.path}?token=${signed.token}`;

  return new Promise<void>((resolve, reject) => {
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
}