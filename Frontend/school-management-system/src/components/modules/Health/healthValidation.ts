import type React from 'react';

/**
 * Blocks scientific-notation and sign characters in positive numeric health inputs
 * so values like "2213232e234..." or "-1.9" cannot be entered via keyboard.
 */
export const blockInvalidNumberKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'e' || e.key === 'E' || e.key === '+' || e.key === '-') {
    e.preventDefault();
  }
};

export const blockInvalidIntegerKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'e' || e.key === 'E' || e.key === '+' || e.key === '-' || e.key === '.') {
    e.preventDefault();
  }
};

function parsePositiveStrict(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/[eE+\-]/.test(s)) return Number.NaN;
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

export function validateRange(
  raw: string,
  min: number,
  max: number,
  label: string,
  unit: string,
  required = false,
): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required ? `${label} is required (${min}–${max}${unit}).` : '';
  }
  const num = parsePositiveStrict(trimmed);
  if (num === null || !Number.isFinite(num)) {
    return `Enter a valid ${label.toLowerCase()} (${min}–${max}${unit}).`;
  }
  if (num < min || num > max) {
    return `${label} must be between ${min} and ${max}${unit}.`;
  }
  return '';
}

export const validateTemperatureC = (raw: string) =>
  validateRange(raw, 30, 45, 'Temperature', ' °C');

export const validatePulseBpm = (raw: string) =>
  validateRange(raw, 20, 250, 'Pulse', ' bpm');

export const validateSpO2 = (raw: string) =>
  validateRange(raw, 50, 100, 'SpO2', '%');

export const validateHeightCm = (raw: string, required = false) =>
  validateRange(raw, 30, 250, 'Height', ' cm', required);

export const validateWeightKg = (raw: string, required = false) =>
  validateRange(raw, 2, 300, 'Weight', ' kg', required);

export function validateSystolic(raw: string, diastolicRaw = ''): string {
  const err = validateRange(raw, 40, 260, 'Systolic BP', ' mmHg');
  if (err) return err;
  if (raw.trim() && diastolicRaw.trim()) {
    const sys = Number(raw);
    const dia = Number(diastolicRaw);
    if (Number.isFinite(sys) && Number.isFinite(dia) && sys <= dia) {
      return 'Systolic must be higher than diastolic.';
    }
  }
  return '';
}

export function validateDiastolic(raw: string, systolicRaw = ''): string {
  const err = validateRange(raw, 20, 180, 'Diastolic BP', ' mmHg');
  if (err) return err;
  if (raw.trim() && systolicRaw.trim()) {
    const sys = Number(systolicRaw);
    const dia = Number(raw);
    if (Number.isFinite(sys) && Number.isFinite(dia) && sys <= dia) {
      return 'Diastolic must be lower than systolic.';
    }
  }
  return '';
}

export function validateBloodPressureText(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  const match = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(s);
  if (!match) return 'Use format like 120/80.';
  const sys = Number(match[1]);
  const dia = Number(match[2]);
  if (sys < 40 || sys > 260 || dia < 20 || dia > 180 || sys <= dia) {
    return 'Enter valid BP (e.g. 120/80).';
  }
  return '';
}

export function validatePhone(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (!/^[0-9+\-\s()]{7,20}$/.test(s)) {
    return 'Enter a valid phone number (7–20 digits).';
  }
  return '';
}

export function validateEmail(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    return 'Enter a valid email address.';
  }
  return '';
}

export function validateCustomIntervalDays(raw: string, required = true): string {
  return validateRange(raw, 1, 3650, 'Interval', ' days', required);
}

/**
 * Helper to sanitize text/numeric input class with clear red border on error
 * and dynamic primary focus border when valid.
 */
export function fieldClass(hasError: boolean, base = 'w-full rounded-xl border p-2 text-xs focus:outline-none'): string {
  return `${base} ${
    hasError
      ? 'border-red-500 bg-red-50/40 focus:border-red-500'
      : 'border-slate-200 bg-white focus:border-[var(--primary-color)]'
  }`;
}
