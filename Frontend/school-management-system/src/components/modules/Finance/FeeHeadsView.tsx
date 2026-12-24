import React, { useState, useMemo, useEffect } from 'react';
import { Tag, Plus, Search, Edit, Trash2, CheckCircle2, XCircle, Building2, Bus, Shirt, BookOpen, AlertTriangle, Calculator, Calendar, UserCheck, Loader2 } from 'lucide-react';
import { FeeHead, FeeHeadCategory, FeeHeadFrequency, FeePaymentEligibility } from '../../../types';
import { useData, matchesAcademicYear } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { ExportButton } from '../../common/ExportButton';
import { ConfirmModal } from '../../common/ConfirmModal';
import { ValidatedSearchInput } from '../../common/ValidatedSearchInput';
import { Pagination } from '../../common/Pagination';
import { compareClassesAscending } from '../../../utils/classSorter';
import { getHostelBlocks } from '../../../api/hostel';

const SYSTEM_FEE_TYPES: FeeHeadCategory[] = [
  'Tuition Fee',
  'Admission Fee',
  'Others',
  'Hostel',
  'Transport',
  'Uniform'
];

const FREQUENCIES: FeeHeadFrequency[] = [
  'One Time', 'Monthly', 'Term-wise', 'Quarterly', 'Half Yearly', 'Annual', 'Custom'
];

export const FeeHeadsView: React.FC = () => {
  const {
    feeHeads,
    addFeeHead,
    updateFeeHead,
    deleteFeeHead,
    toggleFeeHeadStatus,
    academicClasses,
    branches,
    academicYearFeeSchedules,
    academicYears,
    routeMasters,
    transportRoutes,
    pickupPoints,
    vehicleMasters,
    uniforms,
    uniformSizes,
    hostelMasters = [],
    financeHostelConfigs = [],
    updateFinanceHostelConfig,
    addFinanceHostelConfig,
    fetchAcademicClasses,
    fetchFinanceData,
  } = useData();

  const { selectedAcademicYear } = useAuth();
  const { addToast } = useToast();

  useEffect(() => {
    if ((!academicClasses || academicClasses.length === 0) && fetchAcademicClasses) {
      fetchAcademicClasses().catch(() => {});
    }
    if ((!feeHeads || feeHeads.length === 0) && fetchFinanceData) {
      fetchFinanceData().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const classOptions = useMemo(() => {
    if (academicClasses && academicClasses.length > 0) {
      const list = academicClasses.map((c: any) => c.name || c.className).filter(Boolean);
      return Array.from(new Set(list)).sort(compareClassesAscending);
    }
    return [];
  }, [academicClasses]);

  const categoryOptions = useMemo(() => {
    const list = [...SYSTEM_FEE_TYPES];
    (feeHeads || []).forEach(h => {
      if (h.category && !list.includes(h.category) && h.category !== 'Tuition') {
        list.push(h.category);
      }
    });
    return list;
  }, [feeHeads]);

  const branchOptions = useMemo(() => {
    if (branches && branches.length > 0) {
      const names = branches.map((b: any) => typeof b === 'string' ? b : (b.name || b.branchName || b.branch)).filter(Boolean);
      const unique = Array.from(new Set(names));
      if (!unique.includes('All Branches')) unique.unshift('All Branches');
      return unique;
    }
    return ['All Branches'];
  }, [branches]);

  const sectionOptions = useMemo(() => {
    if (academicClasses && Array.isArray(academicClasses)) {
      const extracted: string[] = [];
      academicClasses.forEach((c: any) => {
        if (Array.isArray(c.sections)) {
          c.sections.forEach((s: any) => {
            const sName = typeof s === 'string' ? s : (s.name || s.sectionName);
            if (sName) extracted.push(sName);
          });
        }
      });
      if (extracted.length > 0) {
        return Array.from(new Set(['All Sections', ...extracted]));
      }
    }
    return ['All Sections', 'Section A', 'Section B', 'Section C', 'Section D'];
  }, [academicClasses]);

  const availableAcademicTerms = useMemo(() => {
    const activeAY = selectedAcademicYear || (academicYears && (academicYears[0]?.academicYear || (academicYears[0] as any)?.name)) || '';
    const schedule = (academicYearFeeSchedules || []).find((s) => matchesAcademicYear(s.academicYear, activeAY));
    if (schedule && schedule.terms && schedule.terms.length > 0) {
      return [...schedule.terms].sort((a, b) => a.sequence - b.sequence).map(t => t.termName || t.id);
    }
    const anyScheduleWithTerms = (academicYearFeeSchedules || []).find(s => s.terms && s.terms.length > 0);
    if (anyScheduleWithTerms) {
      return [...anyScheduleWithTerms.terms].sort((a, b) => a.sequence - b.sequence).map((t) => t.termName || t.id);
    }
    return [];
  }, [academicYearFeeSchedules, selectedAcademicYear, academicYears]);

  // Combined Route list from routeMasters or transportRoutes
  const availableRoutes = useMemo(() => {
    if (routeMasters && routeMasters.length > 0) {
      return routeMasters.map(r => ({ id: r.id, routeName: r.routeName, routeCode: r.routeCode }));
    }
    if (transportRoutes && transportRoutes.length > 0) {
      return transportRoutes.map((r: any) => ({
        id: r.id,
        routeName: r.routeName || r.name || 'Route',
        routeCode: r.routeCode || r.code || ''
      }));
    }
    return [];
  }, [routeMasters, transportRoutes]);

  const formatClassDisplayName = (cls: string) => {
    if (!cls) return '';
    return cls.replace(/^Class\s+/i, '').trim();
  };

  const formatClassListForDisplay = (classes?: string[]) => {
    if (!classes || classes.length === 0) return 'None';
    return classes.map(formatClassDisplayName).join(', ');
  };

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedFrequency, setSelectedFrequency] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingHead, setEditingHead] = useState<FeeHead | null>(null);
  const [deletingHead, setDeletingHead] = useState<FeeHead | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [liveHostelBlocks, setLiveHostelBlocks] = useState<Array<{ id: string; hostelName: string }>>([]);

  useEffect(() => {
    let isMounted = true;
    getHostelBlocks()
      .then((blocks) => {
        if (isMounted && Array.isArray(blocks) && blocks.length > 0) {
          setLiveHostelBlocks(
            blocks.map((b: any) => ({
              id: String(b.hostelId || b.id),
              hostelName: b.hostelName || `Block #${b.hostelId}`,
            }))
          );
        } else if (isMounted && hostelMasters && hostelMasters.length > 0) {
          setLiveHostelBlocks(
            hostelMasters.map((b: any) => ({
              id: String(b.id || b.hostelId),
              hostelName: b.hostelName || b.name,
            }))
          );
        }
      })
      .catch(() => {
        if (isMounted && hostelMasters && hostelMasters.length > 0) {
          setLiveHostelBlocks(
            hostelMasters.map((b: any) => ({
              id: String(b.id || b.hostelId),
              hostelName: b.hostelName || b.name,
            }))
          );
        }
      });
    return () => {
      isMounted = false;
    };
  }, [hostelMasters]);

  const [formData, setFormData] = useState<Partial<FeeHead>>({
    name: '',
    code: '',
    category: '' as any,
    frequency: 'Term-wise',
    defaultAmount: '' as any,
    amount: '' as any,
    mandatory: false,
    applicableClasses: [],
    applicableBranches: [],
    applicableSections: [],
    paymentEligibility: '' as any,
    applicableTerms: [],
    taxPercentage: 0,
    displayOrder: '' as any,
    status: 'Active',
    hostelBlockId: '',
    hostelBlockName: 'All',
    transportRouteId: '',
    transportRouteName: '',
    transportVehicleId: '',
    transportVehicleNo: '',
    transportStopId: '',
    transportStopName: '',
    uniformItemId: '',
    uniformItemName: '',
    uniformSize: ''
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Dynamic filter for pickup points based on selected route
  const availablePickupPoints = useMemo(() => {
    if (!formData.transportRouteId) return [];
    return (pickupPoints || []).filter((p: any) =>
      String(p.routeId) === String(formData.transportRouteId) ||
      (p.routeName && formData.transportRouteName && p.routeName.toLowerCase() === formData.transportRouteName.toLowerCase())
    );
  }, [pickupPoints, formData.transportRouteId, formData.transportRouteName]);

  // Dynamic filter for uniform sizes based on selected uniform item
  const availableUniformSizes = useMemo(() => {
    if (!formData.uniformItemId) {
      return (uniformSizes || []).map((s: any) => s.sizeName || s.size || s.name).filter(Boolean);
    }
    const selectedItem = (uniforms || []).find((u: any) => String(u.id) === String(formData.uniformItemId));
    if (selectedItem) {
      if (selectedItem.size) {
        const sizes = selectedItem.size.split(',').map((s: string) => s.trim()).filter(Boolean);
        if (sizes.length > 0) return sizes;
      }
      if (selectedItem.category) {
        const categorySizes = (uniformSizes || []).filter((s: any) => !s.category || s.category === selectedItem.category).map((s: any) => s.sizeName || s.size || s.name).filter(Boolean);
        if (categorySizes.length > 0) return categorySizes;
      }
    }
    return (uniformSizes || []).map((s: any) => s.sizeName || s.size || s.name).filter(Boolean);
  }, [uniforms, uniformSizes, formData.uniformItemId]);


  const filteredHeads = feeHeads.filter(h => {
    const matchesQuery = h.name.toLowerCase().includes(query.toLowerCase()) || h.code.toLowerCase().includes(query.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || h.category === selectedCategory;
    const matchesFrequency = selectedFrequency === 'All' ||
      h.frequency === selectedFrequency ||
      h.paymentEligibility === selectedFrequency ||
      (selectedFrequency === 'One Time' && (h.paymentEligibility === 'One-Time Only' || h.frequency === 'One Time')) ||
      (selectedFrequency === 'Quarterly' && (h.paymentEligibility === 'Term-Wise Allowed' || h.paymentEligibility === 'Both One-Time and Term-Wise' || h.frequency === 'Quarterly' || h.frequency === 'Term-wise'));
    const matchesStatus = selectedStatus === 'All' || h.status === selectedStatus;
    return matchesQuery && matchesCategory && matchesFrequency && matchesStatus;
  }).sort((a, b) => {
    if (a.mandatory && !b.mandatory) return -1;
    if (!a.mandatory && b.mandatory) return 1;
    return (a.displayOrder || 0) - (b.displayOrder || 0);
  });

const exportData = useMemo(() => {
    return filteredHeads.map((h, idx) => ({
      "S.No": idx + 1,
      "Fee Type Name": h.name,
      "Fee Code": h.code,
      "Category": h.category,
      "Payment Eligibility Mode": h.paymentEligibility || 'Both One-Time and Term-Wise',
      "Frequency": h.frequency,
      "Applicable Classes": (h.applicableClasses && h.applicableClasses.length > 0) ? h.applicableClasses.join(', ') : 'All Classes',
      "Applicable Sections": (h.applicableSections && h.applicableSections.length > 0) ? h.applicableSections.join(', ') : 'All Sections',
      "Applicable Branches": (h.applicableBranches && h.applicableBranches.length > 0) ? h.applicableBranches.join(', ') : 'All Branches',
      "Academic Terms": (h.applicableTerms && h.applicableTerms.length > 0) ? h.applicableTerms.join(', ') : 'All Terms',
      "Tax (%)": h.taxPercentage ?? 0,
      "Display Order": h.displayOrder ?? idx + 1,
      "Mandatory": h.mandatory ? 'Yes' : 'No',
      "Status": h.status || 'Active'
    }));
  }, [filteredHeads]);

  const totalPages = Math.ceil(filteredHeads.length / pageSize) || 1;
  const paginatedHeads = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredHeads.slice(start, start + pageSize);
  }, [filteredHeads, currentPage, pageSize]);

  const handleOpenAdd = () => {
    setEditingHead(null);
    setFormData({
      name: '',
      code: '',
      category: '' as any,
      frequency: 'Term-wise',
      defaultAmount: '' as any,
      amount: '' as any,
      mandatory: false,
      applicableClasses: [],
      applicableBranches: [],
      applicableSections: [],
      paymentEligibility: '' as any,
      applicableTerms: [],
      taxPercentage: 0,
      displayOrder: '' as any,
      status: 'Active',
      hostelBlockId: '',
      hostelBlockName: 'All',
      transportRouteId: '',
      transportRouteName: '',
      transportVehicleId: '',
      transportVehicleNo: '',
      transportStopId: '',
      transportStopName: '',
      uniformItemId: '',
      uniformItemName: '',
      uniformSize: ''
    });
    setFieldErrors({});
    setIsModalOpen(true);
  };

  const handleOpenEdit = (h: FeeHead) => {
    setEditingHead(h);
    setFieldErrors({});
    const effectiveAmt = h.defaultAmount !== undefined && h.defaultAmount !== null && Number(h.defaultAmount) > 0
      ? h.defaultAmount
      : (h.amount !== undefined && h.amount !== null && Number(h.amount) > 0 ? h.amount : '');
    setFormData({
      ...h,
      defaultAmount: effectiveAmt as any,
      amount: effectiveAmt as any,
      mandatory: h.mandatory === true,
      applicableClasses: h.applicableClasses && h.applicableClasses.length > 0 ? [...h.applicableClasses] : [...classOptions],
      applicableBranches: h.applicableBranches && h.applicableBranches.length > 0 ? [...h.applicableBranches] : ['All Branches'],
      applicableSections: h.applicableSections && h.applicableSections.length > 0 ? [...h.applicableSections] : ['All Sections'],
      paymentEligibility: h.paymentEligibility || 'Both One-Time and Term-Wise',
      applicableTerms: Array.isArray(h.applicableTerms)
        ? [...h.applicableTerms]
        : (h.paymentEligibility === 'One-Time Only' ? [] : [...availableAcademicTerms]),
      hostelBlockId: (h as any).hostelBlockId || '',
      hostelBlockName: (h as any).hostelBlockName || 'All',
      transportRouteId: h.transportRouteId || '',
      transportRouteName: h.transportRouteName || '',
      transportVehicleId: h.transportVehicleId || '',
      transportVehicleNo: h.transportVehicleNo || '',
      transportStopId: h.transportStopId || '',
      transportStopName: h.transportStopName || '',
      uniformItemId: h.uniformItemId || '',
      uniformItemName: h.uniformItemName || '',
      uniformSize: h.uniformSize || ''
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      const errors: Record<string, string> = {};

      if (!formData.name || !formData.name.trim()) {
        errors.name = 'Fee type name is required.';
      }
      if (!formData.code || !formData.code.trim()) {
        errors.code = 'Fee type code is required.';
      }
      if (!formData.category) {
        errors.category = 'Please select a Category.';
      }
      if (!formData.paymentEligibility) {
        errors.paymentEligibility = 'Please select a Payment Eligibility Mode.';
      }
      if (!formData.applicableClasses || formData.applicableClasses.length === 0) {
        errors.applicableClasses = 'Please select at least one applicable class for this fee type.';
      }
      if (formData.paymentEligibility === 'Term-Wise Allowed' && (!formData.applicableTerms || formData.applicableTerms.length === 0)) {
        errors.applicableTerms = 'Validation Error: Please select at least one applicable term for Term-Wise payment.';
      }

      const cleanName = (formData.name || '').trim().toLowerCase();
      const cleanCode = (formData.code || '').trim().toLowerCase();

      const existingDuplicate = feeHeads.find(h => {
        if (editingHead && String(h.id) === String(editingHead.id)) return false;
        const sameCode = h.code && h.code.trim().toLowerCase() === cleanCode;
        const sameNameCat = h.name && h.name.trim().toLowerCase() === cleanName && h.category === formData.category;
        return sameCode || sameNameCat;
      });

      if (existingDuplicate) {
        if (existingDuplicate.code && existingDuplicate.code.trim().toLowerCase() === cleanCode) {
          errors.code = `Duplicate Validation Error: Fee type code "${formData.code}" already exists.`;
        } else {
          errors.name = `Duplicate Validation Error: Fee type "${formData.name}" in category "${formData.category}" already exists.`;
        }
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        addToast('error', 'Validation Error', Object.values(errors)[0]);
        return;
      }

      setFieldErrors({});

      const cleanAmount = (formData.defaultAmount as any) === '' || formData.defaultAmount === undefined || formData.defaultAmount === null ? 0 : Number(formData.defaultAmount);
      const cleanTax = (formData.taxPercentage as any) === '' || formData.taxPercentage === undefined || formData.taxPercentage === null ? 0 : Number(formData.taxPercentage);
      const cleanOrder = (formData.displayOrder as any) === '' || formData.displayOrder === undefined || formData.displayOrder === null ? feeHeads.length + 1 : Number(formData.displayOrder);

      const calculatedFrequency: FeeHeadFrequency =
        formData.paymentEligibility === 'One-Time Only' ? 'One Time' : 'Term-wise';

      const resolvedTerms = formData.paymentEligibility === 'One-Time Only'
        ? []
        : (Array.isArray(formData.applicableTerms) ? formData.applicableTerms : [...availableAcademicTerms]);

      const payload = {
        ...formData,
        defaultAmount: cleanAmount,
        amount: cleanAmount,
        frequency: calculatedFrequency,
        taxPercentage: cleanTax,
        displayOrder: cleanOrder,
        mandatory: formData.mandatory === true,
        academicYear: selectedAcademicYear || 'All',
        paymentEligibility: formData.paymentEligibility || 'Both One-Time and Term-Wise',
        applicableTerms: resolvedTerms,
        hostelBlockName: formData.category === 'Hostel' ? (formData.hostelBlockName || 'All') : undefined,
        hostelBlockId: formData.category === 'Hostel' ? (formData.hostelBlockId || '') : undefined,
      };

      if (editingHead) {
        await updateFeeHead(editingHead.id, payload);
        addToast('success', 'Fee Head Updated', `Updated ${formData.name}`);
      } else {
        await addFeeHead(payload as Omit<FeeHead, 'id'>);
        addToast('success', 'Fee Head Created', `Created ${formData.name}`);
      }

      // SYNC WITH HOSTEL FEE CONFIGURATIONS (Hostel Fee blocks tab)
      if (formData.category === 'Hostel') {
        const targetBlock = formData.hostelBlockName || 
          (liveHostelBlocks || []).find((b: any) => formData.name?.toLowerCase().includes((b.hostelName || b.name || "").toLowerCase()))?.hostelName ||
          "All";
        const feePlan =
          formData.paymentEligibility === 'One-Time Only'
            ? 'Annual'
            : formData.paymentEligibility === 'Both One-Time and Term-Wise'
              ? 'Both One-Time and Term-Wise'
              : 'Term-wise';
        const applicableTerms = formData.paymentEligibility === 'One-Time Only' 
          ? [] 
          : (formData.applicableTerms && formData.applicableTerms.length > 0 ? formData.applicableTerms : [...availableAcademicTerms]);

        // Find all matching configs in financeHostelConfigs
        const configsToUpdate = (financeHostelConfigs || []).filter((c: any) => 
          targetBlock === "All" ||
          !c.hostelName ||
          c.hostelName === "All" ||
          (c.hostelName && targetBlock && c.hostelName.toLowerCase() === targetBlock.toLowerCase()) ||
          (formData.name && c.hostelName && formData.name.toLowerCase().includes(c.hostelName.toLowerCase())) ||
          (c.hostelName && formData.name && c.hostelName.toLowerCase().includes(formData.name.toLowerCase()))
        );

        if (configsToUpdate.length > 0 && updateFinanceHostelConfig) {
          configsToUpdate.forEach((c: any) => {
            updateFinanceHostelConfig(c.id, {
              feePlan,
              applicableTerms
            });
          });
        }
        window.dispatchEvent(new CustomEvent("finance_data_updated"));
      }
      setIsModalOpen(false);
    } catch (err: any) {
      addToast('error', 'Validation Error', err.message || 'Validation failed for Fee Type.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Tag className="w-6 h-6 text-[var(--primary-color)]" /> Fee Types
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[var(--primary-color)]/20 flex items-center gap-2 transition-all"
          >
            <Plus className="w-4 h-4" /> Add Fee Category
          </button>
          <ExportButton data={exportData} filename="fee_categories" />
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="relative z-20 glass-card p-3.5 sm:p-4 rounded-2xl border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 grid grid-cols-1 sm:grid-cols-4 gap-3 shadow-sm">
        <ValidatedSearchInput
          placeholder="Search name or code..."
          value={query}
          onChange={val => {
            setQuery(val);
            setCurrentPage(1);
          }}
        />

        <select
          value={selectedCategory}
          onChange={e => {
            setSelectedCategory(e.target.value);
            setCurrentPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
        >
          <option value="All">All Categories</option>
          {categoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select
          value={selectedFrequency}
          onChange={e => {
            setSelectedFrequency(e.target.value);
            setCurrentPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
        >
          <option value="All">All Frequencies</option>
          {FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
        </select>

        <select
          value={selectedStatus}
          onChange={e => {
            setSelectedStatus(e.target.value);
            setCurrentPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active Only</option>
          <option value="Inactive">Inactive Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="glass-card rounded-2xl overflow-hidden border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-sm bg-white dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-center border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">#</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Fee Type</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Code</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Category & Module Mapping</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Payment Eligibility</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Mandatory</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Classes</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Status</th>
                <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
              {paginatedHeads.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <Tag className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2 opacity-50" />
                    <p className="font-bold text-slate-700 dark:text-slate-300">No fee types configured</p>
                    <p className="text-xs text-slate-400 mt-1">Click "+ Add Fee Category" above to create fee heads dynamically.</p>
                  </td>
                </tr>
              ) : (
                paginatedHeads.map((h, idx) => (
                  <tr key={h.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 text-center text-slate-400 font-mono whitespace-nowrap align-middle">{(currentPage - 1) * pageSize + idx + 1}</td>
                    <td className="py-3 px-3 font-bold text-slate-900 dark:text-white align-middle">{h.name}</td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap align-middle min-w-[90px]">{h.code}</td>
                    <td className="py-3 px-3 align-middle">
                      <div className="space-y-1 inline-flex flex-col items-center">
                        <span className="inline-block px-2 py-0.5 rounded-lg bg-[var(--primary-color)]/10 text-[var(--primary-color)] font-bold">
                          {h.category}
                        </span>

                        {Number(h.defaultAmount || h.amount || 0) > 0 && (
                          <span className="inline-flex items-center text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                            ₹{Number(h.defaultAmount || h.amount).toLocaleString('en-IN')}
                          </span>
                        )}

                        {/* Module Mapping Badges */}
                        {h.category === 'Hostel' && (
                          <div className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-semibold justify-center">
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span>Configured in Fee Structures</span>
                          </div>
                        )}

                        {h.category === 'Transport' && (h.transportRouteName || h.transportStopName) && (
                          <div className="flex items-center gap-1 text-[10px] text-[var(--primary-color)] font-semibold justify-center">
                            <Bus className="w-3 h-3 shrink-0" />
                            <span>{h.transportRouteName || 'Route'} {h.transportStopName ? `(${h.transportStopName})` : ''}</span>
                          </div>
                        )}

                        {h.category === 'Uniform' && (h.uniformItemName || h.uniformSize) && (
                          <div className="flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold justify-center">
                            <Shirt className="w-3 h-3 shrink-0" />
                            <span>{h.uniformItemName || 'Uniform'} {h.uniformSize ? `(Size: ${h.uniformSize})` : ''}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                      {h.paymentEligibility === 'One-Time Only' ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300 font-bold text-[10px] whitespace-nowrap">
                          One-Time Only
                        </span>
                      ) : h.paymentEligibility === 'Term-Wise Allowed' ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-[var(--primary-color)]/10 text-[var(--primary-color)] border border-[var(--primary-color)]/20 font-bold text-[10px] whitespace-nowrap">
                          Term-Wise ({(h.applicableTerms || []).length || 'All'} Terms)
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-bold text-[10px] whitespace-nowrap">
                          Both (One-Time / Term)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                      {h.mandatory ? (
                        <span className="text-rose-500 font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap"><CheckCircle2 className="w-3.5 h-3.5" /> Mandatory</span>
                      ) : (
                        <span className="text-slate-400 font-medium whitespace-nowrap">Optional</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-500 font-medium align-middle">{formatClassListForDisplay(h.applicableClasses)}</td>
                    <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                      <button
                        onClick={() => toggleFeeHeadStatus(h.id)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold transition-all whitespace-nowrap ${
                          h.status === 'Active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {h.status}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap align-middle">
                      <div className="flex items-center justify-center gap-1">
                        <button onClick={() => handleOpenEdit(h)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sky-600">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setDeletingHead(h)} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 text-rose-500">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {filteredHeads.length > 0 && (
          <div className="p-3 border-t border-slate-100 dark:border-slate-800">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={filteredHeads.length}
              pageSize={pageSize}
            />
          </div>
        )}
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Tag className="w-5 h-5 text-sky-500" />
                {editingHead ? 'Edit Fee Category / Head' : 'Add Fee Category / Head'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 font-bold text-lg">✕</button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Fee Type Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="text"
                    required
                    value={formData.name || ''}
                    onChange={e => {
                      setFormData({ ...formData, name: e.target.value });
                      if (fieldErrors.name) setFieldErrors(prev => ({ ...prev, name: '' }));
                    }}
                    placeholder="Enter Fee Type Name"
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border outline-none ${
                      fieldErrors.name ? 'border-rose-400 dark:border-rose-600 focus:ring-1 focus:ring-rose-500' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.name && (
                    <p className="text-[11px] font-semibold text-rose-500 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                      <span>{fieldErrors.name}</span>
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Fee Code <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="text"
                    required
                    value={formData.code || ''}
                    onChange={e => {
                      setFormData({ ...formData, code: e.target.value });
                      if (fieldErrors.code) setFieldErrors(prev => ({ ...prev, code: '' }));
                    }}
                    placeholder="Enter Fee Code"
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono outline-none ${
                      fieldErrors.code ? 'border-rose-400 dark:border-rose-600 focus:ring-1 focus:ring-rose-500' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.code && (
                    <p className="text-[11px] font-semibold text-rose-500 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                      <span>{fieldErrors.code}</span>
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category <span className="text-rose-500 font-bold">*</span></label>
                  <select
                    value={formData.category || ''}
                    required
                    onChange={e => {
                      const newCategory = e.target.value as FeeHeadCategory;
                      setFormData({
                        ...formData,
                        category: newCategory
                      });
                      if (fieldErrors.category) setFieldErrors(prev => ({ ...prev, category: '' }));
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border outline-none text-xs ${
                      fieldErrors.category ? 'border-rose-400 dark:border-rose-600' : 'border-slate-200 dark:border-slate-700'
                    } ${
                      !formData.category ? 'text-slate-400 font-normal' : 'font-bold text-slate-900 dark:text-white'
                    }`}
                  >
                    <option value="" disabled hidden>Select Category</option>
                    {categoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {fieldErrors.category && (
                    <p className="text-[11px] font-semibold text-rose-500 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                      <span>{fieldErrors.category}</span>
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Default Amount (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.defaultAmount !== undefined && formData.defaultAmount !== null ? formData.defaultAmount : ''}
                    onChange={e => {
                      const val = e.target.value === '' ? '' : Number(e.target.value);
                      setFormData({ ...formData, defaultAmount: val as any, amount: val as any });
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {(formData.category === 'Admission Fee' || formData.category === 'Admission' || (formData.name && formData.name.toLowerCase().includes('admission'))) && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/80 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                    <UserCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Admission Fee Head Master
                  </div>
                  <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                    Set default amount here, or configure per-class in <strong>Fee Structures</strong>. When set, this fee is mandatory during admission — students cannot be enrolled until it is paid, and upon fee collection they will be enrolled automatically.
                  </p>
                </div>
              )}

              {/* DYNAMIC MODULE ARCHITECTURE NOTICES */}
              {formData.category === 'Hostel' && (
                <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                      <Building2 className="w-4 h-4 text-amber-600" />
                      Hostel Fee Head Master &amp; Block Billing Schedule
                    </div>
                    <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 rounded-full">
                      Syncs with Hostel Fee Tab
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Select whether hostel fees are billed <strong>Annual</strong> or <strong>Term-wise</strong>. Whatever you choose here will automatically reflect in the <strong>Hostel Fee</strong> blocks tab.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300 text-xs">
                        Associated Hostel Block
                      </label>
                      <select
                        value={formData.hostelBlockName || "All"}
                        onChange={(e) => {
                          const val = e.target.value;
                          const matchedBlock = liveHostelBlocks.find((b) => b.hostelName === val);
                          setFormData({
                            ...formData,
                            hostelBlockName: val,
                            hostelBlockId: matchedBlock ? matchedBlock.id : "",
                            name: !formData.name || formData.name === "Hostel Fee" || formData.name.endsWith("Block Fee")
                              ? (val === "All" ? "Hostel Fee" : `${val} Fee`)
                              : formData.name,
                            code: !formData.code || formData.code.startsWith("HST-")
                              ? (val === "All" ? "HST-GEN" : `HST-${val.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase()}`)
                              : formData.code,
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-bold text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
                      >
                        <option value="All">All Hostel Blocks</option>
                        {liveHostelBlocks.map((b) => (
                          <option key={b.id} value={b.hostelName}>
                            {b.hostelName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300 text-xs">
                        Hostel Billing Mode <span className="text-rose-500 font-bold">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              paymentEligibility: "One-Time Only",
                              frequency: "Annual",
                              applicableTerms: [],
                            });
                          }}
                          className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                            formData.paymentEligibility === "One-Time Only"
                              ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                              : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-300"
                          }`}
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Annual
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              paymentEligibility: "Term-Wise Allowed",
                              frequency: "Term-wise",
                              applicableTerms: formData.applicableTerms && formData.applicableTerms.length > 0 ? formData.applicableTerms : [...availableAcademicTerms],
                            });
                          }}
                          className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                            formData.paymentEligibility === "Term-Wise Allowed"
                              ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                              : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-300"
                          }`}
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          Term-wise
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              paymentEligibility: "Both One-Time and Term-Wise",
                              frequency: "Term-wise",
                              applicableTerms: formData.applicableTerms && formData.applicableTerms.length > 0 ? formData.applicableTerms : [...availableAcademicTerms],
                            });
                          }}
                          className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer col-span-2 ${
                            formData.paymentEligibility === "Both One-Time and Term-Wise"
                              ? "bg-[var(--primary-color)] text-white border-[var(--primary-color)] shadow-sm"
                              : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[var(--primary-color)]/50"
                          }`}
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          Both (One-time &amp; Term-wise)
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {formData.category === 'Transport' && (
                <div className="p-3.5 rounded-2xl bg-[var(--primary-color)]/5 border border-[var(--primary-color)]/30 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--primary-color)]">
                    <Bus className="w-4 h-4 text-[var(--primary-color)]" />
                    Transport Fee Head Master
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Define the master fee head here (Code, Frequency, Payment Eligibility, Tax %, Applicable Classes). Transport routes, pickup stops, assigned vehicles, and term amounts are configured dynamically in the <strong>Fee Structures</strong> tab.
                  </p>
                </div>
              )}

              {formData.category === 'Uniform' && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/80 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    <Shirt className="w-4 h-4 text-emerald-600" />
                    Uniform Fee Head Master
                  </div>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    Define the master fee head here (Code, Frequency, Payment Eligibility, Tax %, Applicable Classes). Uniform items, categories, sizes, packages, and fee amounts are configured dynamically in the <strong>Fee Structures</strong> tab.
                  </p>
                </div>
              )}

              {(formData.category === 'Tuition Fee' || formData.category === 'Tuition') && (
                <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/80 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
                    <BookOpen className="w-4 h-4 text-sky-600" />
                    Tuition Fee Head Master
                  </div>
                  <p className="text-[11px] text-sky-700 dark:text-sky-300">
                    Define the core tuition fee head master here. Class-wise and term-wise breakdown amounts are configured dynamically in the <strong>Fee Structures</strong> tab.
                  </p>
                </div>
              )}

              {formData.category === 'Others' && (
                <div className="p-3.5 rounded-2xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/80 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-purple-900 dark:text-purple-200">
                    <Tag className="w-4 h-4 text-purple-600" />
                    General Fee Head Master
                  </div>
                  <p className="text-[11px] text-purple-700 dark:text-purple-300">
                    Define miscellaneous and extracurricular fee heads here (e.g. Sports, Library, Lab, Activities). Amounts and class applicability are configured in the <strong>Fee Structures</strong> tab.
                  </p>
                </div>
              )}

              {/* Payment Configuration */}
              <div className="space-y-3 p-4 rounded-2xl bg-sky-50/50 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800">
                <div className="flex items-center justify-between border-b border-sky-200/60 dark:border-sky-800/60 pb-2">
                  <label className="font-extrabold text-sky-900 dark:text-sky-200 flex items-center gap-2 text-xs">
                    <Calculator className="w-4 h-4 text-sky-600" />
                    Payment Frequency & Eligibility Configuration
                  </label>
                  <span className="text-[10px] font-bold text-sky-700 dark:text-sky-400 bg-sky-100 dark:bg-sky-900/60 px-2 py-0.5 rounded-full">
                    Billing Schedule Rules
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 text-xs">
                    Payment Eligibility Mode <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <select
                    value={formData.paymentEligibility || ''}
                    required
                    onChange={(e) => {
                      const val = e.target.value as FeePaymentEligibility;
                      setFormData({
                        ...formData,
                        paymentEligibility: val,
                        frequency: val === 'One-Time Only' ? 'One Time' : 'Term-wise',
                        applicableTerms: val === 'One-Time Only' ? [] : (formData.applicableTerms && formData.applicableTerms.length > 0 ? formData.applicableTerms : [...availableAcademicTerms])
                      });
                      if (fieldErrors.paymentEligibility) setFieldErrors(prev => ({ ...prev, paymentEligibility: '' }));
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-xs outline-none ${
                      fieldErrors.paymentEligibility ? 'border-rose-400 dark:border-rose-600' : 'border-sky-300 dark:border-sky-700'
                    } ${
                      !formData.paymentEligibility ? 'text-slate-400 font-normal' : 'font-bold text-slate-900 dark:text-white'
                    }`}
                  >
                    <option value="" disabled hidden>Select Payment Eligibility Mode</option>
                    <option value="One-Time Only">One-Time Only (Single Payment / Installment for Academic Year)</option>
                    <option value="Term-Wise Allowed">Term-Wise Allowed Only (Installments derived from Academic Terms)</option>
                    <option value="Both One-Time and Term-Wise">Both One-Time and Term-Wise (Flexible Payment Mode)</option>
                  </select>
                  {fieldErrors.paymentEligibility && (
                    <p className="text-[11px] font-semibold text-rose-500 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                      <span>{fieldErrors.paymentEligibility}</span>
                    </p>
                  )}
                </div>

                {formData.paymentEligibility === 'One-Time Only' ? (
                  <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-xs text-purple-900 dark:text-purple-200 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-purple-600" />
                      One-Time Payment Schedule Active
                    </div>
                    <p className="text-[11px] text-purple-700 dark:text-purple-300">
                      Students will be billed a single total fee installment for the academic year upon fee assignment. No term split will occur.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 pt-2 border-t border-sky-100 dark:border-sky-900/60">
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="font-extrabold text-slate-800 dark:text-slate-200 text-xs">
                          Applicable Academic Terms ({(formData.applicableTerms || []).length}/{availableAcademicTerms.length} Selected)
                        </label>
                        <p className="text-[10px] text-sky-700 dark:text-sky-400 font-semibold">
                          ⚡ Installment Count: {(formData.applicableTerms || []).length} Installment(s) derived dynamically from selected terms
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, applicableTerms: [...availableAcademicTerms] })}
                          className="text-sky-600 hover:text-sky-700 dark:text-sky-400 font-bold hover:underline cursor-pointer"
                        >
                          Select All
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, applicableTerms: [] })}
                          className="text-slate-400 hover:text-slate-600 font-bold hover:underline cursor-pointer"
                        >
                          Deselect All
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1 max-h-36 overflow-y-auto">
                      {availableAcademicTerms.map((tName) => {
                        const isChecked = (formData.applicableTerms || []).includes(tName);
                        return (
                          <label
                            key={tName}
                            className={`flex items-center gap-2 p-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                              isChecked
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 shadow-sm'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const current = formData.applicableTerms || [];
                                if (e.target.checked) {
                                  setFormData({ ...formData, applicableTerms: [...current, tName] });
                                } else {
                                  setFormData({ ...formData, applicableTerms: current.filter(t => t !== tName) });
                                }
                              }}
                              className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            />
                            <span className="truncate">{tName}</span>
                          </label>
                        );
                      })}
                    </div>

                    {formData.paymentEligibility === 'Both One-Time and Term-Wise' && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1">
                        Note: In Flexible Mode, student fee assignments can choose either Full Annual Fee (One-Time) or Term-Wise installments without generating duplicate charges.
                      </p>
                    )}

                    {fieldErrors.applicableTerms && (
                      <p className="text-[11px] font-semibold text-rose-500 mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                        <span>{fieldErrors.applicableTerms}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Display Order</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Enter Display Order" value={(formData.displayOrder as any) === '' || formData.displayOrder === undefined ? '' : formData.displayOrder}
                    onChange={e => {
                      const val = e.target.value;
                      setFormData({ ...formData, displayOrder: val === '' ? '' as any : Number(val) });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tax (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    placeholder="0"
                    value={(formData.taxPercentage as any) === '' ? '' : (formData.taxPercentage ?? 0)}
                    onChange={e => {
                      const val = e.target.value;
                      setFormData({ ...formData, taxPercentage: val === '' ? '' as any : Number(val) });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Applicable Classes Configuration */}
              <div className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                {classOptions.length === 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>No classes are configured. Please create classes before creating a fee category.</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-slate-800 dark:text-slate-200">
                    Applicable Classes ({(formData.applicableClasses || []).length}/{classOptions.length}) <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, applicableClasses: [...classOptions] })}
                      className="text-sky-600 hover:text-sky-700 dark:text-sky-400 font-bold hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    {(formData.applicableClasses || []).length > 0 && (
                      <>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, applicableClasses: [] })}
                          className="text-slate-400 hover:text-slate-600 font-bold hover:underline cursor-pointer"
                        >
                          Deselect All
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto p-1">
                  {classOptions.map((cls) => {
                    const isChecked = (formData.applicableClasses || []).includes(cls);
                    return (
                      <label
                        key={cls}
                        className={`flex items-center gap-2 p-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const current = formData.applicableClasses || [];
                            if (e.target.checked) {
                              setFormData({ ...formData, applicableClasses: [...current, cls] });
                            } else {
                              setFormData({ ...formData, applicableClasses: current.filter(c => c !== cls) });
                            }
                          }}
                          className="w-3.5 h-3.5 rounded text-sky-600 focus:ring-sky-500"
                        />
                        <span className="truncate">{formatClassDisplayName(cls)}</span>
                      </label>
                    );
                  })}
                </div>
                {fieldErrors.applicableClasses && (
                  <p className="text-[11px] font-semibold text-rose-500 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                    <span>{fieldErrors.applicableClasses}</span>
                  </p>
                )}
              </div>

              {/* Applicable Sections Configuration */}
              <div className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                <label className="block font-semibold text-slate-800 dark:text-slate-200 text-[11px]">
                  Applicable Sections (Academic Management Integration)
                </label>
                <div className="flex flex-wrap gap-1.5 p-1">
                  {sectionOptions.map((sec) => {
                    const isAll = sec === 'All Sections';
                    const currentSecs = formData.applicableSections || ['All Sections'];
                    const isChecked = currentSecs.includes(sec) || (isAll && currentSecs.length === 0);
                    return (
                      <label
                        key={sec}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (isAll) {
                              setFormData({ ...formData, applicableSections: ['All Sections'] });
                            } else {
                              let next = currentSecs.filter(s => s !== 'All Sections');
                              if (e.target.checked) {
                                next.push(sec);
                              } else {
                                next = next.filter(s => s !== sec);
                              }
                              if (next.length === 0) next = ['All Sections'];
                              setFormData({ ...formData, applicableSections: next });
                            }
                          }}
                          className="w-3.5 h-3.5 rounded text-sky-600 focus:ring-sky-500"
                        />
                        <span>{sec}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Applicable Branches Configuration */}
              <div className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-slate-800 dark:text-slate-200">
                    Applicable Branches ({(formData.applicableBranches || []).length} Selected)
                  </label>
                </div>

                <div className="flex flex-wrap gap-1.5 p-1">
                  {branchOptions.map((br) => {
                    const isAll = br === 'All Branches';
                    const currentBranches = formData.applicableBranches || ['All Branches'];
                    const isChecked = currentBranches.includes(br) || (isAll && currentBranches.length === 0);
                    return (
                      <label
                        key={br}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (isAll) {
                              setFormData({ ...formData, applicableBranches: ['All Branches'] });
                            } else {
                              let next = currentBranches.filter(b => b !== 'All Branches');
                              if (e.target.checked) {
                                next.push(br);
                              } else {
                                next = next.filter(b => b !== br);
                              }
                              if (next.length === 0) next = ['All Branches'];
                              setFormData({ ...formData, applicableBranches: next });
                            }
                          }}
                          className="w-3.5 h-3.5 rounded text-sky-600 focus:ring-sky-500"
                        />
                        <span>{br}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-700/50 transition-colors">
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-300 block">Mandatory Fee Type</span>
                  <span className="text-[11px] text-slate-400">If checked, this fee is mandatory and included by default.</span>
                </div>
                <input
                  type="checkbox"
                  checked={formData.mandatory === true}
                  onChange={e => setFormData({ ...formData, mandatory: e.target.checked })}
                  className="w-4 h-4 rounded text-sky-600 cursor-pointer"
                />
              </label>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setIsModalOpen(false)} disabled={isSaving} className="px-4 py-2 font-semibold bg-slate-100 dark:bg-slate-800 rounded-xl disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={isSaving} className="px-4 py-2 font-bold bg-sky-600 text-white rounded-xl inline-flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed">
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                    </>
                  ) : (
                    'Save'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!deletingHead}
        title="Delete Fee Type"
        message={`Are you sure you want to delete ${deletingHead?.name}?`}
        onConfirm={() => {
          if (deletingHead) {
            deleteFeeHead(deletingHead.id);
            addToast('success', 'Fee Head Removed');
            setDeletingHead(null);
          }
        }}
        onCancel={() => setDeletingHead(null)}
      />
    </div>
  );
};
