import React, { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

interface FriendlyError {
  title: string;
  description: string;
}

function getMeaningfulError(error: Error | null): FriendlyError {
  const raw = (error?.message || "").toLowerCase();

  if (
    raw.includes("dynamically imported module") ||
    raw.includes("loading chunk") ||
    raw.includes("loading css chunk") ||
    raw.includes("chunkloaderror") ||
    raw.includes("importing a module script failed")
  ) {
    return {
      title: "Unable to Load This Section",
      description:
        "This section could not be loaded—usually because the app was recently updated or the connection dropped briefly. Click Reload Page to load the latest version.",
    };
  }

  if (
    raw.includes("failed to fetch") ||
    raw.includes("networkerror") ||
    raw.includes("load failed") ||
    raw.includes("err_network") ||
    raw.includes("econnrefused") ||
    raw.includes("timeout")
  ) {
    return {
      title: "Connection Interrupted",
      description:
        "We couldn't connect to the server to load this section. Please check your network connection or make sure the app server is running, then reload.",
    };
  }

  if (
    raw.includes("401") ||
    raw.includes("403") ||
    raw.includes("unauthorized") ||
    raw.includes("forbidden")
  ) {
    return {
      title: "Session or Access Issue",
      description:
        "Your session may have expired or you may not have permission to view this section. Try reloading the page or signing in again.",
    };
  }

  return {
    title: "Something Went Wrong",
    description:
      "We ran into an unexpected issue while displaying this section. Reloading the page or clearing cached data usually fixes it.",
  };
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error in React component tree:", error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearCacheAndReload = () => {
    try {
      const authUser = localStorage.getItem("auth_user");
      const authToken = localStorage.getItem("auth_token") || localStorage.getItem("sms_auth_token");
      localStorage.clear();

      if (authUser) localStorage.setItem("auth_user", authUser);
      if (authToken) localStorage.setItem("auth_token", authToken);
    } catch {}
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const friendly = getMeaningfulError(this.state.error);

      return (
        <div className="min-h-[400px] flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl shadow-lg border border-red-100 dark:border-red-950/50 p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-500 mx-auto flex items-center justify-center border border-red-100 dark:border-red-900/50">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">
                {friendly.title}
              </h2>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {friendly.description}
              </p>
            </div>
            {this.state.error?.message && (
              <details className="text-left rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/50 px-3 py-2">
                <summary className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                  Technical details
                </summary>
                <p className="mt-2 text-[11px] font-mono text-red-600 dark:text-red-400 break-words whitespace-pre-wrap">
                  {this.state.error.message}
                </p>
              </details>
            )}
            <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleClearCacheAndReload}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Clear Cache & Reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
