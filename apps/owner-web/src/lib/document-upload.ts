import {
  isPhotoWithinLimit,
  photoSizeErrorMessage,
} from '@/lib/upload-limits';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export type OwnerDocumentFolder =
  | 'business_permits'
  | 'personal_ids'
  | 'shop_photos'
  | 'shop_gallery';

function contentTypeFromName(name: string, mimeType?: string): string {
  if (mimeType) return mimeType;
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read file'));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

/** Upload owner documents through the API (service role) — never direct Supabase from the browser. */
export async function uploadOwnerDocument(
  token: string,
  file: File,
  folder: OwnerDocumentFolder,
  shopId?: string,
): Promise<string> {
  if (!isPhotoWithinLimit(file)) {
    throw new Error(photoSizeErrorMessage());
  }

  const imageData = await fileToBase64(file);
  const body: Record<string, string> = {
    image_data: imageData,
    content_type: contentTypeFromName(file.name, file.type),
    folder,
  };
  if (shopId) body.shop_id = shopId;

  const response = await fetch(`${API_URL}/owners/upload-document`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as {
    document_url?: string;
    error?: string;
    message?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || data.message || `Upload failed (${response.status})`,
    );
  }

  if (!data.document_url) {
    throw new Error('Upload succeeded but no document URL was returned');
  }

  return data.document_url;
}
