"use client";

import { useEffect } from "react";

interface ImageLightboxProps {
  src: string;
  alt: string;
  description: string;
  page?: number | null;
  filename?: string;
  onClose: () => void;
}

export default function ImageLightbox({
  src,
  alt,
  description,
  page,
  filename,
  onClose,
}: ImageLightboxProps) {
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Content */}
      <div className="relative mx-4 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <div className="min-w-0 flex-1">
            {filename && (
              <p className="truncate text-sm font-medium text-gray-900">{filename}</p>
            )}
            {page != null && (
              <p className="text-xs text-gray-500">Pagina {page}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="ml-4 rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Image */}
        <div className="flex-1 overflow-auto bg-gray-50 p-4">
          <img
            src={src}
            alt={alt}
            className="mx-auto max-h-[60vh] rounded-lg object-contain"
          />
        </div>

        {/* Description */}
        {description && (
          <div className="border-t border-gray-200 px-5 py-4">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-1">
              Descricao (IA)
            </p>
            <p className="text-sm leading-relaxed text-gray-700">{description}</p>
          </div>
        )}
      </div>
    </div>
  );
}
