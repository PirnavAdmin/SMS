import React, { useState, useRef, useEffect } from 'react';
import { formatCurrency } from '../../../utils/currency';
import { exportToExcel } from '../../../utils/excelExport';
import { PrintDropdownMenu } from '../../common/PrintDropdownMenu';
import { Pagination } from '../../common/Pagination';
import { FileSpreadsheet, Download, Printer, Search, Calendar, Filter, RefreshCw, BarChart2, CheckCircle2, ChevronDown } from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { getItemPriceFromConfig, getUniformFeeForClass } from '../../../utils/uniformUtils';
import { fetchUniformReportsApi } from '../../../api/uniform';

interface UniformReportsViewProps {
  initialReportType?: string;
}

const REPORT_CATEGORIES = [
  {
    category: 'Inventory Reports',
    options: [
      { value: 'Current Stock', label: 'Current Stock Registry' },
      { value: 'Low Stock', label: 'Low Stock Alerts' },
    ]
  },
  {
    category: 'Student Reports',
    options: [
      { value: 'Uniform Issue Report', label: 'Uniform Issue Report' },
      { value: 'Return & Exchange Report', label: 'Return & Exchange Report' },
    ]
  },
  {
    category: 'Supplier Reports',
    options: [
      { value: 'Supplier Purchase Report', label: 'Supplier Directory' },
    ]
  },
  {
    category: 'Sales Reports',
    options: [
      { value: 'Additional Uniform Sales', label: 'Additional Uniform Sales' },
    ]
  }
];

export const UniformReportsView: React.FC<UniformReportsViewProps> = ({ initialReportType }) => {
  const {
    uniforms,
    uniformInventory,
    studentUniformIssues,
    uniformSuppliers,
    academicClasses,
    financeUniformConfigs = []
  } = useData();

  const { addToast } = useToast();
  const { selectedAcademicYear } = useAuth();

  const [reportType, setReportType] = useState<string>(initialReportType || 'Current Stock');
  const [filterClass, setFilterClass] = useState<string>('All');
  const [filterSupplier, setFilterSupplier] = useState<string>('All');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isReportDropdownOpen, setIsReportDropdownOpen] = useState(false);
  const reportDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (reportDropdownRef.current && !reportDropdownRef.current.contains(e.target as Node)) {
        setIsReportDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentReportLabel = (() => {
    for (const group of REPORT_CATEGORIES) {
      const found = group.options.find(o => o.value === reportType);
      if (found) return found.label;
    }
    return reportType || 'Select Report Type';
  })();

  const fromDateRef = useRef<HTMLInputElement>(null);
  const toDateRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (initialReportType) {
      setReportType(initialReportType);
    }
  }, [initialReportType]);

  React.useEffect(() => {
    const fetchBackendReports = async () => {
      try {
        await fetchUniformReportsApi();
      } catch (err) {
        console.warn("Backend uniform reports notice:", err);
      }
    };
    fetchBackendReports();
  }, []);

  // Determine dynamic filter visibility
  const isReturnExchangeReport = [
    'Return & Exchange Report',
    'Return Report',
    'Replacement Report',
    'Replacement Exchange Report'
  ].includes(reportType);

  const isSalesOrIssueReport = [
    'Uniform Issue Report',
    'Additional Uniform Sales'
  ].includes(reportType);

  const isStudentReport = isReturnExchangeReport || isSalesOrIssueReport;

  const showClass = isStudentReport;
  const showSupplier = ['Supplier Purchase Report'].includes(reportType);
  const showDateRange = isStudentReport || showSupplier;

  const formatDateToLocalYYYYMMDD = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const setTodayPreset = () => {
    const todayStr = formatDateToLocalYYYYMMDD(new Date());
    setFromDate(todayStr);
    setToDate(todayStr);
  };

  const setThisWeekPreset = () => {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const monday = new Date(now);
    monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
    setFromDate(formatDateToLocalYYYYMMDD(monday));
    setToDate(formatDateToLocalYYYYMMDD(now));
    
    try {
      if (fromDateRef.current && 'showPicker' in HTMLInputElement.prototype) {
        fromDateRef.current.showPicker();
      } else {
        fromDateRef.current?.focus();
      }
    } catch (e) {}
  };

  const setThisMonthPreset = () => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    setFromDate(formatDateToLocalYYYYMMDD(firstDay));
    setToDate(formatDateToLocalYYYYMMDD(now));

    try {
      if (fromDateRef.current && 'showPicker' in HTMLInputElement.prototype) {
        fromDateRef.current.showPicker();
      } else {
        fromDateRef.current?.focus();
      }
    } catch (e) {}
  };

  // Instant real-time filtering (Only active filtered records are calculated)
  const filteredInventory = uniformInventory.filter(inv => {
    if (reportType === 'Low Stock' && (inv.currentStock === 0 || inv.currentStock > inv.minimumStock)) return false;
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      return (
        inv.itemName.toLowerCase().includes(q) ||
        inv.category.toLowerCase().includes(q) ||
        (inv.size || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredStudentIssues = studentUniformIssues.filter(i => {
    if (!i || !(i.studentName || i.studentId || i.admissionNo)) return false;

    if (filterClass !== 'All' && i.className !== filterClass) return false;

    const itemDate = (reportType.includes('Return') || reportType.includes('Exchange') || reportType.includes('Replacement'))
      ? (i.returnDate || i.replacementDate || i.issueDate)
      : i.issueDate;

    if (fromDate && itemDate < fromDate) return false;
    if (toDate && itemDate > toDate) return false;

    if (reportType === 'Additional Uniform Sales') {
      if (i.status === 'Returned' || i.status === 'Cancelled') return false;
      const itemNameLower = (i.itemName || '').toLowerCase();
      const typeLower = ((i as any).transactionType || i.type || '').toLowerCase();
      const notesLower = (i.notes || '').toLowerCase();

      const isAdditional = 
        typeLower.includes('additional') || 
        notesLower.includes('additional') ||
        itemNameLower.includes('additional');

      const isOriginalBasePkg = 
        (typeLower === 'base package' || notesLower.includes('admission fee') || notesLower.includes('covered under admission')) && 
        !isAdditional;

      if (isOriginalBasePkg) return false;
    }
    if (reportType === 'Return & Exchange Report' || reportType === 'Return Report' || reportType === 'Replacement Report' || reportType === 'Replacement Exchange Report') {
      const statusLower = (i.status || '').toLowerCase();
      const typeLower = ((i as any).transactionType || i.type || '').toLowerCase();
      const notesLower = (i.notes || '').toLowerCase();

      const isMatch = 
        statusLower === 'returned' || 
        statusLower === 'exchanged' || 
        statusLower === 'replaced' || 
        typeLower.includes('return') || 
        typeLower.includes('exchange') || 
        typeLower.includes('replace') || 
        notesLower.includes('return') || 
        notesLower.includes('exchange') || 
        notesLower.includes('replaced') || 
        Boolean(i.replacementDate) ||
        Boolean(i.returnDate);

      if (!isMatch) return false;
    }

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      return (
        i.studentName.toLowerCase().includes(q) ||
        i.admissionNo.toLowerCase().includes(q) ||
        i.itemName.toLowerCase().includes(q) ||
        (i.size || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredSuppliers = uniformSuppliers.filter(s => {
    if (filterSupplier !== 'All' && s.id !== filterSupplier) return false;
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      return s.supplierName.toLowerCase().includes(q) || s.contactPerson.toLowerCase().includes(q) || (s.gstNumber && s.gstNumber.toLowerCase().includes(q));
    }
    return true;
  });

  const groupedStudentIssues = React.useMemo(() => {
    if (reportType !== 'Additional Uniform Sales') {
      return filteredStudentIssues.map(i => {
        const uItem = uniforms.find(u => u.id === i.itemId || u.category.toLowerCase() === (i.itemName || '').toLowerCase());
        const configPrice = getItemPriceFromConfig(i.itemCategory || i.itemName, financeUniformConfigs);
        const unitPrice = i.price || (uItem ? uItem.price : 0) || configPrice || 0;
        return {
          id: i.id,
          studentName: i.studentName,
          admissionNo: i.admissionNo,
          className: i.className,
          section: i.section || 'A',
          itemsList: [i.itemName.replace(' (Extra)', '')],
          sizesList: [i.size],
          totalQuantity: i.quantity,
          unitPriceStr: formatCurrency(unitPrice),
          totalAmount: unitPrice * i.quantity,
          issueDate: i.issueDate,
          status: i.status,
          notes: i.notes || 'N/A'
        };
      });
    }

    const map = new Map<string, {
      id: string;
      studentName: string;
      admissionNo: string;
      className: string;
      section: string;
      itemsList: string[];
      sizesList: string[];
      totalQuantity: number;
      totalAmount: number;
      issueDate: string;
      status: string;
      notes: string;
    }>();

    filteredStudentIssues.forEach(i => {
      const normKey = (i.studentName || 'Student').toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanItemName = i.itemName.replace(/\s*\(Extra\)/gi, '').trim();
      const uItem = uniforms.find(u => u.id === i.itemId || u.category.toLowerCase() === (i.itemName || '').toLowerCase());
      const configPrice = getItemPriceFromConfig(i.itemCategory || i.itemName, financeUniformConfigs);
      const price = i.price || (uItem ? uItem.price : 0) || configPrice || 0;
      const itemTotal = price * (i.quantity || 1);

      const existing = map.get(normKey);
      if (existing) {
        if (!existing.itemsList.includes(cleanItemName)) {
          existing.itemsList.push(cleanItemName);
        }
        if (i.size && !existing.sizesList.includes(i.size)) {
          existing.sizesList.push(i.size);
        }
        existing.totalQuantity += (i.quantity || 1);
        existing.totalAmount += itemTotal;
        if (i.issueDate && i.issueDate > existing.issueDate) {
          existing.issueDate = i.issueDate;
        }
      } else {
        map.set(normKey, {
          id: i.id,
          studentName: i.studentName,
          admissionNo: i.admissionNo,
          className: i.className,
          section: i.section || 'A',
          itemsList: [cleanItemName],
          sizesList: i.size ? [i.size] : ['M'],
          totalQuantity: i.quantity || 1,
          totalAmount: itemTotal,
          issueDate: i.issueDate,
          status: i.status || 'Issued',
          notes: i.notes || 'Additional Uniform Purchases'
        });
      }
    });

    return Array.from(map.values()).map(g => ({
      ...g,
      unitPriceStr: '--'
    }));
  }, [filteredStudentIssues, reportType, uniforms, financeUniformConfigs]);

  const recordCount = ['Current Stock', 'Low Stock'].includes(reportType) 
    ? filteredInventory.length 
    : isStudentReport
    ? (reportType === 'Additional Uniform Sales' ? groupedStudentIssues.length : filteredStudentIssues.length)
    : filteredSuppliers.length;

  const totalReturnedCount = React.useMemo(() => {
    if (!isReturnExchangeReport) return 0;
    return filteredStudentIssues.filter(i => 
      i.status === 'Returned' || 
      i.notes?.toLowerCase().includes('returned') || 
      Boolean(i.returnDate)
    ).reduce((sum, i) => sum + (i.quantity || 1), 0);
  }, [filteredStudentIssues, isReturnExchangeReport]);

  const totalExchangedCount = React.useMemo(() => {
    if (!isReturnExchangeReport) return 0;
    return filteredStudentIssues.filter(i => 
      i.status === 'Exchanged' || 
      i.status === 'Replaced' || 
      i.notes?.toLowerCase().includes('exchanged') || 
      i.notes?.toLowerCase().includes('replaced') || 
      Boolean(i.replacementDate)
    ).reduce((sum, i) => sum + (i.quantity || 1), 0);
  }, [filteredStudentIssues, isReturnExchangeReport]);

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const paginatedInventory = filteredInventory.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const paginatedStudentIssues = filteredStudentIssues.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const paginatedGroupedIssues = groupedStudentIssues.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const paginatedSuppliers = filteredSuppliers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Download ONLY the active filtered records
  const handleDownload = () => {
    if (!reportExportData || reportExportData.length === 0) {
      addToast('warning', 'No Records', 'No matching records available to download for the applied filters.');
      return;
    }

    const cleanName = reportType.replace(/\s+/g, '_');
    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `Filtered_Uniform_${cleanName}_${dateStr}`;
    try {
      exportToExcel(reportExportData, filename, cleanName.substring(0, 31));
      addToast('success', 'Download Complete', `Successfully downloaded ${recordCount} filtered record(s) in Excel (.xlsx) format.`);
    } catch (err: any) {
      console.error("Uniform export error:", err);
      addToast('error', 'Export Failed', err.message || 'Failed to export records.');
    }
  };

  const reportExportData = React.useMemo(() => {
    if (['Current Stock', 'Low Stock'].includes(reportType)) {
      return filteredInventory.map(i => ({
        'Item Name': i.itemName,
        'Category': i.category,
        'Size': i.size,
        'Opening Stock': i.openingStock,
        'Current Stock': i.currentStock,
        'Min Stock': i.minimumStock,
        'Reorder Level': i.reorderLevel,
        'Status': i.status
      }));
    } else if (isReturnExchangeReport) {
      return filteredStudentIssues.map(i => {
        const txnDate = i.returnDate || i.replacementDate || i.issueDate;
        const cleanStatus = (i.status === 'Returned' || i.notes?.toLowerCase().includes('returned')) ? 'Returned' :
                            (i.status === 'Exchanged' || i.status === 'Replaced' || i.notes?.toLowerCase().includes('exchanged') || i.notes?.toLowerCase().includes('replaced') || Boolean(i.replacementDate)) ? 'Exchanged' :
                            i.status;
        return {
          'Student Name': i.studentName,
          'Admission No': i.admissionNo,
          'Class': i.className,
          'Section': i.section || 'A',
          'Uniform Item': i.itemName,
          'Size': i.size,
          'Quantity': i.quantity,
          'Transaction Date': txnDate,
          'Status': cleanStatus,
          'Remarks / Reason': i.notes || ''
        };
      });
    } else if (isSalesOrIssueReport) {
      return filteredStudentIssues.map(i => {
        const uItem = uniforms.find(u => u.id === i.itemId || u.category.toLowerCase() === (i.itemName || '').toLowerCase());
        const unitPrice = i.price || uItem?.price || 0;
        const totalAmount = unitPrice * i.quantity;
        return {
          'Student Name': i.studentName,
          'Admission No': i.admissionNo,
          'Class': i.className,
          'Section': i.section || 'A',
          'Uniform Item': i.itemName,
          'Size': i.size,
          'Quantity': i.quantity,
          'Unit Price (₹)': formatCurrency(unitPrice),
          'Total Amount (₹)': formatCurrency(totalAmount),
          'Issue Date': i.issueDate,
          'Status': i.status,
          'Remarks / Reason': i.notes || ''
        };
      });
    } else {
      return filteredSuppliers.map(s => ({
        'Supplier Name': s.supplierName,
        'Contact Person': s.contactPerson,
        'Mobile': s.mobile,
        'Email': s.email || '',
        'GSTIN': s.gstNumber || '',
        'Address': s.address,
        'Status': s.status
      }));
    }
  }, [reportType, filteredInventory, filteredStudentIssues, filteredSuppliers, uniforms, isReturnExchangeReport, isSalesOrIssueReport]);

  const totalReportRevenue = React.useMemo(() => {
    if (!isSalesOrIssueReport) return 0;
    return filteredStudentIssues.reduce((sum, i) => {
      let price = i.price || (i as any).unitPrice || 0;
      if (!price || price <= 0) {
        const isPkg = i.type === 'Base Package' || (i.itemName && (i.itemName.toLowerCase().includes('package') || i.itemName.toLowerCase().includes('base')));
        if (isPkg) {
          price = getUniformFeeForClass(i.className || '', (i as any).gender || 'Unisex', financeUniformConfigs);
        } else {
          price = getItemPriceFromConfig((i as any).itemCategory || i.itemName, financeUniformConfigs);
        }
      }
      return sum + (price * (i.quantity || 1));
    }, 0);
  }, [filteredStudentIssues, financeUniformConfigs, isSalesOrIssueReport]);

  const totalReportQuantity = React.useMemo(() => {
    if (!isStudentReport) return 0;
    return filteredStudentIssues.reduce((sum, i) => sum + i.quantity, 0);
  }, [filteredStudentIssues, isStudentReport]);

  return (
    <div id="printable-content" className="space-y-6 animate-in fade-in">
      {/* Official Printable Document Header (Only visible in Print preview) */}
      <div className="hidden print:block pb-4 mb-4 border-b-2 border-slate-900 text-slate-900">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-black uppercase tracking-tight">Uniform Report & Inventory Audit</h1>
            <p className="text-xs font-bold text-slate-700 mt-0.5">
              Report Category: <span className="underline font-black">{reportType}</span> | Academic Session: {selectedAcademicYear || "—"}
            </p>
          </div>
          <div className="text-right text-xs font-medium text-slate-700">
            <p className="font-black text-slate-900">EduPulse Academy — School Management System</p>
            <p>Printed Date: {new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
            <p>Total Filtered Records: <span className="font-black">{recordCount}</span></p>
          </div>
        </div>
      </div>

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-sky-600" /> Uniform Reports & Analytics
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <PrintDropdownMenu
            title={`Uniform Report - ${reportType}`}
            data={reportExportData}
            filename={`Uniform_${reportType.replace(/\s+/g, '_')}`}
          />
        </div>
      </div>

      {/* Side-by-Side Filter Bar */}
      <div className={`relative glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 print:hidden ${isReportDropdownOpen ? 'z-30' : 'z-10'}`}>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
          
          {/* Search Box on the far LEFT - Dynamic width based on visible fields */}
          <div className={`w-full transition-all duration-200 ${(!showClass && !showSupplier) ? 'flex-1 max-w-md sm:max-w-lg md:max-w-xl' : 'w-full sm:w-64 md:w-72 lg:w-80'}`}>
            <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1.5">Search Details</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search by student, item, admission no..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-3 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500/20 transition-all font-medium"
              />
            </div>
          </div>

          {/* Filter Controls Grouped on the far RIGHT */}
          <div className="flex flex-wrap items-end gap-3 w-full sm:w-auto justify-start sm:justify-end">
            
            {/* Select Report Type */}
            <div ref={reportDropdownRef} className="relative w-full sm:w-60 md:w-64">
              <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1.5">
                Select Report Type <span className="text-rose-500 font-bold ml-0.5">*</span>
              </label>

              {/* Accessible hidden select for standard DOM interaction */}
              <select
                aria-hidden="true"
                tabIndex={-1}
                value={reportType}
                onChange={e => setReportType(e.target.value)}
                className="sr-only pointer-events-none"
              >
                {REPORT_CATEGORIES.map(cat => (
                  <optgroup key={cat.category} label={cat.category}>
                    {cat.options.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              {/* Custom Aligned Dropdown Trigger Button */}
              <button
                type="button"
                onClick={() => setIsReportDropdownOpen(prev => !prev)}
                className={`w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-bold outline-none cursor-pointer transition-all flex items-center justify-between text-left ${
                  isReportDropdownOpen
                    ? 'border-sky-500 ring-2 ring-sky-500/20'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <span className="truncate">{currentReportLabel}</span>
                <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 ml-2 transition-transform duration-200 ${isReportDropdownOpen ? 'rotate-180 text-sky-600' : ''}`} />
              </button>

              {/* Standardized Dropdown Menu with consistent alignment & indentation */}
              {isReportDropdownOpen && (
                <div className="absolute right-0 left-0 top-full mt-1.5 z-50 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in py-1.5 max-h-80 overflow-y-auto custom-scrollbar">
                  {REPORT_CATEGORIES.map((cat, idx) => (
                    <div key={cat.category} className={idx > 0 ? 'mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800/80' : ''}>
                      {/* Standardized Category Header */}
                      <div className="px-3.5 pt-1 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
                        {cat.category}
                      </div>

                      {/* Standardized Child Options with consistent padding & indentation */}
                      <div className="px-1.5 space-y-0.5">
                        {cat.options.map(opt => {
                          const isSelected = reportType === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setReportType(opt.value);
                                setIsReportDropdownOpen(false);
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer ${
                                isSelected
                                  ? 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 font-bold'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              {isSelected && <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 ml-2" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Dynamic Class Filter */}
            {showClass && (
              <div className="w-full sm:w-48">
                <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1.5">Target Class</label>
                <select
                  value={filterClass}
                  onChange={e => setFilterClass(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="All">Select Class</option>
                  <option value="All">All Classes</option>
                  {academicClasses.map(c => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Dynamic Supplier Filter */}
            {showSupplier && (
              <div className="w-full sm:w-48">
                <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1.5">Supplier Partner</label>
                <select
                  value={filterSupplier}
                  onChange={e => setFilterSupplier(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="All">Select Supplier (All)</option>
                  {uniformSuppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.supplierName}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Premium Styled Date Range Filter Pill Bar */}
        {showDateRange && (
          <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 font-extrabold shrink-0">
              <Calendar className="w-4 h-4 text-sky-600" />
              <span>Date Range Filter:</span>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 w-full md:w-auto">
              {/* From Date */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">From:</span>
                <input
                  ref={fromDateRef}
                  type="date"
                  value={fromDate}
                  onChange={e => setFromDate(e.target.value)}
                  className="px-3.5 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-xs cursor-pointer transition-all"
                />
              </div>

              {/* To Date */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">To:</span>
                <input
                  ref={toDateRef}
                  type="date"
                  value={toDate}
                  onChange={e => setToDate(e.target.value)}
                  className="px-3.5 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-xs cursor-pointer transition-all"
                />
              </div>

              {/* Quick Date Presets */}
              <div className="flex items-center gap-1.5 shrink-0 ml-1">
                <button
                  type="button"
                  onClick={setTodayPreset}
                  className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 dark:bg-sky-950 dark:hover:bg-sky-900 text-[11px] font-bold transition-all border border-sky-200/60 dark:border-sky-900/60 shadow-xs cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={setThisWeekPreset}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-all border border-slate-200/60 dark:border-slate-700/60 shadow-xs cursor-pointer"
                >
                  This Week
                </button>
                <button
                  type="button"
                  onClick={setThisMonthPreset}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-all border border-slate-200/60 dark:border-slate-700/60 shadow-xs cursor-pointer"
                >
                  This Month
                </button>
              </div>

              {(fromDate || toDate || searchQuery || filterClass !== 'All' || filterSupplier !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    setSearchQuery('');
                    setFilterClass('All');
                    setFilterSupplier('All');
                    setCurrentPage(1);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950 text-[11px] font-bold flex items-center gap-1 transition-all border border-rose-200/60 dark:border-rose-900/60 shadow-xs ml-auto"
                >
                  <RefreshCw className="w-3 h-3" /> Clear Filters
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Dynamic Results Grid Table (Screen Paginated View - Single Unified Card) */}
      <div className="glass-card rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs print:hidden">
        {/* Unified Card Header */}
        <div className="p-4 bg-slate-50/70 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Active Real-Time Filtered Report
            </span>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
              <BarChart2 className="w-4 h-4 text-sky-600" />
              {reportType}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {isSalesOrIssueReport && (
              <span className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white font-extrabold text-xs shadow-xs">
                Total Revenue: {formatCurrency(totalReportRevenue)}
              </span>
            )}
            {isReturnExchangeReport && (
              <span className="px-3.5 py-1.5 rounded-xl bg-slate-800 dark:bg-slate-700 text-white font-extrabold text-xs shadow-xs flex items-center gap-2">
                <span className="text-amber-400 font-bold">{totalReturnedCount} Returned</span>
                <span className="text-slate-500">•</span>
                <span className="text-sky-300 font-bold">{totalExchangedCount} Exchanged</span>
              </span>
            )}
            <span className="px-3.5 py-1.5 rounded-xl bg-sky-600 text-white font-extrabold text-xs shadow-xs">
              {recordCount} {recordCount === 1 ? 'Filtered Record' : 'Filtered Records'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[1100px] w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead className="bg-slate-50 dark:bg-slate-800/80 uppercase font-extrabold text-[10px] tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
              {['Current Stock', 'Low Stock'].includes(reportType) ? (
                <tr className="divide-x divide-slate-200 dark:divide-slate-800">
                  <th className="py-3 px-3.5">Item Name</th>
                  <th className="py-3 px-3.5">Category</th>
                  <th className="py-3 px-3.5 text-center">Size</th>
                  <th className="py-3 px-3.5 text-right">Opening Stock</th>
                  <th className="py-3 px-3.5 text-right">Current Stock</th>
                  <th className="py-3 px-3.5 text-right">Reorder Level</th>
                  <th className="py-3 px-3.5 text-center">Status</th>
                </tr>
              ) : isReturnExchangeReport ? (
                <tr className="divide-x divide-slate-200 dark:divide-slate-800">
                  <th className="py-3 px-3.5 whitespace-nowrap">Student Name</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Admission No</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Class</th>
                  <th className="py-3 px-3.5 text-center whitespace-nowrap">Section</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Uniform Item</th>
                  <th className="py-3 px-3.5 text-center whitespace-nowrap">Size</th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">Quantity</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Transaction Date</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Status</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Remarks / Reason</th>
                </tr>
              ) : isSalesOrIssueReport ? (
                <tr className="divide-x divide-slate-200 dark:divide-slate-800">
                  <th className="py-3 px-3.5 whitespace-nowrap">Student Name</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Admission No</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Class</th>
                  <th className="py-3 px-3.5 text-center whitespace-nowrap">Section</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Uniform Item</th>
                  <th className="py-3 px-3.5 text-center whitespace-nowrap">Size</th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">Quantity</th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">Unit Price</th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">Total Amount</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Issue Date</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Status</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Notes</th>
                </tr>
              ) : (
                /* Supplier purchase */
                <tr className="divide-x divide-slate-200 dark:divide-slate-800">
                  <th className="py-3 px-3.5 whitespace-nowrap">Supplier Company</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Contact Person</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Mobile Number</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Email</th>
                  <th className="py-3 px-3.5 font-mono whitespace-nowrap">GST Number</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Warehouse Address</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Status</th>
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {['Current Stock', 'Low Stock'].includes(reportType) ? (
                filteredInventory.length === 0 ? (
                  reportType === 'Low Stock' ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center">
                        <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-2">
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">All Warehouse Stock Levels Are Healthy!</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                          Zero uniform items are currently below safety reorder thresholds. Automated alerts trigger here whenever stock levels fall below minimum reorder points.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">No stock records match active filters.</td>
                    </tr>
                  )
                ) : (
                  paginatedInventory.map(i => (
                    <tr key={i.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors divide-x divide-slate-100 dark:divide-slate-800/60">
                      <td className="py-3 px-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">{i.itemName}</td>
                      <td className="py-3 px-3.5 text-slate-500 whitespace-nowrap">{i.category}</td>
                      <td className="py-3 px-3.5 text-center font-bold text-sky-600 whitespace-nowrap">{i.size || 'All Sizes'}</td>
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">{i.openingStock} Units</td>
                      <td className="py-3 px-3.5 text-right font-black whitespace-nowrap">{i.currentStock} Units</td>
                      <td className="py-3 px-3.5 text-right text-amber-600 whitespace-nowrap">{i.reorderLevel} Units</td>
                      <td className="py-3 px-3.5 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          i.status === 'In Stock' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950' : 'bg-rose-100 text-rose-800 dark:bg-rose-950'
                        }`}>
                          {i.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )
              ) : reportType === 'Additional Uniform Sales' ? (
                paginatedGroupedIssues.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-slate-400">No additional uniform sales logged.</td>
                  </tr>
                ) : (
                  paginatedGroupedIssues.map(g => (
                    <tr key={g.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors divide-x divide-slate-100 dark:divide-slate-800/60">
                      <td className="py-3 px-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">{g.studentName}</td>
                      <td className="py-3 px-3.5 font-mono whitespace-nowrap">{g.admissionNo}</td>
                      <td className="py-3 px-3.5 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">{g.className}</td>
                      <td className="py-3 px-3.5 text-center font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">{g.section}</td>
                      <td className="py-3 px-3.5 font-semibold text-sky-600 max-w-xs truncate" title={g.itemsList.join(', ')}>{g.itemsList.join(', ')}</td>
                      <td className="py-3 px-3.5 text-center font-bold whitespace-nowrap">{g.sizesList.join(', ')}</td>
                      <td className="py-3 px-3.5 text-right font-bold whitespace-nowrap">{g.totalQuantity}</td>
                      <td className="py-3 px-3.5 text-right font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">--</td>
                      <td className="py-3 px-3.5 text-right font-extrabold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{formatCurrency(g.totalAmount)}</td>
                      <td className="py-3 px-3.5 font-mono whitespace-nowrap">{g.issueDate}</td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {g.status}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 text-slate-500 italic whitespace-nowrap">{g.notes}</td>
                    </tr>
                  ))
                )
              ) : isReturnExchangeReport ? (
                filteredStudentIssues.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">No return or exchange records match active filters.</td>
                  </tr>
                ) : (
                  paginatedStudentIssues.map(i => {
                    const displayClass = i.className.includes('-') ? i.className.split('-')[0].trim() : i.className;
                    const displaySection = i.section || (i.className.includes('-') ? i.className.split('-')[1].trim() : 'A');
                    const txnDate = i.returnDate || i.replacementDate || i.issueDate;

                    const isReturned = i.status === 'Returned' || i.notes?.toLowerCase().includes('returned');
                    const isExchanged = i.status === 'Exchanged' || i.status === 'Replaced' || i.notes?.toLowerCase().includes('exchanged') || i.notes?.toLowerCase().includes('replaced') || Boolean(i.replacementDate);

                    return (
                      <tr key={i.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors divide-x divide-slate-100 dark:divide-slate-800/60">
                        <td className="py-3 px-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">{i.studentName}</td>
                        <td className="py-3 px-3.5 font-mono whitespace-nowrap">{i.admissionNo}</td>
                        <td className="py-3 px-3.5 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">{displayClass}</td>
                        <td className="py-3 px-3.5 text-center font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">{displaySection}</td>
                        <td className="py-3 px-3.5 font-semibold text-sky-600 whitespace-nowrap">{i.itemName.replace(' (Extra)', '')}</td>
                        <td className="py-3 px-3.5 text-center font-bold whitespace-nowrap">{i.size}</td>
                        <td className="py-3 px-3.5 text-right font-bold whitespace-nowrap">{i.quantity}</td>
                        <td className="py-3 px-3.5 font-mono whitespace-nowrap">{txnDate}</td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold ${
                            isReturned ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-900' :
                            isExchanged ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900' :
                            'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}>
                            {isReturned ? 'Returned' : isExchanged ? 'Exchanged' : i.status}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-slate-500 italic whitespace-nowrap max-w-xs truncate" title={i.notes || 'N/A'}>{i.notes || 'N/A'}</td>
                      </tr>
                    );
                  })
                )
              ) : isSalesOrIssueReport ? (
                filteredStudentIssues.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-slate-400">No student transactions match active filters.</td>
                  </tr>
                ) : (
                  paginatedStudentIssues.map(i => {
                    const displayClass = i.className.includes('-') ? i.className.split('-')[0].trim() : i.className;
                    const displaySection = i.section || (i.className.includes('-') ? i.className.split('-')[1].trim() : 'A');
                    const uItem = uniforms.find(u => u.id === i.itemId || u.category.toLowerCase() === (i.itemName || '').toLowerCase());
                    const unitPrice = i.price || uItem?.price || 0;
                    const totalAmount = unitPrice * i.quantity;

                    return (
                      <tr key={i.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors divide-x divide-slate-100 dark:divide-slate-800/60">
                        <td className="py-3 px-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">{i.studentName}</td>
                        <td className="py-3 px-3.5 font-mono whitespace-nowrap">{i.admissionNo}</td>
                        <td className="py-3 px-3.5 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">{displayClass}</td>
                        <td className="py-3 px-3.5 text-center font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">{displaySection}</td>
                        <td className="py-3 px-3.5 font-semibold text-sky-600 whitespace-nowrap">{i.itemName.replace(' (Extra)', '')}</td>
                        <td className="py-3 px-3.5 text-center font-bold whitespace-nowrap">{i.size}</td>
                        <td className="py-3 px-3.5 text-right font-bold whitespace-nowrap">{i.quantity}</td>
                        <td className="py-3 px-3.5 text-right font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">{formatCurrency(unitPrice)}</td>
                        <td className="py-3 px-3.5 text-right font-extrabold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{formatCurrency(totalAmount)}</td>
                        <td className="py-3 px-3.5 font-mono whitespace-nowrap">{i.issueDate}</td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                            {i.status}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-slate-500 italic whitespace-nowrap max-w-xs truncate" title={i.notes || 'N/A'}>{i.notes || 'N/A'}</td>
                      </tr>
                    );
                  })
                )
              ) : (
                filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">No supplier partners match active filters.</td>
                  </tr>
                ) : (
                  paginatedSuppliers.map(s => (
                    <tr key={s.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{s.supplierName}</td>
                      <td className="py-3 px-4 font-semibold">{s.contactPerson}</td>
                      <td className="py-3 px-4 font-mono">{s.mobile}</td>
                      <td className="py-3 px-4">{s.email || 'N/A'}</td>
                      <td className="py-3 px-4 font-mono text-sky-600">{s.gstNumber || 'N/A'}</td>
                      <td className="py-3 px-4 text-slate-500 max-w-xs truncate">{s.address}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">{s.status}</span>
                      </td>
                    </tr>
                  ))
                )
              )}
            </tbody>
            {isReturnExchangeReport && filteredStudentIssues.length > 0 && (
              <tfoot className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t-2 border-slate-300 dark:border-slate-700">
                <tr>
                  <td colSpan={6} className="py-3 px-4 text-right uppercase tracking-wider text-[11px]">Total Filtered Quantity:</td>
                  <td className="py-3 px-4 text-right text-xs font-black text-sky-600 dark:text-sky-400">{totalReportQuantity} Units</td>
                  <td colSpan={3} className="py-3 px-4"></td>
                </tr>
              </tfoot>
            )}
            {isSalesOrIssueReport && filteredStudentIssues.length > 0 && (
              <tfoot className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t-2 border-slate-300 dark:border-slate-700">
                <tr>
                  <td colSpan={6} className="py-3 px-4 text-right uppercase tracking-wider text-[11px]">Total Revenue:</td>
                  <td className="py-3 px-4 text-right text-xs font-bold">{totalReportQuantity} Units</td>
                  <td className="py-3 px-4 text-right text-xs">--</td>
                  <td className="py-3 px-4 text-right text-sm text-emerald-600 dark:text-emerald-400 font-black">{formatCurrency(totalReportRevenue)}</td>
                  <td colSpan={3} className="py-3 px-4"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* FULL UN-PAGINATED PRINT TABLE (Only rendered when printing to output ALL records one by one) */}
      <div className="hidden print:block w-full border border-slate-900">
        <table className="w-full text-left text-xs text-slate-900 border-collapse">
          <thead className="bg-slate-200 uppercase font-black text-[10px] border-b-2 border-slate-900">
            {['Current Stock', 'Low Stock'].includes(reportType) ? (
              <tr className="divide-x divide-slate-900">
                <th className="py-2 px-3">Item Name</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3 text-center">Size</th>
                <th className="py-2 px-3 text-right">Opening Stock</th>
                <th className="py-2 px-3 text-right">Current Stock</th>
                <th className="py-2 px-3 text-right">Reorder Level</th>
                <th className="py-2 px-3 text-center">Status</th>
              </tr>
            ) : isReturnExchangeReport ? (
              <tr className="divide-x divide-slate-900">
                <th className="py-2 px-3">Student Name</th>
                <th className="py-2 px-3">Admission No</th>
                <th className="py-2 px-3">Class</th>
                <th className="py-2 px-3 text-center">Sec</th>
                <th className="py-2 px-3">Uniform Item</th>
                <th className="py-2 px-3 text-center">Size</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3">Transaction Date</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Remarks / Reason</th>
              </tr>
            ) : isSalesOrIssueReport ? (
              <tr className="divide-x divide-slate-900">
                <th className="py-2 px-3">Student Name</th>
                <th className="py-2 px-3">Admission No</th>
                <th className="py-2 px-3">Class</th>
                <th className="py-2 px-3 text-center">Sec</th>
                <th className="py-2 px-3">Uniform Item</th>
                <th className="py-2 px-3 text-center">Size</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Unit Price</th>
                <th className="py-2 px-3 text-right">Total Amount</th>
                <th className="py-2 px-3">Issue Date</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Notes / Reason</th>
              </tr>
            ) : (
              <tr className="divide-x divide-slate-900">
                <th className="py-2 px-3">Supplier Company</th>
                <th className="py-2 px-3">Contact Person</th>
                <th className="py-2 px-3">Mobile Number</th>
                <th className="py-2 px-3">Email</th>
                <th className="py-2 px-3">GST Number</th>
                <th className="py-2 px-3">Address</th>
                <th className="py-2 px-3">Status</th>
              </tr>
            )}
          </thead>
          <tbody className="divide-y divide-slate-400 font-medium">
            {['Current Stock', 'Low Stock'].includes(reportType) ? (
              filteredInventory.map(i => (
                <tr key={i.id} className="divide-x divide-slate-300">
                  <td className="py-2 px-3 font-bold">{i.itemName}</td>
                  <td className="py-2 px-3">{i.category}</td>
                  <td className="py-2 px-3 text-center font-bold">{i.size}</td>
                  <td className="py-2 px-3 text-right">{i.openingStock} Units</td>
                  <td className="py-2 px-3 text-right font-black">{i.currentStock} Units</td>
                  <td className="py-2 px-3 text-right">{i.reorderLevel} Units</td>
                  <td className="py-2 px-3 text-center font-bold">{i.status}</td>
                </tr>
              ))
            ) : isReturnExchangeReport ? (
              filteredStudentIssues.map(i => {
                const displayClass = i.className.includes('-') ? i.className.split('-')[0].trim() : i.className;
                const displaySection = i.section || (i.className.includes('-') ? i.className.split('-')[1].trim() : 'A');
                const txnDate = i.returnDate || i.replacementDate || i.issueDate;
                const isReturned = i.status === 'Returned' || i.notes?.toLowerCase().includes('returned');
                const isExchanged = i.status === 'Exchanged' || i.status === 'Replaced' || i.notes?.toLowerCase().includes('exchanged') || i.notes?.toLowerCase().includes('replaced') || Boolean(i.replacementDate);

                return (
                  <tr key={i.id} className="divide-x divide-slate-300">
                    <td className="py-2 px-3 font-bold">{i.studentName}</td>
                    <td className="py-2 px-3 font-mono">{i.admissionNo}</td>
                    <td className="py-2 px-3 font-semibold">{displayClass}</td>
                    <td className="py-2 px-3 text-center font-bold">{displaySection}</td>
                    <td className="py-2 px-3 font-semibold">{i.itemName.replace(' (Extra)', '')}</td>
                    <td className="py-2 px-3 text-center font-bold">{i.size}</td>
                    <td className="py-2 px-3 text-right font-bold">{i.quantity}</td>
                    <td className="py-2 px-3 font-mono">{txnDate}</td>
                    <td className="py-2 px-3 font-bold">{isReturned ? 'Returned' : isExchanged ? 'Exchanged' : i.status}</td>
                    <td className="py-2 px-3 italic">{i.notes || 'N/A'}</td>
                  </tr>
                );
              })
            ) : isSalesOrIssueReport ? (
              filteredStudentIssues.map(i => {
                const displayClass = i.className.includes('-') ? i.className.split('-')[0].trim() : i.className;
                const displaySection = i.section || (i.className.includes('-') ? i.className.split('-')[1].trim() : 'A');
                const uItem = uniforms.find(u => u.id === i.itemId || u.category.toLowerCase() === (i.itemName || '').toLowerCase());
                const unitPrice = i.price || uItem?.price || 0;
                const totalAmount = unitPrice * i.quantity;

                return (
                  <tr key={i.id} className="divide-x divide-slate-300">
                    <td className="py-2 px-3 font-bold">{i.studentName}</td>
                    <td className="py-2 px-3 font-mono">{i.admissionNo}</td>
                    <td className="py-2 px-3 font-semibold">{displayClass}</td>
                    <td className="py-2 px-3 text-center font-bold">{displaySection}</td>
                    <td className="py-2 px-3 font-semibold">{i.itemName.replace(' (Extra)', '')}</td>
                    <td className="py-2 px-3 text-center font-bold">{i.size}</td>
                    <td className="py-2 px-3 text-right font-bold">{i.quantity}</td>
                    <td className="py-2 px-3 text-right font-semibold">{formatCurrency(unitPrice)}</td>
                    <td className="py-2 px-3 text-right font-extrabold">{formatCurrency(totalAmount)}</td>
                    <td className="py-2 px-3 font-mono">{i.issueDate}</td>
                    <td className="py-2 px-3 font-bold">{i.status}</td>
                    <td className="py-2 px-3 italic">{i.notes || 'N/A'}</td>
                  </tr>
                );
              })
            ) : (
              filteredSuppliers.map(s => (
                <tr key={s.id} className="divide-x divide-slate-300">
                  <td className="py-2 px-3 font-bold">{s.supplierName}</td>
                  <td className="py-2 px-3">{s.contactPerson}</td>
                  <td className="py-2 px-3 font-mono">{s.mobile}</td>
                  <td className="py-2 px-3">{s.email || 'N/A'}</td>
                  <td className="py-2 px-3 font-mono">{s.gstNumber || 'N/A'}</td>
                  <td className="py-2 px-3">{s.address}</td>
                  <td className="py-2 px-3 font-bold">{s.status}</td>
                </tr>
              ))
            )}
          </tbody>
          {isReturnExchangeReport && filteredStudentIssues.length > 0 && (
            <tfoot className="bg-slate-200 font-extrabold border-t-2 border-slate-900">
              <tr className="divide-x divide-slate-900">
                <td colSpan={6} className="py-2 px-3 text-right uppercase tracking-wider text-[10px]">Total Filtered Quantity:</td>
                <td className="py-2 px-3 text-right text-xs font-bold">{totalReportQuantity} Units</td>
                <td colSpan={3} className="py-2 px-3"></td>
              </tr>
            </tfoot>
          )}
          {isSalesOrIssueReport && filteredStudentIssues.length > 0 && (
            <tfoot className="bg-slate-200 font-extrabold border-t-2 border-slate-900">
              <tr className="divide-x divide-slate-900">
                <td colSpan={6} className="py-2 px-3 text-right uppercase tracking-wider text-[10px]">Total Revenue:</td>
                <td className="py-2 px-3 text-right text-xs font-bold">{totalReportQuantity} Units</td>
                <td className="py-2 px-3 text-right text-xs">--</td>
                <td className="py-2 px-3 text-right text-xs font-black">{formatCurrency(totalReportRevenue)}</td>
                <td colSpan={3} className="py-2 px-3"></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="print:hidden">
        <Pagination
          currentPage={currentPage}
          totalItems={recordCount}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>
    </div>
  );
};
export default UniformReportsView;
