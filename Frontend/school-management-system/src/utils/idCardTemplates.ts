import { fetchIdCardTemplatesApi, updateIdCardTemplatesApi } from '../api/settings';

export type StudentIdCardTemplateStyle = 'landscape-wave' | 'classic-portrait';
export type StaffIdCardTemplateStyle = 'corporate-wave' | 'classic-portrait';

export interface StudentIdCardConfig {
  templateId: StudentIdCardTemplateStyle;
  cardTitle: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  showAcademicYear: boolean;
  showPhoto: boolean;
  showBarcode: boolean;
  showQrCode: boolean;
  showClassSection: boolean;
  showRollNo: boolean;
  showDob: boolean;
  showBloodGroup: boolean;
  showAddress: boolean;
  showEmergencyContact: boolean;
  showFatherDetails: boolean;
  showMotherDetails: boolean;
  showTransportOrHostel: boolean;
  showSignature: boolean;
  showPrincipalName: boolean;
  signatureImageUrl: string;
  signatoryLabel: string;
  validTill: string;
  instructions: string;
  showWavePattern: boolean;
}

export interface StaffIdCardConfig {
  templateId: StaffIdCardTemplateStyle;
  cardTitle: string;
  addressHeaderLabel: string;
  primaryColor: string;
  secondaryColor: string;
  tableTintColor: string;
  showPhoto: boolean;
  showDesignation: boolean;
  showDepartment: boolean;
  showEmployeeId: boolean;
  showJoiningDate: boolean;
  showPhone: boolean;
  showEmail: boolean;
  showQrCode: boolean;
  showBarcode: boolean;
  showEmergencyContact: boolean;
  showBloodGroup: boolean;
  showValidTill: boolean;
  validTill: string;
  noteTemplate: string;
  showSignature: boolean;
  showPrincipalName: boolean;
  signatureImageUrl: string;
  signatoryLabel: string;
}

export interface GlobalIdCardConfig {
  student: StudentIdCardConfig;
  staff: StaffIdCardConfig;
  updatedAt?: string;
}

export const GLOBAL_ID_CARD_UPDATED_EVENT = 'id_card_templates_updated';

export const DEFAULT_STUDENT_ID_CARD_CONFIG: StudentIdCardConfig = {
  templateId: 'landscape-wave',
  cardTitle: 'STUDENT ID CARD',
  primaryColor: '#0f766e',
  secondaryColor: '#0f2942',
  accentColor: '#14b8a6',
  showAcademicYear: true,
  showPhoto: true,
  showBarcode: true,
  showQrCode: false,
  showClassSection: true,
  showRollNo: true,
  showDob: true,
  showBloodGroup: true,
  showAddress: true,
  showEmergencyContact: true,
  showFatherDetails: false,
  showMotherDetails: false,
  showTransportOrHostel: false,
  showSignature: true,
  showPrincipalName: true,
  signatureImageUrl: '',
  signatoryLabel: 'Principal Signature',
  validTill: '',
  instructions: '',
  showWavePattern: true,
};

export const DEFAULT_STAFF_ID_CARD_CONFIG: StaffIdCardConfig = {
  templateId: 'corporate-wave',
  cardTitle: 'STAFF ID CARD',
  addressHeaderLabel: 'SCHOOL ADDRESS',
  primaryColor: '#07143b',
  secondaryColor: '#0088e8',
  tableTintColor: '#eaf4fd',
  showPhoto: true,
  showDesignation: true,
  showDepartment: true,
  showEmployeeId: true,
  showJoiningDate: true,
  showPhone: true,
  showEmail: true,
  showQrCode: true,
  showBarcode: false,
  showEmergencyContact: true,
  showBloodGroup: true,
  showValidTill: true,
  validTill: '',
  noteTemplate:
    '1. This card must be carried daily and presented on demand.\n2. If lost or found, please return immediately to the school office.',
  showSignature: true,
  showPrincipalName: true,
  signatureImageUrl: '',
  signatoryLabel: 'AUTHORIZED SIGNATURE',
};

export const DEFAULT_GLOBAL_ID_CARD_CONFIG: GlobalIdCardConfig = {
  student: DEFAULT_STUDENT_ID_CARD_CONFIG,
  staff: DEFAULT_STAFF_ID_CARD_CONFIG,
};

let inMemoryIdCardConfig: GlobalIdCardConfig = mergeGlobalIdCardConfig(null);

export function mergeGlobalIdCardConfig(raw?: Partial<GlobalIdCardConfig> | null): GlobalIdCardConfig {
  const rawStaffNote = raw?.staff?.noteTemplate;
  const isLegacyStaffNote =
    typeof rawStaffNote === 'string' &&
    /^This ID card is the property of \{\{schoolName\}\} and must be returned upon request or termination\.?$/i.test(
      rawStaffNote.trim()
    );

  return {
    student: {
      ...DEFAULT_STUDENT_ID_CARD_CONFIG,
      ...(raw?.student || {}),
    },
    staff: {
      ...DEFAULT_STAFF_ID_CARD_CONFIG,
      ...(raw?.staff || {}),
      ...(isLegacyStaffNote ? { noteTemplate: DEFAULT_STAFF_ID_CARD_CONFIG.noteTemplate } : {}),
    },
    updatedAt: raw?.updatedAt,
  };
}

export function loadGlobalIdCardConfig(): GlobalIdCardConfig {
  return mergeGlobalIdCardConfig(inMemoryIdCardConfig);
}

export async function syncGlobalIdCardConfigFromServer(): Promise<GlobalIdCardConfig> {
  const res: any = await fetchIdCardTemplatesApi();
  const serverConfig = res?.data;
  if (serverConfig && typeof serverConfig === 'object') {
    const merged = mergeGlobalIdCardConfig(serverConfig);
    inMemoryIdCardConfig = merged;
    window.dispatchEvent(new CustomEvent(GLOBAL_ID_CARD_UPDATED_EVENT, { detail: merged }));
    return merged;
  }
  return loadGlobalIdCardConfig();
}

export async function saveGlobalIdCardConfig(config: GlobalIdCardConfig): Promise<GlobalIdCardConfig> {
  const merged = mergeGlobalIdCardConfig({
    ...config,
    updatedAt: new Date().toISOString(),
  });

  await updateIdCardTemplatesApi(merged);
  inMemoryIdCardConfig = merged;
  window.dispatchEvent(new CustomEvent(GLOBAL_ID_CARD_UPDATED_EVENT, { detail: merged }));
  return merged;
}

/**
 * Generates a deterministic 21x21 QR-style boolean matrix from any string payload
 * (with three corner finder patterns and deterministic data modules).
 */
export function buildDeterministicQrMatrix(payload: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (startRow: number, startCol: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = startRow + r;
        const cc = startCol + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else if (r === 0 || r === 6 || c === 0 || c === 6) {
          grid[rr][cc] = true;
        } else if (r >= 2 && r <= 4 && c >= 2 && c <= 4) {
          grid[rr][cc] = true;
        } else {
          grid[rr][cc] = false;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  let seed = 2166136261;
  const input = payload || 'SMS-ID';
  for (let i = 0; i < input.length; i++) {
    seed ^= input.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (reserved[r][c]) continue;
      seed ^= (r * 31 + c * 17 + 13) & 0xff;
      seed = Math.imul(seed, 16777619);
      grid[r][c] = ((seed >>> 15) & 1) === 1;
    }
  }

  return grid;
}

export function formatReadableCardDate(dateStr?: string, style: 'long' | 'dmy' = 'dmy'): string {
  if (!dateStr) return 'N/A';
  const cleaned = String(dateStr).split('T')[0].trim();
  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const dmyMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);

  let parsedDate: Date | null = null;
  if (isoMatch) {
    parsedDate = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  } else if (dmyMatch) {
    parsedDate = new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
  } else {
    const attempt = new Date(cleaned);
    if (!isNaN(attempt.getTime())) parsedDate = attempt;
  }

  if (!parsedDate || isNaN(parsedDate.getTime())) return cleaned;

  if (style === 'long') {
    const day = String(parsedDate.getDate()).padStart(2, '0');
    const month = parsedDate.toLocaleString('en-US', { month: 'long' });
    const year = parsedDate.getFullYear();
    return `${day} ${month} ${year}`;
  }

  const day = String(parsedDate.getDate()).padStart(2, '0');
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
  const year = parsedDate.getFullYear();
  return `${day}-${month}-${year}`;
}
