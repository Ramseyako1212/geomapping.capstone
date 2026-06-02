/** Max size per photo upload (must match mobile + Supabase bucket policy). */
export const MAX_PHOTO_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_PHOTO_UPLOAD_LABEL = '25 MB';

export function isPhotoWithinLimit(file: File): boolean {
  return file.size <= MAX_PHOTO_UPLOAD_BYTES;
}

export function photoSizeErrorMessage(): string {
  return `File size must be ${MAX_PHOTO_UPLOAD_LABEL} or less per photo`;
}
