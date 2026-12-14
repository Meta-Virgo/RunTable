import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { isChunkLoadError } from "../utils/lazyWithRetry";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scopeName?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "", isChunkError: false };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const chunkError = isChunkLoadError(error);
    const message = chunkError
      ? "站点已发布新版本或网络波动导致模块资源加载失败，请刷新页面获取最新资源。"
      : error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "发生了意外的界面渲染错误";
    return {
      hasError: true,
      errorMessage: message,
      isChunkError: chunkError,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error(
      `[ErrorBoundary${this.props.scopeName ? `:${this.props.scopeName}` : ""}]`,
      error,
      info.componentStack
    );
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: "", isChunkError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.state.isChunkError
      ? "检测到应用版本已更新"
      : this.props.scopeName
        ? `${this.props.scopeName} 暂时出现异常`
        : "页面渲染出现异常";

    return (
      <div
        role="alert"
        className={
          this.props.compact
            ? "flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-rose-500/30 bg-dicecho-panel/90 p-6 text-center text-slate-200"
            : "flex min-h-[100dvh] w-full flex-col items-center justify-center gap-4 dicecho-page-bg p-6 text-center text-slate-200"
        }
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-300">
          <AlertTriangle size={22} />
        </div>
        <div className="max-w-md space-y-1.5">
          <h2 className="text-base font-bold text-white">{title}</h2>
          <p className="text-xs leading-relaxed text-dicecho-muted break-words">
            {this.state.errorMessage || "该模块遇到未捕获异常，你可以尝试重新加载此区域。"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {this.state.isChunkError ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-dicecho-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-dicecho-primary-strong"
            >
              <RefreshCw size={14} />
              立即刷新页面
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-1.5 rounded-lg bg-dicecho-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-dicecho-primary-strong"
              >
                <RefreshCw size={14} />
                重试恢复
              </button>
              {!this.props.compact && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-dicecho-border/60 bg-dicecho-card px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-dicecho-raised"
                >
                  刷新页面
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }
}
