import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, LogOut, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isChunkLoadError, safeReloadForNewVersion } from "@/lib/chunk-reload";

interface Props {
  children: ReactNode;
  gameName: string;
  onBackToRoom?: () => void;
  onLeaveRoom?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class GameErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(
      `[GameErrorBoundary] Error in ${this.props.gameName}:`,
      error,
      errorInfo,
    );
    if (isChunkLoadError(error)) {
      safeReloadForNewVersion();
    }
  }

  handleRetry = () => {
    if (isChunkLoadError(this.state.error)) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, error: null });
  };

  override render() {
    if (this.state.hasError) {
      const isChunkError = isChunkLoadError(this.state.error);

      return (
        <div className="mx-auto my-auto flex w-full max-w-md flex-col items-center rounded-[30px] border border-white/12 bg-[#161822]/95 p-7 text-center text-white shadow-2xl backdrop-blur-xl">
          <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-rose-500/15 text-rose-400">
            <AlertTriangle className="size-7" />
          </div>

          <h2 className="font-display text-2xl font-bold tracking-tight text-white">
            {isChunkError
              ? `${this.props.gameName} update available`
              : `${this.props.gameName} ran into an issue`}
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-white/70">
            {isChunkError
              ? "A new version of this game is ready. Reload to reconnect to your room with the latest update."
              : "Something unexpected interrupted the game session. Your room is still open and safe."}
          </p>

          {this.state.error?.message && !isChunkError && (
            <pre className="mt-4 max-h-24 w-full overflow-auto rounded-2xl border border-white/10 bg-black/40 p-3 text-left font-mono text-xs text-rose-300">
              {this.state.error.message}
            </pre>
          )}

          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Button variant="default" onClick={this.handleRetry}>
              <RotateCcw className="size-4" />
              <span>{isChunkError ? "Update & Reconnect" : "Reload Game"}</span>
            </Button>

            {this.props.onBackToRoom && (
              <Button
                variant="outline"
                onClick={this.props.onBackToRoom}
                className="border-white/18 bg-white/8 text-white hover:bg-white/14 hover:text-white"
              >
                <ArrowLeft className="size-4" />
                <span>Back to Lobby</span>
              </Button>
            )}

            {this.props.onLeaveRoom && (
              <Button variant="destructive" onClick={this.props.onLeaveRoom}>
                <LogOut className="size-4" />
                <span>Leave Room</span>
              </Button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
