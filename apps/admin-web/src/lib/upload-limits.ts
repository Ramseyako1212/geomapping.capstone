/** Max size per photo upload (must match backend MAX_PHOTO_UPLOAD_BYTES). */
export const MAX_PHOTO_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_PHOTO_UPLOAD_LABEL = "25 MB";

const MAX_UPLOAD_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

export function isPhotoWithinLimit(file: File): boolean {
  return file.size <= MAX_PHOTO_UPLOAD_BYTES;
}

export function photoSizeErrorMessage(): string {
  return `File size must be ${MAX_PHOTO_UPLOAD_LABEL} or less per photo`;
}

/** User-friendly message for HTTP 413 / payload-too-large responses. */
export function uploadPayloadTooLargeMessage(): string {
  return "Photo is too large to upload. Try a smaller image, or restart the backend if you just updated the server.";
}

export function parseUploadError(response: Response, body: { error?: string }): string {
  if (response.status === 413) return uploadPayloadTooLargeMessage();
  const msg = body.error || "";
  if (/entity too large|payload too large|413/i.test(msg)) {
    return uploadPayloadTooLargeMessage();
  }
  return msg || "Upload failed";
}

/**
 * Resize/compress images in the browser before base64 upload (faster, smaller JSON body).
 */
export async function compressImageForUpload(
  file: File
): Promise<{ blob: Blob; contentType: string; fileName: string }> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") {
    return { blob: file, contentType: file.type, fileName: file.name };
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_UPLOAD_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return { blob: file, contentType: file.type, fileName: file.name };
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to compress image"))),
      "image/jpeg",
      JPEG_QUALITY
    );
  });

  const base = file.name.replace(/\.[^.]+$/, "") || "photo";
  return { blob, contentType: "image/jpeg", fileName: `${base}.jpg` };
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Failed to read file"));
        return;
      }
      const base64 = result.includes(",") ? result.split(",")[1]! : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}
