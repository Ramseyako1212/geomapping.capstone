"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Upload, X } from "lucide-react";
import {
  compressImageForUpload,
  fileToBase64,
  isPhotoWithinLimit,
  parseUploadError,
  photoSizeErrorMessage,
  MAX_PHOTO_UPLOAD_BYTES,
  MAX_PHOTO_UPLOAD_LABEL,
} from "@/lib/upload-limits";
import { apiFetch } from "@/lib/api";

type Props = {
  photos: string[];
  onChange: (urls: string[]) => void;
  layerType: "public_restroom" | "peso_vendo";
  token: string | null;
  hint: string;
  maxPhotos?: number;
};

export default function InfraPhotoGallery({
  photos,
  onChange,
  layerType,
  token,
  hint,
  maxPhotos = 12,
}: Props) {
  const [index, setIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (index >= photos.length && photos.length > 0) {
      setIndex(photos.length - 1);
    }
    if (photos.length === 0) setIndex(0);
  }, [photos.length, index]);

  const uploadFile = useCallback(
    async (file: File) => {
      const { blob, contentType } = await compressImageForUpload(file);
      if (blob.size > MAX_PHOTO_UPLOAD_BYTES) {
        throw new Error(photoSizeErrorMessage());
      }
      const base64 = await fileToBase64(blob);
      const response = await apiFetch("/admin/infrastructure/upload-photo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          image_data: base64,
          content_type: contentType,
          layer_type: layerType,
        }),
      });
      let data: { success?: boolean; error?: string; photo_url?: string } = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      if (!response.ok || !data.success) {
        throw new Error(parseUploadError(response, data));
      }
      return data.photo_url as string;
    },
    [token, layerType]
  );

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList?.length || !token) return;
    setError(null);

    const remaining = maxPhotos - photos.length;
    if (remaining <= 0) {
      setError(`Maximum ${maxPhotos} photos per location.`);
      return;
    }

    const files = Array.from(fileList).slice(0, remaining);
    setUploading(true);
    const added: string[] = [];

    try {
      for (const file of files) {
        if (!file.type.startsWith("image/")) {
          setError("Only image files are allowed.");
          continue;
        }
        if (!isPhotoWithinLimit(file)) {
          setError(photoSizeErrorMessage());
          continue;
        }
        const url = await uploadFile(file);
        added.push(url);
      }
      if (added.length > 0) {
        onChange([...photos, ...added]);
        setIndex(photos.length);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const removeAt = (i: number) => {
    const next = photos.filter((_, idx) => idx !== i);
    onChange(next);
    if (index >= next.length && next.length > 0) setIndex(next.length - 1);
  };

  const goPrev = () => setIndex((i) => Math.max(0, i - 1));
  const goNext = () => setIndex((i) => Math.min(photos.length - 1, i + 1));

  return (
    <div className="space-y-2">
      <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
        Photos — swipe preview
      </label>

      <div className="relative rounded-xl overflow-hidden border border-white/10 bg-white/5 h-40">
        {photos.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 px-4 text-center">
            <ImagePlus className="w-8 h-8 text-white/25" />
            <span className="text-[9px] text-white/30 font-bold uppercase tracking-wider">{hint}</span>
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photos[index]}
              alt={`Photo ${index + 1}`}
              className="w-full h-full object-cover"
            />
            {photos.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={index === 0}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center disabled:opacity-30"
                  aria-label="Previous photo"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={index === photos.length - 1}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center disabled:opacity-30"
                  aria-label="Next photo"
                >
                  <ChevronRight size={18} />
                </button>
                <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5">
                  {photos.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setIndex(i)}
                      className={`h-1.5 rounded-full transition-all ${
                        i === index ? "w-5 bg-white" : "w-1.5 bg-white/40"
                      }`}
                      aria-label={`Photo ${i + 1}`}
                    />
                  ))}
                </div>
                <span className="absolute top-2 right-2 text-[10px] font-black bg-black/55 text-white px-2 py-0.5 rounded-full">
                  {index + 1}/{photos.length}
                </span>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => removeAt(index)}
              className="absolute top-2 left-2 w-7 h-7 rounded-full bg-red-500/90 text-white flex items-center justify-center"
              aria-label="Remove photo"
            >
              <X size={14} />
            </button>
          </>
        )}
        {uploading ? (
          <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-teal-400" />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <label className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-[10px] font-black uppercase tracking-wider cursor-pointer">
          <Upload size={14} />
          Add photos
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="hidden"
            disabled={uploading || photos.length >= maxPhotos}
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <span className="text-[9px] text-white/25">
          JPEG, PNG, WebP — max {MAX_PHOTO_UPLOAD_LABEL} each ({photos.length}/{maxPhotos})
        </span>
      </div>
      {error ? <p className="text-xs text-red-400 font-bold">{error}</p> : null}
    </div>
  );
}
