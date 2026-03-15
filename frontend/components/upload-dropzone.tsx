"use client";

import { useRef, useState } from "react";
import { uploadFile, uploadBatch, UploadResult } from "@/lib/api";

const MAX_SIZE_MB = 50;
const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".tiff",
  ".tif",
  ".bmp",
  ".gif",
  ".txt",
  ".md",
];

interface UploadDropzoneProps {
  onUploadComplete: (result: UploadResult, filename: string) => void;
  onBatchStarted: (taskId: string, totalFiles: number) => void;
  onError: (error: string, filename?: string) => void;
  onUploadStart?: (filename: string) => void;
}

function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx === -1) return "";
  return filename.slice(idx).toLowerCase();
}

function validateFiles(files: File[]): { valid: File[]; errors: string[] } {
  const valid: File[] = [];
  const errors: string[] = [];

  for (const file of files) {
    const ext = getFileExtension(file.name);
    if (!ACCEPTED_EXTENSIONS.includes(ext)) {
      errors.push(`Tipo de arquivo nao suportado: ${ext || "sem extensao"} (${file.name})`);
      continue;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      errors.push(`Arquivo excede o limite de ${MAX_SIZE_MB}MB: ${file.name}`);
      continue;
    }
    valid.push(file);
  }

  return { valid, errors };
}

export function UploadDropzone({
  onUploadComplete,
  onBatchStarted,
  onError,
  onUploadStart,
}: UploadDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleDragEnter(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    // Only set to false when leaving the drop zone itself, not a child
    if (e.currentTarget === e.target) {
      setIsDragging(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    processFiles(files);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    // Reset input so the same file can be re-selected
    e.target.value = "";
    processFiles(files);
  }

  async function processFiles(files: File[]) {
    const { valid, errors } = validateFiles(files);

    // Report validation errors immediately
    for (const err of errors) {
      onError(err);
    }

    if (valid.length === 0) return;

    setIsUploading(true);
    try {
      if (valid.length === 1) {
        const file = valid[0];
        onUploadStart?.(file.name);
        const result = await uploadFile(file);
        onUploadComplete(result, file.name);
      } else {
        const result = await uploadBatch(valid);
        onBatchStarted(result.task_id, result.total_files);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Erro ao enviar arquivo(s)";
      onError(message);
    } finally {
      setIsUploading(false);
    }
  }

  function handleZoneClick() {
    if (isUploading) return;
    inputRef.current?.click();
  }

  const acceptAttr = ACCEPTED_EXTENSIONS.join(",");

  return (
    <div
      onClick={handleZoneClick}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={[
        "relative flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors",
        isDragging
          ? "border-blue-500 bg-blue-50"
          : "border-gray-300 bg-white hover:border-gray-400 hover:bg-gray-50",
        isUploading ? "pointer-events-none opacity-70" : "",
      ]
        .join(" ")
        .trim()}
      role="button"
      aria-label="Zona de upload de arquivos"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") handleZoneClick();
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={acceptAttr}
        className="hidden"
        onChange={handleInputChange}
        aria-hidden="true"
      />

      {isUploading ? (
        <div className="flex flex-col items-center gap-3">
          <svg
            className="h-10 w-10 animate-spin text-blue-500"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          <p className="text-sm font-medium text-blue-600">Enviando...</p>
        </div>
      ) : isDragging ? (
        <div className="flex flex-col items-center gap-3">
          <svg
            className="h-12 w-12 text-blue-500"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
            />
          </svg>
          <p className="text-lg font-semibold text-blue-600">
            Solte os arquivos aqui
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <svg
            className="h-12 w-12 text-gray-400"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z"
            />
          </svg>
          <div>
            <p className="text-base font-medium text-gray-700">
              Arraste arquivos aqui ou clique para selecionar
            </p>
            <p className="mt-1 text-sm text-gray-500">
              PDF, imagens e texto (max {MAX_SIZE_MB}MB por arquivo)
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
