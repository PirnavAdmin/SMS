import { apiClient } from "./client";

export type SyllabusStatus = "Draft" | "Published" | "Archived";
export type UnitCompletionStatus = "Pending" | "In Progress" | "Completed";

export interface CurriculumUnitDto {
  id: number;
  syllabusId: number;
  unitNumber: number;
  unitTitle: string;
  topics?: string | null;
  learningObjectives?: string | null;
  referenceMaterials?: string | null;
  estimatedHours: number;
  targetMonth?: string | null;
  completionStatus: UnitCompletionStatus | string;
  completedDate?: string | null;
  displayOrder: number;
}

export interface CurriculumSyllabusDto {
  id: number;
  title: string;
  className: string;
  sectionName: string;
  subjectName: string;
  academicYear: string;
  branchName: string;
  board: string;
  term: string;
  description?: string | null;
  status: SyllabusStatus | string;
  totalUnits: number;
  completedUnits: number;
  createdByName?: string | null;
  createdByRole?: string | null;
  createdByUserId?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  units: CurriculumUnitDto[];
}

export interface CurriculumUnitInput {
  id?: number | null;
  unitNumber: number;
  unitTitle: string;
  topics?: string;
  learningObjectives?: string;
  referenceMaterials?: string;
  estimatedHours: number;
  targetMonth?: string;
  completionStatus: UnitCompletionStatus;
  displayOrder: number;
}

export interface CurriculumUpsertPayload {
  title: string;
  className: string;
  sectionName: string;
  subjectName: string;
  academicYear: string;
  branchName: string;
  board: string;
  term: string;
  description?: string;
  status: SyllabusStatus;
  units: CurriculumUnitInput[];
}

export interface CurriculumOptionsDto {
  classes: string[];
  sections: string[];
  subjects: string[];
  academicYears: string[];
  branches: string[];
  boards: string[];
  terms: string[];
}

export interface CurriculumFilterParams {
  className?: string;
  sectionName?: string;
  subjectName?: string;
  academicYear?: string;
  branchName?: string;
  term?: string;
  board?: string;
  status?: string;
  search?: string;
}

export async function fetchCurriculumOptionsApi(): Promise<CurriculumOptionsDto> {
  return apiClient<CurriculumOptionsDto>("/api/curriculum/options");
}

export async function fetchCurriculaApi(
  filters: CurriculumFilterParams = {},
): Promise<CurriculumSyllabusDto[]> {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value && value !== "All" && value.trim()) {
      params.set(key, value.trim());
    }
  });
  const query = params.toString();
  return apiClient<CurriculumSyllabusDto[]>(
    `/api/curriculum${query ? `?${query}` : ""}`,
  );
}

export async function fetchCurriculumByIdApi(
  id: number,
): Promise<CurriculumSyllabusDto> {
  return apiClient<CurriculumSyllabusDto>(`/api/curriculum/${id}`);
}

export async function createCurriculumApi(
  payload: CurriculumUpsertPayload,
): Promise<CurriculumSyllabusDto> {
  return apiClient<CurriculumSyllabusDto>("/api/curriculum", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCurriculumApi(
  id: number,
  payload: CurriculumUpsertPayload,
): Promise<CurriculumSyllabusDto> {
  return apiClient<CurriculumSyllabusDto>(`/api/curriculum/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function updateCurriculumUnitStatusApi(
  unitId: number,
  completionStatus: UnitCompletionStatus,
): Promise<CurriculumSyllabusDto> {
  return apiClient<CurriculumSyllabusDto>(
    `/api/curriculum/units/${unitId}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ completionStatus }),
    },
  );
}

export async function deleteCurriculumApi(id: number): Promise<void> {
  await apiClient<void>(`/api/curriculum/${id}`, {
    method: "DELETE",
  });
}
