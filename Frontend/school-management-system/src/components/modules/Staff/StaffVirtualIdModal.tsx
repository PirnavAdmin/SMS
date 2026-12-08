import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CreditCard,
  Download,
  Printer,
  X,
} from 'lucide-react';
import {
  IdCardSchoolData,
  StaffIdCardRenderer,
  buildNormalizedStaffCardData,
} from '../../common/GlobalIdCards';
import {
  GLOBAL_ID_CARD_UPDATED_EVENT,
  GlobalIdCardConfig,
  loadGlobalIdCardConfig,
  syncGlobalIdCardConfigFromServer,
} from '../../../utils/idCardTemplates';

export interface StaffVirtualIdModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffData: any;
  schoolProfile?: IdCardSchoolData;
}

/**
 * Shared modal displaying a staff member's official Virtual ID Card (front & back)
 * synced dynamically from database-backed ID Card Configuration.
 */
export const StaffVirtualIdModal: React.FC<StaffVirtualIdModalProps> = ({
  isOpen,
  onClose,
  staffData,
  schoolProfile,
}) => {
  const [cardView, setCardView] = useState<'both' | 'front' | 'back'>('both');
  const [globalConfig, setGlobalConfig] = useState<GlobalIdCardConfig>(() =>
    loadGlobalIdCardConfig()
  );

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    syncGlobalIdCardConfigFromServer()
      .then((cfg) => {
        if (mounted) setGlobalConfig(cfg);
      })
      .catch(() => {});

    const handleUpdate = () => setGlobalConfig(loadGlobalIdCardConfig());
    window.addEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, handleUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, handleUpdate);
    };
  }, [isOpen]);

  const normalizedStaff = useMemo(
    () =>
      buildNormalizedStaffCardData({
        staff: staffData || {},
        schoolProfile,
      }),
    [staffData, schoolProfile]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-md animate-in fade-in print:p-0 print:bg-white print:fixed print:inset-0"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-[1040px] p-4 sm:p-6 shadow-2xl space-y-5 max-h-[95vh] overflow-y-auto print:shadow-none print:border-none print:max-w-none print:w-full print:p-4 print:overflow-visible print:bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header & Toolbar (hidden in print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-100 dark:border-sky-900/50 shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                Virtual Staff ID Card
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                  <BadgeCheck className="w-3 h-3" /> Verified
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Official digital identity card synced with {schoolProfile?.name || 'School'} records
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700">
              {(['both', 'front', 'back'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCardView(mode)}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    cardView === mode
                      ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {mode === 'both' ? 'Both Sides' : mode === 'front' ? 'Front Only' : 'Back Only'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-sky-600" />
              Save PDF
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print ID Card
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Virtual ID Card"
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Virtual ID Showcase */}
        <div className="p-3 sm:p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-start justify-center gap-6 print:border-none print:shadow-none print:p-0 print:bg-white print:gap-4 print:m-0">
          {(cardView === 'both' || cardView === 'front') && (
            <StaffIdCardRenderer
              staff={normalizedStaff}
              school={schoolProfile || {}}
              config={globalConfig.staff}
              side="front"
              printMode
            />
          )}
          {(cardView === 'both' || cardView === 'back') && (
            <StaffIdCardRenderer
              staff={normalizedStaff}
              school={schoolProfile || {}}
              config={globalConfig.staff}
              side="back"
              printMode
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default StaffVirtualIdModal;
