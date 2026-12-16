import React from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

interface AccessDenied403Props {
  moduleName?: string;
  onReturnToDashboard: () => void;
}

export const AccessDenied403: React.FC<AccessDenied403Props> = ({
  moduleName,
  onReturnToDashboard,
}) => {
  return (
    <div className="min-h-[65vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 rounded-2xl shadow-sm p-8 text-center">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-600 dark:text-rose-400 mb-5">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <div className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 mb-3">
          403 Forbidden
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
          Access Denied
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
          You do not have the required dynamic permissions to access
          {moduleName ? ` "${moduleName}"` : ' this module'}. Contact your Institution Administrator if you believe this is an error.
        </p>
        <button
          type="button"
          onClick={onReturnToDashboard}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Dashboard
        </button>
      </div>
    </div>
  );
};
