import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "info" | "success" | "warning" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface NotifyOptions {
  tone?: ToastTone;
  durationMs?: number;
  action?: ToastAction;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  durationMs: number;
  action?: ToastAction;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

type ToastListener = (toast: ToastItem) => void;
type ConfirmListener = (request: ConfirmRequest) => void;

let toastListener: ToastListener | null = null;
let confirmListener: ConfirmListener | null = null;
let toastSequence = 0;

function inferTone(message: string): ToastTone {
  if (/成功|已保存|已复制|已更新|已创建|已归档|已发送/.test(message)) {
    return "success";
  }
  if (/失败|错误|无法|无效|超时|拒绝|不能|不足|异常|移出|解散/.test(message)) {
    return "error";
  }
  if (/提示|仅限|不一致|等待|重连|降级|本地/.test(message)) {
    return "warning";
  }
  return "info";
}

export function notify(message: string, options: NotifyOptions = {}) {
  const trimmed = String(message || "").trim();
  if (!trimmed) return "";

  const tone = options.tone ?? inferTone(trimmed);
  const durationMs =
    options.durationMs ?? (options.action ? 5500 : tone === "error" ? 5000 : 3400);
  const id = `toast-${Date.now()}-${++toastSequence}`;

  if (toastListener) {
    toastListener({
      id,
      message: trimmed,
      tone,
      durationMs,
      action: options.action,
    });
    return id;
  }

  // Headless / unit-test fallback (never blocks main thread with window.alert)
  if (tone === "error") {
    console.error("[notify]", trimmed);
  } else {
    console.info("[notify]", trimmed);
  }
  return id;
}

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (confirmListener) {
    return new Promise<boolean>((resolve) => {
      confirmListener?.({ ...options, resolve });
    });
  }

  if (typeof window !== "undefined" && typeof window.confirm === "function") {
    return Promise.resolve(window.confirm(options.message));
  }
  return Promise.resolve(false);
}

const TONE_STYLES: Record<
  ToastTone,
  { border: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    border: "border-dicecho-primary/45",
    iconColor: "text-dicecho-primary",
    Icon: Info,
  },
  success: {
    border: "border-emerald-500/45",
    iconColor: "text-emerald-400",
    Icon: CheckCircle2,
  },
  warning: {
    border: "border-amber-400/45",
    iconColor: "text-amber-300",
    Icon: AlertCircle,
  },
  error: {
    border: "border-rose-500/50",
    iconColor: "text-rose-400",
    Icon: AlertCircle,
  },
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<ConfirmRequest | null>(
    null
  );

  useEffect(() => {
    const timers = new Map<string, number>();

    toastListener = (toast) => {
      setToasts((prev) => [...prev.slice(-3), toast]);
      if (toast.durationMs > 0) {
        const timer = window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== toast.id));
          timers.delete(toast.id);
        }, toast.durationMs);
        timers.set(toast.id, timer);
      }
    };

    confirmListener = (request) => {
      setPendingConfirm((prev) => {
        if (prev) prev.resolve(false);
        return request;
      });
    };

    return () => {
      toastListener = null;
      confirmListener = null;
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  };

  const resolveConfirm = (confirmed: boolean) => {
    setPendingConfirm((current) => {
      if (current) current.resolve(confirmed);
      return null;
    });
  };

  return (
    <>
      {children}

      {/* Non-blocking Toast Viewport */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="pointer-events-none fixed right-4 top-4 z-[10000] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
        >
          {toasts.map((toast) => {
            const { border, iconColor, Icon } = TONE_STYLES[toast.tone];
            return (
              <div
                key={toast.id}
                role={toast.tone === "error" ? "alert" : "status"}
                className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-dicecho-panel/95 px-3.5 py-2.5 text-sm text-slate-100 shadow-xl shadow-black/35 backdrop-blur-md animate-slide-up ${border}`}
              >
                <Icon size={16} className={`mt-0.5 shrink-0 ${iconColor}`} />
                <div className="min-w-0 flex-1 leading-relaxed break-words text-xs sm:text-sm">
                  {toast.message}
                </div>
                {toast.action && (
                  <button
                    type="button"
                    onClick={() => {
                      const action = toast.action;
                      dismissToast(toast.id);
                      void action?.onClick();
                    }}
                    className="shrink-0 rounded-md bg-dicecho-primary/20 px-2 py-1 text-xs font-semibold text-dicecho-primary transition-colors hover:bg-dicecho-primary/35 hover:text-white"
                  >
                    {toast.action.label}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="关闭通知"
                  className="shrink-0 rounded p-0.5 text-dicecho-muted transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Non-blocking Confirm Dialog */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-dicecho-border/60 bg-dicecho-panel p-5 shadow-2xl shadow-black/50 animate-scale-in">
            <h3 className="text-base font-bold text-white">
              {pendingConfirm.title || "请确认操作"}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-dicecho-muted whitespace-pre-wrap">
              {pendingConfirm.message}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="rounded-lg border border-dicecho-border/60 bg-dicecho-card px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-dicecho-raised"
              >
                {pendingConfirm.cancelLabel || "取消"}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={
                  pendingConfirm.danger
                    ? "rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
                    : "rounded-lg bg-dicecho-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-dicecho-primary-strong"
                }
              >
                {pendingConfirm.confirmLabel || "确认"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
