// @ts-nocheck
import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Users,
  Search,
  Plus,
  Edit,
  Trash2,
  Eye,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Briefcase,
  Shield,
  ChevronDown,
  Upload,
  User,
  UserX,
  UserMinus,
  UserCheck,
  X,
  Download,
  Loader2,
  UploadCloud,
  FileSpreadsheet,
  AlertCircle,
  FileCheck,
  Clock,
  Send,
  CheckCircle2,
  FileText,
  Award,
} from "lucide-react";
import { Staff } from "../../../types";
import { StaffLetterRequest, StaffLetterType } from "../../../types/staffLetter";
import {
  fetchStaffLetterRequestsApi,
  updateStaffLetterRequestStatusApi,
  deleteStaffLetterRequestApi,
} from "../../../api/staffLetters";
import { useData } from "../../../context/DataContext";
import { useToast } from "../../../context/ToastContext";
import { Badge } from "../../common/Badge";
import { ExportButton } from "../../common/ExportButton";
import { ConfirmModal } from "../../common/ConfirmModal";
import { LoadingSpinner } from "../../common/LoadingSpinner";
import { StaffFormModal } from "./StaffFormModal";
import { StaffProfileDrawer } from "./StaffProfileDrawerEnhanced";
import { StaffLetterModal } from "./Letters/StaffLetterModal";
import { validateSearchQuery } from "../../../utils/validation";
import { Pagination } from "../../common/Pagination";
import { SchoolPrintHeader } from "../../common/SchoolPrintHeader";
import { DocumentRequirementMasterModal } from "./DocumentRequirementMasterModal";
import {
  normalizeStaffType,
  getDepartmentOptions,
  getDesignationOptions,
  teachingDeptNames,
  nonTeachingDeptNames,
  teachingDesignationNames,
  nonTeachingDesignationNames,
} from "./staffFlowOptions";

import { useAuth } from "../../../context/AuthContext";
import { TeacherProfileView } from "./TeacherProfileView";
import { generateNextEmployeeId } from "../../../utils/idGenerator";

const StaffListRowAvatar: React.FC<{ st: Staff }> = ({ st }) => {
  const [imgErr, setImgErr] = useState(false);
  useEffect(() => {
    setImgErr(false);
  }, [st.avatar, st.id]);

  if (!imgErr && st.avatar) {
    return (
      <img
        src={st.avatar}
        alt=""
        onError={() => setImgErr(true)}
        className="w-9 h-9 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-slate-800"
      />
    );
  }

  return (
    <div className="w-9 h-9 rounded-xl bg-brand-100 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-black uppercase">
      {((st.firstName?.[0] || '') + (st.lastName?.[0] || '')).toUpperCase() || <User className="w-4 h-4 text-slate-400" />}
    </div>
  );
};

const formatMobileNeatly = (phoneStr: string = '') => {
  if (!phoneStr) return "N/A";
  const cleaned = phoneStr.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+91')) {
    const digits = cleaned.slice(3);
    if (digits.length === 10) {
      return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
    }
  } else if (cleaned.startsWith('91') && cleaned.length === 12) {
    const digits = cleaned.slice(2);
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  } else if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  return phoneStr;
};

export const StaffList: React.FC<{
  initialCategory?: string;
  onNavigate?: (module: string) => void;
}> = ({ initialCategory, onNavigate }) => {
  const { role, selectedBranch, hasPermission } = useAuth();
  const canCreateStaff = hasPermission("staff.directory.staff_list.create");
  const canEditStaff = hasPermission("staff.directory.staff_list.edit");
  const canDeleteStaff = hasPermission("staff.directory.staff_list.delete");
  const canExportStaff = hasPermission("staff.directory.staff_list.export");
  const canImportStaff = hasPermission("staff.directory.staff_list.import");
  const canApproveLetters = hasPermission("staff.letters.staff_letters.approve");

  const {
    staff = [],
    branches = [],
    addStaff,
    updateStaff,
    deleteStaff,
    subjects = [],
    departments = [],
    designations = [],
  } = useData();
  const { addToast } = useToast();

  const [activeCategory, setActiveCategory] = useState<string>(() => {
    return normalizeStaffType(initialCategory || "Teaching Staff");
  });

  useEffect(() => {
    if (initialCategory) {
      setActiveCategory(normalizeStaffType(initialCategory));
    }
  }, [initialCategory]);

  const [loading, setLoading] = useState<boolean>(true);
  const [tabLoading, setTabLoading] = useState<boolean>(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(false);
    }, 250);
    return () => clearTimeout(timer);
  }, []);

  const deptDropdownRef = useRef<HTMLDivElement>(null);
  const designationDropdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        deptDropdownRef.current &&
        !deptDropdownRef.current.contains(event.target as Node)
      ) {
        setDeptDropdownOpen(false);
      }
      if (
        designationDropdownRef.current &&
        !designationDropdownRef.current.contains(event.target as Node)
      ) {
        setDesignationDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Filters state
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState<string | undefined>(undefined);
  const [filterDept, setFilterDept] = useState("All");
  const [deptSearch, setDeptSearch] = useState("");
  const [deptDropdownOpen, setDeptDropdownOpen] = useState(false);
  const [filterDesignation, setFilterDesignation] = useState("All");
  const [designationSearch, setDesignationSearch] = useState("");
  const [designationDropdownOpen, setDesignationDropdownOpen] = useState(false);
  const [filterEmploymentType, setFilterEmploymentType] = useState("All");
  const [filterBranch, setFilterBranch] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [sortBy, setSortBy] = useState<"latest" | "oldest" | "nameAsc" | "nameDesc">("latest");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const applyIncomingDepartmentFilter = (rawDept: string) => {
    const deptName = rawDept.trim();
    if (!deptName) return;

    const deptLower = deptName.toLowerCase();
    const activeMatching = (staff || []).filter(
      (s) =>
        s.status !== "Inactive" &&
        (s.department || "").trim().toLowerCase() === deptLower,
    );

    const teachingMatches = activeMatching.filter(
      (s) => getStaffCategory(s) === "Teaching Staff",
    );
    const nonTeachingMatches = activeMatching.filter(
      (s) => getStaffCategory(s) === "Non-Teaching Staff",
    );

    let targetCategory: string;
    if (nonTeachingMatches.length > teachingMatches.length) {
      targetCategory = "Non-Teaching Staff";
    } else if (teachingMatches.length > 0) {
      targetCategory = "Teaching Staff";
    } else if (
      nonTeachingDeptNames.some((d) => d.trim().toLowerCase() === deptLower)
    ) {
      targetCategory = "Non-Teaching Staff";
    } else {
      targetCategory = "Teaching Staff";
    }

    const matchedRecord =
      (targetCategory === "Non-Teaching Staff"
        ? nonTeachingMatches[0]
        : teachingMatches[0]) || activeMatching[0];

    setActiveCategory(targetCategory);
    setFilterDept((matchedRecord?.department || deptName).trim());
    setFilterDesignation("All");
    setFilterStatus("All");
    setCurrentPage(1);
    setDeptDropdownOpen(false);
    setDeptSearch("");
  };

  useEffect(() => {
    try {
      const pendingDept = sessionStorage.getItem("staff_directory_filter_dept");
      if (pendingDept) {
        applyIncomingDepartmentFilter(pendingDept);
        if ((staff || []).length > 0) {
          sessionStorage.removeItem("staff_directory_filter_dept");
        }
      }
    } catch {}

    const handleDeptEvent = (e: Event) => {
      const dept = (e as CustomEvent<string>)?.detail;
      if (dept) {
        applyIncomingDepartmentFilter(dept);
        try {
          if ((staff || []).length > 0) {
            sessionStorage.removeItem("staff_directory_filter_dept");
          }
        } catch {}
      }
    };
    window.addEventListener("staff_directory_filter_dept", handleDeptEvent);
    return () =>
      window.removeEventListener("staff_directory_filter_dept", handleDeptEvent);
  }, [staff]);

  const handleSearchChange = (val: string) => {
    const clamped = val.slice(0, 30);
    setQuery(clamped);
    setCurrentPage(1);
    if (!clamped.trim()) {
      setSearchError(undefined);
    } else {
      const res = validateSearchQuery(clamped, 30);
      setSearchError(res.isValid ? undefined : (res.error || "Enter a valid search term."));
    }
  };

  const handleClearSearch = () => {
    setQuery("");
    setSearchError(undefined);
    setCurrentPage(1);
  };

  // Modals state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [staffToEdit, setStaffToEdit] = useState<Staff | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [letterStaffTarget, setLetterStaffTarget] = useState<Staff | null>(null);
  const [letterInitialType, setLetterInitialType] = useState<StaffLetterType>("offer");

  // Staff Letter Requests State
  const [staffRequests, setStaffRequests] = useState<StaffLetterRequest[]>([]);

  const fetchAllStaffRequests = async () => {
    try {
      const res = await fetchStaffLetterRequestsApi();
      if (Array.isArray(res?.data)) {
        setStaffRequests(res.data);
      }
    } catch (err) {
      console.warn("Could not fetch staff letter requests:", err);
    }
  };

  useEffect(() => {
    fetchAllStaffRequests();
    window.addEventListener("staff_requests_updated", fetchAllStaffRequests);
    return () => window.removeEventListener("staff_requests_updated", fetchAllStaffRequests);
  }, []);

  const handleGenerateLetterForRequest = (req: StaffLetterRequest) => {
    const matched = (staff || []).find(
      (s) =>
        (req.staffId && s.id === req.staffId) ||
        (req.staffEmpId && (s.empId === req.staffEmpId || (s as any).employeeId === req.staffEmpId))
    );

    const targetStaff = matched || {
      id: req.staffId || "",
      empId: req.staffEmpId || "",
      firstName: req.staffName.split(" ")[0] || "Staff",
      lastName: req.staffName.split(" ").slice(1).join(" ") || "",
      department: req.department,
      designation: req.designation,
      branch: req.branch || selectedBranch || "",
      email: "",
      phone: "",
      role: req.designation,
      status: "Active"
    };

    setLetterInitialType(req.requestType as StaffLetterType);
    setLetterStaffTarget(targetStaff as Staff);
  };
  const [staffToDelete, setStaffToDelete] = useState<Staff | null>(null);
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{ staff: Staff; nextStatus: "Active" | "Inactive" | "Resigned" } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isRuleMasterOpen, setIsRuleMasterOpen] = useState(false);

  // Bulk upload modal state
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Helper to categorize staff dynamically for backward compatibility
  const getStaffCategory = (s: Staff): string => {
    return normalizeStaffType(
      s.employeeCategory ||
        (s.role === "Teacher" ? "Teaching Staff" : "Non-Teaching Staff"),
    );
  };

  const getCategoryLabel = (category: string) => normalizeStaffType(category);

  const getProfileStatus = (s: Staff) => {
    if (s.profileStatus) return s.profileStatus;
    return s.currentAddress ||
      s.residentialAddress ||
      s.permanentAddress ||
      s.bankDetails?.accountNumber ||
      s.documents?.length
      ? "Completed"
      : "Incomplete";
  };

  const openStaffRegistration = () => {
    try {
      sessionStorage.removeItem("staff-registration-category");
    } catch {
      // Ignore storage failures and keep navigation working.
    }
    try {
      delete (window as any).staffRegistrationCategory;
    } catch {
      // Ignore
    }

    if (onNavigate) {
      onNavigate("staff-add");
      return;
    }

    setStaffToEdit(null);
    setIsAddOpen(true);
  };

  const categoryStaffList = (staff || []).filter(
    (s) => getStaffCategory(s) === activeCategory,
  );

  // Apply filters
  const filtered = categoryStaffList.filter((s) => {
    if (searchError) return false;
    const q = query.toLowerCase().trim();
    const nameMatch =
      !q ||
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
      (s.empId || '').toLowerCase().includes(q) ||
      (s.department || '').toLowerCase().includes(q) ||
      (s.designation || '').toLowerCase().includes(q);
    const deptMatch =
      filterDept === "All" ||
      (s.department || "").trim().toLowerCase() === filterDept.trim().toLowerCase();

    const desigMatch =
      filterDesignation === "All" || s.designation === filterDesignation;

    const empTypeMatch =
      filterEmploymentType === "All" ||
      (s.employmentType || "Full-Time").toLowerCase() ===
        filterEmploymentType.toLowerCase();

    const effectiveBranch = (filterBranch && filterBranch !== "All") ? filterBranch : selectedBranch;
    const effB = (effectiveBranch || "").trim().toLowerCase();
    const effBBase = effB.replace(/ branch| campus/gi, "").trim();
    const sB = (s.branch || "").trim().toLowerCase();
    const branchMatch =
      !effectiveBranch ||
      effectiveBranch === "All" ||
      effectiveBranch === "All Branches" ||
      effectiveBranch === "All Campuses" ||
      !sB ||
      sB === effB ||
      sB === effBBase ||
      (effBBase.length > 0 && sB.includes(effBBase)) ||
      (sB.length > 0 && effB.includes(sB));

    const statusMatch =
      filterStatus === "All" || s.status === filterStatus;

    return (
      nameMatch &&
      deptMatch &&
      desigMatch &&
      empTypeMatch &&
      branchMatch &&
      statusMatch
    );
  });

  const parseDate = (dStr: string) => {
    if (!dStr) return 0;
    if (dStr.includes('/')) {
      const parts = dStr.split('/');
      if (parts.length === 3) {
        return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`).getTime() || 0;
      }
    }
    return new Date(dStr).getTime() || 0;
  };

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "latest") {
      const d1 = parseDate(a.joiningDate);
      const d2 = parseDate(b.joiningDate);
      if (d1 !== d2) return d2 - d1;
      return (b.empId || "").localeCompare(a.empId || "", undefined, { numeric: true });
    }
    if (sortBy === "oldest") {
      const d1 = parseDate(a.joiningDate);
      const d2 = parseDate(b.joiningDate);
      if (d1 !== d2) return d1 - d2;
      return (a.empId || "").localeCompare(b.empId || "", undefined, { numeric: true });
    }
    if (sortBy === "nameAsc") {
      const nameA = `${a.firstName || ""} ${a.lastName || ""}`.trim().toLowerCase();
      const nameB = `${b.firstName || ""} ${b.lastName || ""}`.trim().toLowerCase();
      return nameA.localeCompare(nameB);
    }
    if (sortBy === "nameDesc") {
      const nameA = `${a.firstName || ""} ${a.lastName || ""}`.trim().toLowerCase();
      const nameB = `${b.firstName || ""} ${b.lastName || ""}`.trim().toLowerCase();
      return nameB.localeCompare(nameA);
    }
    return 0;
  });

  const totalPages = Math.ceil(sorted.length / pageSize) || 1;
  const paginated = sorted.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const toggleStatus = (s: Staff) => {
    const nextStatus = s.status === "Active" ? "Inactive" : "Active";
    updateStaff(s.id, { status: nextStatus as any });
    addToast("info", "Status Updated", `${s.firstName} is now ${nextStatus}`);
  };

  const handleExportStaffExcel = async () => {
    if (isExporting) return;
    setIsExporting(true);

    setTimeout(async () => {
      try {
        const XLSX = await import("xlsx");
        const workbook = XLSX.utils.book_new();

        // Helper to sanitize cell values to prevent breaking Excel's 32,767 character limit
        const cleanExcelCell = (val: any, fieldKey?: string): string | number => {
          if (val === null || val === undefined) return "";
          if (typeof val === "number") {
            if (fieldKey && /phone|mobile|aadhaar|account|pin|ifsc|pan/i.test(fieldKey)) {
              return String(val);
            }
            return val;
          }
          let str = typeof val === "object" ? JSON.stringify(val) : String(val).trim();
          // Remove raw base64 data URLs to prevent Excel cell overflow
          if (str.startsWith("data:")) {
            return "[Uploaded Attachment in System]";
          }
          // Excel hard cell limit is 32,767 characters
          if (str.length > 32000) {
            return str.slice(0, 32000) + "...";
          }
          return str;
        };

        const sanitizeSheetData = (data: Record<string, any>[]): Record<string, any>[] => {
          return data.map((row) => {
            const cleanedRow: Record<string, any> = {};
            for (const key of Object.keys(row)) {
              cleanedRow[key] = cleanExcelCell(row[key], key);
            }
            return cleanedRow;
          });
        };

        // Helper to auto-fit column widths so text does not overlap or truncate
        const applyAutoColumnWidths = (ws: any, rows: Record<string, any>[]) => {
          if (!rows || rows.length === 0) return;
          const headers = Object.keys(rows[0] || {});
          const colWidths = headers.map((header) => {
            let maxLen = header.length;
            for (let i = 0; i < rows.length; i++) {
              const val = rows[i]?.[header];
              if (val !== null && val !== undefined) {
                const str = String(val);
                const lines = str.split(/\r?\n/);
                for (const line of lines) {
                  if (line.length > maxLen) {
                    maxLen = line.length;
                  }
                }
              }
            }
            // Auto width: comfortable padding, minimum 14 chars, max 50 chars
            return { wch: Math.min(Math.max(maxLen + 4, 14), 50) };
          });
          ws["!cols"] = colWidths;
        };

        // 1. Personal Details Sheet
        const personalData = filtered.map((st: any) => ({
          "Employee ID": st.empId || "",
          "Category": st.employeeCategory || "",
          "First Name": st.firstName || "",
          "Middle Name": st.middleName || "",
          "Last Name": st.lastName || "",
          "Email": st.email || "",
          "Phone": st.phone || st.mobileNumber || st.mobile || "",
          "Alternate Mobile": (() => {
            const raw = st.alternateMobile || st.alternateMobileNumber || st.alternatePhone || st.altMobile || "";
            if (!raw) return "";
            const str = String(raw).trim();
            const digits = str.replace(/\D/g, "");
            if (digits.length < 5) return "";
            return str;
          })(),
          "Gender": st.gender || "",
          "Date of Birth": st.dob || st.dateOfBirth || "",
          "Blood Group": st.bloodGroup || "",
          "Aadhaar Number": st.aadhaarNumber || "",
          "PAN Number": (() => {
            let pan = st.panNumber || st.pan || st.panNo || st.panCard || "";
            if (!pan && st.documents && Array.isArray(st.documents)) {
              const panDoc = st.documents.find((d: any) => {
                const t = (d.type || d.documentType || d.title || d.name || "").toLowerCase();
                return t.includes("pan");
              });
              if (panDoc) {
                pan = panDoc.documentNumber || panDoc.docNumber || "";
              }
            }
            return pan ? String(pan).toUpperCase().trim() : "";
          })(),
          "Present Address": st.presentAddress || st.residentialAddress || st.address || "",
          "Permanent Address": st.permanentAddress || "",
          "City": st.city || "",
          "State": st.state || "",
          "PIN Code": st.pinCode || "",
          "Department": st.department || "",
          "Designation": st.designation || "",
          "Joining Date": st.joiningDate || "",
          "Employment Type": st.employmentType || "",
          "Salary": typeof st.salary === "number" ? st.salary : (Number(st.salary) || 0),
          "Status": st.status || "Active"
        }));
        const cleanedPersonalData = sanitizeSheetData(personalData);
        const personalSheet = XLSX.utils.json_to_sheet(cleanedPersonalData);
        applyAutoColumnWidths(personalSheet, cleanedPersonalData);
        XLSX.utils.book_append_sheet(workbook, personalSheet, "Personal Details");

        // 2. Qualifications Sheet
        const qualificationsData: any[] = [];
        filtered.forEach((st) => {
          const qList = st.qualifications || [];
          qList.forEach((q: any) => {
            qualificationsData.push({
              "Employee ID": st.empId || "",
              "Employee Name": `${st.firstName || ""} ${st.lastName || ""}`.trim(),
              "Degree/Qualification": q.qualification || q.qualificationDegree || "",
              "Specialization": q.specialization || q.specializationSubject || "",
              "Institution": q.institution || q.institutionCollege || "",
              "Board/University": q.boardUniversity || "",
              "Passing Year": q.passingYear || "",
              "Percentage/CGPA": q.percentageCgpa || ""
            });
          });
        });
        // Fallback if empty
        if (qualificationsData.length === 0) {
          qualificationsData.push({
            "Employee ID": "N/A",
            "Employee Name": "N/A",
            "Degree/Qualification": "No qualifications recorded",
            "Specialization": "N/A",
            "Institution": "N/A",
            "Board/University": "N/A",
            "Passing Year": "N/A",
            "Percentage/CGPA": "N/A"
          });
        }
        const cleanedQualificationsData = sanitizeSheetData(qualificationsData);
        const qualificationsSheet = XLSX.utils.json_to_sheet(cleanedQualificationsData);
        applyAutoColumnWidths(qualificationsSheet, cleanedQualificationsData);
        XLSX.utils.book_append_sheet(workbook, qualificationsSheet, "Qualifications");

        // 3. Documents Sheet
        const documentsData: any[] = [];
        filtered.forEach((st) => {
          const docList = st.documents || [];
          docList.forEach((d: any) => {
            const rawUrl = d.fileUrl || d.url || "";
            const isBase64 = typeof rawUrl === "string" && rawUrl.startsWith("data:");
            const isHttp = typeof rawUrl === "string" && (rawUrl.startsWith("http://") || rawUrl.startsWith("https://"));

            documentsData.push({
              "Employee ID": st.empId || "",
              "Employee Name": `${st.firstName || ""} ${st.lastName || ""}`.trim(),
              "Document Title": d.title || d.documentTitle || d.docType || "",
              "Document Type": d.type || d.documentType || d.docType || "",
              "File Name": d.fileName || d.name || "",
              "File Size": d.fileSize || "",
              "Uploaded Date": d.uploadDate || d.uploadedDate || d.uploadedAt || "",
              "Attachment Status": isBase64
                ? "Uploaded (Attached in System)"
                : isHttp
                ? (rawUrl.length > 500 ? rawUrl.slice(0, 500) + "..." : rawUrl)
                : rawUrl
                ? "Uploaded"
                : "Not Uploaded"
            });
          });
        });
        if (documentsData.length === 0) {
          documentsData.push({
            "Employee ID": "N/A",
            "Employee Name": "N/A",
            "Document Title": "No documents uploaded",
            "Document Type": "N/A",
            "File Name": "N/A",
            "File Size": "N/A",
            "Uploaded Date": "N/A",
            "Attachment Status": "None"
          });
        }
        const cleanedDocumentsData = sanitizeSheetData(documentsData);
        const documentsSheet = XLSX.utils.json_to_sheet(cleanedDocumentsData);
        applyAutoColumnWidths(documentsSheet, cleanedDocumentsData);
        XLSX.utils.book_append_sheet(workbook, documentsSheet, "Documents");

        // 4. Bank Details Sheet
        const bankData = filtered.map((st) => {
          const bank = st.bankDetails || {};
          return {
            "Employee ID": st.empId || "",
            "Employee Name": `${st.firstName || ""} ${st.lastName || ""}`.trim(),
            "Account Holder Name": bank.accountHolderName || "",
            "Account Number": bank.accountNumber || "",
            "Bank Name": bank.bankName || "",
            "Branch": bank.branch || bank.branchName || "",
            "IFSC Code": bank.ifscCode || "",
            "UPI ID": bank.upiId || ""
          };
        });
        if (bankData.length === 0) {
          bankData.push({
            "Employee ID": "N/A",
            "Employee Name": "N/A",
            "Account Holder Name": "N/A",
            "Account Number": "N/A",
            "Bank Name": "N/A",
            "Branch": "N/A",
            "IFSC Code": "N/A",
            "UPI ID": "N/A"
          });
        }
        const cleanedBankData = sanitizeSheetData(bankData);
        const bankSheet = XLSX.utils.json_to_sheet(cleanedBankData);
        applyAutoColumnWidths(bankSheet, cleanedBankData);
        XLSX.utils.book_append_sheet(workbook, bankSheet, "Bank Details");

        // Write File
        XLSX.writeFile(workbook, `${activeCategory.toLowerCase()}_directory.xlsx`);
        addToast("success", "Export Successful", `Downloaded ${filtered.length} staff records as tabbed Excel file.`);
      } catch (err) {
        console.error(err);
        addToast("danger", "Export Failed", "Could not export staff data.");
      } finally {
        setIsExporting(false);
      }
    }, 600);
  };

  // Derive filter lists using getDepartmentOptions and getDesignationOptions
  const uniqueDepts = Array.from(
    new Set([
      ...getDepartmentOptions(activeCategory, departments),
      ...categoryStaffList.map((s) => s.department).filter(Boolean),
    ]),
  );
  const uniqueDesignations = Array.from(
    new Set([
      ...getDesignationOptions(activeCategory, "", designations),
      ...categoryStaffList.map((s) => s.designation).filter(Boolean),
    ]),
  );

  const handleTabChange = (cat: string) => {
    setActiveCategory(cat);
    setFilterDept("All");
    setFilterDesignation("All");
    setFilterStatus("All");
    setCurrentPage(1);
    setTabLoading(true);
    setTimeout(() => {
      setTabLoading(false);
    }, 200);
  };

  const openBulkModal = () => {
    setIsBulkModalOpen(true);
    setSelectedFile(null);
    setUploadProgress(0);
    setIsUploading(false);
  };

  const closeBulkModal = () => {
    if (isUploading) return;
    setIsBulkModalOpen(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      validateAndSetFile(file);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      validateAndSetFile(file);
    }
  };

  const validateAndSetFile = (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "xlsx" && ext !== "xls") {
      addToast("error", "Invalid File", "Only .xlsx and .xls Excel files are accepted.");
      return;
    }
    setSelectedFile(file);
    setUploadProgress(0);
  };

  const downloadTemplate = async () => {
    try {
      const XLSX = await import("xlsx");
      const sampleRow = {
        "empId": "EMP1001",
        "firstName": "John",
        "middleName": "Robert",
        "lastName": "Doe",
        "employeeCategory": activeCategory,
        "gender": "Male",
        "dob": "1990-05-15",
        "bloodGroup": "O+",
        "mobileNumber": "9876543210",
        "alternateMobileNumber": "9876543211",
        "email": "john.doe@school.com",
        "aadhaarNumber": "123456789012",
        "panNumber": "ABCDE1234F",
        "presentAddress": "123 Main Street",
        "permanentAddress": "123 Main Street",
        "city": "Hyderabad",
        "state": "Telangana",
        "pinCode": "500001",
        "branch": (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || (branches && (branches[0] as any)?.name) || "",
        "department": activeCategory === "Teaching Staff" ? "Mathematics" : "Administration",
        "designation": activeCategory === "Teaching Staff" ? "PGT Teacher" : "Administrator",
        "employmentType": "Full Time",
        "joiningDate": "2024-06-01"
      };
      const worksheet = XLSX.utils.json_to_sheet([sampleRow]);
      worksheet["!cols"] = Object.keys(sampleRow).map((k) => ({
        wch: Math.min(Math.max(k.length + 4, 16), 36),
      }));
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Template");
      XLSX.writeFile(workbook, "bulk_employee_template.xlsx");
      addToast("success", "Template Downloaded", "The Excel template has been downloaded.");
    } catch (err) {
      addToast("error", "Error", "Failed to generate template.");
    }
  };

  const handleUploadExecute = async () => {
    if (!selectedFile) return;
    setIsUploading(true);
    setUploadProgress(10);

    const interval = setInterval(() => {
      setUploadProgress(prev => {
        if (prev >= 90) {
          clearInterval(interval);
          return 90;
        }
        return prev + 20;
      });
    }, 150);

    try {
      const XLSX = await import("xlsx");
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const bstr = evt.target?.result;
          const workbook = XLSX.read(bstr, { type: "binary" });
          const sheetName = workbook.SheetNames[0];
          const sheet = workbook.Sheets[sheetName];
          const data = XLSX.utils.sheet_to_json(sheet) as any[];

          let count = 0;
          const currentBatchStaff = [...staff];
          data.forEach((row) => {
            if (row.firstName || row.lastName || row.applicantName) {
              const fName =
                row.firstName ||
                (row.applicantName
                  ? row.applicantName.split(" ")[0]
                  : "Unknown");
              const lName =
                row.lastName ||
                (row.applicantName
                  ? row.applicantName.split(" ").slice(1).join(" ")
                  : "Unknown");

              const rowCategory = row.employeeCategory || activeCategory;
              let rowEmpId = (row.empId || "").trim();
              const isDuplicate =
                rowEmpId &&
                currentBatchStaff.some(
                  (s) =>
                    (s.empId || (s as any).employeeId || "")
                      .trim()
                      .toLowerCase() === rowEmpId.toLowerCase(),
                );

              if (!rowEmpId || isDuplicate) {
                rowEmpId = generateNextEmployeeId(currentBatchStaff, rowCategory);
              }

              const newStaff: Omit<Staff, "id"> = {
                empId: rowEmpId,
                firstName: fName,
                middleName: row.middleName || "",
                lastName: lName,
                employeeCategory: rowCategory,
                gender: row.gender || "Male",
                dob: row.dob || "",
                phone: row.mobileNumber || row.phone || row.mobile || "",
                mobileNumber: row.mobileNumber || row.phone || row.mobile || "",
                alternateMobile: (() => {
                  const alt = row.alternateMobile || row.alternateMobileNumber || row.alternatePhone || "";
                  const digits = String(alt).replace(/\D/g, "");
                  return digits.length >= 5 ? String(alt).trim() : "";
                })(),
                alternateMobileNumber: row.alternateMobileNumber || "",
                email: row.email || "",
                aadhaarNumber: row.aadhaarNumber || "",
                panNumber: row.panNumber || row.pan || row.panNo || "",
                presentAddress: row.presentAddress || "",
                permanentAddress: row.permanentAddress || "",
                city: row.city || "",
                state: row.state || "",
                pinCode: row.pinCode || "",
                branch: row.branch || (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || (branches && (branches[0] as any)?.name) || "",
                department: row.department || "General",
                designation: row.designation || (rowCategory === "Teaching Staff" ? "Subject Teacher" : "Administrator"),
                employmentType: row.employmentType || "Full Time",
                joiningDate: row.joiningDate || "",
                role: (rowCategory === "Teaching Staff" || rowCategory === "Teacher") ? "Teacher" : "Staff",
                status: "Active",
                assignedClasses: [],
                assignedSubjects: [],
              } as unknown as Omit<Staff, "id">;
              const added = addStaff(newStaff);
              currentBatchStaff.push(added);
              count++;
            }
          });

          setUploadProgress(100);
          setTimeout(() => {
            addToast(
              "success",
              "Upload Complete",
              `Successfully imported ${count} ${getCategoryLabel(activeCategory)} records.`,
            );
            setIsBulkModalOpen(false);
            setSelectedFile(null);
            setIsUploading(false);
          }, 300);
        } catch (err) {
          clearInterval(interval);
          setIsUploading(false);
          console.error(err);
          addToast("error", "Upload Failed", "Failed to parse Excel file.");
        }
      };
      reader.readAsBinaryString(selectedFile);
    } catch (err) {
      clearInterval(interval);
      setIsUploading(false);
      addToast("error", "Error", "Failed to load excel parser.");
    }
  };

  if (role && role.toLowerCase() === "teacher") {
    return <TeacherProfileView />;
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Title Header (Hidden in Print) */}
      <div className="glass-card py-3 px-5 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs no-print">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" />{" "}
            {getCategoryLabel(activeCategory)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canImportStaff && (
            <button
              onClick={openBulkModal}
              className="px-4 py-2.5 rounded-2xl btn-glass-secondary text-slate-700 dark:text-slate-300 text-xs font-bold shadow-xs flex items-center gap-2 transition-all cursor-pointer active:scale-95"
            >
              <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" /> Upload Excel
            </button>
          )}
          {canExportStaff && (
            <button
              onClick={handleExportStaffExcel}
              disabled={isExporting}
              className="px-4 py-2.5 flex items-center gap-2 rounded-2xl text-xs font-bold btn-glass-pill text-emerald-600 dark:text-emerald-400 transition-all shadow-xs cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed active:scale-95"
              title="Download tabbed Excel directory report"
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isExporting ? "Downloading..." : "Download"}</span>
            </button>
          )}
          {canCreateStaff && (
            <button
              onClick={openStaffRegistration}
              className="px-5 py-2.5 rounded-2xl btn-glass-primary text-white text-xs font-bold shadow-lg flex items-center gap-2 transition-all cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" />
              Add Staff
            </button>
          )}
        </div>
      </div>

      {/* Top Segmented Tab Switches (Hidden in Print) */}
      <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl btn-glass-pill w-full sm:w-fit no-print">
        {[
          {
            key: "Teaching Staff",
            label: "Teaching Staff",
            icon: GraduationCap,
            count: (staff || []).filter(
              (s) => {
                if (getStaffCategory(s) !== "Teaching Staff") return false;
                if (!selectedBranch || !selectedBranch.trim()) return false;
                if (selectedBranch === "All" || selectedBranch === "All Branches" || selectedBranch === "All Campuses") return true;
                const selB = selectedBranch.trim().toLowerCase();
                const selBBase = selB.replace(/ branch| campus/gi, "").trim();
                const sB = (s.branch || "").trim().toLowerCase();
                return !sB || sB === selB || sB === selBBase || (selBBase.length > 0 && sB.includes(selBBase)) || (sB.length > 0 && selB.includes(sB));
              }
            ).length,
          },
          {
            key: "Non-Teaching Staff",
            label: "Non-Teaching Staff",
            icon: Briefcase,
            count: (staff || []).filter(
              (s) => {
                if (getStaffCategory(s) !== "Non-Teaching Staff") return false;
                if (!selectedBranch || !selectedBranch.trim()) return false;
                if (selectedBranch === "All" || selectedBranch === "All Branches" || selectedBranch === "All Campuses") return true;
                const selB = selectedBranch.trim().toLowerCase();
                const selBBase = selB.replace(/ branch| campus/gi, "").trim();
                const sB = (s.branch || "").trim().toLowerCase();
                return !sB || sB === selB || sB === selBBase || (selBBase.length > 0 && sB.includes(selBBase)) || (sB.length > 0 && selB.includes(sB));
              }
            ).length,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeCategory === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`flex-1 sm:flex-initial min-w-fit flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer active:scale-95 ${
                isActive
                  ? "bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-md font-black"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300' : 'bg-slate-200/60 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Advanced Filters Block (Hidden in Print) */}
      <div className={`glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm no-print relative ${deptDropdownOpen || designationDropdownOpen ? 'z-40' : 'z-20'}`}>
        <div className="flex flex-col md:flex-row flex-wrap items-start gap-3">
          {/* Query search */}
          <div className="flex-[2] min-w-[240px] w-full">
            <div className="relative flex items-center">
              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors z-10 ${searchError ? 'text-rose-500' : 'text-slate-400'}`} />
              <input
                type="text"
                maxLength={30}
                placeholder="Search by Staff ID, Name, Department, Designation..."
                value={query}
                onChange={(e) => handleSearchChange(e.target.value)}
                className={`w-full pl-8 ${query ? 'pr-8' : 'pr-3'} h-10 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border transition-all ${
                  searchError
                    ? 'border-rose-500 ring-1 ring-rose-500/20 text-rose-900 dark:text-rose-100 bg-rose-50/20 dark:bg-rose-950/20'
                    : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:border-brand-500'
                } outline-none font-medium`}
              />
              {query && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 z-10 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {searchError && (
              <p className="text-[11px] font-bold text-rose-500 flex items-center gap-1 mt-1.5 pl-1 animate-in fade-in duration-150">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{searchError}</span>
              </p>
            )}
          </div>

          {/* Department */}
          <div
            ref={deptDropdownRef}
            className={`relative flex-1 min-w-[140px] w-full ${deptDropdownOpen ? 'z-50' : 'z-10'}`}
          >
            <div
              className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 h-10 cursor-pointer"
              onClick={() => setDeptDropdownOpen(!deptDropdownOpen)}
            >
              <span className="text-xs text-slate-900 dark:text-white font-semibold flex-1 truncate">
                {filterDept === "All" ? "All Departments" : filterDept}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
            </div>

            {deptDropdownOpen && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden">
                <div className="p-2 border-b border-slate-100 dark:border-slate-700">
                  <input
                    type="text"
                    placeholder="Search departments..."
                    value={deptSearch}
                    onChange={(e) => setDeptSearch(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-900 dark:text-white"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
                <div className="max-h-[160px] overflow-y-auto py-1">
                  <div
                    className={`px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors ${filterDept === "All" ? "text-brand-600 font-bold bg-brand-50/50 dark:bg-brand-900/20" : "text-slate-700 dark:text-slate-300"}`}
                    onClick={() => {
                      setFilterDept("All");
                      setCurrentPage(1);
                      setDeptDropdownOpen(false);
                      setDeptSearch("");
                    }}
                  >
                    All Departments
                  </div>
                  {uniqueDepts
                    .filter((d) =>
                      d.toLowerCase().includes(deptSearch.toLowerCase()),
                    )
                    .map((dept) => (
                      <div
                        key={dept}
                        className={`px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors ${filterDept === dept ? "text-brand-600 font-bold bg-brand-50/50 dark:bg-brand-900/20" : "text-slate-700 dark:text-slate-300"}`}
                        onClick={() => {
                          setFilterDept(dept);
                          setCurrentPage(1);
                          setDeptDropdownOpen(false);
                          setDeptSearch("");
                        }}
                      >
                        <div className="font-semibold">{dept}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Code: {dept.substring(0, 3).toUpperCase()}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Designation */}
          <div
            ref={designationDropdownRef}
            className={`relative flex-1 min-w-[140px] w-full ${designationDropdownOpen ? 'z-50' : 'z-10'}`}
          >
            <div
              className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 h-10 cursor-pointer"
              onClick={() =>
                setDesignationDropdownOpen(!designationDropdownOpen)
              }
            >
              <span className="text-xs text-slate-900 dark:text-white font-semibold flex-1 truncate">
                {filterDesignation === "All"
                  ? "All Designations"
                  : filterDesignation}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
            </div>

            {designationDropdownOpen && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden">
                <div className="p-2 border-b border-slate-100 dark:border-slate-700">
                  <input
                    type="text"
                    placeholder="Search designations..."
                    value={designationSearch}
                    onChange={(e) => setDesignationSearch(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-900 dark:text-white"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
                <div className="max-h-[160px] overflow-y-auto py-1">
                  <div
                    className={`px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors ${filterDesignation === "All" ? "text-brand-600 font-bold bg-brand-50/50 dark:bg-brand-900/20" : "text-slate-700 dark:text-slate-300"}`}
                    onClick={() => {
                      setFilterDesignation("All");
                      setCurrentPage(1);
                      setDesignationDropdownOpen(false);
                      setDesignationSearch("");
                    }}
                  >
                    All Designations
                  </div>
                  {uniqueDesignations
                    .filter((d) =>
                      d
                        .toLowerCase()
                        .includes(designationSearch.toLowerCase()),
                    )
                    .map((desig) => (
                      <div
                        key={desig}
                        className={`px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors ${filterDesignation === desig ? "text-brand-600 font-bold bg-brand-50/50 dark:bg-brand-900/20" : "text-slate-700 dark:text-slate-300"}`}
                        onClick={() => {
                          setFilterDesignation(desig);
                          setCurrentPage(1);
                          setDesignationDropdownOpen(false);
                          setDesignationSearch("");
                        }}
                      >
                        {desig}
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Status */}
          <div className="flex-1 min-w-[140px] w-full">
            <div className="relative">
              <select
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-3 pr-10 h-10 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none appearance-none cursor-pointer"
              >
                <option value="All">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Resigned">Resigned</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Sort By */}
          <div className="flex-1 min-w-[140px] w-full">
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as any);
                  setCurrentPage(1);
                }}
                className="w-full pl-3 pr-10 h-10 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none appearance-none cursor-pointer"
              >
                <option value="latest">Sort: Latest</option>
                <option value="oldest">Sort: Oldest</option>
                <option value="nameAsc">Sort: Name (A-Z)</option>
                <option value="nameDesc">Sort: Name (Z-A)</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-650 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* Directory Table Grid */}
      <div id="printable-content" className="glass-card rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 print:p-0 print:border-none relative z-10">
        <SchoolPrintHeader
          title={`Faculty & Staff Directory${activeCategory ? ` - ${activeCategory}` : ''}`}
          subtitle={`Total Filtered Staff: ${sorted.length}`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                <th
                  className="md:sticky md:left-0 bg-slate-100 dark:bg-slate-800 md:z-20 py-3.5 px-4 text-center whitespace-nowrap md:w-[160px] md:min-w-[160px] md:max-w-[160px]"
                >
                  Employee ID
                </th>
                <th
                  className="md:sticky md:left-[160px] bg-slate-100 dark:bg-slate-800 md:z-20 py-3.5 px-4 text-center whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 md:shadow-[2px_0_5px_rgba(0,0,0,0.02)] dark:shadow-none"
                >
                  Employee Name
                </th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Department</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Designation</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Email</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Mobile</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">
                  Profile Status
                </th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
              {loading || tabLoading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center">
                    <LoadingSpinner text="Loading..." />
                  </td>
                </tr>
              ) : searchError ? (
                <tr>
                  <td colSpan={9} className="text-center py-10">
                    <div className="flex flex-col items-center justify-center gap-1.5 text-rose-500 dark:text-rose-400">
                      <AlertCircle className="w-5 h-5 text-rose-500" />
                      <p className="font-bold text-xs">{searchError}</p>
                      <p className="text-[11px] text-slate-400 font-normal">Please enter a valid search criteria.</p>
                    </div>
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-400">
                    No {activeCategory.toLowerCase()} records match search
                    filters.
                  </td>
                </tr>
              ) : (
                paginated.map((st) => {
                  const profileStatus = getProfileStatus(st);
                  const categoryLabel = getCategoryLabel(getStaffCategory(st));
                  return (
                    <tr
                      key={st.id}
                      className="group hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <td
                        className="md:sticky md:left-0 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 md:z-10 transition-colors py-3 px-4 font-bold text-brand-600 dark:text-brand-400 text-center whitespace-nowrap md:w-[160px] md:min-w-[160px] md:max-w-[160px]"
                      >
                        {st.empId}
                      </td>
                      <td
                        className="md:sticky md:left-[160px] bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 md:z-10 transition-colors py-3 px-4 border-r border-slate-200/80 dark:border-slate-800 md:shadow-[2px_0_5px_rgba(0,0,0,0.02)] dark:shadow-none text-center whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedStaff(st)}
                          className="text-center w-full"
                          title="Open staff profile"
                        >
                          <p className="font-bold text-slate-900 dark:text-white hover:text-brand-600 dark:hover:text-brand-400 transition-colors">
                            {st.firstName} {st.lastName}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {st.role === "Teacher"
                              ? "Teacher"
                              : st.role === "Staff"
                                ? "Non-Teaching Staff"
                                : st.role || "Non-Teaching Staff"}
                          </p>
                          {(() => {
                            const pendingReq = staffRequests.find(
                              (r) => r.status === "Pending" && (r.staffId === st.id || r.staffEmpId === st.empId)
                            );
                            if (!pendingReq) return null;
                            return (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 mt-1">
                                <Clock className="w-2.5 h-2.5" />
                                {pendingReq.requestType === 'relieving' ? 'Relieving Requested' : 'Experience Requested'}
                              </span>
                            );
                          })()}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center">{st.department || "N/A"}</td>
                      <td className="py-3 px-4 text-center font-semibold text-slate-600 dark:text-slate-300">
                        {st.designation || "N/A"}
                      </td>
                      <td className="py-3 px-4 text-center">{st.email || "N/A"}</td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">{formatMobileNeatly(st.phone || (st as any).mobileNumber || (st as any).mobile || '')}</td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex justify-center w-full">
                          <Badge
                            showDot={false}
                            variant={
                              (st.status || "").toLowerCase() === "active"
                                ? "success"
                                : (st.status || "").toLowerCase() === "inactive"
                                  ? "warning"
                                  : (st.status || "").toLowerCase() === "resigned"
                                    ? "danger"
                                    : "neutral"
                            }
                            size="sm"
                          >
                            {st.status}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex justify-center w-full">
                          <Badge
                            showDot={false}
                            variant={
                              profileStatus === "Completed"
                                ? "success"
                                : "warning"
                            }
                            size="sm"
                          >
                            {profileStatus}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setSelectedStaff(st)}
                            className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 active:scale-90 transition-transform cursor-pointer"
                            title={`View Profile Details - ${st.firstName} ${st.lastName}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEditStaff && (
                            <button
                              onClick={() => {
                                setStaffToEdit(st);
                                setIsAddOpen(true);
                              }}
                              className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-brand-600 active:scale-90 transition-transform cursor-pointer"
                              title={`Edit Basic Details - ${st.firstName} ${st.lastName}`}
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                          {canApproveLetters && (() => {
                            const pendingReq = staffRequests.find(
                              (r) => r.status === "Pending" && (r.staffId === st.id || r.staffEmpId === st.empId)
                            );
                            if (!pendingReq) return null;
                            return (
                              <button
                                onClick={() => handleGenerateLetterForRequest(pendingReq)}
                                className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center hover:bg-amber-600 active:scale-90 transition-transform cursor-pointer shadow-xs"
                                title={`Generate & Approve ${pendingReq.requestType === 'relieving' ? 'Relieving' : 'Experience'} Request`}
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                            );
                          })()}

                          {canEditStaff && (st.status === "Active" ? (
                            <>
                              <button
                                onClick={() => setStatusConfirmTarget({ staff: st, nextStatus: "Inactive" })}
                                className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-amber-600 dark:text-amber-400 active:scale-90 transition-transform cursor-pointer"
                                title={`Mark Inactive - ${st.firstName} ${st.lastName}`}
                              >
                                <UserX className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setStatusConfirmTarget({ staff: st, nextStatus: "Resigned" })}
                                className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-rose-500 hover:text-rose-600 active:scale-90 transition-transform cursor-pointer"
                                title={`Mark Resigned - ${st.firstName} ${st.lastName}`}
                              >
                                <UserMinus className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => setStatusConfirmTarget({ staff: st, nextStatus: "Active" })}
                              className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-emerald-600 dark:text-emerald-400 active:scale-90 transition-transform cursor-pointer"
                              title={`Mark Active - ${st.firstName} ${st.lastName}`}
                            >
                              <UserCheck className="w-4 h-4" />
                            </button>
                          ))}

                          {canDeleteStaff && (
                            <button
                              onClick={() => setStaffToDelete(st)}
                              className="w-8 h-8 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/25 flex items-center justify-center active:scale-90 transition-all cursor-pointer shadow-2xs hover:shadow-rose-500/10"
                              title={`Delete Record - ${st.firstName} ${st.lastName}`}
                            >
                              <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400 stroke-[2.2]" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination bar */}
        {filtered.length > 0 && (
          <div className="px-4 pb-3">
            <Pagination
              currentPage={currentPage}
              totalItems={filtered.length}
              itemsPerPage={pageSize}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(n) => { setPageSize(n); setCurrentPage(1); }}
              label="employees"
            />
          </div>
        )}
      </div>

      <StaffFormModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        staffToEdit={staffToEdit}
        defaultCategory=""
      />

      <StaffProfileDrawer
        staff={selectedStaff}
        isOpen={!!selectedStaff}
        onClose={() => setSelectedStaff(null)}
      />

      {letterStaffTarget && (
        <StaffLetterModal
          staff={letterStaffTarget}
          isOpen={!!letterStaffTarget}
          onClose={() => {
            setLetterStaffTarget(null);
            fetchAllStaffRequests();
          }}
          onNavigate={onNavigate}
          initialType={letterInitialType}
        />
      )}

      <ConfirmModal
        isOpen={!!staffToDelete}
        title="Delete Employee Record"
        message={`Are you sure you want to remove ${staffToDelete?.firstName} ${staffToDelete?.lastName} from registry?`}
        onConfirm={() => {
          if (staffToDelete) {
            deleteStaff(staffToDelete.id);
            addToast("success", "Employee deleted");
            setStaffToDelete(null);
          }
        }}
        onCancel={() => setStaffToDelete(null)}
      />

      <ConfirmModal
        isOpen={!!statusConfirmTarget}
        title={`Change Status to ${statusConfirmTarget?.nextStatus}`}
        message={`Are you sure you want to change the status of ${statusConfirmTarget?.staff?.firstName} ${statusConfirmTarget?.staff?.lastName} to ${statusConfirmTarget?.nextStatus}?`}
        onConfirm={() => {
          if (statusConfirmTarget) {
            const { staff: s, nextStatus } = statusConfirmTarget;
            updateStaff(s.id, { status: nextStatus });
            addToast("success", "Status Updated", `${s.firstName} is now ${nextStatus}`);
            setStatusConfirmTarget(null);
          }
        }}
        onCancel={() => setStatusConfirmTarget(null)}
      />

      <DocumentRequirementMasterModal
        isOpen={isRuleMasterOpen}
        onClose={() => setIsRuleMasterOpen(false)}
      />

      {isBulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-6 shadow-2xl animate-in zoom-in-95 duration-200 space-y-5">
            {/* Close Button */}
            <button
              onClick={closeBulkModal}
              className="absolute right-4 top-4 p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors border border-slate-200/60 dark:border-slate-800"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Header */}
            <div className="space-y-1">
              <h3 className="text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">Bulk Upload Employees</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload a single Excel file to add or update employees in one enterprise-ready flow.
              </p>
            </div>

            {/* Download Template Button */}
            <div>
              <button
                onClick={downloadTemplate}
                className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold shadow-md flex items-center gap-2 transition-all"
              >
                <Download className="w-4 h-4" /> Download Template
              </button>
            </div>

            {/* Drag & Drop Zone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center gap-3 transition-colors ${
                isDragging
                  ? "border-brand-500 bg-brand-50/30 dark:bg-brand-950/20"
                  : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30"
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-brand-600 to-sky-400 flex items-center justify-center text-white shadow-lg shadow-brand-500/20">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div className="text-center space-y-1">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Drag and drop your Excel file here
                </p>
                <p className="text-[10px] text-slate-400">
                  Only `.xlsx` and `.xls` files are accepted.
                </p>
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all"
              >
                Choose File
              </button>
              <input
                type="file"
                ref={fileInputRef}
                accept=".xlsx, .xls"
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>

            {/* Selected File Details */}
            <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300 truncate max-w-[240px]">
                    {selectedFile ? selectedFile.name : "No file selected yet"}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {selectedFile ? `${(selectedFile.size / 1024).toFixed(1)} KB` : "Select an Excel file to continue"}
                  </p>
                </div>
              </div>
              <span className="text-[9px] font-black tracking-wider text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-1 rounded-lg">
                XLSX
              </span>
            </div>

            {/* Upload Progress */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Upload progress</span>
                <span className="text-brand-600">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-brand-600 rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={closeBulkModal}
                disabled={isUploading}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-900 transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleUploadExecute}
                disabled={!selectedFile || isUploading}
                className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 disabled:bg-slate-100 dark:disabled:bg-slate-900 text-white disabled:text-slate-400 text-xs font-bold shadow-lg shadow-brand-500/20 disabled:shadow-none flex items-center gap-2 transition-all disabled:cursor-not-allowed"
              >
                Upload Employees
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default StaffList;
