import { Component, type ErrorInfo, type ReactNode } from "react";
import { Background } from "@/components/Background";
import { LogoMark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { isChunkLoadError, safeReloadForNewVersion } from "@/lib/chunk-reload";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught an unhandled error:", error, errorInfo);

    if (isChunkLoadError(error)) {
      safeReloadForNewVersion();
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = "/";
  };

  override render() {
    if (this.state.hasError) {
      const isChunkError = isChunkLoadError(this.state.error);

      return (
        <div className="relative grid min-h-dvh place-items-center px-4">
          <Background />
          <div className="cozy-card relative z-10 flex w-full max-w-md flex-col items-center gap-4 rounded-[32px] p-8 text-center">
            <div className="grid size-16 place-items-center rounded-2xl bg-[#fff3e6] ring-1 ring-[#7c4e2e]/10">
              <LogoMark className="size-10 object-contain" />
            </div>

            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
                {isChunkError
                  ? "New version available"
                  : "Something went wrong"}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {isChunkError
                  ? "A fresh update has been released. Reload to grab the latest version and jump right back in."
                  : "An unexpected hiccup occurred while rendering this page."}
              </p>
            </div>

            {this.state.error?.message && !isChunkError && (
              <pre className="max-h-28 w-full overflow-auto rounded-2xl border border-rose-200/80 bg-rose-50/70 p-3 text-left font-mono text-xs text-rose-800">
                {this.state.error.message}
              </pre>
            )}

            <div className="mt-2 flex w-full gap-3">
              <Button
                variant={isChunkError ? "default" : "outline"}
                className="flex-1"
                onClick={this.handleReload}
              >
                {isChunkError ? "Update & Reload" : "Reload"}
              </Button>
              <Button
                variant={isChunkError ? "outline" : "default"}
                className="flex-1"
                onClick={this.handleGoHome}
              >
                Go Home
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
