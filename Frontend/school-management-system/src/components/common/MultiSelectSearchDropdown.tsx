import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Search, ChevronDown, Check, X } from 'lucide-react';

export interface MultiSelectOption {
  value: string;
  label: string;
  code?: string;
  sublabel?: string;
}

interface MultiSelectSearchDropdownProps {
  options: MultiSelectOption[];
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  emptyMessage?: string;
  className?: string;
}

export const MultiSelectSearchDropdown: React.FC<MultiSelectSearchDropdownProps> = ({
  options,
  values,
  onChange,
  placeholder = 'Select options...',
  searchPlaceholder = 'Search...',
  disabled = false,
  loading = false,
  error,
  emptyMessage = 'No options available',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    placeAbove: boolean;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedSet = useMemo(() => new Set(values), [values]);
  const selectedOptions = useMemo(
    () => options.filter((o) => selectedSet.has(o.value)),
    [options, selectedSet],
  );

  const filteredOptions = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.code ? opt.code.toLowerCase().includes(q) : false) ||
        (opt.sublabel ? opt.sublabel.toLowerCase().includes(q) : false),
    );
  }, [options, search]);

  const updateCoords = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const menuHeight = 290;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < menuHeight && rect.top > menuHeight;

    setCoords({
      top: placeAbove ? rect.top - 4 : rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 220),
      placeAbove,
    });
  };

  const handleToggleOpen = () => {
    if (disabled || loading) return;
    if (!isOpen) {
      updateCoords();
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      updateCoords();
      const handleScrollOrResize = () => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) {
          setIsOpen(false);
          return;
        }
        updateCoords();
      };
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('resize', handleScrollOrResize);
      return () => {
        window.removeEventListener('scroll', handleScrollOrResize, true);
        window.removeEventListener('resize', handleScrollOrResize);
      };
    } else {
      setCoords(null);
      setSearch('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      onChange([...values, val]);
    }
  };

  const removeChip = (e: React.MouseEvent, val: string) => {
    e.stopPropagation();
    if (disabled) return;
    onChange(values.filter((v) => v !== val));
  };

  const selectAllFiltered = () => {
    const merged = new Set(values);
    filteredOptions.forEach((o) => merged.add(o.value));
    onChange(Array.from(merged));
  };

  const clearAll = () => {
    onChange([]);
  };

  return (
    <div ref={containerRef} className={`relative w-full ${isOpen ? 'z-50' : ''}`}>
      {/* Trigger Container */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={handleToggleOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggleOpen();
          }
        }}
        className={`w-full min-h-[38px] flex items-center justify-between gap-2 text-left rounded-xl border transition px-3 py-1.5 text-xs font-bold cursor-pointer ${
          disabled
            ? 'bg-slate-100 dark:bg-slate-900 text-slate-400 cursor-not-allowed border-slate-200 dark:border-slate-800'
            : isOpen
            ? 'border-[var(--primary-color)] ring-2 ring-[var(--primary-color)]/20 bg-[var(--primary-color)]/5 text-slate-900 dark:text-white'
            : 'border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 bg-white dark:bg-slate-950 text-slate-900 dark:text-white hover:border-[var(--primary-color)]'
        } ${className}`}
      >
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 py-0.5">
          {loading ? (
            <span className="text-slate-400 font-medium">Loading options...</span>
          ) : selectedOptions.length === 0 ? (
            <span className="text-slate-400 font-normal truncate">{placeholder}</span>
          ) : (
            selectedOptions.map((opt) => (
              <span
                key={opt.value}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800 text-[11px] font-bold"
              >
                <span className="truncate max-w-[160px]">{opt.label}</span>
                {!disabled && (
                  <button
                    type="button"
                    onClick={(e) => removeChip(e, opt.value)}
                    aria-label={`Remove ${opt.label}`}
                    className="p-0.5 rounded hover:bg-sky-200/70 dark:hover:bg-sky-800 text-sky-600 dark:text-sky-300 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {selectedOptions.length > 0 && !disabled && (
            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[10px] font-extrabold">
              {selectedOptions.length}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 transition-transform ${
              isOpen ? 'rotate-180 text-[var(--primary-color)]' : 'text-slate-400'
            }`}
          />
        </div>
      </div>

      {/* Dropdown Portal */}
      {isOpen && !disabled && coords && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: coords.width,
            transform: coords.placeAbove ? 'translateY(-100%)' : undefined,
            zIndex: 99999,
          }}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-2xl overflow-hidden animate-in fade-in duration-150"
        >
          {/* Search & Quick Actions */}
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-2 rounded-lg bg-white dark:bg-slate-950 border border-[var(--primary-color)]/30 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-[var(--primary-color)] shadow-2xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            {options.length > 0 && (
              <div className="flex items-center justify-between px-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Select {search.trim() ? 'Matching' : 'All'}
                </button>
                {values.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Clear ({values.length})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Options List */}
          <div className="max-h-56 overflow-y-auto p-1 space-y-0.5 custom-scrollbar">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-slate-400 text-xs font-medium">
                {options.length === 0 ? emptyMessage : 'No matching options found'}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selectedSet.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleValue(opt.value)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left ${
                      isSelected
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-bold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="truncate">{opt.label}</span>
                          {opt.code && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[10px] font-bold shrink-0">
                              {opt.code}
                            </span>
                          )}
                        </div>
                        {opt.sublabel && (
                          <div className="text-[10px] font-medium text-slate-400 truncate">
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>,
        document.body,
      )}

      {error && <p className="mt-1 text-[11px] font-semibold text-rose-500">{error}</p>}
    </div>
  );
};
