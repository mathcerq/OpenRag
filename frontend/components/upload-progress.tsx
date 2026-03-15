"use client";

import { useEffect, useState } from "react";

interface Step {
  label: string;
  description: string;
}

const STEPS: Step[] = [
  { label: "Enviando", description: "Transferindo arquivo para o servidor" },
  { label: "Processando", description: "Extraindo texto e estrutura do documento" },
  { label: "Embeddings", description: "Gerando vetores semanticos do conteudo" },
  { label: "Imagens", description: "Extraindo e descrevendo imagens com IA" },
  { label: "Indexando", description: "Salvando no motor de busca" },
];

interface UploadProgressProps {
  filename: string;
  isActive: boolean;
  isComplete: boolean;
  isError: boolean;
  errorMessage?: string;
  resultMessage?: string;
}

export default function UploadProgress({
  filename,
  isActive,
  isComplete,
  isError,
  errorMessage,
  resultMessage,
}: UploadProgressProps) {
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    if (!isActive || isComplete || isError) return;

    // Simulate progress through steps with realistic timing
    const timings = [1500, 8000, 6000, 10000]; // ms for each step transition
    let step = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];

    let elapsed = 0;
    for (const ms of timings) {
      elapsed += ms;
      const nextStep = ++step;
      timers.push(
        setTimeout(() => {
          setCurrentStep(nextStep);
        }, elapsed)
      );
    }

    return () => timers.forEach(clearTimeout);
  }, [isActive, isComplete, isError]);

  useEffect(() => {
    if (isComplete) setCurrentStep(STEPS.length);
  }, [isComplete]);

  return (
    <div className="rounded-2xl border border-border bg-white p-5 shadow-soft">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-xs font-bold text-sky-600">
          {filename.toLowerCase().endsWith(".pdf") ? "PDF" : "DOC"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground" title={filename}>
            {filename}
          </p>
        </div>
        {isComplete && (
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            Concluido
          </span>
        )}
        {isError && (
          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
            Erro
          </span>
        )}
      </div>

      {/* Stepper */}
      <div className="space-y-0">
        {STEPS.map((step, idx) => {
          const isDone = idx < currentStep;
          const isCurrent = idx === currentStep && isActive && !isComplete && !isError;
          const isPending = idx > currentStep;

          return (
            <div key={idx} className="flex items-start gap-3">
              {/* Connector + icon */}
              <div className="flex flex-col items-center">
                {/* Circle */}
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300 ${
                    isDone
                      ? "border-emerald-500 bg-emerald-500"
                      : isCurrent
                        ? "border-spark bg-sky-50"
                        : "border-slate-300 bg-white"
                  }`}
                >
                  {isDone ? (
                    <svg className="h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  ) : isCurrent ? (
                    <div className="h-2 w-2 animate-pulse rounded-full bg-spark" />
                  ) : null}
                </div>
                {/* Line */}
                {idx < STEPS.length - 1 && (
                  <div
                    className={`w-0.5 transition-all duration-300 ${
                      isDone ? "bg-emerald-500" : "bg-slate-200"
                    }`}
                    style={{ height: "20px" }}
                  />
                )}
              </div>

              {/* Label */}
              <div className={`pb-4 ${idx === STEPS.length - 1 ? "pb-0" : ""}`}>
                <p
                  className={`text-sm font-medium leading-6 ${
                    isDone
                      ? "text-emerald-700"
                      : isCurrent
                        ? "text-spark"
                        : "text-muted"
                  }`}
                >
                  {step.label}
                </p>
                {isCurrent && (
                  <p className="text-xs text-sky-500">{step.description}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Result / error message */}
      {isComplete && resultMessage && (
        <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {resultMessage}
        </div>
      )}
      {isError && errorMessage && (
        <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {errorMessage}
        </div>
      )}
    </div>
  );
}
