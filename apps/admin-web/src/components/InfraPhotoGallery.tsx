"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Upload,
  X,
} from "lucide-react";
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
  const [isDragOver, setIsDragOver] = useState(false);

  const photosRef = useRef(photos);
  photosRef.current = photos;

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

  const handleFiles = useCallback(
    async (fileList: FileList | File[] | null) => {
      if (
        !fileList ||
        (Array.isArray(fileList) ? fileList.length === 0 : fileList.length === 0) ||
        !token
      ) {
        return;
      }
      setError(null);

      const currentPhotos = photosRef.current;
      const remaining = maxPhotos - currentPhotos.length;
      if (remaining <= 0) {
        setError(`Maximum ${maxPhotos} photos per location.`);
        return;
      }

      const rawFiles = Array.isArray(fileList) ? fileList : Array.from(fileList);
      const files = rawFiles.slice(0, remaining);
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
          const next = [...photosRef.current, ...added];
          onChange(next);
          setIndex(next.length - 1);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setUploading(false);
      }
    },
    [token, maxPhotos, onChange, uploadFile]
  );

  const extractImageFilesFromClipboard = (data: DataTransfer): File[] => {
    const images: File[] = [];

    // 1. Check data.items
    if (data.items && data.items.length > 0) {
      for (let i = 0; i < data.items.length; i++) {
        const item = data.items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            const ext = file.name ? file.name.split(".").pop() : item.type.split("/")[1] || "png";
            const name =
              file.name && file.name !== "image.png"
                ? file.name
                : `pasted-photo-${Date.now()}-${i + 1}.${ext}`;
            images.push(new File([file], name, { type: file.type || item.type }));
          }
        }
      }
    }

    // 2. If no items produced images, check data.files (e.g. copied from explorer)
    if (images.length === 0 && data.files && data.files.length > 0) {
      for (let i = 0; i < data.files.length; i++) {
        const file = data.files[i];
        if (file.type.startsWith("image/")) {
          images.push(file);
        }
      }
    }

    return images;
  };

  // Keyboard shortcut Ctrl+V / Cmd+V listener while modal / gallery is open
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (!e.clipboardData) return;

      const imageFiles = extractImageFilesFromClipboard(e.clipboardData);
      if (imageFiles.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleFiles(imageFiles);
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => {
      window.removeEventListener("paste", handlePaste);
    };
  }, [handleFiles]);

  const handlePasteClick = async () => {
    if (uploading || photos.length >= maxPhotos) return;
    setError(null);

    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.read === "function"
    ) {
      try {
        const clipboardItems = await navigator.clipboard.read();
        const imageFiles: File[] = [];

        for (let i = 0; i < clipboardItems.length; i++) {
          const item = clipboardItems[i];
          for (const type of item.types) {
            if (type.startsWith("image/")) {
              const blob = await item.getType(type);
              const ext = type.split("/")[1] || "png";
              imageFiles.push(
                new File([blob], `pasted-photo-${Date.now()}-${i + 1}.${ext}`, { type })
              );
              break;
            }
          }
        }

        if (imageFiles.length > 0) {
          await handleFiles(imageFiles);
          return;
        } else {
          setError(
            "No photo found in clipboard. Copy an image first, then click Paste or press Ctrl+V."
          );
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("denied") ||
          msg.includes("NotAllowedError") ||
          msg.includes("permission")
        ) {
          setError("Clipboard permission denied. Press Ctrl+V to paste directly.");
        } else {
          setError("Could not read clipboard. Press Ctrl+V to paste directly.");
        }
      }
    } else {
      setError("Press Ctrl+V to paste photo from clipboard.");
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer?.files?.length) {
      handleFiles(e.dataTransfer.files);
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
      <div className="flex items-center justify-between">
        <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">
          Photos — swipe preview
        </label>
        <span className="text-[9px] font-bold text-teal-400/80 tracking-wider">
          Ctrl+V to paste
        </span>
      </div>

      <div
        className={`relative rounded-xl overflow-hidden border bg-white/5 h-40 transition-colors ${
          isDragOver
            ? "border-teal-400 bg-teal-500/10 ring-2 ring-teal-400/30"
            : "border-white/10"
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {photos.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center select-none">
            <ImagePlus className="w-8 h-8 text-white/25" />
            <span className="text-[9px] text-white/40 font-bold uppercase tracking-wider">
              {hint}
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-[8px] text-teal-300 font-black tracking-wider uppercase bg-teal-500/15 px-2 py-0.5 rounded border border-teal-500/30">
                Ctrl+V to paste
              </span>
              <span className="text-[8px] text-white/30">•</span>
              <span className="text-[8px] text-white/40 font-bold uppercase tracking-wider">
                Drag & drop
              </span>
            </div>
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
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center disabled:opacity-30 hover:bg-black/75 transition-colors"
                  aria-label="Previous photo"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={index === photos.length - 1}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center disabled:opacity-30 hover:bg-black/75 transition-colors"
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
              className="absolute top-2 left-2 w-7 h-7 rounded-full bg-red-500/90 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
              aria-label="Remove photo"
            >
              <X size={14} />
            </button>
          </>
        )}

        {isDragOver && (
          <div className="absolute inset-0 z-20 bg-teal-950/85 border-2 border-dashed border-teal-400 flex flex-col items-center justify-center gap-2 pointer-events-none">
            <Upload className="w-8 h-8 text-teal-300 animate-bounce" />
            <span className="text-[10px] font-black uppercase tracking-wider text-teal-200">
              Drop photo to upload
            </span>
          </div>
        )}

        {uploading ? (
          <div className="absolute inset-0 z-30 bg-black/70 flex flex-col items-center justify-center gap-2 backdrop-blur-xs">
            <Loader2 className="w-8 h-8 animate-spin text-teal-400" />
            <span className="text-[10px] font-black text-teal-300 uppercase tracking-widest">
              Uploading photo…
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-[10px] font-black uppercase tracking-wider cursor-pointer text-white transition-all active:scale-95">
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

        <button
          type="button"
          onClick={handlePasteClick}
          disabled={uploading || photos.length >= maxPhotos}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 hover:text-white border border-teal-500/30 text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none"
          title="Paste image from clipboard (or press Ctrl+V)"
        >
          <ClipboardPaste size={14} />
          Paste photo
        </button>

        <span className="text-[9px] text-white/30 font-medium">
          JPEG, PNG, WebP — max {MAX_PHOTO_UPLOAD_LABEL} each ({photos.length}/{maxPhotos})
        </span>
      </div>

      {error ? <p className="text-xs text-red-400 font-bold">{error}</p> : null}
    </div>
  );
}
