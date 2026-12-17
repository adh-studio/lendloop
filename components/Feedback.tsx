"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { errorMessage } from "@/lib/errors";
import { Modal } from "./Modal";

type ToastTone = "success" | "error" | "info";
type Toast = { id: number; tone: ToastTone; title: string; body?: string };

type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: "danger" | "primary";
};

type FeedbackApi = {
  toast: (tone: ToastTone, title: string, body?: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Runs a mutation, then shows a success toast or a readable error toast. Returns true on success. */
  attempt: (work: () => Promise<unknown>, success: string, successBody?: string) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackApi | null>(null);

export function useFeedback(): FeedbackApi {
  const api = useContext(FeedbackContext);
  if (!api) throw new Error("useFeedback must be used inside <FeedbackProvider>");
  return api;
}

const TONE_STYLE: Record<ToastTone, { ring: string; dot: string; icon: string }> = {
  success: { ring: "border-emerald-200", dot: "bg-emerald-600", icon: "M5 10.5l3 3 7-7" },
  error: { ring: "border-red-200", dot: "bg-red-600", icon: "M10 6v5M10 14h.01" },
  info: { ring: "border-sky-200", dot: "bg-sky-600", icon: "M10 9v5M10 6h.01" },
};

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (tone: ToastTone, title: string, body?: string) => {
      const id = nextId.current++;
      setToasts((all) => [...all.slice(-3), { id, tone, title, body }]);
      setTimeout(() => dismiss(id), tone === "error" ? 7000 : 4000);
    },
    [dismiss],
  );

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  );

  const attempt = useCallback(
    async (work: () => Promise<unknown>, success: string, successBody?: string) => {
      try {
        await work();
        toast("success", success, successBody);
        return true;
      } catch (err) {
        toast("error", "That did not work", errorMessage(err));
        return false;
      }
    },
    [toast],
  );

  function settle(ok: boolean) {
    pending?.resolve(ok);
    setPending(null);
  }

  return (
    <FeedbackContext.Provider value={{ toast, confirm, attempt }}>
      {children}

      <Modal open={!!pending} onClose={() => settle(false)} title={pending?.title ?? ""} size="sm">
        {pending?.body && <div className="text-sm text-stone-600">{pending.body}</div>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-secondary" onClick={() => settle(false)} autoFocus>
            Keep it
          </button>
          <button
            type="button"
            className={pending?.tone === "primary" ? "btn-primary" : "btn-danger-solid"}
            onClick={() => settle(true)}
          >
            {pending?.confirmLabel}
          </button>
        </div>
      </Modal>

      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            data-testid="toast"
            className={`toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border ${TONE_STYLE[t.tone].ring} bg-white p-3.5 shadow-lg`}
          >
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${TONE_STYLE[t.tone].dot}`}>
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-white" aria-hidden="true">
                <path d={TONE_STYLE[t.tone].icon} stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium text-stone-900">{t.title}</p>
              {t.body && <p className="mt-0.5 text-stone-600">{t.body}</p>}
            </div>
            <button type="button" className="icon-btn -m-1 h-7 w-7" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>
              <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}
