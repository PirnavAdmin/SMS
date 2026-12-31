import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  CircleDashed,
  Clock,
  Edit3,
  Eye,
  GraduationCap,
  Layers,
  ListChecks,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  X,
  AlertCircle,
  BookMarked,
  FileText,
} from "lucide-react";
import { useAuth, normalizeUserRole } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { usePermission } from "../../common/PermissionGate";
import {
  validateCircularHeadline,
  validateMessageContent,
  validateSearchQuery,
  validateTextName,
} from "../../../utils/validation";
import { LoadingSpinner } from "../../common/LoadingSpinner";
import { ConfirmModal } from "../../common/ConfirmModal";
import { Pagination } from "../../common/Pagination";
import {
  ParentStudentSelector,
  useParentWards,
} from "../../common/ParentStudentSelector";
import {
  CurriculumOptionsDto,
  CurriculumSyllabusDto,
  CurriculumUnitDto,
  CurriculumUnitInput,
  CurriculumUpsertPayload,
  SyllabusStatus,
  UnitCompletionStatus,
  createCurriculumApi,
  deleteCurriculumApi,
  fetchCurriculaApi,
  fetchCurriculumOptionsApi,
  updateCurriculumApi,
  updateCurriculumUnitStatusApi,
} from "../../../api/curriculum";

interface SyllabusFormState {
  title: string;
  className: string;
  sectionName: string;
  subjectName: string;
  academicYear: string;
  branchName: string;
  board: string;
  term: string;
  description: string;
  status: SyllabusStatus;
  units: CurriculumUnitInput[];
}

type SyllabusFieldKey = keyof Omit<SyllabusFormState, "units">;
type UnitFieldKey = keyof Pick<
  CurriculumUnitInput,
  | "unitNumber"
  | "unitTitle"
  | "estimatedHours"
  | "completionStatus"
  | "targetMonth"
  | "topics"
  | "learningObjectives"
  | "referenceMaterials"
>;

type SyllabusFormErrors = Partial<Record<SyllabusFieldKey, string>>;
type UnitFieldErrors = Partial<Record<UnitFieldKey, string>>;

const VALID_SYLLABUS_STATUSES: ReadonlySet<string> = new Set([
  "Published",
  "Draft",
  "Archived",
]);
const VALID_UNIT_STATUSES: ReadonlySet<string> = new Set([
  "Pending",
  "In Progress",
  "Completed",
]);

function validateSyllabusField(
  field: SyllabusFieldKey,
  value: string,
): string | undefined {
  const str = typeof value === "string" ? value : "";
  switch (field) {
    case "title": {
      const res = validateCircularHeadline(str, {
        label: "syllabus title",
        required: true,
        minLength: 3,
        maxLength: 200,
      });
      return res.isValid ? undefined : res.error;
    }
    case "status":
      return VALID_SYLLABUS_STATUSES.has(str)
        ? undefined
        : "Please select a valid syllabus status.";
    case "className":
      return str.trim() ? undefined : "Please select a class / grade.";
    case "sectionName":
      return str.trim().length > 40
        ? "Section cannot exceed 40 characters."
        : undefined;
    case "subjectName":
      return str.trim() ? undefined : "Please select a subject.";
    case "academicYear":
      return str.trim() ? undefined : "Please select an academic year.";
    case "branchName":
      return str.trim().length > 100
        ? "Branch cannot exceed 100 characters."
        : undefined;
    case "term": {
      if (!str.trim()) return undefined;
      const res = validateTextName(str, {
        label: "term / semester",
        required: false,
        minLength: 2,
        maxLength: 60,
        allowNumbers: true,
      });
      return res.isValid ? undefined : res.error;
    }
    case "board": {
      if (!str.trim()) return undefined;
      const res = validateTextName(str, {
        label: "board / affiliation",
        required: false,
        minLength: 2,
        maxLength: 60,
        allowNumbers: true,
      });
      return res.isValid ? undefined : res.error;
    }
    case "description": {
      if (!str.trim()) return undefined;
      const res = validateMessageContent(str, {
        label: "overview / syllabus notes",
        required: false,
        minLength: 5,
        maxLength: 1000,
      });
      return res.isValid ? undefined : res.error;
    }
    default:
      return undefined;
  }
}

function validateUnitField(
  field: UnitFieldKey,
  value: unknown,
  allUnits: CurriculumUnitInput[],
  unitIndex: number,
): string | undefined {
  switch (field) {
    case "unitNumber": {
      const num = Number(value);
      if (!Number.isInteger(num) || num < 1 || num > 100) {
        return "Unit number must be a whole number from 1 to 100.";
      }
      const duplicateIdx = allUnits.findIndex(
        (u, idx) => idx !== unitIndex && Number(u.unitNumber) === num,
      );
      if (duplicateIdx !== -1) {
        return `Unit #${num} is already used in this syllabus.`;
      }
      return undefined;
    }
    case "unitTitle": {
      const str = String(value ?? "");
      const res = validateCircularHeadline(str, {
        label: "unit / chapter title",
        required: true,
        minLength: 2,
        maxLength: 200,
      });
      if (!res.isValid) return res.error;
      const normalized = str.trim().toLowerCase();
      const duplicateIdx = allUnits.findIndex(
        (u, idx) =>
          idx !== unitIndex && u.unitTitle.trim().toLowerCase() === normalized,
      );
      if (duplicateIdx !== -1) {
        return "Chapter title must be unique within the same syllabus.";
      }
      return undefined;
    }
    case "estimatedHours": {
      const hrs = Number(value);
      if (!Number.isInteger(hrs) || hrs < 1 || hrs > 500) {
        return "Estimated hours must be between 1 and 500.";
      }
      return undefined;
    }
    case "completionStatus":
      return VALID_UNIT_STATUSES.has(String(value ?? ""))
        ? undefined
        : "Please select a valid unit completion status.";
    case "targetMonth": {
      const str = String(value ?? "");
      if (!str.trim()) return undefined;
      const res = validateTextName(str, {
        label: "target month",
        required: false,
        minLength: 2,
        maxLength: 40,
        allowNumbers: true,
      });
      return res.isValid ? undefined : res.error;
    }
    case "topics": {
      const str = String(value ?? "");
      const res = validateMessageContent(str, {
        label: "topics / subtopics",
        required: true,
        minLength: 3,
        maxLength: 2000,
      });
      return res.isValid ? undefined : res.error;
    }
    case "learningObjectives": {
      const str = String(value ?? "");
      if (!str.trim()) return undefined;
      const res = validateMessageContent(str, {
        label: "learning objectives",
        required: false,
        minLength: 5,
        maxLength: 2000,
      });
      return res.isValid ? undefined : res.error;
    }
    case "referenceMaterials": {
      const str = String(value ?? "");
      if (!str.trim()) return undefined;
      const res = validateMessageContent(str, {
        label: "reference books / materials",
        required: false,
        minLength: 3,
        maxLength: 1000,
      });
      return res.isValid ? undefined : res.error;
    }
    default:
      return undefined;
  }
}

function validateEntireSyllabusForm(state: SyllabusFormState): {
  formErrors: SyllabusFormErrors;
  unitErrors: UnitFieldErrors[];
  errorCount: number;
} {
  const formErrors: SyllabusFormErrors = {};
  const metaFields: SyllabusFieldKey[] = [
    "title",
    "status",
    "className",
    "sectionName",
    "subjectName",
    "academicYear",
    "branchName",
    "term",
    "board",
    "description",
  ];

  metaFields.forEach((field) => {
    const err = validateSyllabusField(field, String(state[field] ?? ""));
    if (err) formErrors[field] = err;
  });

  const unitFields: UnitFieldKey[] = [
    "unitNumber",
    "unitTitle",
    "estimatedHours",
    "completionStatus",
    "targetMonth",
    "topics",
    "learningObjectives",
    "referenceMaterials",
  ];

  const unitErrors: UnitFieldErrors[] = state.units.map((unit, idx) => {
    const uErr: UnitFieldErrors = {};
    unitFields.forEach((field) => {
      const err = validateUnitField(field, unit[field], state.units, idx);
      if (err) uErr[field] = err;
    });
    return uErr;
  });

  const errorCount =
    Object.keys(formErrors).length +
    unitErrors.reduce((sum, u) => sum + Object.keys(u).length, 0);

  return { formErrors, unitErrors, errorCount };
}

const EMPTY_OPTIONS: CurriculumOptionsDto = {
  classes: [],
  sections: [],
  subjects: [],
  academicYears: [],
  branches: [],
  boards: [],
  terms: [],
};

function createEmptyUnit(unitNumber: number): CurriculumUnitInput {
  return {
    unitNumber,
    unitTitle: "",
    topics: "",
    learningObjectives: "",
    referenceMaterials: "",
    estimatedHours: 4,
    targetMonth: "",
    completionStatus: "Pending",
    displayOrder: unitNumber,
  };
}

function normalizeClassToken(val?: string | null): string {
  if (!val) return "";
  return val
    .toLowerCase()
    .replace(/\b(class|grade|std|standard)\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function normalizeSectionToken(val?: string | null): string {
  if (!val) return "";
  return val
    .toLowerCase()
    .replace(/\bsection\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function getSyllabusStatusBadge(status: string): string {
  switch (status) {
    case "Published":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
    case "Draft":
      return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
    case "Archived":
      return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
    default:
      return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800";
  }
}

function getUnitStatusBadge(status: string): string {
  switch (status) {
    case "Completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
    case "In Progress":
      return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
  }
}

export const CurriculumSyllabusView: React.FC = () => {
  const { role, user } = useAuth();
  const { addToast } = useToast();
  const { can } = usePermission();

  const normalizedRole = normalizeUserRole(user?.role || role).toLowerCase();
  const isViewOnly =
    normalizedRole === "student" || normalizedRole === "parent";
  const canManage =
    !isViewOnly &&
    (can("academics.curriculum.syllabus.create") ||
      can("academics.curriculum.syllabus.edit") ||
      can("academics.curriculum.syllabus.delete"));

  const wards = useParentWards();
  const [selectedWardIdx, setSelectedWardIdx] = useState(0);
  const activeWard = useMemo(
    () => wards[selectedWardIdx] || wards[0] || null,
    [wards, selectedWardIdx],
  );

  const [syllabi, setSyllabi] = useState<CurriculumSyllabusDto[]>([]);
  const [options, setOptions] = useState<CurriculumOptionsDto>(EMPTY_OPTIONS);
  const [loading, setLoading] = useState(true);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [searchError, setSearchError] = useState<string | undefined>(undefined);
  const [filterClass, setFilterClass] = useState("All");
  const [filterSubject, setFilterSubject] = useState("All");
  const [filterAcademicYear, setFilterAcademicYear] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(6);

  // Modals / Drawers
  const [selectedSyllabus, setSelectedSyllabus] =
    useState<CurriculumSyllabusDto | null>(null);
  const [updatingUnitId, setUpdatingUnitId] = useState<number | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [hasSubmittedForm, setHasSubmittedForm] = useState(false);
  const [formErrors, setFormErrors] = useState<SyllabusFormErrors>({});
  const [unitErrors, setUnitErrors] = useState<UnitFieldErrors[]>([{}]);
  const [formState, setFormState] = useState<SyllabusFormState>({
    title: "",
    className: "",
    sectionName: "",
    subjectName: "",
    academicYear: "",
    branchName: "",
    board: "",
    term: "",
    description: "",
    status: "Published",
    units: [createEmptyUnit(1)],
  });

  const [deleteTarget, setDeleteTarget] =
    useState<CurriculumSyllabusDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadOptions = useCallback(async () => {
    setOptionsLoading(true);
    try {
      const data = await fetchCurriculumOptionsApi();
      setOptions({
        classes: data?.classes || [],
        sections: data?.sections || [],
        subjects: data?.subjects || [],
        academicYears: data?.academicYears || [],
        branches: data?.branches || [],
        boards: data?.boards || [],
        terms: data?.terms || [],
      });
    } catch (err: any) {
      addToast(
        "error",
        err?.message || "Failed to load academic dropdown options from server.",
      );
    } finally {
      setOptionsLoading(false);
    }
  }, [addToast]);

  const loadSyllabi = useCallback(async () => {
    const searchCheck = validateSearchQuery(searchTerm, 60);
    if (!searchCheck.isValid) {
      setSearchError(searchCheck.error);
      setLoading(false);
      return;
    }
    setSearchError(undefined);

    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchCurriculaApi({
        className: !isViewOnly ? filterClass : undefined,
        subjectName: filterSubject,
        academicYear: filterAcademicYear,
        status: !isViewOnly ? filterStatus : undefined,
        search: searchTerm.trim(),
      });
      setSyllabi(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          "Unable to fetch curriculum and syllabus records from the server.",
      );
      setSyllabi([]);
    } finally {
      setLoading(false);
    }
  }, [
    isViewOnly,
    filterClass,
    filterSubject,
    filterAcademicYear,
    filterStatus,
    searchTerm,
  ]);

  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  useEffect(() => {
    loadSyllabi();
  }, [loadSyllabi]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    filterClass,
    filterSubject,
    filterAcademicYear,
    filterStatus,
    selectedWardIdx,
  ]);

  // Keep Student / Parent strictly scoped to their enrolled class & section (when ward class is known)
  const visibleSyllabi = useMemo(() => {
    if (!isViewOnly) return syllabi;

    const wardClassToken = normalizeClassToken(activeWard?.className);
    const wardSectionToken = normalizeSectionToken(activeWard?.section);

    return syllabi.filter((item) => {
      if (item.status !== "Published") return false;
      if (!wardClassToken) return true;

      const itemClassToken = normalizeClassToken(item.className);
      if (itemClassToken !== wardClassToken) return false;

      const itemSecToken = normalizeSectionToken(item.sectionName);
      if (wardSectionToken && itemSecToken && itemSecToken !== wardSectionToken) {
        return false;
      }
      return true;
    });
  }, [syllabi, isViewOnly, activeWard]);

  // Derived KPIs from live DB records
  const stats = useMemo(() => {
    const total = visibleSyllabi.length;
    const published = visibleSyllabi.filter(
      (s) => s.status === "Published",
    ).length;
    const totalUnits = visibleSyllabi.reduce(
      (sum, s) => sum + (s.totalUnits || s.units?.length || 0),
      0,
    );
    const completedUnits = visibleSyllabi.reduce(
      (sum, s) => sum + (s.completedUnits || 0),
      0,
    );
    const completionPct =
      totalUnits > 0 ? Math.round((completedUnits / totalUnits) * 100) : 0;

    return { total, published, totalUnits, completedUnits, completionPct };
  }, [visibleSyllabi]);

  const totalPages = Math.max(
    1,
    Math.ceil(visibleSyllabi.length / itemsPerPage),
  );
  const paginatedSyllabi = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return visibleSyllabi.slice(start, start + itemsPerPage);
  }, [visibleSyllabi, currentPage, itemsPerPage]);

  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    const check = validateSearchQuery(value, 60);
    setSearchError(check.isValid ? undefined : check.error);
  };

  const openCreateModal = () => {
    if (!canManage) return;
    setEditingId(null);
    setHasSubmittedForm(false);
    setFormErrors({});
    setUnitErrors([{}]);
    setFormState({
      title: "",
      className: filterClass !== "All" ? filterClass : options.classes[0] || "",
      sectionName: "",
      subjectName:
        filterSubject !== "All" ? filterSubject : options.subjects[0] || "",
      academicYear:
        filterAcademicYear !== "All"
          ? filterAcademicYear
          : options.academicYears[0] || "",
      branchName: options.branches[0] || "",
      board: "",
      term: "",
      description: "",
      status: "Published",
      units: [createEmptyUnit(1)],
    });
    setFormModalOpen(true);
  };

  const openEditModal = (item: CurriculumSyllabusDto) => {
    if (!canManage) return;
    setEditingId(item.id);
    setHasSubmittedForm(false);
    const initialUnits =
      item.units && item.units.length > 0
        ? item.units.map((u, idx) => ({
            id: u.id,
            unitNumber: u.unitNumber || idx + 1,
            unitTitle: u.unitTitle,
            topics: u.topics || "",
            learningObjectives: u.learningObjectives || "",
            referenceMaterials: u.referenceMaterials || "",
            estimatedHours: u.estimatedHours || 1,
            targetMonth: u.targetMonth || "",
            completionStatus:
              (u.completionStatus as UnitCompletionStatus) || "Pending",
            displayOrder: u.displayOrder || idx + 1,
          }))
        : [createEmptyUnit(1)];
    setFormErrors({});
    setUnitErrors(initialUnits.map(() => ({})));
    setFormState({
      title: item.title,
      className: item.className,
      sectionName: item.sectionName || "",
      subjectName: item.subjectName,
      academicYear: item.academicYear,
      branchName: item.branchName || "",
      board: item.board || "",
      term: item.term || "",
      description: item.description || "",
      status: (item.status as SyllabusStatus) || "Published",
      units: initialUnits,
    });
    setFormModalOpen(true);
  };

  const handleMetaFieldChange = (field: SyllabusFieldKey, value: string) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    if (hasSubmittedForm || formErrors[field]) {
      const err = validateSyllabusField(field, value);
      setFormErrors((prev) => {
        const next = { ...prev };
        if (err) next[field] = err;
        else delete next[field];
        return next;
      });
    }
  };

  const handleMetaFieldBlur = (field: SyllabusFieldKey) => {
    const err = validateSyllabusField(field, String(formState[field] ?? ""));
    setFormErrors((prev) => {
      const next = { ...prev };
      if (err) next[field] = err;
      else delete next[field];
      return next;
    });
  };

  const handleAddUnitRow = () => {
    setFormState((prev) => {
      const maxNum = prev.units.reduce(
        (m, u) => Math.max(m, Number(u.unitNumber) || 0),
        0,
      );
      return {
        ...prev,
        units: [...prev.units, createEmptyUnit(maxNum + 1)],
      };
    });
    setUnitErrors((prev) => [...prev, {}]);
  };

  const handleRemoveUnitRow = (index: number) => {
    if (formState.units.length <= 1) return;
    const nextUnits = formState.units
      .filter((_, idx) => idx !== index)
      .map((u, idx) => ({
        ...u,
        displayOrder: idx + 1,
      }));
    setFormState((prev) => ({ ...prev, units: nextUnits }));
    if (hasSubmittedForm) {
      const revalidated = validateEntireSyllabusForm({
        ...formState,
        units: nextUnits,
      });
      setUnitErrors(revalidated.unitErrors);
    } else {
      setUnitErrors((prev) => prev.filter((_, idx) => idx !== index));
    }
  };

  const handleUnitFieldChange = <K extends keyof CurriculumUnitInput>(
    index: number,
    field: K,
    value: CurriculumUnitInput[K],
  ) => {
    const nextUnits = formState.units.map((u, idx) =>
      idx === index ? { ...u, [field]: value } : u,
    );
    setFormState((prev) => ({ ...prev, units: nextUnits }));

    const typedField = field as UnitFieldKey;
    if (hasSubmittedForm || unitErrors[index]?.[typedField]) {
      setUnitErrors((prev) =>
        nextUnits.map((unit, idx) => {
          const currentErrs = { ...(prev[idx] || {}) };
          if (
            idx === index ||
            typedField === "unitNumber" ||
            typedField === "unitTitle" ||
            hasSubmittedForm
          ) {
            const err = validateUnitField(
              typedField,
              unit[typedField],
              nextUnits,
              idx,
            );
            if (err) currentErrs[typedField] = err;
            else delete currentErrs[typedField];
          }
          return currentErrs;
        }),
      );
    }
  };

  const handleUnitFieldBlur = (index: number, field: UnitFieldKey) => {
    setUnitErrors((prev) =>
      formState.units.map((unit, idx) => {
        const currentErrs = { ...(prev[idx] || {}) };
        if (idx === index || field === "unitNumber" || field === "unitTitle") {
          const err = validateUnitField(
            field,
            unit[field],
            formState.units,
            idx,
          );
          if (err) currentErrs[field] = err;
          else delete currentErrs[field];
        }
        return currentErrs;
      }),
    );
  };

  const handleSaveSyllabus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    setHasSubmittedForm(true);
    const {
      formErrors: nextFormErrors,
      unitErrors: nextUnitErrors,
      errorCount,
    } = validateEntireSyllabusForm(formState);

    setFormErrors(nextFormErrors);
    setUnitErrors(nextUnitErrors);

    if (errorCount > 0) {
      addToast(
        "warning",
        `Please fix ${errorCount} highlighted validation error${errorCount > 1 ? "s" : ""} before saving.`,
      );
      return;
    }

    const validUnits = formState.units.map((u, idx) => ({
      ...u,
      unitNumber: Number(u.unitNumber),
      displayOrder: idx + 1,
      estimatedHours: Number(u.estimatedHours),
      unitTitle: u.unitTitle.trim(),
      topics: u.topics?.trim() || "",
      learningObjectives: u.learningObjectives?.trim() || "",
      referenceMaterials: u.referenceMaterials?.trim() || "",
      targetMonth: u.targetMonth?.trim() || "",
    }));

    const payload: CurriculumUpsertPayload = {
      title: formState.title.trim(),
      className: formState.className.trim(),
      sectionName: formState.sectionName.trim(),
      subjectName: formState.subjectName.trim(),
      academicYear: formState.academicYear.trim(),
      branchName: formState.branchName.trim(),
      board: formState.board.trim(),
      term: formState.term.trim(),
      description: formState.description.trim(),
      status: formState.status,
      units: validUnits,
    };

    setSaving(true);
    try {
      let saved: CurriculumSyllabusDto;
      if (editingId) {
        saved = await updateCurriculumApi(editingId, payload);
        addToast("success", "Curriculum syllabus updated successfully.");
      } else {
        saved = await createCurriculumApi(payload);
        addToast("success", "Curriculum syllabus created successfully.");
      }
      setFormModalOpen(false);
      await Promise.all([loadSyllabi(), loadOptions()]);
      if (selectedSyllabus && selectedSyllabus.id === saved.id) {
        setSelectedSyllabus(saved);
      }
    } catch (err: any) {
      addToast(
        "error",
        err?.message || "Failed to save curriculum syllabus. Please retry.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUnitStatusChange = async (
    unit: CurriculumUnitDto,
    nextStatus: UnitCompletionStatus,
  ) => {
    if (!canManage) return;
    setUpdatingUnitId(unit.id);
    try {
      const updated = await updateCurriculumUnitStatusApi(unit.id, nextStatus);
      setSyllabi((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      if (selectedSyllabus?.id === updated.id) {
        setSelectedSyllabus(updated);
      }
      addToast(
        "success",
        `Unit "${unit.unitTitle}" marked as ${nextStatus}.`,
      );
    } catch (err: any) {
      addToast("error", err?.message || "Failed to update unit status.");
    } finally {
      setUpdatingUnitId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canManage) return;
    setDeleting(true);
    try {
      await deleteCurriculumApi(deleteTarget.id);
      addToast("success", "Curriculum syllabus deleted.");
      if (selectedSyllabus?.id === deleteTarget.id) {
        setSelectedSyllabus(null);
      }
      setDeleteTarget(null);
      await loadSyllabi();
    } catch (err: any) {
      addToast("error", err?.message || "Failed to delete syllabus.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-3.5 pb-4">
      {/* Header */}
      <div className="glass-card rounded-2xl p-3.5 sm:p-4 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/20 shrink-0">
              <BookMarked className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Curriculum &amp; Syllabus
                </h1>
                {isViewOnly && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                    <Eye className="w-3.5 h-3.5" />
                    View Only
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                loadOptions();
                loadSyllabi();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>

            {canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="btn-glass-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Syllabus
              </button>
            )}
          </div>
        </div>

        {/* Ward Selector for Parent & Class context badge for Student/Parent */}
        {isViewOnly && (
          <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2.5">
            {normalizedRole === "parent" ? (
              <ParentStudentSelector
                wards={wards}
                selectedIndex={selectedWardIdx}
                onSelect={setSelectedWardIdx}
              />
            ) : (
              <div />
            )}

            {activeWard && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                <GraduationCap className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>
                  {activeWard.studentName ||
                    `${activeWard.firstName} ${activeWard.lastName}`.trim()}
                  {activeWard.className ? ` • ${activeWard.className}` : ""}
                  {activeWard.section ? ` (${activeWard.section})` : ""}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="glass-card rounded-2xl px-3.5 py-3 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Syllabi
            </span>
            <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
            {stats.total}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Active records in current view
          </p>
        </div>

        <div className="glass-card rounded-2xl px-3.5 py-3 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Published
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
            {stats.published}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Visible to students &amp; parents
          </p>
        </div>

        <div className="glass-card rounded-2xl px-3.5 py-3 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Chapters &amp; Units
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
            {stats.totalUnits}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {stats.completedUnits} units completed
          </p>
        </div>

        <div className="glass-card rounded-2xl px-3.5 py-3 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Coverage Progress
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <ListChecks className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
            {stats.completionPct}%
          </div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-1.5">
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${stats.completionPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="glass-card rounded-2xl p-3 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75">
        <div className="flex flex-wrap xl:flex-nowrap gap-2.5 items-center">
          <div className="relative w-full xl:w-auto xl:flex-1 min-w-[200px]">
            <Search
              className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                searchError ? "text-rose-500" : "text-slate-400"
              }`}
            />
            <input
              type="text"
              maxLength={65}
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              onBlur={() => {
                const check = validateSearchQuery(searchTerm, 60);
                setSearchError(check.isValid ? undefined : check.error);
              }}
              aria-invalid={Boolean(searchError)}
              placeholder="Search by syllabus, subject, chapter or topic..."
              className={`w-full h-[42px] pl-10 pr-9 rounded-xl border bg-white dark:bg-slate-800/80 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 transition-colors ${
                searchError
                  ? "border-rose-500 dark:border-rose-500 focus:border-rose-500 focus:ring-rose-500/25"
                  : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
              }`}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                title="Clear search"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!isViewOnly && (
            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              disabled={optionsLoading}
              className="w-full sm:flex-1 xl:flex-none xl:w-[185px] h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-sm text-slate-800 dark:text-slate-100 truncate focus:outline-none focus:ring-2 focus:ring-sky-500/30 cursor-pointer shrink-0"
            >
              <option value="All">All Classes</option>
              {options.classes.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          )}

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            disabled={optionsLoading}
            className="w-full sm:flex-1 xl:flex-none xl:w-[185px] h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-sm text-slate-800 dark:text-slate-100 truncate focus:outline-none focus:ring-2 focus:ring-sky-500/30 cursor-pointer shrink-0"
          >
            <option value="All">All Subjects</option>
            {options.subjects.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>

          <select
            value={filterAcademicYear}
            onChange={(e) => setFilterAcademicYear(e.target.value)}
            disabled={optionsLoading}
            className="w-full sm:flex-1 xl:flex-none xl:w-[185px] h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-sm text-slate-800 dark:text-slate-100 truncate focus:outline-none focus:ring-2 focus:ring-sky-500/30 cursor-pointer shrink-0"
          >
            <option value="All">All Academic Years</option>
            {options.academicYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          {!isViewOnly && (
            <select
              id="syllabus-status-filter"
              aria-label="Filter by status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full sm:flex-1 xl:flex-none xl:w-[185px] h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-sm text-slate-800 dark:text-slate-100 truncate focus:outline-none focus:ring-2 focus:ring-sky-500/30 cursor-pointer shrink-0"
            >
              <option value="All">All Statuses</option>
              <option value="Published">Published</option>
              <option value="Draft">Draft</option>
              <option value="Archived">Archived</option>
            </select>
          )}
        </div>

        {(searchError ||
          (!isViewOnly &&
            (searchTerm ||
              filterClass !== "All" ||
              filterSubject !== "All" ||
              filterAcademicYear !== "All" ||
              filterStatus !== "All"))) && (
          <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
            <div>
              {searchError && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {searchError}
                </p>
              )}
            </div>
            {!isViewOnly &&
              (searchTerm ||
                filterClass !== "All" ||
                filterSubject !== "All" ||
                filterAcademicYear !== "All" ||
                filterStatus !== "All") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setSearchError(undefined);
                    setFilterClass("All");
                    setFilterSubject("All");
                    setFilterAcademicYear("All");
                    setFilterStatus("All");
                  }}
                  className="text-xs font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 cursor-pointer shrink-0"
                >
                  Clear Filters
                </button>
              )}
          </div>
        )}
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="glass-card rounded-2xl p-8 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75 flex justify-center">
          <LoadingSpinner text="Loading curriculum & syllabus..." />
        </div>
      ) : errorMsg ? (
        <div className="glass-card rounded-2xl p-6 border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-center space-y-2.5">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Could not load syllabus data
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            {errorMsg}
          </p>
          <button
            type="button"
            onClick={loadSyllabi}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      ) : visibleSyllabi.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/75 text-center space-y-2.5">
          <BookMarked className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
            No curriculum syllabus found
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isViewOnly
              ? "No published syllabi are available for your current class and filter selection yet."
              : "No syllabus records match your filters. Create a syllabus to publish structured chapters and topics."}
          </p>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-glass-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold mt-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Syllabus
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {paginatedSyllabi.map((item) => {
              const totalU = item.totalUnits || item.units?.length || 0;
              const completedU = item.completedUnits || 0;
              const pct =
                totalU > 0 ? Math.round((completedU / totalU) * 100) : 0;

              return (
                <div
                  key={item.id}
                  className="glass-card rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/80 flex flex-col justify-between gap-3 hover:shadow-md transition-shadow"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                          {item.className}
                          {item.sectionName ? ` - ${item.sectionName}` : ""}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                          {item.subjectName}
                        </span>
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${getSyllabusStatusBadge(
                          item.status,
                        )}`}
                      >
                        {item.status}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white line-clamp-2">
                        {item.title}
                      </h3>
                      {item.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {item.academicYear}
                      </span>
                      {item.term && (
                        <span className="inline-flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-slate-400" />
                          {item.term}
                        </span>
                      )}
                      {item.board && (
                        <span className="inline-flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5 text-slate-400" />
                          {item.board}
                        </span>
                      )}
                    </div>

                    {/* Progress */}
                    <div className="pt-1">
                      <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                        <span className="text-slate-600 dark:text-slate-300">
                          Unit Progress ({completedU}/{totalU})
                        </span>
                        <span className="text-sky-600 dark:text-sky-400 font-bold">
                          {pct}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      <UserCheck className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {item.createdByName || item.createdByRole || "Faculty"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedSyllabus(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-50 hover:bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:hover:bg-sky-900/60 dark:text-sky-300 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Units ({totalU})
                      </button>

                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit Syllabus"
                            className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Delete Syllabus"
                            className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={visibleSyllabi.length}
            itemsPerPage={itemsPerPage}
            itemsPerPageOptions={[6, 12, 24]}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(size) => {
              setItemsPerPage(size);
              setCurrentPage(1);
            }}
            label={visibleSyllabi.length === 1 ? "syllabus" : "syllabi"}
          />
        </>
      )}

      {/* Detail Drawer / Modal */}
      {selectedSyllabus &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div
              data-lenis-prevent
              className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                      {selectedSyllabus.className}
                      {selectedSyllabus.sectionName
                        ? ` - ${selectedSyllabus.sectionName}`
                        : ""}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                      {selectedSyllabus.subjectName}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {selectedSyllabus.academicYear}
                    </span>
                    {selectedSyllabus.term && (
                      <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {selectedSyllabus.term}
                      </span>
                    )}
                    {isViewOnly && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                        Read-Only
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                    {selectedSyllabus.title}
                  </h2>
                  {selectedSyllabus.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {selectedSyllabus.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSyllabus(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4">
                {selectedSyllabus.units && selectedSyllabus.units.length > 0 ? (
                  selectedSyllabus.units.map((unit) => (
                    <div
                      key={unit.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <span className="w-8 h-8 rounded-xl bg-sky-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                            {unit.unitNumber}
                          </span>
                          <div>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                              {unit.unitTitle}
                            </h4>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {unit.estimatedHours} hrs
                              </span>
                              {unit.targetMonth && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  Target: {unit.targetMonth}
                                </span>
                              )}
                              {unit.completedDate && (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Completed{" "}
                                  {new Date(
                                    unit.completedDate,
                                  ).toLocaleDateString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {canManage ? (
                          <div className="flex items-center gap-1.5">
                            {(
                              [
                                "Pending",
                                "In Progress",
                                "Completed",
                              ] as UnitCompletionStatus[]
                            ).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={updatingUnitId === unit.id}
                                onClick={() =>
                                  handleUnitStatusChange(unit, st)
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                  unit.completionStatus === st
                                    ? getUnitStatusBadge(st)
                                    : "bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border self-start sm:self-center ${getUnitStatusBadge(
                              unit.completionStatus,
                            )}`}
                          >
                            {unit.completionStatus === "Completed" ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <CircleDashed className="w-3 h-3" />
                            )}
                            {unit.completionStatus}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        {unit.topics && (
                          <div className="bg-white dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/60 dark:border-slate-700/60">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                              Topics Covered
                            </span>
                            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                              {unit.topics}
                            </p>
                          </div>
                        )}
                        {unit.learningObjectives && (
                          <div className="bg-white dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/60 dark:border-slate-700/60">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                              Learning Objectives
                            </span>
                            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                              {unit.learningObjectives}
                            </p>
                          </div>
                        )}
                        {unit.referenceMaterials && (
                          <div className="bg-white dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/60 dark:border-slate-700/60">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                              Reference Books / Materials
                            </span>
                            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                              {unit.referenceMaterials}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500 text-center py-6">
                    No units added to this syllabus yet.
                  </p>
                )}
              </div>

              <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedSyllabus.completedUnits} of{" "}
                  {selectedSyllabus.totalUnits} units completed
                </span>
                <div className="flex items-center gap-2">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedSyllabus;
                        setSelectedSyllabus(null);
                        openEditModal(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Syllabus
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedSyllabus(null)}
                    className="btn-glass-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Create / Edit Syllabus Modal (Admin / Principal / Teacher only) */}
      {formModalOpen &&
        canManage &&
        createPortal(
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div
              data-lenis-prevent
              className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {editingId
                      ? "Edit Curriculum Syllabus"
                      : "Add Curriculum Syllabus"}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Define subject metadata and chapter-wise curriculum units.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                noValidate
                onSubmit={handleSaveSyllabus}
                className="flex-1 overflow-y-auto p-6 space-y-6"
              >
                {(() => {
                  const totalFormErrs =
                    Object.keys(formErrors).length +
                    unitErrors.reduce((s, u) => s + Object.keys(u || {}).length, 0);
                  if (!hasSubmittedForm || totalFormErrs === 0) return null;
                  return (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                      <span>
                        Please resolve {totalFormErrs} highlighted validation error
                        {totalFormErrs > 1 ? "s" : ""} below before saving.
                      </span>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="md:col-span-2 lg:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Syllabus Title <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={formState.title}
                      onChange={(e) =>
                        handleMetaFieldChange("title", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("title")}
                      aria-invalid={Boolean(formErrors.title)}
                      placeholder="e.g., Grade 10 Mathematics Annual Curriculum"
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.title
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    />
                    {formErrors.title && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.title}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Status
                    </label>
                    <select
                      value={formState.status}
                      onChange={(e) =>
                        handleMetaFieldChange("status", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("status")}
                      aria-invalid={Boolean(formErrors.status)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.status
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    >
                      <option value="Published">Published</option>
                      <option value="Draft">Draft</option>
                      <option value="Archived">Archived</option>
                    </select>
                    {formErrors.status && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.status}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Class / Grade <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={formState.className}
                      onChange={(e) =>
                        handleMetaFieldChange("className", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("className")}
                      aria-invalid={Boolean(formErrors.className)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.className
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    >
                      <option value="">Select Class</option>
                      {options.classes.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                    {formErrors.className && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.className}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Section (Optional)
                    </label>
                    <select
                      value={formState.sectionName}
                      onChange={(e) =>
                        handleMetaFieldChange("sectionName", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("sectionName")}
                      aria-invalid={Boolean(formErrors.sectionName)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.sectionName
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    >
                      <option value="">All Sections</option>
                      {options.sections.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                    {formErrors.sectionName && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.sectionName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Subject <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={formState.subjectName}
                      onChange={(e) =>
                        handleMetaFieldChange("subjectName", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("subjectName")}
                      aria-invalid={Boolean(formErrors.subjectName)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.subjectName
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    >
                      <option value="">Select Subject</option>
                      {options.subjects.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                    {formErrors.subjectName && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.subjectName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Academic Year <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={formState.academicYear}
                      onChange={(e) =>
                        handleMetaFieldChange("academicYear", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("academicYear")}
                      aria-invalid={Boolean(formErrors.academicYear)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.academicYear
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    >
                      <option value="">Select Academic Year</option>
                      {options.academicYears.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                    {formErrors.academicYear && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.academicYear}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Branch
                    </label>
                    <select
                      value={formState.branchName}
                      onChange={(e) =>
                        handleMetaFieldChange("branchName", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("branchName")}
                      aria-invalid={Boolean(formErrors.branchName)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.branchName
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    >
                      <option value="">All Branches</option>
                      {options.branches.map((br) => (
                        <option key={br} value={br}>
                          {br}
                        </option>
                      ))}
                    </select>
                    {formErrors.branchName && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.branchName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Term / Semester
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      list="curriculum-term-options"
                      value={formState.term}
                      onChange={(e) =>
                        handleMetaFieldChange("term", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("term")}
                      aria-invalid={Boolean(formErrors.term)}
                      placeholder="e.g., Term 1 / Annual"
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.term
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    />
                    <datalist id="curriculum-term-options">
                      {options.terms.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                    {formErrors.term && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.term}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Board / Affiliation
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      list="curriculum-board-options"
                      value={formState.board}
                      onChange={(e) =>
                        handleMetaFieldChange("board", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("board")}
                      aria-invalid={Boolean(formErrors.board)}
                      placeholder="e.g., CBSE / ICSE / State"
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.board
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    />
                    <datalist id="curriculum-board-options">
                      {options.boards.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                    {formErrors.board && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.board}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Overview / Syllabus Notes
                      </label>
                      <span className="text-[10px] font-semibold text-slate-400">
                        {formState.description.length}/1000
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={1000}
                      value={formState.description}
                      onChange={(e) =>
                        handleMetaFieldChange("description", e.target.value)
                      }
                      onBlur={() => handleMetaFieldBlur("description")}
                      aria-invalid={Boolean(formErrors.description)}
                      placeholder="Brief course summary, assessment weightage, or instructions"
                      className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                        formErrors.description
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                          : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                      }`}
                    />
                    {formErrors.description && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {formErrors.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Units Builder */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Chapters &amp; Curriculum Units ({formState.units.length}
                        )
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Add structured units, topics, learning objectives, and
                        reference books.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddUnitRow}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Unit
                    </button>
                  </div>

                  <div className="space-y-3">
                    {formState.units.map((unit, idx) => {
                      const uErr = unitErrors[idx] || {};
                      return (
                        <div
                          key={idx}
                          className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-sky-700 dark:text-sky-400">
                              Unit Entry #{idx + 1}
                            </span>
                            {formState.units.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveUnitRow(idx)}
                                className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Remove
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Unit No. <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={unit.unitNumber || ""}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "unitNumber",
                                    e.target.value === "" ? 0 : Number(e.target.value),
                                  )
                                }
                                onBlur={() =>
                                  handleUnitFieldBlur(idx, "unitNumber")
                                }
                                aria-invalid={Boolean(uErr.unitNumber)}
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.unitNumber
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              />
                              {uErr.unitNumber && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.unitNumber}
                                </p>
                              )}
                            </div>

                            <div className="md:col-span-2">
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Unit / Chapter Title <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="text"
                                maxLength={200}
                                value={unit.unitTitle}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "unitTitle",
                                    e.target.value,
                                  )
                                }
                                onBlur={() =>
                                  handleUnitFieldBlur(idx, "unitTitle")
                                }
                                aria-invalid={Boolean(uErr.unitTitle)}
                                placeholder="e.g., Quadratic Equations"
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.unitTitle
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              />
                              {uErr.unitTitle && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.unitTitle}
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Estimated Hours <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={500}
                                value={unit.estimatedHours || ""}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "estimatedHours",
                                    e.target.value === "" ? 0 : Number(e.target.value),
                                  )
                                }
                                onBlur={() =>
                                  handleUnitFieldBlur(idx, "estimatedHours")
                                }
                                aria-invalid={Boolean(uErr.estimatedHours)}
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.estimatedHours
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              />
                              {uErr.estimatedHours && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.estimatedHours}
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Completion Status
                              </label>
                              <select
                                value={unit.completionStatus}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "completionStatus",
                                    e.target.value as UnitCompletionStatus,
                                  )
                                }
                                onBlur={() =>
                                  handleUnitFieldBlur(idx, "completionStatus")
                                }
                                aria-invalid={Boolean(uErr.completionStatus)}
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.completionStatus
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              >
                                <option value="Pending">Pending</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Completed">Completed</option>
                              </select>
                              {uErr.completionStatus && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.completionStatus}
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Target Month
                              </label>
                              <input
                                type="text"
                                maxLength={40}
                                value={unit.targetMonth || ""}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "targetMonth",
                                    e.target.value,
                                  )
                                }
                                onBlur={() =>
                                  handleUnitFieldBlur(idx, "targetMonth")
                                }
                                aria-invalid={Boolean(uErr.targetMonth)}
                                placeholder="e.g., July"
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.targetMonth
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              />
                              {uErr.targetMonth && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.targetMonth}
                                </p>
                              )}
                            </div>

                            <div className="md:col-span-2">
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Topics / Subtopics <span className="text-rose-500">*</span>
                              </label>
                              <textarea
                                rows={2}
                                maxLength={2000}
                                value={unit.topics || ""}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "topics",
                                    e.target.value,
                                  )
                                }
                                onBlur={() => handleUnitFieldBlur(idx, "topics")}
                                aria-invalid={Boolean(uErr.topics)}
                                placeholder="Comma or line separated topics"
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.topics
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              />
                              {uErr.topics && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.topics}
                                </p>
                              )}
                            </div>

                            <div className="md:col-span-2">
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Learning Objectives
                              </label>
                              <textarea
                                rows={2}
                                maxLength={2000}
                                value={unit.learningObjectives || ""}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "learningObjectives",
                                    e.target.value,
                                  )
                                }
                                onBlur={() =>
                                  handleUnitFieldBlur(idx, "learningObjectives")
                                }
                                aria-invalid={Boolean(uErr.learningObjectives)}
                                placeholder="Expected student outcomes"
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.learningObjectives
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              />
                              {uErr.learningObjectives && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.learningObjectives}
                                </p>
                              )}
                            </div>

                            <div className="md:col-span-2">
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                Reference Books / Materials
                              </label>
                              <textarea
                                rows={2}
                                maxLength={1000}
                                value={unit.referenceMaterials || ""}
                                onChange={(e) =>
                                  handleUnitFieldChange(
                                    idx,
                                    "referenceMaterials",
                                    e.target.value,
                                  )
                                }
                                onBlur={() =>
                                  handleUnitFieldBlur(idx, "referenceMaterials")
                                }
                                aria-invalid={Boolean(uErr.referenceMaterials)}
                                placeholder="Textbook chapters, lab manuals"
                                className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  uErr.referenceMaterials
                                    ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500/30"
                                    : "border-slate-200 dark:border-slate-700 focus:ring-sky-500/30"
                                }`}
                              />
                              {uErr.referenceMaterials && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {uErr.referenceMaterials}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setFormModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-glass-primary px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {saving
                      ? "Saving..."
                      : editingId
                        ? "Update Syllabus"
                        : "Save Syllabus"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Curriculum Syllabus"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}" (${deleteTarget.className} - ${deleteTarget.subjectName}) and all of its chapters?`
            : ""
        }
        confirmText="Delete Syllabus"
        variant="danger"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
