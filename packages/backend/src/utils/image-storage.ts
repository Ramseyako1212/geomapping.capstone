import supabase from '../config/supabase';

export const DOCUMENT_BUCKET = 'documents';

export function parseBase64Image(imageData: string): Buffer {
  const raw = imageData.includes(',') ? imageData.split(',')[1]! : imageData;
  return Buffer.from(raw, 'base64');
}

export function extensionForMime(mime: string): string {
  const normalized = mime.toLowerCase();
  if (normalized.includes('png')) return 'png';
  if (normalized.includes('webp')) return 'webp';
  if (normalized.includes('gif')) return 'gif';
  return 'jpg';
}

export async function uploadToDocumentsBucket(
  objectPath: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> {
  const { error: uploadError } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .upload(objectPath, buffer, {
      contentType,
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data: publicData } = supabase.storage
    .from(DOCUMENT_BUCKET)
    .getPublicUrl(objectPath);

  return publicData.publicUrl;
}
