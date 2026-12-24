import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';

interface SelectEntryOption {
  kind: 'option';
  index: number;
  value: string;
  label: string;
  disabled: boolean;
  selected: boolean;
}

interface SelectEntryGroup {
  kind: 'group';
  label: string;
}

type SelectEntry = SelectEntryOption | SelectEntryGroup;

interface MenuState {
  selectEl: HTMLSelectElement;
  entries: SelectEntry[];
  activeIndex: number;
  rect: DOMRect;
}

function isEnhanceableSelect(el: EventTarget | null): el is HTMLSelectElement {
  if (!(el instanceof HTMLSelectElement)) return false;
  if (el.disabled) return false;
  if (el.multiple) return false;
  if (el.size > 1) return false;
  if (el.dataset.nativeSelect === 'true') return false;
  return true;
}

function extractEntries(selectEl: HTMLSelectElement): { entries: SelectEntry[]; initialActive: number } {
  const entries: SelectEntry[] = [];
  let optionIdx = 0;
  let selectedActive = -1;
  let firstEnabled = -1;

  const pushOption = (opt: HTMLOptionElement, parentDisabled = false) => {
    const disabled = Boolean(opt.disabled || parentDisabled);
    const selected = opt.selected || optionIdx === selectEl.selectedIndex;
    entries.push({
      kind: 'option',
      index: optionIdx,
      value: opt.value,
      label: opt.textContent ?? opt.label ?? opt.value,
      disabled,
      selected,
    });
    if (selected && !disabled && selectedActive === -1) selectedActive = optionIdx;
    if (!disabled && firstEnabled === -1) firstEnabled = optionIdx;
    optionIdx += 1;
  };

  Array.from(selectEl.children).forEach((child) => {
    if (child instanceof HTMLOptGroupElement) {
      entries.push({ kind: 'group', label: child.label });
      Array.from(child.children).forEach((gc) => {
        if (gc instanceof HTMLOptionElement) pushOption(gc, child.disabled);
      });
    } else if (child instanceof HTMLOptionElement) {
      pushOption(child, false);
    }
  });

  return {
    entries,
    initialActive: selectedActive !== -1 ? selectedActive : firstEnabled,
  };
}

function commitSelectValue(selectEl: HTMLSelectElement, value: string, optionIndex: number) {
  if (!selectEl.isConnected) return;
  const changed = selectEl.value !== value || selectEl.selectedIndex !== optionIndex;

  if (changed) {
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    if (nativeSetter) {
      nativeSetter.call(selectEl, value);
    } else {
      selectEl.value = value;
    }
    if (selectEl.value !== value && selectEl.options[optionIndex]) {
      selectEl.selectedIndex = optionIndex;
    }
    selectEl.dispatchEvent(new Event('input', { bubbles: true }));
    selectEl.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

export const GlobalSelectEnhancer: React.FC = () => {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
    minWidth: number;
    maxWidth: number;
    maxHeight: number;
    placeAbove: boolean;
  } | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const menuStateRef = useRef<MenuState | null>(null);
  const typeAheadRef = useRef<{ buffer: string; timer: number | null }>({ buffer: '', timer: null });

  menuStateRef.current = menu;

  const closeMenu = useCallback((returnFocus = false) => {
    const current = menuStateRef.current;
    if (current?.selectEl) {
      current.selectEl.removeAttribute('data-global-select-open');
      current.selectEl.removeAttribute('aria-expanded');
      if (returnFocus && current.selectEl.isConnected) {
        current.selectEl.focus({ preventScroll: true });
      }
    }
    setMenu(null);
    setPosition(null);
  }, []);

  const openForSelect = useCallback((selectEl: HTMLSelectElement) => {
    const current = menuStateRef.current;
    if (current?.selectEl && current.selectEl !== selectEl) {
      current.selectEl.removeAttribute('data-global-select-open');
      current.selectEl.removeAttribute('aria-expanded');
    }

    const { entries, initialActive } = extractEntries(selectEl);
    if (!entries.some((e) => e.kind === 'option')) return;

    const rect = selectEl.getBoundingClientRect();
    selectEl.setAttribute('data-global-select-open', 'true');
    selectEl.setAttribute('aria-expanded', 'true');
    selectEl.focus({ preventScroll: true });

    setMenu({
      selectEl,
      entries,
      activeIndex: initialActive,
      rect,
    });
  }, []);

  const chooseOption = useCallback((opt: SelectEntryOption) => {
    const current = menuStateRef.current;
    if (!current || opt.disabled) return;
    const selectEl = current.selectEl;
    closeMenu(true);
    commitSelectValue(selectEl, opt.value, opt.index);
  }, [closeMenu]);

  // Compute smart viewport-safe position whenever menu opens or target moves
  useLayoutEffect(() => {
    if (!menu) return;
    const { rect } = menu;
    const margin = 8;
    const gap = 4;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const optionCount = menu.entries.length;
    const estimatedHeight = Math.min(280, Math.max(44, optionCount * 36 + 12));

    const placeAbove = spaceBelow < Math.min(estimatedHeight, 180) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(300, placeAbove ? spaceAbove : spaceBelow));
    const minWidth = Math.max(rect.width, 120);
    const maxWidth = Math.max(minWidth, Math.min(vw - margin * 2, Math.max(rect.width, 420)));

    let left = rect.left;
    if (left + minWidth > vw - margin) {
      left = vw - margin - minWidth;
    }
    if (left < margin) left = margin;

    const top = placeAbove ? Math.max(margin, rect.top - gap) : Math.min(vh - margin, rect.bottom + gap);

    setPosition({
      top,
      left,
      minWidth,
      maxWidth,
      maxHeight,
      placeAbove,
    });
  }, [menu?.selectEl, menu?.rect.top, menu?.rect.left, menu?.rect.width, menu?.rect.height]);

  // Adjust horizontal overflow after actual menu width is measured
  useLayoutEffect(() => {
    if (!menu || !position || !menuRef.current) return;
    const menuRect = menuRef.current.getBoundingClientRect();
    const margin = 8;
    const vw = window.innerWidth;
    if (menuRect.right > vw - margin) {
      const adjustedLeft = Math.max(margin, vw - margin - menuRect.width);
      if (Math.abs(adjustedLeft - position.left) > 1) {
        setPosition((prev) => (prev ? { ...prev, left: adjustedLeft } : prev));
      }
    }
  }, [position?.top, position?.left, menu?.entries.length]);

  // Keep active option visible inside scrollable list
  useEffect(() => {
    if (!menu || !menuRef.current || menu.activeIndex < 0) return;
    const activeEl = menuRef.current.querySelector<HTMLElement>(
      `[data-select-option-index="${menu.activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [menu?.activeIndex, position]);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Node | null;

      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }

      if (isEnhanceableSelect(target)) {
        e.preventDefault();
        if (menuStateRef.current?.selectEl === target) {
          closeMenu(false);
        } else {
          openForSelect(target);
        }
        return;
      }

      if (menuStateRef.current) {
        closeMenu(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const current = menuStateRef.current;

      if (!current) {
        if (isEnhanceableSelect(document.activeElement)) {
          if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            openForSelect(document.activeElement);
          }
        }
        return;
      }

      const enabledOptions = current.entries.filter(
        (entry): entry is SelectEntryOption => entry.kind === 'option' && !entry.disabled,
      );

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }

      if (e.key === 'Tab') {
        closeMenu(false);
        return;
      }

      if (enabledOptions.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        const curPos = enabledOptions.findIndex((o) => o.index === current.activeIndex);
        const nextPos =
          e.key === 'ArrowDown'
            ? (curPos + 1) % enabledOptions.length
            : curPos <= 0
              ? enabledOptions.length - 1
              : curPos - 1;
        setMenu((prev) => (prev ? { ...prev, activeIndex: enabledOptions[nextPos].index } : prev));
        return;
      }

      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        const targetOpt = e.key === 'Home' ? enabledOptions[0] : enabledOptions[enabledOptions.length - 1];
        setMenu((prev) => (prev ? { ...prev, activeIndex: targetOpt.index } : prev));
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const activeOpt = enabledOptions.find((o) => o.index === current.activeIndex);
        if (activeOpt) chooseOption(activeOpt);
        return;
      }

      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (typeAheadRef.current.timer) window.clearTimeout(typeAheadRef.current.timer);
        const nextBuf = (typeAheadRef.current.buffer + e.key).toLowerCase();
        typeAheadRef.current.buffer = nextBuf;
        typeAheadRef.current.timer = window.setTimeout(() => {
          typeAheadRef.current.buffer = '';
        }, 600);

        const match =
          enabledOptions.find((o) => o.label.trim().toLowerCase().startsWith(nextBuf)) ||
          enabledOptions.find((o) => o.label.trim().toLowerCase().includes(nextBuf));
        if (match) {
          setMenu((prev) => (prev ? { ...prev, activeIndex: match.index } : prev));
        }
      }
    };

    const handleScroll = (e: Event) => {
      const current = menuStateRef.current;
      if (!current) return;
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      if (!current.selectEl.isConnected) {
        closeMenu(false);
        return;
      }
      const rect = current.selectEl.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
        closeMenu(false);
        return;
      }
      setMenu((prev) => (prev ? { ...prev, rect } : prev));
    };

    const handleResize = () => {
      const current = menuStateRef.current;
      if (!current) return;
      if (!current.selectEl.isConnected) {
        closeMenu(false);
        return;
      }
      setMenu((prev) => (prev ? { ...prev, rect: current.selectEl.getBoundingClientRect() } : prev));
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      if (typeAheadRef.current.timer) window.clearTimeout(typeAheadRef.current.timer);
      if (menuStateRef.current?.selectEl) {
        menuStateRef.current.selectEl.removeAttribute('data-global-select-open');
        menuStateRef.current.selectEl.removeAttribute('aria-expanded');
      }
    };
  }, [chooseOption, closeMenu, openForSelect]);

  if (!menu || !position || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      data-global-select-menu="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        minWidth: position.minWidth,
        maxWidth: position.maxWidth,
        maxHeight: position.maxHeight,
        transform: position.placeAbove ? 'translateY(-100%)' : undefined,
        zIndex: 2147483000,
      }}
      className="overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl custom-scrollbar dark:border-slate-700 dark:bg-slate-900"
    >
      {menu.entries.map((entry, idx) => {
        if (entry.kind === 'group') {
          return (
            <div
              key={`grp-${idx}`}
              className="px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500"
            >
              {entry.label}
            </div>
          );
        }

        const isActive = entry.index === menu.activeIndex;
        const isSelected = entry.selected;

        return (
          <div
            key={`opt-${entry.index}`}
            role="option"
            aria-selected={isSelected}
            aria-disabled={entry.disabled}
            data-select-option-index={entry.index}
            onMouseEnter={() => {
              if (!entry.disabled) {
                setMenu((prev) =>
                  prev && prev.activeIndex !== entry.index ? { ...prev, activeIndex: entry.index } : prev,
                );
              }
            }}
            onClick={() => {
              if (!entry.disabled) chooseOption(entry);
            }}
            style={
              isActive && !entry.disabled
                ? { backgroundColor: 'var(--primary-color)', color: '#ffffff' }
                : isSelected && !entry.disabled
                  ? {
                      backgroundColor: 'color-mix(in srgb, var(--primary-color) 10%, transparent)',
                      color: 'var(--primary-color)',
                    }
                  : undefined
            }
            className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors select-none ${
              entry.disabled
                ? 'cursor-not-allowed text-slate-400 opacity-60 dark:text-slate-500'
                : isActive
                  ? 'cursor-pointer font-semibold text-white'
                  : isSelected
                    ? 'cursor-pointer font-semibold'
                    : 'cursor-pointer font-medium text-slate-800 dark:text-slate-100'
            }`}
          >
            <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
              {isSelected && <Check className="h-3.5 w-3.5 stroke-[2.6]" />}
            </span>
            <span className="truncate">{entry.label}</span>
          </div>
        );
      })}
    </div>,
    document.body,
  );
};
