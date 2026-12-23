import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HeartPulse, Search, ShieldAlert, X } from 'lucide-react';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import {
  fetchStaffHealthProfilesApi,
  fetchStudentHealthProfilesApi,
} from '../../../api/healthApi';
import type { StaffHealthSummary, StudentHealthSummary } from '../../../types/health';

export type SelectedPerson =
  | { kind: 'Student'; data: StudentHealthSummary }
  | { kind: 'Staff'; data: StaffHealthSummary };

interface PersonSearchPickerProps {
  personType: 'Student' | 'Staff';
  selectedId?: string | number | null;
  onSelect: (person: SelectedPerson | null) => void;
  placeholder?: string;
  required?: boolean;
  error?: boolean;
}

export const SafetyBadges: React.FC<{
  allergies?: string;
  chronic?: string;
  safetyAlert?: string;
}> = ({ allergies, chronic, safetyAlert }) => {
  const hasAllergy = Boolean(allergies && allergies.trim() && allergies.toLowerCase() !== 'none');
  const hasChronic = Boolean(chronic && chronic.trim() && chronic.toLowerCase() !== 'none');
  const hasAlert = Boolean(safetyAlert && safetyAlert.trim());

  if (!hasAllergy && !hasChronic && !hasAlert) return null;

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {hasAllergy && (
        <span
          title={`Allergies: ${allergies}`}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary-color)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--secondary-color)] border border-[var(--secondary-color)]/25"
        >
          <AlertTriangle className="h-2.5 w-2.5" /> Allergy: {allergies}
        </span>
      )}
      {hasChronic && (
        <span
          title={`Chronic / Medical: ${chronic}`}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--primary-color)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--primary-color)] border border-[var(--primary-color)]/25"
        >
          <HeartPulse className="h-2.5 w-2.5" /> {chronic}
        </span>
      )}
      {hasAlert && (
        <span
          title={`Classroom Safety Alert: ${safetyAlert}`}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary-color)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--secondary-color)] border border-[var(--secondary-color)]/25"
        >
          <ShieldAlert className="h-2.5 w-2.5" /> {safetyAlert}
        </span>
      )}
    </span>
  );
};

export const PersonSearchPicker: React.FC<PersonSearchPickerProps> = ({
  personType,
  selectedId,
  onSelect,
  placeholder,
  required,
  error,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SelectedPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selected, setSelected] = useState<SelectedPerson | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedId) {
      setSelected(null);
    }
  }, [selectedId, personType]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setSearchError('');
      try {
        if (personType === 'Student') {
          const res = await fetchStudentHealthProfilesApi(query.trim() || undefined, undefined, 1, 20);
          if (!cancelled) {
            setResults(res.items.map((d) => ({ kind: 'Student', data: d })));
            setActiveIndex(0);
          }
        } else {
          const res = await fetchStaffHealthProfilesApi(query.trim() || undefined, 1, 20);
          if (!cancelled) {
            setResults(res.items.map((d) => ({ kind: 'Staff', data: d })));
            setActiveIndex(0);
          }
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setSearchError(`Unable to search ${personType.toLowerCase()}s. Please try again.`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, personType]);

  const choose = (item: SelectedPerson) => {
    setSelected(item);
    setOpen(false);
    setQuery('');
    onSelect(item);
  };

  const clear = () => {
    setSelected(null);
    setQuery('');
    onSelect(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && open && results[activeIndex]) {
      e.preventDefault();
      choose(results[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  if (selected) {
    const label =
      selected.kind === 'Student'
        ? `${selected.data.studentName} (${selected.data.admissionNumber} • ${selected.data.className} ${selected.data.sectionName})`
        : `${selected.data.fullName} (${selected.data.employeeId || selected.data.designation || 'Staff'})`;

    const allergies = selected.data.knownAllergies;
    const chronic =
      selected.kind === 'Student'
        ? selected.data.chronicConditions || selected.data.existingMedicalConditions
        : selected.data.existingMedicalInfo;
    const safetyAlert = selected.kind === 'Student' ? selected.data.classroomSafetyAlert : undefined;

    return (
      <div className="rounded-xl border border-[var(--primary-color)]/25 bg-[var(--primary-color)]/5 p-2 text-xs space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-900 truncate">{label}</span>
          <button
            type="button"
            onClick={clear}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
            title="Change person"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <SafetyBadges allergies={allergies} chronic={chronic} safetyAlert={safetyAlert} />
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={query}
          required={required && !selectedId}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            placeholder ||
            (personType === 'Student'
              ? 'Type student name, admission no, or roll no...'
              : 'Type staff name or employee ID...')
          }
          className={`w-full rounded-xl border bg-white py-2 pl-8 pr-3 text-xs focus:outline-none focus:ring-2 ${
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
              : 'border-slate-200 focus:border-[var(--primary-color)] focus:ring-[var(--primary-color)]/15'
          }`}
        />
      </div>

      {open && (
        <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {loading ? (
            <div className="flex items-center justify-center py-3">
              <LoadingSpinner size="xs" text="Loading..." />
            </div>
          ) : searchError ? (
            <div className="px-3 py-2 text-xs font-medium text-red-600">{searchError}</div>
          ) : results.length === 0 ? (
            <div className="px-3 py-2 text-xs font-medium text-red-600">
              {query.trim()
                ? `No ${personType.toLowerCase()} found matching "${query.trim()}".`
                : `No ${personType.toLowerCase()} records available.`}
            </div>
          ) : (
            results.map((item, idx) => {
              const title =
                item.kind === 'Student' ? item.data.studentName : item.data.fullName;
              const sub =
                item.kind === 'Student'
                  ? `${item.data.admissionNumber} • ${item.data.className} ${item.data.sectionName}`
                  : `${item.data.employeeId || '-'} • ${item.data.designation || item.data.department || ''}`;
              const allergies = item.data.knownAllergies;
              const chronic =
                item.kind === 'Student'
                  ? item.data.chronicConditions || item.data.existingMedicalConditions
                  : item.data.existingMedicalInfo;
              const safetyAlert =
                item.kind === 'Student' ? item.data.classroomSafetyAlert : undefined;

              return (
                <button
                  key={item.kind === 'Student' ? `s-${item.data.studentId}` : `st-${item.data.staffId}`}
                  type="button"
                  onClick={() => choose(item)}
                  className={`w-full border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 cursor-pointer ${
                    idx === activeIndex ? 'bg-[var(--primary-color)]/8' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{title}</span>
                    <span className="text-[11px] text-slate-500">{sub}</span>
                  </div>
                  <div className="mt-1">
                    <SafetyBadges allergies={allergies} chronic={chronic} safetyAlert={safetyAlert} />
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
