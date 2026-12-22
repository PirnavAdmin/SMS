import React from 'react';
import { GraduationCap } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { resolveMediaUrl } from '../../utils/mediaUtils';

interface SchoolPrintHeaderProps {
  title?: string;
  subtitle?: string;
  className?: string;
  showAlways?: boolean; // if true, shows on screen preview as well as print
  compact?: boolean;
  academicYear?: string;
}

export const SchoolPrintHeader: React.FC<SchoolPrintHeaderProps> = ({
  title,
  subtitle,
  className = '',
  showAlways = false,
  compact = false,
  academicYear: propAcademicYear
}) => {
  const { schoolProfile, academicYears } = useData();
  const { selectedAcademicYear } = useAuth();

  const logoUrl = resolveMediaUrl(schoolProfile?.logoUrl);
  const schoolName = schoolProfile?.name || 'School Management System';
  const tagline = schoolProfile?.tagline || 'Empowering Minds, Shaping Tomorrow';
  const address = schoolProfile?.address || '';
  const phone = schoolProfile?.phone || '';
  const email = schoolProfile?.email || '';
  const website = schoolProfile?.website || '';
  
  // Resolve academic year with robust fallback hierarchy
  const activeAYRecord = (academicYears || []).find((a: any) => a.isCurrentAcademicYear || a.status === 'Active');
  const fallbackAY = activeAYRecord?.academicYear || (activeAYRecord as any)?.year || '2026-27';
  const academicYear =
    propAcademicYear ||
    schoolProfile?.academicYear ||
    selectedAcademicYear ||
    fallbackAY || '';

  return (
    <div
      style={{ borderBottom: '2px solid #0f172a', width: '100%', marginBottom: compact ? '14px' : '16px', paddingBottom: compact ? '10px' : '12px' }}
      className={`w-full ${compact ? 'pb-2.5 mb-3.5' : 'pb-3 mb-4'} border-b-2 border-slate-900 ${showAlways ? 'block' : 'hidden print:block'} ${className}`}
    >
      <div
        style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}
        className="flex flex-row items-center justify-between gap-4"
      >
        {/* School Logo */}
        <div style={{ flexShrink: 0, width: compact ? '60px' : '72px', display: 'flex', alignItems: 'center', justifyContent: 'center' }} className="shrink-0">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={schoolName}
              style={{ width: compact ? '56px' : '68px', height: compact ? '56px' : '68px', maxWidth: '72px', maxHeight: '72px', objectFit: 'contain' }}
              className={`${compact ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-20 sm:h-20'} object-contain rounded-xl`}
            />
          ) : (
            <div className={`flex items-center justify-center gap-2 ${compact ? 'px-3 py-2' : 'px-4 py-2.5'} rounded-xl border border-sky-100 dark:border-sky-900 bg-white dark:bg-slate-900 shadow-xs`}>
              <GraduationCap className={`${compact ? 'w-7 h-7' : 'w-8 h-8'} text-sky-600 dark:text-sky-400 shrink-0`} />
              <span className={`${compact ? 'text-base' : 'text-lg'} font-black italic tracking-wider text-sky-700 dark:text-sky-400`}>
                PIRNAV <span className="text-[9px] font-bold tracking-widest uppercase block text-sky-600 text-center not-italic">SCHOOLS</span>
              </span>
            </div>
          )}
        </div>

        {/* School Profile Details */}
        <div style={{ flex: 1, textAlign: 'center' }} className="text-center font-sans space-y-0.5 flex-1 pr-1">
          <h1
            style={{ fontSize: compact ? '17px' : '19px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#0f172a', margin: 0, lineHeight: 1.2 }}
            className={`${compact ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'} font-black text-slate-900 dark:text-white uppercase tracking-wider text-center leading-tight`}
          >
            {schoolName}
          </h1>
          {tagline && (
            <p
              style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--primary-color, #0284c7)', fontStyle: 'italic', margin: '2px 0 0 0' }}
              className={`${compact ? 'text-[10.5px] sm:text-[11px]' : 'text-xs sm:text-[12.5px]'} font-bold text-sky-700 dark:text-sky-400 italic text-center`}
            >
              {tagline}
            </p>
          )}
          {address && (
            <p
              style={{ fontSize: '10px', fontWeight: 500, color: '#475569', margin: '3px 0 0 0' }}
              className={`${compact ? 'text-[9.5px] sm:text-[10px]' : 'text-[10.5px] sm:text-[11px]'} font-medium text-slate-600 dark:text-slate-300 text-center max-w-2xl mx-auto leading-tight`}
            >
              {address}
            </p>
          )}
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '9px', color: '#64748b', marginTop: '4px', flexWrap: 'wrap' }}
            className={`flex items-center justify-center gap-2 ${compact ? 'text-[9px] sm:text-[9.5px]' : 'text-[9.5px] sm:text-[10.5px]'} font-semibold text-slate-500 dark:text-slate-400 flex-wrap text-center pt-0.5`}
          >
            {[
              phone ? `Ph: ${phone}` : null,
              email ? `Email: ${email}` : null,
              website ? `Web: ${website}` : null,
              `Board: ${schoolProfile?.boardType || 'CBSE'}`,
              `Acad. Year: ${academicYear || '2026-27'}`
            ]
              .filter(Boolean)
              .map((item, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <span>•</span>}
                  <span>{item}</span>
                </React.Fragment>
              ))}
          </div>
        </div>

        {/* Right Balance Spacer so institutional details are perfectly centered across the page */}
        <div style={{ width: compact ? '60px' : '72px', flexShrink: 0 }} className="shrink-0 hidden sm:block" aria-hidden="true" />
      </div>

      {(title || subtitle) && (
        <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
          {title && <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">{title}</h2>}
          {subtitle && <p className="text-[10px] sm:text-[11px] text-slate-500 font-medium">{subtitle}</p>}
        </div>
      )}
    </div>
  );
};
