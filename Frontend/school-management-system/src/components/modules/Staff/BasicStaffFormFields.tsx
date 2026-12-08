// @ts-nocheck
import React, { useState } from 'react';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { fetchBranchesApi } from '../../../api/settings';
import {
  BasicStaffFormState,
  branchOptions,
  staffTypeOptions,
  getDepartmentOptions,
  getDepartmentSelectOptions,
  getDesignationOptions,
  getEmployeeCategoryLabel,
  normalizeStaffType,
  StaffType,
  StaffQualificationItem,
  StaffExperienceItem,
  StaffUploadedDocItem,
  calculateExperienceYearsMonths
} from './staffFlowOptions';
import {
  User, Briefcase, GraduationCap, Award, Upload, Plus, Trash2, Edit2, CheckCircle2,
  FileText, Eye, Download, RefreshCw, X, ShieldCheck, MapPin, Building2, Check, UploadCloud, ChevronDown, AlertCircle, Search
} from 'lucide-react';

import { DateInput } from '../../common/DateInput';
import { SearchableSelect } from '../../common/SearchableSelect';
import {
  validateEmail,
  validate10DigitPhone,
  validateDrivingLicense,
  sanitizeDrivingLicenseInput,
  normalizeDrivingLicense,
  DRIVING_LICENCE_ERROR_MESSAGE,
} from '../../../utils/validation';
import {
  COUNTRY_DIAL_CODES,
  VALID_INDIAN_STATES,
  KNOWN_INDIAN_CITIES,
  WORLD_COUNTRIES,
  validateStateName,
  validateCityName,
  getOfflinePostalInfo,
  lookupPostalCode
} from '../../../utils/postalLookup';

interface BasicStaffFormFieldsProps {
  value: BasicStaffFormState;
  errors?: Record<string, string>;
  onChange: (field: keyof BasicStaffFormState, value: any) => void;
  onCategoryChange: (value: StaffType | string) => void;
  employeeIdReadOnly?: boolean;
  compact?: boolean;
  isSubmitting?: boolean;
  onCancel?: () => void;
  staffToEdit?: any;
  activeStep?: number;
  onStepChange?: (step: number) => void;
  onSaveStep?: (currentStep: number, nextStep: number) => void;
  canEditEmployment?: boolean;
}

const fieldClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium';

const PRESET_QUALIFICATIONS = [
  "10th / SSC / Secondary School",
  "12th / Intermediate / HSC",
  "Diploma / ITI",
  "B.A (Bachelor of Arts)",
  "B.Sc (Bachelor of Science)",
  "B.Com (Bachelor of Commerce)",
  "B.Tech / B.E (Engineering)",
  "B.Ed (Bachelor of Education)",
  "BBA / BCA",
  "M.A (Master of Arts)",
  "M.Sc (Master of Science)",
  "M.Com (Master of Commerce)",
  "M.Tech / M.E",
  "M.Ed (Master of Education)",
  "MBA / MCA",
  "Ph.D / Doctorate",
  "Other (Specify Below)"
];

const validatePercentageCgpaValue = (val: string): string => {
  const scoreStr = (val || '').toString().trim();
  if (!scoreStr) return "Percentage or CGPA is required.";

  const cleanScore = scoreStr.replace(/%/g, '').replace(/cgpa/i, '').trim();
  const num = Number(cleanScore);

  if (isNaN(num) || cleanScore === '') {
    return "Enter a valid numeric score (e.g. 85%, 8.5, or 8.5 CGPA).";
  }

  if (num < 0) {
    return "Score cannot be negative.";
  }

  const isCgpa = scoreStr.toLowerCase().includes('cgpa');
  const isPercent = scoreStr.includes('%');

  if (isCgpa) {
    if (num > 10) {
      return "CGPA cannot exceed 10.0.";
    }
  } else if (isPercent) {
    if (num > 100) {
      return "Percentage cannot exceed 100%.";
    }
  } else {
    if (num > 100) {
      return "Percentage cannot exceed 100%.";
    }
    if (num > 10 && num < 30) {
      return `Invalid score (${scoreStr}). CGPA max is 10.0, and Percentage must be between 30% and 100%.`;
    }
  }

  return "";
};

const validatePassingYearValue = (val: string): string => {
  const currentYear = new Date().getFullYear();
  const yearStr = (val || '').toString().trim();
  if (!yearStr) return "Passing year is required.";

  if (!/^\d{4}$/.test(yearStr)) {
    return "Passing year must be a valid 4-digit year (e.g. 2018).";
  }

  const yr = parseInt(yearStr, 10);
  if (yr > currentYear) {
    return `Passing year cannot be in the future (max ${currentYear}).`;
  }
  if (yr < 1950) {
    return "Passing year must be 1950 or later.";
  }

  return "";
};

const validateQualificationForm = (form: StaffQualificationItem): Record<string, string> => {
  const errs: Record<string, string> = {};

  if (!form.qualification || !form.qualification.trim()) {
    errs.qualification = "Qualification level / degree is required.";
  }

  if (!form.institution || !form.institution.trim()) {
    errs.institution = "Institution / School / College is required.";
  } else if (form.institution.trim().length < 2) {
    errs.institution = "Institution name must be at least 2 characters.";
  }

  if (!form.boardUniversity || !form.boardUniversity.trim()) {
    errs.boardUniversity = "Board / University is required.";
  } else if (form.boardUniversity.trim().length < 2) {
    errs.boardUniversity = "Board / University must be at least 2 characters.";
  }

  const yearErr = validatePassingYearValue(form.passingYear);
  if (yearErr) {
    errs.passingYear = yearErr;
  }

  const scoreErr = validatePercentageCgpaValue(form.percentageCgpa);
  if (scoreErr) {
    errs.percentageCgpa = scoreErr;
  }

  return errs;
};

export const BasicStaffFormFields: React.FC<BasicStaffFormFieldsProps> = ({
  value,
  errors: parentErrors = {},
  onChange: parentOnChange,
  onCategoryChange,
  employeeIdReadOnly = true,
  compact = false,
  isSubmitting = false,
  onCancel,
  staffToEdit,
  activeStep: propActiveStep,
  onStepChange,
  onSaveStep,
  canEditEmployment = true,
}) => {
  const { departments = [], designations = [], staff = [], academicClasses = [], subjects = [], branches = [], salaryStructures = [], fetchSalaryStructures, fetchDesignations, fetchDepartments, fetchBranches } = useData();

  React.useEffect(() => {
    fetchDesignations?.();
    fetchDepartments?.();
    fetchBranches?.();
    fetchSalaryStructures?.();
  }, [fetchDesignations, fetchDepartments, fetchBranches, fetchSalaryStructures]);
  const { selectedBranch } = useAuth();
  const { addToast } = useToast();
  const normalizedCategory = normalizeStaffType(value.employeeCategory);

  const [dynamicBranches, setDynamicBranches] = useState<string[]>(() => {
    return (branches || [])
      .filter((b: any) => b.status !== 'Inactive')
      .map((b: any) => b.name || b.branchName)
      .filter(Boolean);
  });

  React.useEffect(() => {
    if (branches && branches.length > 0) {
      const names = branches
        .filter((b: any) => b.status !== 'Inactive')
        .map((b: any) => b.name || b.branchName)
        .filter(Boolean);
      if (names.length > 0) {
        setDynamicBranches(Array.from(new Set(names)));
        return;
      }
    }
    fetchBranchesApi()
      .then((res: any) => {
        const list = Array.isArray(res) ? res : (res?.data || []);
        if (Array.isArray(list)) {
          const names = list
            .filter((b: any) => b.status !== 'Inactive')
            .map((b: any) => b.name || b.branchName)
            .filter(Boolean);
          setDynamicBranches(Array.from(new Set(names)));
        }
      })
      .catch(() => {});
  }, [branches]);

  const branchList = React.useMemo(() => {
    return Array.from(new Set(dynamicBranches)).filter(Boolean).sort();
  }, [dynamicBranches]);



  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const errors = { ...parentErrors, ...localErrors };

  const onChange = (field: keyof BasicStaffFormState, val: any) => {
    parentOnChange(field, val);
    setLocalErrors(prev => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const parsePhone = (phoneStr: string = '') => {
    const clean = (phoneStr || '').trim();
    const sortedCodes = COUNTRY_DIAL_CODES.map(c => c.code).sort((a, b) => b.length - a.length);
    for (const code of sortedCodes) {
      if (clean.startsWith(code)) {
        let local = clean.slice(code.length);
        if (local.startsWith('-')) local = local.slice(1);
        const maxLen = code === '+91' ? 10 : 15;
        return { countryCode: code, localNumber: local.replace(/[^0-9]/g, '').slice(0, maxLen) };
      }
    }
    return { countryCode: '+91', localNumber: clean.replace(/[^0-9]/g, '').slice(0, 10) };
  };

  const validateMobile = (cc: string, localNum: string, isRequired: boolean, fieldLabel: string = 'Mobile number') => {
    if (!localNum) {
      return isRequired ? `${fieldLabel} is required.` : undefined;
    }
    if (cc === '+91') {
      const res = validate10DigitPhone(localNum);
      if (!res.isValid) {
        return res.error;
      }
    } else {
      if (localNum.length < 6 || localNum.length > 15) {
        return `Enter a valid ${fieldLabel.toLowerCase()} (6 to 15 digits).`;
      }
    }
    return undefined;
  };

  const { countryCode: primaryCc, localNumber: primaryLocal } = parsePhone(value.mobileNumber);
  const { countryCode: altCc, localNumber: altLocal } = parsePhone(value.alternateMobileNumber || '');

  const handleMobileChange = (field: 'mobileNumber' | 'alternateMobileNumber', val: string) => {
    const cc = field === 'mobileNumber' ? primaryCc : altCc;
    const maxLen = cc === '+91' ? 10 : 15;
    const numericVal = val.replace(/[^0-9]/g, '').slice(0, maxLen);
    if (field === 'alternateMobileNumber') {
      parentOnChange(field, numericVal ? `${cc}-${numericVal}` : '');
    } else {
      parentOnChange(field, `${cc}-${numericVal}`);
    }

    if (cc === '+91') {
      if (numericVal.length > 0 && !/^[6-9]/.test(numericVal)) {
        setLocalErrors(prev => ({
          ...prev,
          [field]: field === 'mobileNumber'
            ? 'Mobile number must start with 6, 7, 8, or 9.'
            : 'Alternate mobile number must start with 6, 7, 8, or 9.'
        }));
      } else if (numericVal.length === 10) {
        const res = validate10DigitPhone(numericVal);
        if (!res.isValid && res.error) {
          setLocalErrors(prev => ({ ...prev, [field]: res.error }));
        } else {
          setLocalErrors(prev => {
            const next = { ...prev };
            delete next[field];
            return next;
          });
        }
      } else {
        setLocalErrors(prev => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
      }
    } else {
      setLocalErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const validateStep = (step: number): boolean => {
    const stepErrors: Record<string, string> = {};
    const require = (key: string, condition: boolean, message: string) => {
      if (!condition) stepErrors[key] = message;
    };

    if (step === 1) {
      require("employeeCategory", !!value.employeeCategory, "Staff Type is required.");
      require("firstName", !!value.firstName.trim(), "First name is required.");
      require("lastName", !!value.lastName.trim(), "Last name is required.");
      require("gender", !!value.gender, "Gender is required.");
      require("dob", !!value.dob.trim(), "Date of Birth is required.");
      require("bloodGroup", !!value.bloodGroup, "Blood Group is required.");
      require("mobileNumber", !!value.mobileNumber.trim(), "Mobile number is required.");
      if (value.mobileNumber.trim()) {
        const { countryCode, localNumber } = parsePhone(value.mobileNumber);
        const err = validateMobile(countryCode, localNumber, true, "Mobile number");
        if (err) {
          stepErrors.mobileNumber = err;
        }
      }

      if (value.alternateMobileNumber?.trim()) {
        const { countryCode, localNumber } = parsePhone(value.alternateMobileNumber);
        if (localNumber) {
          const err = validateMobile(countryCode, localNumber, false, "Alternate mobile number");
          if (err) {
            stepErrors.alternateMobileNumber = err;
          }
        }
      }
      require("presentAddress", !!value.presentAddress.trim(), "Present Address is required.");
      if (!value.sameAsPresentAddress) {
        require("permanentAddress", !!value.permanentAddress.trim(), "Permanent Address is required.");
      }
      require("city", !!value.city.trim(), "City is required.");
      if (value.city.trim()) {
        const cityRes = validateCityName(value.city);
        if (!cityRes.isValid && cityRes.error) {
          stepErrors.city = cityRes.error;
        }
      }
      require("state", !!value.state.trim(), "State is required.");
      if (value.state.trim()) {
        const stateRes = validateStateName(value.state);
        if (!stateRes.isValid && stateRes.error) {
          stepErrors.state = stateRes.error;
        }
      }
      require("pinCode", !!value.pinCode.trim(), "PIN Code is required.");
      require("country", !!value.country.trim(), "Country is required.");
      if (value.pinCode.trim() && !/^\d{6}$/.test(value.pinCode.trim())) {
        stepErrors.pinCode = "PIN Code must be exactly 6 digits.";
      }
      require("aadhaarNumber", !!value.aadhaarNumber?.trim(), "Aadhaar Number is required.");
      if (value.aadhaarNumber?.trim() && !/^\d{12}$/.test(value.aadhaarNumber.trim())) {
        stepErrors.aadhaarNumber = "Aadhaar Number must be exactly 12 digits.";
      }
      // PAN Number is optional now. Only validate format if provided.
      if (value.panNumber?.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(value.panNumber.trim().toUpperCase())) {
        stepErrors.panNumber = "Invalid PAN Number format (e.g. ABCDE1234F).";
      }
      require("email", !!value.email.trim(), "Email address is required.");
      if (value.email.trim()) {
        const emailRes = validateEmail(value.email.trim(), true);
        if (!emailRes.isValid && emailRes.error) {
          stepErrors.email = emailRes.error;
        }
      }
    } else if (step === 2) {
      require("branch", !!value.branch.trim(), "Branch is required.");
      require("department", !!value.department.trim(), "Department is required.");
      require("designation", !!value.designation.trim(), "Designation is required.");
      require("joiningDate", !!value.joiningDate.trim(), "Joining date is required.");
      require("employmentType", !!value.employmentType.trim(), "Employment type is required.");
    } else if (step === 3) {
      if (isAddingQual) {
        const hasAnyInput = Boolean(
          qualForm.qualification.trim() ||
          qualForm.institution.trim() ||
          qualForm.boardUniversity.trim() ||
          qualForm.passingYear.trim() ||
          qualForm.percentageCgpa.trim()
        );
        if (!hasAnyInput) {
          setIsAddingQual(false);
          setQualFormErrors({});
        } else {
          const qErrs = validateQualificationForm(qualForm);
          if (Object.keys(qErrs).length > 0) {
            setQualFormErrors(qErrs);
            return false;
          } else {
            handleSaveQualification();
          }
        }
      }
      return true;
    } else if (step === 4) {
      const today = new Date().toISOString().split("T")[0];
      if (isAddingExp) {
        const hasAnyInput = Boolean(
          expForm.previousOrganization.trim() ||
          expForm.designation.trim() ||
          expForm.fromDate.trim() ||
          expForm.toDate.trim() ||
          expForm.reasonForLeaving.trim()
        );
        if (!hasAnyInput) {
          setIsAddingExp(false);
        } else {
          return handleSaveExperience();
        }
      }
      for (const e of value.experiences) {
        if (e.fromDate && e.fromDate > today) {
          addToast("error", "Invalid Date", `Experience at ${e.previousOrganization} has a future From Date.`);
          return false;
        }
        if (e.toDate && e.toDate > today) {
          addToast("error", "Invalid Date", `Experience at ${e.previousOrganization} has a future To Date.`);
          return false;
        }
        if (e.fromDate && e.toDate && e.fromDate > e.toDate) {
          addToast("error", "Invalid Date Range", `Experience at ${e.previousOrganization} has To Date earlier than From Date.`);
          return false;
        }
      }
      return true;
    }

    console.log("Validation Errors for Step " + step + ":", stepErrors);
    setLocalErrors(stepErrors);
    return Object.keys(stepErrors).length === 0;
  };





  const handlePinCodeChange = async (val: string) => {
    const cleanPin = val.replace(/[^0-9]/g, '').slice(0, 6);
    onChange('pinCode', cleanPin);

    if (cleanPin.length === 6) {
      try {
        const response = await fetch(`https://api.postalpincode.in/pincode/${cleanPin}`);
        if (response.ok) {
          const resData = await response.json();
          if (resData && resData[0] && resData[0].Status === "Success") {
            const postOffice = resData[0].PostOffice[0];
            if (postOffice) {
              onChange('city', postOffice.District || postOffice.Name || '');
              onChange('state', postOffice.State || '');
            }
          }
        }
      } catch (err) {
        console.error("Error fetching PIN code details:", err);
      }
    }
  };

  const allClassSectionOptions = React.useMemo(() => {
    return academicClasses.flatMap(cls => 
      (cls.sections || []).map(sec => `${cls.name}-${sec}`)
    );
  }, [academicClasses]);

  const allSubjectOptions = React.useMemo(() => {
    let list = subjects;
    if (value.department && subjects.some(s => s.department?.trim().toLowerCase() === value.department.trim().toLowerCase())) {
      const deptMatches = subjects.filter(s => s.department?.trim().toLowerCase() === value.department.trim().toLowerCase());
      const others = subjects.filter(s => s.department?.trim().toLowerCase() !== value.department.trim().toLowerCase());
      list = [...deptMatches, ...others];
    }
    const names = list.map(s => s.name).filter(Boolean);
    return Array.from(new Set(names));
  }, [subjects, value.department]);

  const duplicateTeacher = React.useMemo(() => {
    if (normalizedCategory !== 'Teaching Staff' || !value.designation || !value.assignedSubjects || value.assignedSubjects.length === 0 || !value.assignedClasses || value.assignedClasses.length === 0) {
      return null;
    }
    
    const match = (staff || []).find(s => {
      if (s.id === staffToEdit?.id) return false;
      const category = s.employeeCategory || s.role || '';
      const isTeachingStaff = category === 'Teacher' || category === 'Teaching Staff';
      if (!isTeachingStaff) return false;
      
      if (s.designation?.trim().toLowerCase() !== value.designation.trim().toLowerCase()) return false;
      
      const otherSubjects = s.assignedSubjects || [];
      const hasCommonSubject = (value.assignedSubjects || []).some((subj: string) => 
        otherSubjects.some((os: string) => os.trim().toLowerCase() === subj.trim().toLowerCase())
      );
      if (!hasCommonSubject) return false;

      const otherClasses = s.assignedClasses || [];
      const hasCommonClass = (value.assignedClasses || []).some((cls: string) =>
        otherClasses.some((oc: string) => oc.trim().toLowerCase() === cls.trim().toLowerCase())
      );
      
      return hasCommonClass;
    });

    if (match) {
      const commonSubjects = (value.assignedSubjects || []).filter((subj: string) =>
        (match.assignedSubjects || []).some((os: string) => os.trim().toLowerCase() === subj.trim().toLowerCase())
      );
      const commonClasses = (value.assignedClasses || []).filter((cls: string) =>
        (match.assignedClasses || []).some((oc: string) => oc.trim().toLowerCase() === cls.trim().toLowerCase())
      );
      return {
        teacherName: match.name || `${match.firstName} ${match.lastName}`,
        designation: match.designation,
        subjects: commonSubjects,
        classes: commonClasses
      };
    }
    
    return null;
  }, [staff, value.designation, value.assignedSubjects, value.assignedClasses, staffToEdit, normalizedCategory]);

  const [classSearch, setClassSearch] = useState('');
  const [subjectSearch, setSubjectSearch] = useState('');

  const filteredClassSectionOptions = React.useMemo(() => {
    return allClassSectionOptions.filter(clsSec => 
      clsSec.toLowerCase().includes(classSearch.toLowerCase())
    );
  }, [allClassSectionOptions, classSearch]);

  const filteredSubjectOptions = React.useMemo(() => {
    return allSubjectOptions.filter(subj => 
      subj.toLowerCase().includes(subjectSearch.toLowerCase())
    );
  }, [allSubjectOptions, subjectSearch]);

  // Stepper state (Step 1 to Step 6)
  const [internalStep, setInternalStep] = useState<number>(1);
  const activeStep = propActiveStep !== undefined ? propActiveStep : internalStep;
  const setActiveStep = React.useCallback(
    (stepOrFn: number | ((prev: number) => number)) => {
      const next = typeof stepOrFn === 'function' ? stepOrFn(activeStep) : stepOrFn;
      setInternalStep(next);
      onStepChange?.(next);
    },
    [activeStep, onStepChange]
  );
  const [selectedDocType, setSelectedDocType] = useState<string>("");

  // Qualification inline form state
  const [isAddingQual, setIsAddingQual] = useState(false);
  const [editingQualId, setEditingQualId] = useState<string | null>(null);
  const [qualFormErrors, setQualFormErrors] = useState<Record<string, string>>({});
  const [customQualActive, setCustomQualActive] = useState<boolean>(false);
  const [qualForm, setQualForm] = useState<StaffQualificationItem>({
    id: '',
    qualification: '',
    specialization: '',
    institution: '',
    boardUniversity: '',
    passingYear: '',
    percentageCgpa: ''
  });

  // Experience inline form state
  const [isAddingExp, setIsAddingExp] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expForm, setExpForm] = useState<StaffExperienceItem>({
    id: '',
    previousOrganization: '',
    designation: '',
    fromDate: '',
    toDate: '',
    totalExperience: '0 Years 0 Months',
    reasonForLeaving: ''
  });

  // Document preview modal state
  const [previewDoc, setPreviewDoc] = useState<StaffUploadedDocItem | null>(null);

  const departmentSelectOptions = React.useMemo(() => {
    if (!value.employeeCategory) return [];
    return getDepartmentSelectOptions(normalizedCategory, departments);
  }, [normalizedCategory, value.employeeCategory, departments]);

  const designationOptions = React.useMemo(() => {
    if (!value.employeeCategory) return [];
    return getDesignationOptions(normalizedCategory, value.department, designations);
  }, [normalizedCategory, value.employeeCategory, value.department, designations]);

  // Dynamic Department change handler
  const handleDepartmentChange = (dept: string) => {
    onChange('department', dept);
    const validDesignations = getDesignationOptions(normalizedCategory, dept, designations);
    if (value.designation && !validDesignations.includes(value.designation)) {
      onChange('designation', '');
    }
  };

  // Dynamic Staff Type change handler
  const handleStaffTypeSelect = (staffType: string) => {
    onCategoryChange(staffType);
    if (staffType) {
      setLocalErrors(prev => {
        const next = { ...prev };
        delete next.employeeCategory;
        return next;
      });
    }
    const nextAllowedDepts = getDepartmentOptions(staffType, departments);
    if (value.department && !nextAllowedDepts.includes(value.department)) {
      onChange('department', '');
      onChange('designation', '');
    }
  };

  // Same as Present Address handler
  const handleSameAddressToggle = (checked: boolean) => {
    onChange('sameAsPresentAddress', checked);
    if (checked) {
      onChange('permanentAddress', value.presentAddress);
    }
  };

  // Qualification Handlers
  const handleSaveQualification = (): boolean => {
    const qErrs = validateQualificationForm(qualForm);
    if (Object.keys(qErrs).length > 0) {
      setQualFormErrors(qErrs);
      addToast('Please correct the validation errors in the qualification form.', 'error');
      return false;
    }

    const finalQual = { ...qualForm };
    if (!finalQual.specialization.trim()) {
      finalQual.specialization = 'General';
    }

    const newQual: StaffQualificationItem = {
      ...finalQual,
      id: editingQualId || `QUAL-${Date.now()}`
    };

    let updatedList: StaffQualificationItem[];
    if (editingQualId) {
      updatedList = value.qualifications.map(q => (q.id === editingQualId ? newQual : q));
    } else {
      updatedList = [...value.qualifications, newQual];
    }

    onChange('qualifications', updatedList);
    setIsAddingQual(false);
    setEditingQualId(null);
    setQualFormErrors({});
    setCustomQualActive(false);
    setQualForm({
      id: '',
      qualification: '',
      specialization: '',
      institution: '',
      boardUniversity: '',
      passingYear: '',
      percentageCgpa: ''
    });
    return true;
  };

  const handleDeleteQualification = (id: string) => {
    onChange('qualifications', value.qualifications.filter(q => q.id !== id));
  };

  // Experience Handlers
  const handleSaveExperience = (): boolean => {
    if (!expForm.previousOrganization.trim()) {
      addToast('warning', 'Validation Error', 'Please enter the previous organization.');
      return false;
    }
    if (!expForm.designation.trim()) {
      addToast('warning', 'Validation Error', 'Please enter the designation held.');
      return false;
    }
    if (!expForm.fromDate) {
      addToast('warning', 'Validation Error', 'Please select From Date.');
      return false;
    }
    if (!expForm.toDate) {
      addToast('warning', 'Validation Error', 'Please select To Date.');
      return false;
    }
    const today = new Date().toISOString().split('T')[0];
    if (expForm.fromDate > today) {
      addToast('error', 'Invalid Date', 'From Date cannot be a future date.');
      return false;
    }
    if (expForm.toDate > today) {
      addToast('error', 'Invalid Date', 'To Date cannot be a future date.');
      return false;
    }
    if (expForm.fromDate > expForm.toDate) {
      addToast('error', 'Invalid Date Range', 'To Date cannot be earlier than From Date.');
      return false;
    }

    const computedExp = calculateExperienceYearsMonths(expForm.fromDate, expForm.toDate);
    const newExp: StaffExperienceItem = {
      ...expForm,
      totalExperience: computedExp,
      id: editingExpId || `EXP-${Date.now()}`
    };

    let updatedList: StaffExperienceItem[];
    if (editingExpId) {
      updatedList = value.experiences.map(e => (e.id === editingExpId ? newExp : e));
    } else {
      updatedList = [...value.experiences, newExp];
    }

    onChange('experiences', updatedList);
    setIsAddingExp(false);
    setEditingExpId(null);
    setExpForm({
      id: '',
      previousOrganization: '',
      designation: '',
      fromDate: '',
      toDate: '',
      totalExperience: '0 Years 0 Months',
      reasonForLeaving: ''
    });
    return true;
  };

  const handleDeleteExperience = (id: string) => {
    onChange('experiences', value.experiences.filter(e => e.id !== id));
  };

  const formatUploadedDate = (dateStr?: string) => {
    if (!dateStr) return 'Recently';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Document Upload Handler with Validation & Size Enforcement
  const handleDocumentFileUpload = (e: React.ChangeEvent<HTMLInputElement>, docType: string) => {
    const inputElement = e.target;
    const file = inputElement.files?.[0];
    if (!file) return;

    if (!docType || !docType.trim()) {
      addToast('warning', 'Document Type Required', 'Please select a document type before choosing a file.');
      inputElement.value = '';
      return;
    }

    // 1. Validate Empty File
    if (file.size <= 0) {
      addToast('warning', 'Invalid File', 'The selected file is empty (0 bytes). Please select a valid document.');
      inputElement.value = '';
      return;
    }

    // 2. Validate Maximum File Size (3MB)
    const MAX_FILE_SIZE_BYTES = 3 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE_BYTES) {
      const sizeInMB = (file.size / (1024 * 1024)).toFixed(2);
      addToast(
        'warning',
        'File Size Exceeded',
        `Selected file size is ${sizeInMB} MB. Maximum allowed file size is 3MB.`
      );
      inputElement.value = '';
      return;
    }

    // 3. Validate File Format & Extension (explicitly supporting JPEG, JPG, PNG, WEBP, PDF, DOC, DOCX)
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExtensions = ['jpeg', 'jpg', 'png', 'webp', 'pdf', 'doc', 'docx'];
    if (!allowedExtensions.includes(extension)) {
      addToast(
        'warning',
        'Unsupported File Format',
        `"${extension ? `.${extension}` : 'Unknown'}" file format is not allowed. Please upload a JPEG, JPG, PNG, WEBP, PDF, or Word document.`
      );
      inputElement.value = '';
      return;
    }

    // MIME type validation check
    const isImageExt = ['jpeg', 'jpg', 'png', 'webp'].includes(extension);
    if (isImageExt && file.type && !file.type.startsWith('image/')) {
      addToast('warning', 'Invalid Image File', 'The selected file does not appear to be a valid image format.');
      inputElement.value = '';
      return;
    }

    // Format human-readable file size (MB if >= 1MB, else KB)
    const formattedSize = file.size >= 1024 * 1024
      ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    const reader = new FileReader();
    reader.onloadend = () => {
      const resultDataUrl = reader.result as string;
      const newDoc: StaffUploadedDocItem = {
        id: `DOC-${Date.now()}`,
        docType,
        fileName: file.name,
        fileUrl: resultDataUrl,
        fileSize: formattedSize,
        uploadedAt: new Date().toISOString()
      };

      // Remove existing doc of same type if present
      const filteredDocs = value.documents.filter(d => d.docType !== docType);
      onChange('documents', [...filteredDocs, newDoc]);

      if (docType === 'Passport Size Photo') {
        onChange('photoUrl', resultDataUrl);
      }

      addToast('success', 'Document Uploaded', `${docType} ("${file.name}") uploaded successfully.`);
      inputElement.value = '';
    };

    reader.onerror = () => {
      addToast('error', 'Upload Error', 'Failed to read the file. Please try selecting it again.');
      inputElement.value = '';
    };

    reader.readAsDataURL(file);
  };

  const handleDeleteDocument = (docId: string) => {
    const docToDelete = value.documents.find(d => d.id === docId);
    if (docToDelete && docToDelete.docType === 'Passport Size Photo') {
      onChange('photoUrl', '');
    }
    onChange('documents', value.documents.filter(d => d.id !== docId));
  };

  // Default Standard Document Slots
  const DOCUMENT_GROUPS = [
    {
      label: "Study Certificates",
      types: [
        'SSC or 10th Certificate',
        'Intermediate or 12th Certificate',
        'Degree Certificate',
        'Post-Graduation Certificate'
      ]
    },
    {
      label: "Identity Documents",
      types: [
        'Aadhar Card',
        'Passport',
        'PAN Card',
        'Passport Size Photo'
      ]
    },
    {
      label: "Employment Documents",
      types: [
        'Signed Offer Letter'
      ]
    },
    {
      label: "Others",
      types: [
        'Other Document'
      ]
    }
  ];

  const steps = React.useMemo(() => {
    if (canEditEmployment) {
      return [
        { number: 1, title: '1. Personal Info', icon: User },
        { number: 2, title: '2. Employment Details', icon: Briefcase },
        { number: 3, title: '3. Qualification', icon: GraduationCap },
        { number: 4, title: '4. Experience', icon: Award },
        { number: 5, title: '5. Upload Documents', icon: Upload },
        { number: 6, title: '6. Preview', icon: CheckCircle2 }
      ];
    }
    return [
      { number: 1, title: '1. Personal Info', icon: User },
      { number: 3, title: '2. Qualification', icon: GraduationCap },
      { number: 4, title: '3. Experience', icon: Award },
      { number: 5, title: '4. Upload Documents', icon: Upload },
      { number: 6, title: '5. Preview', icon: CheckCircle2 }
    ];
  }, [canEditEmployment]);

  React.useEffect(() => {
    if (!canEditEmployment && activeStep === 2) {
      setActiveStep(1);
    }
  }, [canEditEmployment, activeStep, setActiveStep]);

  const currentStepIndex = steps.findIndex(s => s.number === activeStep);

  return (
    <div className="space-y-3.5 animate-in fade-in duration-200 text-xs">
      
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-2xs overflow-x-auto">
        <div className="flex flex-row gap-1.5 w-full pr-2">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            const isActive = activeStep === step.number;
            const isCompleted = currentStepIndex > idx;
            return (
              <button
                type="button"
                key={step.number}
                onClick={() => {
                  setLocalErrors({});
                  setActiveStep(step.number);
                }}
                className={`flex-auto shrink-0 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-brand-600 text-white shadow-xs'
                    : isCompleted
                    ? 'bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800'
                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[11px] whitespace-nowrap">{step.title}</span>
                {isCompleted && <Check className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 ml-1.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* ---------------------------------------------------- */}
      {/* SECTION 1: BASIC INFORMATION                         */}
      {/* ---------------------------------------------------- */}
      {activeStep === 1 && (
        <div className="space-y-4 animate-in fade-in duration-150">
          
          {/* Personal Information Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <User className="w-4 h-4 text-brand-600" />
              <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-xs">Personal Information</h3>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {/* Staff Type */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Staff Type <span className="text-rose-500">*</span></span>
                  {!canEditEmployment && (
                    <span className="text-[10px] text-slate-400 font-semibold">🔒 Official Record</span>
                  )}
                </label>
                <div className="relative mt-1.5">
                  <select
                    disabled={!canEditEmployment}
                    value={value.employeeCategory || ''}
                    onChange={e => handleStaffTypeSelect(e.target.value)}
                    className={`w-full rounded-xl border border-slate-200 dark:border-slate-800 ${
                      !canEditEmployment
                        ? 'bg-slate-100 dark:bg-slate-900 text-slate-500 font-bold cursor-not-allowed'
                        : 'bg-white dark:bg-slate-950 font-medium cursor-pointer'
                    } px-3.5 py-2 text-xs outline-none transition focus:border-brand-500 appearance-none pr-10 ${
                      !value.employeeCategory ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
                    } ${errors.employeeCategory ? 'border-rose-500 text-rose-700' : ''}`}
                  >
                    <option value="" disabled className="text-slate-400">Select Staff Type</option>
                    <option value="Teaching Staff" className="text-slate-900 dark:text-white">Teaching Staff</option>
                    <option value="Non-Teaching Staff" className="text-slate-900 dark:text-white">Non-Teaching Staff</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.employeeCategory && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.employeeCategory}</p>}
              </div>

              {/* First Name */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  First Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={value.firstName}
                  onChange={e => {
                    const val = e.target.value.replace(/[^a-zA-Z\s]/g, '');
                    onChange('firstName', val);
                    if (!val.trim()) {
                      setLocalErrors(prev => ({ ...prev, firstName: 'First Name is required.' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.firstName;
                        return copy;
                      });
                    }
                  }}
                  onBlur={e => {
                    const val = e.target.value.trim();
                    if (!val) {
                      setLocalErrors(prev => ({ ...prev, firstName: 'First Name is required.' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.firstName;
                        return copy;
                      });
                    }
                  }}
                  className={`${fieldClass} ${errors.firstName ? 'border-rose-500 text-rose-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500' : ''}`}
                />
                {errors.firstName && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.firstName}</p>}
              </div>

              {/* Last Name */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Last Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={value.lastName}
                  onChange={e => {
                    const val = e.target.value.replace(/[^a-zA-Z\s]/g, '');
                    onChange('lastName', val);
                    if (!val.trim()) {
                      setLocalErrors(prev => ({ ...prev, lastName: 'Last Name is required.' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.lastName;
                        return copy;
                      });
                    }
                  }}
                  onBlur={e => {
                    const val = e.target.value.trim();
                    if (!val) {
                      setLocalErrors(prev => ({ ...prev, lastName: 'Last Name is required.' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.lastName;
                        return copy;
                      });
                    }
                  }}
                  className={`${fieldClass} ${errors.lastName ? 'border-rose-500 text-rose-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500' : ''}`}
                />
                {errors.lastName && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.lastName}</p>}
              </div>

              {/* Middle Name */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Middle Name <span className="text-slate-400 font-normal">(Optional)</span></label>
                <input
                  type="text"
                  value={value.middleName || ''}
                  onChange={e => onChange('middleName', e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
                  className={fieldClass}
                />
              </div>

              {/* Employee ID */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Employee ID <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={value.empId || ''}
                  readOnly={employeeIdReadOnly}
                  onChange={e => onChange('empId', e.target.value)}
                  placeholder="e.g. TCH-2026-0501"
                  className={`${fieldClass} ${employeeIdReadOnly ? 'bg-slate-100 dark:bg-slate-900 text-slate-500 font-mono font-bold cursor-not-allowed' : 'font-mono'} ${errors.empId ? 'border-rose-500 text-rose-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500' : ''}`}
                />
                {errors.empId && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.empId}</p>}
              </div>

              {/* Gender */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Gender <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    value={value.gender || ''}
                    onChange={e => onChange('gender', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium appearance-none cursor-pointer pr-10"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.gender && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.gender}</p>}
              </div>

              {/* Date of Birth */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Date of Birth <span className="text-rose-500">*</span>
                </label>
                <DateInput value={value.dob || ''} max={new Date().toISOString().split('T')[0]} onChange={e => onChange('dob', e.target.value)} className={fieldClass} />
                {errors.dob && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.dob}</p>}
              </div>

              {/* Blood Group */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Blood Group <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    value={value.bloodGroup || ''}
                    onChange={e => onChange('bloodGroup', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium appearance-none cursor-pointer pr-10"
                  >
                    <option value="">Select</option>
                    {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map(bg => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.bloodGroup && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.bloodGroup}</p>}
              </div>

              {/* Mobile Number */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2 mt-1.5">
                  <div className="relative shrink-0 w-28">
                    <select
                      value={primaryCc}
                      onChange={e => {
                        const newCc = e.target.value;
                        parentOnChange('mobileNumber', `${newCc}-${primaryLocal}`);
                        if (primaryLocal) {
                          const err = validateMobile(newCc, primaryLocal, true, 'Mobile number');
                          setLocalErrors(prev => {
                            const next = { ...prev };
                            if (err) next.mobileNumber = err;
                            else delete next.mobileNumber;
                            return next;
                          });
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 pl-3 pr-7 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium appearance-none cursor-pointer"
                    >
                      {COUNTRY_DIAL_CODES.map(item => (
                        <option key={item.code} value={item.code}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <input
                    type="tel"
                    value={primaryLocal}
                    onChange={e => handleMobileChange('mobileNumber', e.target.value)}
                    onBlur={() => {
                      const err = validateMobile(primaryCc, primaryLocal, true, 'Mobile number');
                      setLocalErrors(prev => {
                        const next = { ...prev };
                        if (err) next.mobileNumber = err;
                        else delete next.mobileNumber;
                        return next;
                      });
                    }}
                    className={`flex-1 rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition font-medium ${
                      errors.mobileNumber
                        ? 'border-rose-500 text-rose-700 dark:text-rose-400 focus:border-rose-500 focus:ring-1 focus:ring-rose-500'
                        : 'border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:border-brand-500'
                    }`}
                    placeholder="10-digit number"
                  />
                </div>
                {errors.mobileNumber && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.mobileNumber}</p>}
              </div>

              {/* Alternate Mobile Number */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Alternate Mobile Number <span className="text-slate-400 font-normal">(Optional)</span></label>
                <div className="flex gap-2 mt-1.5">
                  <div className="relative shrink-0 w-28">
                    <select
                      value={altCc}
                      onChange={e => {
                        const newCc = e.target.value;
                        parentOnChange('alternateMobileNumber', altLocal ? `${newCc}-${altLocal}` : '');
                        if (altLocal) {
                          const err = validateMobile(newCc, altLocal, false, 'Alternate mobile number');
                          setLocalErrors(prev => {
                            const next = { ...prev };
                            if (err) next.alternateMobileNumber = err;
                            else delete next.alternateMobileNumber;
                            return next;
                          });
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 pl-3 pr-7 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium appearance-none cursor-pointer"
                    >
                      {COUNTRY_DIAL_CODES.map(item => (
                        <option key={item.code} value={item.code}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <input
                    type="tel"
                    value={altLocal}
                    onChange={e => handleMobileChange('alternateMobileNumber', e.target.value)}
                    onBlur={() => {
                      const err = validateMobile(altCc, altLocal, false, 'Alternate mobile number');
                      setLocalErrors(prev => {
                        const next = { ...prev };
                        if (err) next.alternateMobileNumber = err;
                        else delete next.alternateMobileNumber;
                        return next;
                      });
                    }}
                    className={`flex-1 rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition font-medium ${
                      errors.alternateMobileNumber
                        ? 'border-rose-500 text-rose-700 dark:text-rose-400 focus:border-rose-500 focus:ring-1 focus:ring-rose-500'
                        : 'border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:border-brand-500'
                    }`}
                    placeholder="10-digit number"
                  />
                </div>
                {errors.alternateMobileNumber && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.alternateMobileNumber}</p>}
              </div>

              {/* Email Address */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Email Address <span className="text-rose-500">*</span></label>
                <input
                  type="email"
                  value={value.email}
                  onChange={e => {
                    const newEmail = e.target.value;
                    onChange('email', newEmail);
                    if (newEmail.trim()) {
                      const res = validateEmail(newEmail, false);
                      if (!res.isValid && res.error) {
                        setLocalErrors(prev => ({ ...prev, email: res.error! }));
                      } else {
                        setLocalErrors(prev => {
                          const copy = { ...prev };
                          delete copy.email;
                          return copy;
                        });
                      }
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.email;
                        return copy;
                      });
                    }
                  }}
                  onBlur={e => {
                    const emailVal = e.target.value;
                    const res = validateEmail(emailVal, true);
                    if (!res.isValid && res.error) {
                      setLocalErrors(prev => ({ ...prev, email: res.error! }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.email;
                        return copy;
                      });
                    }
                  }}
                  className={`${fieldClass} ${errors.email ? 'border-rose-500 text-rose-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500' : ''}`}
                />
                {errors.email && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.email}</p>}
              </div>
            </div>
          </div>

          {/* Identity Details Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <ShieldCheck className="w-4 h-4 text-brand-600" />
              <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-xs">Identity Details</h3>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">              {/* Aadhaar Number */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Aadhaar Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={value.aadhaarNumber || ''}
                  onChange={e => {
                    const cleanVal = e.target.value.replace(/\D/g, '').slice(0, 12);
                    onChange('aadhaarNumber', cleanVal);
                    if (!cleanVal) {
                      setLocalErrors(prev => ({ ...prev, aadhaarNumber: 'Aadhaar Number is required.' }));
                    } else if (cleanVal.length < 12) {
                      setLocalErrors(prev => ({ ...prev, aadhaarNumber: 'Aadhaar Number must be exactly 12 digits.' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.aadhaarNumber;
                        return copy;
                      });
                    }
                  }}
                  onBlur={e => {
                    const val = (e.target.value || '').replace(/\D/g, '').slice(0, 12);
                    if (!val) {
                      setLocalErrors(prev => ({ ...prev, aadhaarNumber: 'Aadhaar Number is required.' }));
                    } else if (val.length < 12) {
                      setLocalErrors(prev => ({ ...prev, aadhaarNumber: 'Aadhaar Number must be exactly 12 digits.' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.aadhaarNumber;
                        return copy;
                      });
                    }
                  }}
                  className={`${fieldClass} font-mono ${errors.aadhaarNumber ? 'border-rose-500 text-rose-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500' : ''}`}
                  placeholder="Enter 12-digit Aadhaar"
                />
                {errors.aadhaarNumber && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.aadhaarNumber}</p>}
              </div>

              {/* PAN Number */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  PAN Number <span className="text-slate-400 font-normal font-sans text-[11px] ml-1">(Optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={value.panNumber || ''}
                  onChange={e => {
                    const cleanVal = e.target.value.toUpperCase().slice(0, 10);
                    onChange('panNumber', cleanVal);
                    if (cleanVal && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanVal)) {
                      setLocalErrors(prev => ({ ...prev, panNumber: 'Invalid PAN Number format (e.g. ABCDE1234F).' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.panNumber;
                        return copy;
                      });
                    }
                  }}
                  onBlur={e => {
                    const val = (e.target.value || '').toUpperCase().slice(0, 10);
                    if (val && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(val)) {
                      setLocalErrors(prev => ({ ...prev, panNumber: 'Invalid PAN Number format (e.g. ABCDE1234F).' }));
                    } else {
                      setLocalErrors(prev => {
                        const copy = { ...prev };
                        delete copy.panNumber;
                        return copy;
                      });
                    }
                  }}
                  className={`${fieldClass} font-mono uppercase ${errors.panNumber ? 'border-rose-500 text-rose-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500' : ''}`}
                  placeholder="Enter 10-char PAN"
                />
                {errors.panNumber && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.panNumber}</p>}
              </div>
            </div>
          </div>

          {/* Address Details Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-brand-600" />
                <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-xs">Address Details</h3>
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-brand-600">
                <input
                  type="checkbox"
                  checked={value.sameAsPresentAddress || false}
                  onChange={e => handleSameAddressToggle(e.target.checked)}
                  className="rounded text-brand-600"
                />
                Same as Present Address
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Present Address <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={value.presentAddress || ''}
                  onChange={e => {
                    const val = e.target.value;
                    onChange('presentAddress', val);
                    if (value.sameAsPresentAddress) {
                      onChange('permanentAddress', val);
                    }
                  }}
                  className={fieldClass}
                  placeholder="Enter present address"
                />
                {errors.presentAddress && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.presentAddress}</p>}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Permanent Address <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={value.permanentAddress || ''}
                  onChange={e => onChange('permanentAddress', e.target.value)}
                  className={fieldClass}
                  disabled={value.sameAsPresentAddress}
                  placeholder="Enter permanent address"
                />
                {errors.permanentAddress && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.permanentAddress}</p>}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  State <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    value={value.state || ''}
                    onChange={e => {
                      const val = e.target.value;
                      onChange('state', val);
                      if (val) {
                        const res = validateStateName(val);
                        if (!res.isValid && res.error) {
                          setLocalErrors(prev => ({ ...prev, state: res.error! }));
                        } else {
                          setLocalErrors(prev => {
                            const next = { ...prev };
                            delete next.state;
                            return next;
                          });
                        }
                      } else {
                        setLocalErrors(prev => ({ ...prev, state: 'State is required.' }));
                      }
                    }}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition font-medium appearance-none cursor-pointer pr-10 ${
                      !value.state ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
                    } ${errors.state ? 'border-rose-500 text-rose-700' : 'border-slate-200 dark:border-slate-800 focus:border-brand-500'}`}
                  >
                    <option value="" disabled className="text-slate-400">Select State</option>
                    {VALID_INDIAN_STATES.map(st => (
                      <option key={st} value={st} className="text-slate-900 dark:text-white">{st}</option>
                    ))}
                    {value.state && !VALID_INDIAN_STATES.includes(value.state) && (
                      <option value={value.state} className="text-slate-900 dark:text-white">{value.state}</option>
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.state && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.state}</p>}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  City <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    value={value.city || ''}
                    onChange={e => {
                      const val = e.target.value;
                      onChange('city', val);
                      if (val) {
                        const res = validateCityName(val);
                        if (!res.isValid && res.error) {
                          setLocalErrors(prev => ({ ...prev, city: res.error! }));
                        } else {
                          setLocalErrors(prev => {
                            const next = { ...prev };
                            delete next.city;
                            return next;
                          });
                        }
                      } else {
                        setLocalErrors(prev => ({ ...prev, city: 'City is required.' }));
                      }
                    }}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition font-medium appearance-none cursor-pointer pr-10 ${
                      !value.city ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
                    } ${errors.city ? 'border-rose-500 text-rose-700' : 'border-slate-200 dark:border-slate-800 focus:border-brand-500'}`}
                  >
                    <option value="" disabled className="text-slate-400">Select City</option>
                    {KNOWN_INDIAN_CITIES.map(ct => (
                      <option key={ct} value={ct} className="text-slate-900 dark:text-white">{ct}</option>
                    ))}
                    {value.city && !KNOWN_INDIAN_CITIES.includes(value.city) && (
                      <option value={value.city} className="text-slate-900 dark:text-white">{value.city}</option>
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.city && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.city}</p>}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  PIN Code <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="e.g. 560001"
                  value={value.pinCode || ''}
                  onChange={e => {
                    const pin = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
                    onChange('pinCode', pin);
                    if (!pin.trim()) {
                      onChange('city', '');
                      onChange('state', '');
                      return;
                    }
                    const offline = getOfflinePostalInfo(pin);
                    if (offline) {
                      onChange('city', offline.city);
                      onChange('state', offline.state);
                    }
                    if (pin.length >= 4) {
                      lookupPostalCode(pin).then(info => {
                        if (info) {
                          onChange('city', info.city);
                          onChange('state', info.state);
                        }
                      });
                    }
                  }}
                  className={`${fieldClass} font-mono`}
                />
                {errors.pinCode && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.pinCode}</p>}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Country <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    value={value.country || ''}
                    onChange={e => onChange('country', e.target.value)}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition font-medium appearance-none cursor-pointer pr-10 ${
                      !value.country ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
                    } ${errors.country ? 'border-rose-500 text-rose-700' : 'border-slate-200 dark:border-slate-800 focus:border-brand-500'}`}
                  >
                    <option value="" disabled className="text-slate-400">Select Country</option>
                    {WORLD_COUNTRIES.map(c => (
                      <option key={c} value={c} className="text-slate-900 dark:text-white">{c}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.country && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.country}</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* SECTION 2: EMPLOYMENT DETAILS                        */}
      {/* ---------------------------------------------------- */}
      {activeStep === 2 && canEditEmployment && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <Briefcase className="w-4 h-4 text-brand-600" />
              <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-xs">Employment Information</h3>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {/* Branch / Campus */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Branch / Campus <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    value={value.branch || ''}
                    onChange={e => onChange('branch', e.target.value)}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition font-medium appearance-none cursor-pointer pr-10 ${
                      !value.branch ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
                    } ${errors.branch ? 'border-rose-500 text-rose-700' : 'border-slate-200 dark:border-slate-800 focus:border-brand-500'}`}
                  >
                    {branchList.length === 0 ? (
                      <option value="" disabled className="text-slate-400">No Campuses Configured (Add in Settings)</option>
                    ) : (
                      <>
                        <option value="" disabled className="text-slate-400">Select Branch / Campus</option>
                        {branchList.map(branch => (
                          <option key={branch} value={branch} className="text-slate-900 dark:text-white">
                            {branch}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.branch && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.branch}</p>}
              </div>

              {/* Department (Dynamic Searchable Dropdown with Code & 5 Visible Items) */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Department <span className="text-rose-500">*</span>
                </label>
                <div className="mt-1.5">
                  <SearchableSelect
                    options={departmentSelectOptions}
                    value={value.department}
                    onChange={handleDepartmentChange}
                    placeholder={value.employeeCategory ? `Select ${value.employeeCategory} Department` : 'Select Staff Type First'}
                    searchPlaceholder="Search department or code..."
                    disabled={!value.employeeCategory}
                    error={errors.department}
                  />
                </div>
              </div>

              {/* Designation (Dynamic Searchable Dropdown with 5 Visible Items) */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Designation <span className="text-rose-500">*</span>
                </label>
                <div className="mt-1.5">
                  <SearchableSelect
                    options={designationOptions}
                    value={value.designation}
                    onChange={val => onChange('designation', val)}
                    placeholder={
                      !value.employeeCategory
                        ? 'Select Staff Type First'
                        : !value.department
                        ? 'Select Department First'
                        : `Select Designation for ${value.department.replace(/\s*\([^)]*\)/g, '').trim() || value.department}`
                    }
                    searchPlaceholder="Search designation..."
                    disabled={!value.employeeCategory || !value.department}
                    error={errors.designation}
                  />
                </div>
              </div>

              {/* Employment Type */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Employment Type <span className="text-rose-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select value={value.employmentType || ''} onChange={e => onChange('employmentType', e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium appearance-none cursor-pointer pr-10">
                    <option value="">Select Employment Type</option>
                    <option value="Full-Time">Full-Time</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {errors.employmentType && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.employmentType}</p>}
              </div>

              {/* Date of Joining */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Date of Joining <span className="text-rose-500">*</span>
                </label>
                <DateInput value={value.joiningDate || ''} onChange={e => onChange('joiningDate', e.target.value)} className={fieldClass} />
                {errors.joiningDate && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.joiningDate}</p>}
              </div>

              {/* Reporting Manager */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Reporting Manager <span className="text-slate-400 font-normal">(Optional)</span></label>
                <input
                  type="text"
                  value={value.reportingManager || ''}
                  onChange={e => onChange('reportingManager', e.target.value)}
                  className={fieldClass}
                />
              </div>

              {/* Salary Structure (Automatic Payroll Assignment) */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Salary Structure <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    value={value.salaryStructureId ? String(value.salaryStructureId) : ''}
                    onChange={e => {
                      const selectedId = e.target.value;
                      const matched = (salaryStructures || []).find((s: any) => String(s.id || s.structureId) === selectedId);
                      onChange('salaryStructureId', selectedId);
                      onChange('salaryStructureName', matched ? (matched.structureName || matched.name) : '');
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium appearance-none cursor-pointer pr-10"
                  >
                    <option value="">No Structure (Assign Later in Payroll)</option>
                    {(salaryStructures || []).map((s: any) => (
                      <option key={s.id || s.structureId} value={String(s.id || s.structureId)}>
                        {s.structureName || s.name} - ₹{Number(s.grossSalary || s.baseSalary || 0).toLocaleString('en-IN')}/mo
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

            </div>

            {/* Driver / Transport Driving License Credentials */}
            {((value.designation || '').toLowerCase().includes('driver') || (value.department || '').toLowerCase().includes('transport')) && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 text-xs">Driving License & Transport Credentials</h4>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Driving License Number
                    </label>
                    <input
                      type="text"
                      maxLength={22}
                      placeholder="e.g. DL-2026-0073 or MH-12-20200012345"
                      value={value.licenseNumber || ''}
                      onChange={e => onChange('licenseNumber', sanitizeDrivingLicenseInput(e.target.value))}
                      onBlur={() => {
                        if (value.licenseNumber) {
                          onChange('licenseNumber', normalizeDrivingLicense(value.licenseNumber));
                        }
                      }}
                      className={fieldClass + ' font-mono'}
                    />
                    {value.licenseNumber && !validateDrivingLicense(value.licenseNumber, false).isValid && (
                      <p className="text-[11px] font-bold text-rose-500 mt-1 leading-tight">
                        {DRIVING_LICENCE_ERROR_MESSAGE}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      License Type
                    </label>
                    <select
                      value={value.licenseType || 'Commercial (HMV)'}
                      onChange={e => onChange('licenseType', e.target.value)}
                      className={fieldClass + ' cursor-pointer'}
                    >
                      <option value="Commercial (HMV)">Commercial (HMV)</option>
                      <option value="Heavy Motor Vehicle">Heavy Motor Vehicle</option>
                      <option value="Light Motor Vehicle">Light Motor Vehicle (LMV)</option>
                      <option value="Transport Vehicle">Transport Vehicle</option>
                      <option value="Commercial (LMV)">Commercial (LMV)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      License Expiry Date
                    </label>
                    <DateInput
                      value={value.licenseExpiryDate || ''}
                      onChange={e => onChange('licenseExpiryDate', e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                </div>
              </div>
            )}

            {value.employeeCategory === 'Teaching Staff' && (
              <div className="border-t border-slate-200/80 dark:border-slate-800 pt-3.5 mt-3 space-y-3">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                  <h4 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                    Academic Allocations
                  </h4>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Assigned Classes */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        Assigned Classes
                        <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">(Select all that apply)</span>
                      </label>
                      {(value.assignedClasses || []).length > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/60">
                          {(value.assignedClasses || []).length} selected
                        </span>
                      )}
                    </div>

                    {/* Neat Search Bar */}
                    <div className="relative group">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                        <Search className="w-4 h-4 text-slate-400 group-focus-within:text-brand-600 dark:group-focus-within:text-brand-400 transition-colors" />
                      </div>
                      <input
                        type="text"
                        placeholder="Search class sections..."
                        value={classSearch}
                        onChange={e => setClassSearch(e.target.value)}
                        className="w-full pl-9 pr-9 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:text-xs shadow-xs hover:border-slate-400 dark:hover:border-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-brand-500 dark:focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 outline-none transition-all duration-200"
                      />
                      {classSearch && (
                        <button
                          type="button"
                          onClick={() => setClassSearch('')}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          aria-label="Clear search"
                        >
                          <span className="p-0.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Checkbox Options Container */}
                    <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-2.5 space-y-1 divide-y divide-slate-100 dark:divide-slate-800/60 custom-scrollbar">
                      {filteredClassSectionOptions.length === 0 ? (
                        <p className="text-slate-400 italic text-[11px] text-center py-6">No matching classes found.</p>
                      ) : (
                        filteredClassSectionOptions.map(clsSec => {
                          const isChecked = (value.assignedClasses || []).includes(clsSec);
                          return (
                            <label
                              key={clsSec}
                              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer text-xs font-semibold transition-colors ${
                                isChecked
                                  ? 'bg-brand-50/70 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 font-bold'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={e => {
                                  const current = value.assignedClasses || [];
                                  const next = e.target.checked
                                    ? [...current, clsSec]
                                    : current.filter(c => c !== clsSec);
                                  onChange('assignedClasses', next);
                                }}
                                className="rounded border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500 w-4 h-4 cursor-pointer"
                              />
                              <span>{clsSec}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Assigned Subjects */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        Assigned Subjects
                        <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">(Select all that apply)</span>
                      </label>
                      {(value.assignedSubjects || []).length > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/60">
                          {(value.assignedSubjects || []).length} selected
                        </span>
                      )}
                    </div>

                    {/* Neat Search Bar */}
                    <div className="relative group">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                        <Search className="w-4 h-4 text-slate-400 group-focus-within:text-brand-600 dark:group-focus-within:text-brand-400 transition-colors" />
                      </div>
                      <input
                        type="text"
                        placeholder="Search subjects..."
                        value={subjectSearch}
                        onChange={e => setSubjectSearch(e.target.value)}
                        className="w-full pl-9 pr-9 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:text-xs shadow-xs hover:border-slate-400 dark:hover:border-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-brand-500 dark:focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 outline-none transition-all duration-200"
                      />
                      {subjectSearch && (
                        <button
                          type="button"
                          onClick={() => setSubjectSearch('')}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          aria-label="Clear search"
                        >
                          <span className="p-0.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Checkbox Options Container */}
                    <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-2.5 space-y-1 divide-y divide-slate-100 dark:divide-slate-800/60 custom-scrollbar">
                      {filteredSubjectOptions.length === 0 ? (
                        <p className="text-slate-400 italic text-[11px] text-center py-6">No matching subjects found.</p>
                      ) : (
                        filteredSubjectOptions.map(subj => {
                          const isChecked = (value.assignedSubjects || []).includes(subj);
                          const matchingSubject = subjects.find(s => s.name === subj);
                          const subjectCode = matchingSubject?.code;
                          const displayLabel = subjectCode ? `${subj} (${subjectCode})` : subj;
                          return (
                            <label
                              key={subj}
                              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer text-xs font-semibold transition-colors ${
                                isChecked
                                  ? 'bg-brand-50/70 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 font-bold'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={e => {
                                  const current = value.assignedSubjects || [];
                                  const next = e.target.checked
                                    ? [...current, subj]
                                    : current.filter(s => s !== subj);
                                  onChange('assignedSubjects', next);
                                }}
                                className="rounded border-slate-300 dark:border-slate-600 text-brand-600 focus:ring-brand-500 w-4 h-4 cursor-pointer"
                              />
                              <span className="select-none">{displayLabel}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                {duplicateTeacher && (
                  <div className="mt-4 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 flex items-start gap-2.5 animate-in fade-in slide-in-from-top-1">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-bold text-[11px]">Potential Workload Conflict</p>
                      <p className="text-[10px] mt-0.5 leading-relaxed">
                        <strong>{duplicateTeacher.teacherName}</strong> is already registered with the designation <strong>"{duplicateTeacher.designation}"</strong> and teaches <strong>{duplicateTeacher.subjects.join(', ')}</strong> in <strong>{duplicateTeacher.classes.join(', ')}</strong>. You can proceed with registration, but this might conflict in timetable auto-generation.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* SECTION 3: QUALIFICATION                             */}
      {/* ---------------------------------------------------- */}
      {activeStep === 3 && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-brand-600" />
                <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-xs">Academic & Professional Qualifications</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingQualId(null);
                  setQualForm({
                    id: '',
                    qualification: '',
                    specialization: '',
                    institution: '',
                    boardUniversity: '',
                    passingYear: '',
                    percentageCgpa: ''
                  });
                  setQualFormErrors({});
                  setCustomQualActive(false);
                  setIsAddingQual(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" /> Add Qualification
              </button>
            </div>

            {/* Added Qualifications Table / Cards */}
            {value.qualifications.length === 0 && !isAddingQual ? (
              <div className="p-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-slate-400">
                <GraduationCap className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="font-bold">No qualifications added yet.</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Click "+ Add Qualification" to record degrees, 10th/SSC, 12th/Intermediate, or certifications.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {value.qualifications.map(q => (
                  <div key={q.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-black text-slate-900 dark:text-white text-xs">
                        {q.qualification} <span className="font-normal text-slate-500">({q.specialization || 'General'})</span>
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">
                        {q.institution} • {q.boardUniversity} • Passed: {q.passingYear} • Score: {q.percentageCgpa || 'N/A'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQualId(q.id);
                          setQualForm(q);
                          setQualFormErrors({});
                          setCustomQualActive(!PRESET_QUALIFICATIONS.includes(q.qualification));
                          setIsAddingQual(true);
                        }}
                        className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQualification(q.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Inline Add / Edit Qualification Form */}
            {isAddingQual && (
              <div className="p-4 rounded-xl border border-brand-200 dark:border-brand-900 bg-brand-50/30 dark:bg-brand-950/20 space-y-3 mt-3">
                {editingQualId && (
                  <h4 className="font-black text-slate-900 dark:text-white text-xs mb-1.5">
                    Edit Qualification
                  </h4>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Qualification Level / Degree <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={
                        PRESET_QUALIFICATIONS.includes(qualForm.qualification)
                          ? qualForm.qualification
                          : (qualForm.qualification || customQualActive ? 'Other (Specify Below)' : '')
                      }
                      onChange={e => {
                        const val = e.target.value;
                        if (val === 'Other (Specify Below)') {
                          setCustomQualActive(true);
                          setQualForm(prev => ({
                            ...prev,
                            qualification: PRESET_QUALIFICATIONS.includes(prev.qualification) ? '' : prev.qualification
                          }));
                        } else {
                          setCustomQualActive(false);
                          setQualForm(prev => ({ ...prev, qualification: val }));
                        }
                        setQualFormErrors(prev => ({ ...prev, qualification: '' }));
                      }}
                      className={`${fieldClass} ${qualFormErrors.qualification ? 'border-rose-500 bg-rose-50/20' : ''}`}
                    >
                      <option value="">Select Qualification Level / Degree...</option>
                      {PRESET_QUALIFICATIONS.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>

                    {(customQualActive || (qualForm.qualification && !PRESET_QUALIFICATIONS.includes(qualForm.qualification))) && (
                      <input
                        type="text"
                        placeholder="Specify Custom Qualification Level / Degree Title"
                        value={qualForm.qualification}
                        onChange={e => {
                          setQualForm(prev => ({ ...prev, qualification: e.target.value }));
                          setQualFormErrors(prev => ({ ...prev, qualification: '' }));
                        }}
                        className={`${fieldClass} mt-2`}
                      />
                    )}
                    {qualFormErrors.qualification && (
                      <p className="text-[10px] font-bold text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {qualFormErrors.qualification}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Specialization / Subject
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Science, Mathematics, MPC, General"
                      value={qualForm.specialization}
                      onChange={e => {
                        setQualForm(prev => ({ ...prev, specialization: e.target.value }));
                        setQualFormErrors(prev => ({ ...prev, specialization: '' }));
                      }}
                      className={`${fieldClass} ${qualFormErrors.specialization ? 'border-rose-500 bg-rose-50/20' : ''}`}
                    />
                    {qualFormErrors.specialization && (
                      <p className="text-[10px] font-bold text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {qualFormErrors.specialization}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Institution / School / College <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. St. Xavier High School / Delhi University"
                      value={qualForm.institution}
                      onChange={e => {
                        setQualForm(prev => ({ ...prev, institution: e.target.value }));
                        setQualFormErrors(prev => ({ ...prev, institution: '' }));
                      }}
                      className={`${fieldClass} ${qualFormErrors.institution ? 'border-rose-500 bg-rose-50/20' : ''}`}
                    />
                    {qualFormErrors.institution && (
                      <p className="text-[10px] font-bold text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {qualFormErrors.institution}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Board / University <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. State Board, CBSE, ICSE, University"
                      value={qualForm.boardUniversity}
                      onChange={e => {
                        setQualForm(prev => ({ ...prev, boardUniversity: e.target.value }));
                        setQualFormErrors(prev => ({ ...prev, boardUniversity: '' }));
                      }}
                      className={`${fieldClass} ${qualFormErrors.boardUniversity ? 'border-rose-500 bg-rose-50/20' : ''}`}
                    />
                    {qualFormErrors.boardUniversity && (
                      <p className="text-[10px] font-bold text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {qualFormErrors.boardUniversity}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Passing Year <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      placeholder={`e.g. 2018 (Max ${new Date().getFullYear()})`}
                      value={qualForm.passingYear}
                      onChange={e => {
                        const cleanVal = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
                        setQualForm(prev => ({ ...prev, passingYear: cleanVal }));
                        if (cleanVal.length === 4) {
                          const err = validatePassingYearValue(cleanVal);
                          setQualFormErrors(prev => ({ ...prev, passingYear: err }));
                        } else if (cleanVal.length > 0) {
                          setQualFormErrors(prev => ({ ...prev, passingYear: 'Passing year must be a 4-digit year.' }));
                        } else {
                          setQualFormErrors(prev => ({ ...prev, passingYear: '' }));
                        }
                      }}
                      onBlur={e => {
                        const err = validatePassingYearValue(e.target.value);
                        setQualFormErrors(prev => ({ ...prev, passingYear: err }));
                      }}
                      className={`${fieldClass} ${qualFormErrors.passingYear ? 'border-rose-500 bg-rose-50/20' : ''}`}
                    />
                    {qualFormErrors.passingYear && (
                      <p className="text-[10px] font-bold text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {qualFormErrors.passingYear}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Percentage / CGPA <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 85% or 8.5 CGPA"
                      value={qualForm.percentageCgpa}
                      onChange={e => {
                        const val = e.target.value;
                        setQualForm(prev => ({ ...prev, percentageCgpa: val }));
                        if (val.trim()) {
                          const err = validatePercentageCgpaValue(val);
                          setQualFormErrors(prev => ({ ...prev, percentageCgpa: err }));
                        } else {
                          setQualFormErrors(prev => ({ ...prev, percentageCgpa: '' }));
                        }
                      }}
                      onBlur={e => {
                        const err = validatePercentageCgpaValue(e.target.value);
                        setQualFormErrors(prev => ({ ...prev, percentageCgpa: err }));
                      }}
                      className={`${fieldClass} ${qualFormErrors.percentageCgpa ? 'border-rose-500 bg-rose-50/20' : ''}`}
                    />
                    {qualFormErrors.percentageCgpa && (
                      <p className="text-[10px] font-bold text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" /> {qualFormErrors.percentageCgpa}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingQual(false);
                      setQualFormErrors({});
                    }}
                    className="px-3 py-1.5 rounded-xl btn-glass-secondary text-slate-600 dark:text-slate-300 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveQualification}
                    className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-xs"
                  >
                    Save Qualification
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* SECTION 4: EXPERIENCE                                */}
      {/* ---------------------------------------------------- */}
      {activeStep === 4 && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-brand-600" />
                <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-xs">Work Experience History</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingExpId(null);
                  setExpForm({
                    id: '',
                    previousOrganization: '',
                    designation: '',
                    fromDate: '',
                    toDate: '',
                    totalExperience: '0 Years 0 Months',
                    reasonForLeaving: ''
                  });
                  setIsAddingExp(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" /> Add Experience
              </button>
            </div>

            {/* Added Experiences List */}
            {value.experiences.length === 0 && !isAddingExp ? (
              <div className="p-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-slate-400">
                <Award className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="font-bold">No experience records added yet.</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Click "+ Add Experience" to record prior employment details.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {value.experiences.map(e => (
                  <div key={e.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-black text-slate-900 dark:text-white text-xs">
                        {e.designation} <span className="font-normal text-slate-500">at {e.previousOrganization}</span>
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">
                        {e.fromDate} to {e.toDate} • Total: <strong className="text-brand-600">{e.totalExperience}</strong> • Reason: {e.reasonForLeaving || 'N/A'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpId(e.id);
                          setExpForm(e);
                          setIsAddingExp(true);
                        }}
                        className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExperience(e.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Inline Add / Edit Experience Form */}
            {isAddingExp && (
              <div className="p-4 rounded-xl border border-brand-200 dark:border-brand-900 bg-brand-50/30 dark:bg-brand-950/20 space-y-3 mt-3">
                {editingExpId && (
                  <h4 className="font-black text-slate-900 dark:text-white text-xs mb-1.5">
                    Edit Experience Record
                  </h4>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Previous Organization</label>
                    <input
                      type="text"
                      value={expForm.previousOrganization}
                      onChange={e => setExpForm(prev => ({ ...prev, previousOrganization: e.target.value }))}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Designation Held</label>
                    <input
                      type="text"
                      value={expForm.designation}
                      onChange={e => setExpForm(prev => ({ ...prev, designation: e.target.value }))}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">From Date</label>
                    <input
                      type="date"
                      value={expForm.fromDate}
                      max={expForm.toDate || new Date().toISOString().split('T')[0]}
                      onChange={e => {
                        const from = e.target.value;
                        const today = new Date().toISOString().split('T')[0];
                        if (from && from > today) {
                          addToast('warning', 'Invalid Date', 'From Date cannot be in the future.');
                          return;
                        }
                        const computed = calculateExperienceYearsMonths(from, expForm.toDate);
                        setExpForm(prev => ({ ...prev, fromDate: from, totalExperience: computed }));
                      }}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">To Date</label>
                    <input
                      type="date"
                      value={expForm.toDate}
                      min={expForm.fromDate || undefined}
                      max={new Date().toISOString().split('T')[0]}
                      onChange={e => {
                        const to = e.target.value;
                        const today = new Date().toISOString().split('T')[0];
                        if (to && to > today) {
                          addToast('warning', 'Invalid Date', 'To Date cannot be in the future.');
                          return;
                        }
                        const computed = calculateExperienceYearsMonths(expForm.fromDate, to);
                        setExpForm(prev => ({ ...prev, toDate: to, totalExperience: computed }));
                      }}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Total Experience</label>
                    <input
                      type="text"
                      value={calculateExperienceYearsMonths(expForm.fromDate, expForm.toDate)}
                      readOnly
                      className={`${fieldClass} bg-slate-100 dark:bg-slate-900 font-bold text-brand-600 cursor-not-allowed`}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Reason for Leaving</label>
                    <input
                      type="text"
                      value={expForm.reasonForLeaving}
                      onChange={e => setExpForm(prev => ({ ...prev, reasonForLeaving: e.target.value }))}
                      className={fieldClass}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAddingExp(false)}
                    className="px-3 py-1.5 rounded-xl btn-glass-secondary text-slate-600 dark:text-slate-300 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveExperience}
                    className="px-3 py-1.5 rounded-xl bg-brand-600 text-white font-bold"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* SECTION 5: UPLOAD DOCUMENTS                          */}
      {activeStep === 5 && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-brand-600" />
                <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-xs">Upload Documents</h3>
              </div>
              <span className="text-[11px] text-slate-400 font-bold">
                {value.documents.length} File(s) Uploaded
              </span>
            </div>

            {/* Document Selection & Upload Form */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-905 space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Select Document Type <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={selectedDocType}
                      onChange={(e) => setSelectedDocType(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-850 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none transition focus:border-brand-500 text-slate-900 dark:text-white font-medium appearance-none cursor-pointer pr-10"
                    >
                      <option value="">Select Document Type</option>
                      {DOCUMENT_GROUPS.map((group) => (
                        <optgroup key={group.label} label={group.label}>
                          {group.types.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Choose File <span className="text-slate-400 font-normal">(PDF, JPEG, PNG, DOC • Max: 3MB)</span>
                  </label>
                  <label
                    className={`flex items-center justify-center gap-2 p-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-brand-50/50 cursor-pointer transition text-slate-500 text-xs font-bold ${!selectedDocType ? "opacity-50 cursor-not-allowed pointer-events-none" : ""}`}
                  >
                    <Upload className="w-3.5 h-3.5 text-brand-600" />
                    <span>Choose File</span>
                    <input
                      type="file"
                      disabled={!selectedDocType}
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,image/jpeg,image/png,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => {
                        handleDocumentFileUpload(e, selectedDocType);
                        setSelectedDocType(""); // Reset selection
                      }}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                    Accepts JPEG, JPG, PNG, WEBP, PDF, DOC, DOCX up to 3MB
                  </p>
                </div>
              </div>
            </div>

            {/* List of Uploaded Documents */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-700 dark:text-slate-300 text-[10px] uppercase tracking-wider">Uploaded Documents List</h4>
              {value.documents.length === 0 ? (
                <div className="text-center py-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/20 text-slate-400 text-xs">
                  No documents uploaded yet. Select a type and choose a file to upload.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {value.documents.map((uploaded) => (
                    <div
                      key={uploaded.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 flex items-center justify-between"
                    >
                      <div className="min-w-0 pr-2 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-slate-900 dark:text-white text-xs">{uploaded.docType}</span>
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[9px] font-bold">
                            ✓ Uploaded
                          </span>
                        </div>
                        <p className="truncate text-[10px] font-medium text-slate-550 dark:text-slate-400">{uploaded.fileName}</p>
                        <p className="text-[9px] text-slate-400 font-bold">{uploaded.fileSize} • {formatUploadedDate(uploaded.uploadedAt)}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(uploaded)}
                          className="p-1.5 rounded-lg hover:bg-slate-250 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Preview Document"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={uploaded.fileUrl}
                          download={uploaded.fileName}
                          className="p-1.5 rounded-lg hover:bg-slate-250 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Download Document"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDeleteDocument(uploaded.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                          title="Delete Document"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* SECTION 6: REVIEW & SUBMIT                           */}
      {/* ---------------------------------------------------- */}
      {activeStep === 6 && (
        <div className="space-y-4 animate-in fade-in duration-150 text-left">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-6 space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-tight text-sm">Review Employee Details</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Personal Information */}
              <div className="space-y-3 p-4 rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-900/40">
                <h4 className="font-extrabold text-xs text-brand-600 dark:text-brand-400 uppercase tracking-wider border-b pb-1.5 border-slate-200/60 dark:border-slate-800">
                  Personal Information
                </h4>
                <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-[11px]">
                  <div>
                    <span className="text-slate-400 font-medium">Staff Type:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.employeeCategory || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Staff ID (Emp ID):</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.empId || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Full Name:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">
                      {[value.firstName, value.middleName, value.lastName].filter(Boolean).join(" ")}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Gender:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.gender || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Date of Birth:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.dob || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Blood Group:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.bloodGroup || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Mobile Number:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.mobileNumber || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Email Address:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5 truncate">{value.email || "N/A"}</p>
                  </div>
                </div>
              </div>

              {/* Identity & Address */}
              <div className="space-y-3 p-4 rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-900/40">
                <h4 className="font-extrabold text-xs text-brand-600 dark:text-brand-400 uppercase tracking-wider border-b pb-1.5 border-slate-200/60 dark:border-slate-800">
                  Identity & Address Details
                </h4>
                <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-[11px]">
                  <div>
                    <span className="text-slate-400 font-medium">Aadhaar Number:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.aadhaarNumber || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">PAN Number:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.panNumber || "N/A"}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-400 font-medium">Present Address:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5 leading-relaxed">
                      {[value.presentAddress, value.city, value.state, value.pinCode, value.country].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-400 font-medium">Permanent Address:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5 leading-relaxed">
                      {value.sameAsPresentAddress
                        ? "Same as Present Address"
                        : [value.permanentAddress, value.city, value.state, value.pinCode, value.country].filter(Boolean).join(", ")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Employment Information */}
              <div className="space-y-3 p-4 rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-900/40 col-span-1 md:col-span-2">
                <h4 className="font-extrabold text-xs text-brand-600 dark:text-brand-400 uppercase tracking-wider border-b pb-1.5 border-slate-200/60 dark:border-slate-800">
                  Employment Details
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 gap-x-4 text-[11px]">
                  <div>
                    <span className="text-slate-400 font-medium">Branch/Campus:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.branch || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Department:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.department || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Designation:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.designation || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Employment Type:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.employmentType || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Date of Joining:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.joiningDate || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium">Is Class Teacher:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5">{value.isClassTeacher || "No"}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-400 font-medium">Allocated Classes & Subjects:</span>
                    <p className="font-bold text-slate-850 dark:text-slate-200 mt-0.5 leading-relaxed">
                      {value.assignedClasses?.length > 0
                        ? `Classes: ${value.assignedClasses.join(", ")} | Subjects: ${value.assignedSubjects?.join(", ") || "None"}`
                        : "None Allocated"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Qualifications & Past Experience */}
              <div className="space-y-4 col-span-1 md:col-span-2">
                <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-900/40">
                  <h4 className="font-extrabold text-xs text-brand-600 dark:text-brand-400 uppercase tracking-wider border-b pb-1.5 border-slate-200/60 dark:border-slate-800 mb-2">
                    Qualifications ({value.qualifications.length})
                  </h4>
                  {value.qualifications.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic">No qualifications added.</p>
                  ) : (
                    <div className="space-y-1.5 text-[11px]">
                      {value.qualifications.map((q, idx) => (
                        <div key={q.id || idx} className="flex justify-between border-b border-slate-200/40 dark:border-slate-800/40 pb-1">
                          <span className="font-bold text-slate-800 dark:text-slate-200">{q.qualification} in {q.specialization || 'General'}</span>
                          <span className="text-slate-450">{q.institution} ({q.passingYear}) • {q.percentageCgpa}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-900/40">
                  <h4 className="font-extrabold text-xs text-brand-600 dark:text-brand-400 uppercase tracking-wider border-b pb-1.5 border-slate-200/60 dark:border-slate-800 mb-2">
                    Work Experience ({value.experiences.length})
                  </h4>
                  {value.experiences.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic">No prior experience added.</p>
                  ) : (
                    <div className="space-y-1.5 text-[11px]">
                      {value.experiences.map((exp, idx) => (
                        <div key={exp.id || idx} className="flex justify-between border-b border-slate-200/40 dark:border-slate-800/40 pb-1">
                          <span className="font-bold text-slate-800 dark:text-slate-200">{exp.designation} at {exp.previousOrganization}</span>
                          <span className="text-slate-450">{exp.fromDate} to {exp.toDate} ({exp.totalExperience} Year(s))</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Uploaded Documents */}
              <div className="space-y-3 p-4 rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-900/40 col-span-1 md:col-span-2">
                <h4 className="font-extrabold text-xs text-brand-600 dark:text-brand-400 uppercase tracking-wider border-b pb-1.5 border-slate-200/60 dark:border-slate-800">
                  Uploaded Documents ({value.documents.length})
                </h4>
                {value.documents.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic">No files uploaded.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    {value.documents.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/65 dark:border-slate-800/65">
                        <span className="font-bold text-slate-800 dark:text-slate-200">{doc.docType}</span>
                        <span className="text-slate-400 truncate max-w-[150px]">{doc.fileName}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ----------------- STEPPER NAVIGATION FOOTER ----------------- */}
      <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          disabled={currentStepIndex <= 0}
          onClick={() => {
            if (currentStepIndex > 0) {
              setLocalErrors({});
              setActiveStep(steps[currentStepIndex - 1].number);
            }
          }}
          className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Previous Step
        </button>

        <span className="text-[11px] font-bold text-slate-400">
          Step {currentStepIndex >= 0 ? currentStepIndex + 1 : 1} of {steps.length}
        </span>

        {currentStepIndex === steps.length - 1 ? (
          <button
            key="submit-staff-btn"
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-black text-xs shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSubmitting
              ? 'Saving...'
              : staffToEdit
                ? 'Save Changes'
                : 'Create Employee Record'}
          </button>
        ) : (
          <button
            key="next-staff-btn"
            type="button"
            onClick={() => {
              if (validateStep(activeStep)) {
                if (currentStepIndex < steps.length - 1) {
                  const nextStepNum = steps[currentStepIndex + 1].number;
                  onSaveStep?.(activeStep, nextStepNum);
                  setActiveStep(nextStepNum);
                }
              }
            }}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-black text-xs shadow-xs cursor-pointer"
          >
            Save & Next
          </button>
        )}
      </div>

      {/* DOCUMENT PREVIEW MODAL */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onClick={() => setPreviewDoc(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2.5">
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-sm">{previewDoc.docType} Preview</h3>
                <p className="text-[10px] text-slate-400">{previewDoc.fileName}</p>
              </div>
              <button onClick={() => setPreviewDoc(null)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 font-bold">✕</button>
            </div>
            <div className="p-4 bg-slate-100 dark:bg-slate-950 rounded-xl flex items-center justify-center min-h-[220px] max-h-[380px] overflow-auto">
              {previewDoc.fileUrl && (
                previewDoc.fileUrl.startsWith('data:image/') ||
                /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(previewDoc.fileUrl) ||
                previewDoc.fileName.match(/\.(png|jpe?g|gif|webp|bmp|svg)$/i)
              ) ? (
                <img 
                  src={previewDoc.fileUrl} 
                  alt={previewDoc.fileName} 
                  className="max-w-full max-h-[340px] object-contain rounded-lg shadow-sm"
                />
              ) : previewDoc.fileUrl && (
                previewDoc.fileUrl.startsWith('data:application/pdf') ||
                /\.pdf$/i.test(previewDoc.fileName) ||
                /\.pdf$/i.test(previewDoc.fileUrl)
              ) ? (
                <iframe
                  src={previewDoc.fileUrl}
                  title={previewDoc.fileName}
                  className="w-full h-[340px] rounded-lg border border-slate-200 dark:border-slate-800"
                />
              ) : (
                <div className="text-center p-4">
                  <FileText className="w-12 h-12 text-brand-500 mx-auto mb-2" />
                  <p className="text-slate-700 dark:text-slate-300 font-bold text-xs">
                    {previewDoc.fileName}
                  </p>
                  <p className="text-slate-400 text-[10px] mt-1">
                    Direct inline preview is not supported for this file type. You can download and inspect it.
                  </p>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <a
                href={previewDoc.fileUrl}
                download={previewDoc.fileName}
                className="px-4 py-2 rounded-xl bg-brand-600 text-white font-bold text-xs"
              >
                Download Document
              </a>
              <button onClick={() => setPreviewDoc(null)} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
