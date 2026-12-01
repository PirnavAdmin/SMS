import React, { useState, useEffect } from "react";
import { X, CheckCircle2, Users, Edit3 } from "lucide-react";
import { Staff } from "../../../types";
import { useData } from "../../../context/DataContext";
import { useToast } from "../../../context/ToastContext";
import { useAuth } from "../../../context/AuthContext";
import { Badge } from "../../common/Badge";
import {
  BasicStaffFormState,
  buildBasicStaffCreatePayload,
  buildBasicStaffUpdatePayload,
  defaultBasicStaffFormState,
  getNextEmployeeId,
  getDepartmentOptions,
  getDesignationOptions,
  normalizeStaffType,
} from "./staffFlowOptions";
import { BasicStaffFormFields } from "./BasicStaffFormFields";
import { validateEmail, validate10DigitPhone } from "../../../utils/validation";

interface StaffFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffToEdit?: Staff | null;
  defaultCategory?: string;
  initialStep?: number;
  canEditEmployment?: boolean;
}

export const StaffFormModal: React.FC<StaffFormModalProps> = ({
  isOpen,
  onClose,
  staffToEdit,
  defaultCategory = "",
  initialStep = 1,
  canEditEmployment: propCanEditEmployment,
}) => {
  const { staff, addStaff, updateStaff, departments, designations, fetchDesignations, fetchDepartments } = useData();
  const { selectedBranch, user } = useAuth();
  const { addToast } = useToast();

  const userRole = (user?.role || '').toLowerCase();
  const isAdmin = userRole.includes('admin') || userRole.includes('super');
  const canEditEmployment = propCanEditEmployment !== undefined ? propCanEditEmployment : isAdmin;

  const resolvedInitialStep = !canEditEmployment && initialStep === 2 ? 1 : (initialStep || 1);
  const [activeStep, setActiveStep] = useState<number>(resolvedInitialStep);

  useEffect(() => {
    if (isOpen) {
      setActiveStep(!canEditEmployment && initialStep === 2 ? 1 : (initialStep || 1));
    }
  }, [isOpen, initialStep, canEditEmployment]);

  const [form, setForm] = useState<BasicStaffFormState>(() => {
    const initialCategory = staffToEdit ? normalizeStaffType(staffToEdit.employeeCategory) : "";
    return {
      ...defaultBasicStaffFormState(initialCategory),
      branch: staffToEdit ? (staffToEdit.branch || "") : "",
      empId: staffToEdit ? (staffToEdit.empId || "") : "",
    };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    fetchDesignations?.();
    fetchDepartments?.();

    if (staffToEdit) {
      const normalizedCat = normalizeStaffType(staffToEdit.employeeCategory);
      setForm({
        ...defaultBasicStaffFormState(normalizedCat),
        employeeCategory: normalizedCat,
        empId: staffToEdit.empId || "",
        firstName:
          staffToEdit.firstName ||
          (staffToEdit.name ? staffToEdit.name.split(" ")[0] : "") ||
          "",
        middleName: "",
        lastName:
          staffToEdit.lastName ||
          (staffToEdit.name
            ? staffToEdit.name.split(" ").slice(1).join(" ")
            : "") ||
          "",
        gender: (staffToEdit.gender as any) || "",
        dob: staffToEdit.dob || "",
        bloodGroup: staffToEdit.bloodGroup || "",
        mobileNumber: staffToEdit.phone || "",
        alternateMobileNumber: staffToEdit.alternateMobile || "",
        email: staffToEdit.email || "",
        photoUrl: staffToEdit.avatar || "",
        aadhaarNumber: staffToEdit.aadhaarNumber || "",
        panNumber: staffToEdit.panNumber || "",
        presentAddress: staffToEdit.presentAddress || staffToEdit.address || "",
        permanentAddress: staffToEdit.permanentAddress || staffToEdit.address || "",
        sameAsPresentAddress: !staffToEdit.permanentAddress || (staffToEdit.presentAddress === staffToEdit.permanentAddress),
        city: staffToEdit.city || "",
        state: staffToEdit.state || "",
        pinCode: staffToEdit.pinCode || "",
        country: staffToEdit.country || "",
        branch: staffToEdit.branch || "",
        department: staffToEdit.department || "",
        designation: staffToEdit.designation || "",
        joiningDate:
          staffToEdit.joiningDate || new Date().toISOString().split("T")[0],
        employmentType: staffToEdit.employmentType || "",
        reportingManager: "",
        salaryStructureId: staffToEdit.salaryStructureId ? String(staffToEdit.salaryStructureId) : "",
        salaryStructureName: staffToEdit.salaryStructureName || "",
        status: staffToEdit.status || "Active",
        academicYear: "",
        assignedClasses: staffToEdit.assignedClasses || [],
        assignedSections: [],
        assignedSubjects: staffToEdit.assignedSubjects || [],
        isClassTeacher: staffToEdit.isClassTeacherEligible ? "Yes" : "No",
        qualifications: (staffToEdit.qualifications || []).map((q: any) => ({
          id: q.id || `QUAL-${Date.now()}-${Math.random()}`,
          qualification: q.qualification || q.highestQualification || "",
          specialization: q.specialization || "",
          institution: q.institution || q.university || "",
          boardUniversity: q.boardUniversity || q.university || "",
          passingYear: q.passingYear || q.year || "",
          percentageCgpa: q.percentageCgpa || q.percentage || ""
        })),
        experiences: (staffToEdit.experienceRecords || []).map((e: any) => ({
          id: e.id || `EXP-${Date.now()}-${Math.random()}`,
          previousOrganization: e.previousOrganization || e.organization || e.previousSchool || "",
          designation: e.designation || "",
          fromDate: e.fromDate || e.joiningDate || "",
          toDate: e.toDate || e.relievingDate || "",
          totalExperience: e.totalExperience || "0 Years 0 Months",
          reasonForLeaving: e.reasonForLeaving || ""
        })),
        documents: (staffToEdit.documents || []).map((d: any) => ({
          id: d.id || `DOC-${Date.now()}-${Math.random()}`,
          docType: d.docType || d.type || d.documentType || "",
          fileName: d.fileName || d.title || d.name || "",
          fileUrl: d.fileUrl || "",
          fileSize: d.fileSize || d.size || "",
          uploadedAt: d.uploadedAt || d.uploadedDate || d.uploadDate || ""
        })),
      });
    } else {
      setForm({
        ...defaultBasicStaffFormState(""),
        branch: "",
        empId: "",
      });
    }

    setErrors({});
  }, [isOpen, staffToEdit, defaultCategory, staff, selectedBranch]);

  const handleChange = (field: keyof BasicStaffFormState, value: any) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleCategoryChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      employeeCategory: value,
      department: "",
      designation: "",
      empId: staffToEdit ? prev.empId : (value ? getNextEmployeeId(staff, value) : ""),
    }));
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    const require = (key: string, condition: boolean, message: string) => {
      if (!condition) nextErrors[key] = message;
    };

    require("employeeCategory", !!form.employeeCategory, "Staff Type is required.");
    require("firstName", !!form.firstName.trim(), "First name is required.");
    require("lastName", !!form.lastName.trim(), "Last name is required.");
    require("gender", !!form.gender, "Gender is required.");
    require("dob", !!form.dob.trim(), "Date of Birth is required.");
    require("bloodGroup", !!form.bloodGroup, "Blood Group is required.");
    require("mobileNumber", !!form.mobileNumber.trim(), "Mobile number is required.");
    if (form.mobileNumber.trim()) {
      const parts = form.mobileNumber.split("-");
      const cc = parts.length > 1 ? parts[0] : "+91";
      const localPart = (parts.length > 1 ? parts.slice(1).join("") : parts[0]).replace(/\D/g, "");
      if (cc === "+91") {
        const phoneRes = validate10DigitPhone(localPart);
        if (!phoneRes.isValid && phoneRes.error) {
          nextErrors.mobileNumber = phoneRes.error;
        }
      } else {
        if (localPart.length < 6 || localPart.length > 15) {
          nextErrors.mobileNumber = "Enter a valid mobile number (6 to 15 digits).";
        }
      }
    }

    if (form.alternateMobileNumber?.trim()) {
      const parts = form.alternateMobileNumber.split("-");
      const cc = parts.length > 1 ? parts[0] : "+91";
      const localPart = (parts.length > 1 ? parts.slice(1).join("") : parts[0]).replace(/\D/g, "");
      if (localPart) {
        if (cc === "+91") {
          const phoneRes = validate10DigitPhone(localPart);
          if (!phoneRes.isValid && phoneRes.error) {
            nextErrors.alternateMobileNumber = phoneRes.error;
          }
        } else {
          if (localPart.length < 6 || localPart.length > 15) {
            nextErrors.alternateMobileNumber = "Enter a valid alternate mobile number (6 to 15 digits).";
          }
        }
      }
    }
    require("branch", !!form.branch.trim(), "Branch is required.");
    require("department", !!form.department.trim(), "Department is required.");
    require("designation", !!form.designation.trim(), "Designation is required.");
    require("joiningDate", !!form.joiningDate.trim(), "Joining date is required.");
    require("employmentType", !!form.employmentType.trim(), "Employment type is required.");
    require("presentAddress", !!form.presentAddress.trim(), "Present Address is required.");
    if (!form.sameAsPresentAddress) {
      require("permanentAddress", !!form.permanentAddress.trim(), "Permanent Address is required.");
    }
    require("city", !!form.city.trim(), "City is required.");
    require("state", !!form.state.trim(), "State is required.");
    require("pinCode", !!form.pinCode.trim(), "PIN Code is required.");
    require("country", !!form.country.trim(), "Country is required.");

    if (form.pinCode.trim() && !/^\d{6}$/.test(form.pinCode.trim())) {
      nextErrors.pinCode = "PIN Code must be exactly 6 digits.";
    }

    require("aadhaarNumber", !!form.aadhaarNumber?.trim(), "Aadhaar Number is required.");
    if (form.aadhaarNumber?.trim() && !/^\d{12}$/.test(form.aadhaarNumber.trim())) {
      nextErrors.aadhaarNumber = "Aadhaar Number must be exactly 12 digits.";
    }

    // PAN Number is optional now
    if (form.panNumber?.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.panNumber.trim().toUpperCase())) {
      nextErrors.panNumber = "Invalid PAN Number format (e.g. ABCDE1234F).";
    }

    // Email format check
    require("email", !!form.email.trim(), "Email address is required.");
    if (form.email.trim()) {
      const emailRes = validateEmail(form.email.trim(), true);
      if (!emailRes.isValid && emailRes.error) {
        nextErrors.email = emailRes.error;
      }
    }

    const isEditingSelf = (s: any) => {
      if (!staffToEdit) return false;
      const editId = String(staffToEdit.id || '').trim();
      const sId = String(s.id || '').trim();
      return !!(editId && sId && editId === sId);
    };

    // Duplicate Employee ID Check
    require("empId", !!form.empId?.trim(), "Employee ID is required.");
    if (form.empId?.trim()) {
      const trimmedEmpId = form.empId.trim().toLowerCase();
      const isDuplicateEmpId = staff.some((s) => {
        if (isEditingSelf(s)) return false;
        const sEmpId = String(s.empId || (s as any).employeeId || '').toLowerCase().trim();
        return sEmpId === trimmedEmpId;
      });
      if (isDuplicateEmpId) {
        nextErrors.empId = "Employee ID already exists. Please use a unique Employee ID.";
      }
    }

    // Duplicate Email Check
    if (form.email.trim()) {
      const trimmedEmail = form.email.trim().toLowerCase();
      const isDuplicateEmail = staff.some((s) => {
        if (isEditingSelf(s)) return false;
        const sEmail = String(s.email || '').toLowerCase().trim();
        return sEmail === trimmedEmail;
      });
      if (isDuplicateEmail) {
        nextErrors.email = "Email address is already registered.";
      }
    }

    // Duplicate Mobile Check
    const cleanMobile = form.mobileNumber.replace(/\D/g, "");
    if (cleanMobile) {
      const isDuplicateMobile = staff.some((s) => {
        if (isEditingSelf(s)) return false;
        const sPhone = String(s.phone || (s as any).mobileNumber || '').replace(/\D/g, "");
        return sPhone === cleanMobile;
      });
      if (isDuplicateMobile) {
        nextErrors.mobileNumber = "Mobile number is already registered.";
      }
    }

    // Validate department & designation against staff type & department only if user has access to edit employment
    if (canEditEmployment) {
      const allowedDepts = getDepartmentOptions(
        form.employeeCategory,
        departments,
      );
      const allowedDesignations = getDesignationOptions(
        form.employeeCategory,
        form.department,
        designations,
      );

      if (form.department && !allowedDepts.includes(form.department)) {
        nextErrors.department = `"${form.department}" is not a valid department for ${form.employeeCategory}.`;
      }

      if (form.designation && !allowedDesignations.includes(form.designation)) {
        nextErrors.designation = `"${form.designation}" is not a valid designation for ${form.department || form.employeeCategory}.`;
      }
    }

    console.log("Full Submission Validation Errors:", nextErrors);
    setErrors(nextErrors);
    return nextErrors;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validate();
    const errorKeys = Object.keys(validationErrors);
    if (errorKeys.length > 0) {
      const firstErrorMsg = validationErrors[errorKeys[0]];
      addToast(
        "warning",
        "Please complete required fields",
        firstErrorMsg || "Check missing or invalid entries.",
      );
      return;
    }

    setSubmitting(true);

    const isTeaching = normalizeStaffType(form.employeeCategory) === 'Teaching Staff';
    let duplicateConflict: any = null;
    if (isTeaching && form.designation && form.assignedSubjects && form.assignedSubjects.length > 0 && form.assignedClasses && form.assignedClasses.length > 0) {
      duplicateConflict = staff.find(s => {
        if (staffToEdit && String(s.id).trim() === String(staffToEdit.id).trim()) return false;
        const category = s.employeeCategory || s.role || '';
        const isTeachingStaff = category === 'Teacher' || category === 'Teaching Staff';
        if (!isTeachingStaff) return false;
        if (s.designation?.trim().toLowerCase() !== form.designation.trim().toLowerCase()) return false;
        
        const otherSubjects = s.assignedSubjects || [];
        const hasCommonSubject = (form.assignedSubjects || []).some(subj => 
          otherSubjects.some(os => os.trim().toLowerCase() === subj.trim().toLowerCase())
        );
        if (!hasCommonSubject) return false;

        const otherClasses = s.assignedClasses || [];
        return (form.assignedClasses || []).some(cls =>
          otherClasses.some(oc => oc.trim().toLowerCase() === cls.trim().toLowerCase())
        );
      });
    }

    if (staffToEdit) {
      updateStaff(staffToEdit.id, buildBasicStaffUpdatePayload(form));
      addToast(
        "success",
        "Employee updated",
        "Staff details were saved successfully.",
      );
    } else {
      const added = addStaff(buildBasicStaffCreatePayload(form));
      addToast(
        "success",
        "Employee created",
        `${added.firstName} ${added.lastName} has been added to the directory.`,
      );
    }

    if (duplicateConflict) {
      addToast(
        "warning",
        "Workload Conflict Detected",
        `${duplicateConflict.name || `${duplicateConflict.firstName} ${duplicateConflict.lastName}`} also teaches this subject as a ${duplicateConflict.designation}.`
      );
    }

    setSubmitting(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-5xl max-h-[94vh] overflow-hidden rounded-[24px] border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl flex flex-col my-auto">
        <div className="border-b border-slate-100 dark:border-slate-800 px-4 py-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="info" size="sm">
                  Staff ERP
                </Badge>
                <span className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-400">
                  {staffToEdit ? "Edit Record" : "5-Section Add Staff Wizard"}
                </span>
              </div>
              <h2 className="mt-1 text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {staffToEdit ? "Edit Staff Details" : "Add New Staff"}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200 hover:bg-slate-200 transition"
            >
              <X className="h-4 w-4" /> Close
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 space-y-4"
        >
          <BasicStaffFormFields
            value={form}
            errors={errors}
            onChange={handleChange}
            onCategoryChange={handleCategoryChange}
            employeeIdReadOnly={!canEditEmployment || Boolean(staffToEdit)}
            compact
            isSubmitting={submitting}
            onCancel={onClose}
            staffToEdit={staffToEdit}
            activeStep={activeStep}
            onStepChange={setActiveStep}
            canEditEmployment={canEditEmployment}
          />
        </form>
      </div>
    </div>
  );
};

