import React from 'react';
import { ArrowLeft, ShieldAlert } from 'lucide-react';

interface AccessDeniedViewProps {
  moduleName?: string;
  onBack?: () => void;
}

export const AccessDeniedView: React.FC<AccessDeniedViewProps> = ({ moduleName, onBack }) => {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">Access Denied</h2>
        <p className="mt-2 text-sm text-slate-600">
          You do not have the required permissions to access{' '}
          <span className="font-semibold text-slate-800">{moduleName || 'this module'}</span>. Contact your
          Institution Administrator if you need access.
        </p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Dashboard
          </button>
        )}
      </div>
    </div>
  );
};
