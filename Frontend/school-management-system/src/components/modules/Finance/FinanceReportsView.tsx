// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { formatCurrency } from '../../../utils/currency';
import { 
  FileSpreadsheet, Printer, Search, IndianRupee, 
  BarChart3, CheckCircle2, AlertCircle, Gift, Tag, Bus, Home, Info 
} from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { ExportButton } from '../../common/ExportButton';
import { SchoolPrintHeader } from '../../common/SchoolPrintHeader';
import { ValidatedSearchInput } from '../../common/ValidatedSearchInput';
import { Pagination } from '../../common/Pagination';
import * as FinanceAPI from '../../../api/finance';

const REPORT_CATEGORIES = [
  'Collection Reports',
  'Student Reports',
  'Fee Reports',
  'Service Reports'
] as const;

type ReportCategory = typeof REPORT_CATEGORIES[number];

const REPORTS_BY_CATEGORY: Record<ReportCategory, string[]> = {
  'Collection Reports': [
    'Daily Collection',
    'Monthly Collection',
    'Yearly Collection',
    'Head-wise Collection',
    'Defaulter List',
    'Class-wise Collection',
    'Outstanding Summary'
  ],
  'Student Reports': [
    'Concession Report',
    'Discount Report',
    'Scholarship Report',
    'Fee Structure Assign',
    'Student Ledger'
  ],
  'Fee Reports': [
    'Structure Matrix',
    'Schedule Status',
    'Fine Collection',
    'Head Master'
  ],
  'Service Reports': [
    'Hostel Collection',
    'Transport Collection'
  ]
};

export const FinanceReportsView: React.FC = () => {
  const {
    feePayments,
    students,
    studentTransports,
    studentHostels,
    studentScholarships,
    studentDiscounts,
    feeHeads,
    dynamicFeeStructures,
    studentFeeAssignments,
    academicYearFeeSchedules,
    getStudentFeeOutstandingSummary,
    getStudentFeeLedger,
    financeSettings,
    schoolProfile,
    fetchFinanceData,
  } = useData();

  const { selectedAcademicYear, selectedBranch } = useAuth();

  const [selectedCategory, setSelectedCategory] = useState<ReportCategory>('Collection Reports');
  const [selectedReport, setSelectedReport] = useState<string>('Daily Collection');
  const [isGenerated, setIsGenerated] = useState<boolean>(false);
  const [generatedReportType, setGeneratedReportType] = useState<string>('');
  const [currentData, setCurrentData] = useState<any[]>([]);
  const [apiSummary, setApiSummary] = useState<any>(null);

  useEffect(() => {

    if ((!feePayments || feePayments.length === 0) && fetchFinanceData) {
      fetchFinanceData().catch(() => {});
    }
    FinanceAPI.fetchFinanceReportsSummaryApi(selectedAcademicYear)
      .then(res => {
        if (res?.data) {
          setApiSummary(res.data);
        }
      })
      .catch(err => console.warn('Failed to load reports summary', err));
  }, [selectedAcademicYear, selectedBranch]);

  const handleCategoryChange = (newCategory: ReportCategory) => {
    setSelectedCategory(newCategory);
    const availableReports = REPORTS_BY_CATEGORY[newCategory] || [];
    const firstReport = availableReports[0] || '';
    setSelectedReport(firstReport);
    setIsGenerated(false);
  };

  const handleReportChange = (newReport: string) => {
    setSelectedReport(newReport);
    setIsGenerated(false);
  };

  // Search & Pagination States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Common Filter States
  const [filterClass, setFilterClass] = useState<string>('All');
  const [filterSection, setFilterSection] = useState<string>('All');
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');

  // Optional/Conditional Filter States
  const [filterFeeHead, setFilterFeeHead] = useState<string>('All');
  const [filterPaymentMode, setFilterPaymentMode] = useState<string>('All');
  const [filterHostelName, setFilterHostelName] = useState<string>('All');
  const [filterRouteName, setFilterRouteName] = useState<string>('All');

  // Reset pagination on report type or query change
  useEffect(() => {

    setCurrentPage(1);
  }, [selectedReport, searchQuery]);

  // Distinct values for filter dropdowns
  const paymentModes = Array.from(new Set(feePayments.map(p => p.paymentMode))).filter(Boolean);
  const hostelNames = Array.from(new Set(studentHostels.map(h => h.hostelName))).filter(Boolean);
  const routeNames = Array.from(new Set(studentTransports.map(t => t.routeName))).filter(Boolean);
  const classesList = Array.from(new Set(students.map(s => s.className))).filter(Boolean);
  const sectionsList = Array.from(new Set(students.map(s => s.section))).filter(Boolean);

  // Conditional filters visibility check
  const showFeeHeadFilter = selectedReport === 'Head-wise Collection' || selectedReport === 'Fee Head Wise Collection';
  const showPaymentModeFilter = ['Daily Collection', 'Monthly Collection', 'Yearly Collection', 'Collection Summary', 'Cash Book'].includes(selectedReport);
  const showHostelFilter = selectedReport === 'Hostel Collection';
  const showRouteFilter = selectedReport === 'Transport Collection';

  // KPI Calculations
  const todayStr = new Date().toISOString().split('T')[0];
  const todayCollection = apiSummary?.todayCollection ?? feePayments.filter(p => p.paymentDate === todayStr).reduce((sum, p) => sum + Number(p.amountPaid || p.amount || 0), 0);

  const thisMonthStr = new Date().toISOString().substring(0, 7); // YYYY-MM
  const monthlyCollection = apiSummary?.monthlyCollection ?? feePayments.filter(p => p.paymentDate && p.paymentDate.startsWith(thisMonthStr)).reduce((sum, p) => sum + Number(p.amountPaid || p.amount || 0), 0);

  const pendingFees = apiSummary?.pendingDues ?? students.reduce((sum, s) => sum + (getStudentFeeOutstandingSummary ? getStudentFeeOutstandingSummary(s.id).totalOutstanding : 0), 0);
  const distinctPaidStudents = apiSummary?.studentsPaidCount ?? new Set(feePayments.map(p => p.studentId)).size;
  const totalScholarshipsAmount = apiSummary?.scholarshipsAndDiscounts ?? studentScholarships.reduce((sum, s) => sum + Number(s.discountValue || 0), 0);
  const totalDiscountsAmount = feePayments.reduce((sum, p) => sum + Number(p.discount || 0), 0);

  const transportRevenue = apiSummary?.transportAndHostel ?? studentTransports.reduce((sum, t) => sum + Number(t.feeAmount || 0), 0);
  const hostelRevenue = studentHostels.reduce((sum, h) => sum + Number(h.feeAmount || 0), 0);

  const handleGenerate = () => {
    let result: any[] = [];
    const activeYear = selectedAcademicYear || financeSettings?.academicYear || '';
    const validPayments = feePayments.filter(
      (p: any) =>
        !['Cancelled', 'Reversed', 'Refunded'].includes(String(p.status || '')) &&
        Number(p.amountPaid ?? p.amount ?? 0) > 0
    );
    const normalizeDateStr = (val?: string) => (val ? String(val).slice(0, 10) : '');
    const resolvePaymentStudent = (p: any) => {
      const sid = String(p.studentId || '').trim();
      const adm = String(p.admissionNo || '').trim().toLowerCase();
      return students.find(
        (s: any) =>
          String(s.id) === sid ||
          String((s as any).studentId) === sid ||
          (s.admissionNo && (s.admissionNo.toLowerCase() === sid.toLowerCase() || (adm && s.admissionNo.toLowerCase() === adm)))
      );
    };
    const getPaymentDisplay = (p: any) => {
      const st = resolvePaymentStudent(p);
      const studentId =
        st?.admissionNo ||
        p.admissionNo ||
        (p.studentId ? String(p.studentId) : '') ||
        '-';
      const studentName =
        p.studentName ||
        (st ? `${st.firstName || ''} ${st.lastName || ''}`.trim() || (st as any).studentName : '') ||
        (p.studentId ? `Student #${p.studentId}` : '-');
      const classSection =
        p.className ||
        (st ? `${st.className || ''}${st.section ? `-${st.section}` : ''}` : '');
      return { studentId, studentName, classSection };
    };

    switch (selectedReport) {
      case 'Daily Collection':
        result = validPayments
          .filter((p: any) => (filterStartDate || filterEndDate ? true : normalizeDateStr(p.paymentDate) === todayStr))
          .map((p: any) => {
            const { studentId, studentName, classSection } = getPaymentDisplay(p);
            return {
              receiptNo: p.receiptNo,
              studentId,
              studentName,
              classSection,
              paymentMode: p.paymentMode,
              paymentDate: normalizeDateStr(p.paymentDate),
              amount: Number(p.amountPaid ?? p.amount ?? 0),
            };
          });
        break;
      case 'Monthly Collection':
        result = validPayments
          .filter((p: any) => (filterStartDate || filterEndDate ? true : normalizeDateStr(p.paymentDate).startsWith(thisMonthStr)))
          .map((p: any) => {
            const { studentId, studentName, classSection } = getPaymentDisplay(p);
            return {
              receiptNo: p.receiptNo,
              studentId,
              studentName,
              classSection,
              paymentMode: p.paymentMode,
              paymentDate: normalizeDateStr(p.paymentDate),
              amount: Number(p.amountPaid ?? p.amount ?? 0),
            };
          });
        break;
      case 'Yearly Collection':
      case 'Academic Year Collection':
        result = validPayments
          .filter((p: any) => !activeYear || !p.academicYear || p.academicYear === activeYear)
          .map((p: any) => {
            const { studentId, studentName, classSection } = getPaymentDisplay(p);
            return {
              receiptNo: p.receiptNo,
              studentId,
              studentName,
              classSection,
              academicYear: p.academicYear || activeYear,
              paymentMode: p.paymentMode,
              paymentDate: normalizeDateStr(p.paymentDate),
              amount: Number(p.amountPaid ?? p.amount ?? 0),
            };
          });
        break;
      case 'Head-wise Collection':
        {
          const grouped: Record<string, { feeHeadName: string; receiptsCount: number; amount: number }> = {};
          validPayments.forEach((p: any) => {
            const allocs = Array.isArray(p.paymentAllocation) && p.paymentAllocation.length > 0
              ? p.paymentAllocation
              : [{ feeHeadName: p.feeHeadName || 'Tuition Fee', amount: Number(p.amountPaid ?? p.amount ?? 0) }];
            allocs.forEach((a: any) => {
              const head = a.feeHeadName || p.feeHeadName || 'Tuition Fee';
              if (filterFeeHead !== 'All' && head.toLowerCase() !== filterFeeHead.toLowerCase()) return;
              if (!grouped[head]) grouped[head] = { feeHeadName: head, receiptsCount: 0, amount: 0 };
              grouped[head].receiptsCount += 1;
              grouped[head].amount += Number(a.amount || 0);
            });
          });
          result = Object.values(grouped);
        }
        break;
      case 'Defaulter List':
      case 'Outstanding Summary':
      case 'Pending Fees':
        result = students
          .map(s => ({ s, summary: getStudentFeeOutstandingSummary(s.id) }))
          .filter(item => item.summary.totalOutstanding > 0)
          .map(({ s, summary }) => ({
            studentName: `${s.firstName} ${s.lastName}`,
            admissionNo: s.admissionNo,
            classSection: `${s.className}-${s.section}`,
            currentYearDueAmount: summary.currentYearDue,
            previousYearsDueAmount: summary.previousYearsDue,
            amount: summary.totalOutstanding,
          }));
        break;
      case 'Class-wise Collection':
        {
          const classMap: Record<string, { classSection: string; studentsCount: number; expectedAmount: number; amount: number; outstandingAmount: number }> = {};
          students.forEach(s => {
            const cls = s.className || 'Unassigned';
            if (!classMap[cls]) classMap[cls] = { classSection: cls, studentsCount: 0, expectedAmount: 0, amount: 0, outstandingAmount: 0 };
            classMap[cls].studentsCount += 1;
            const summary = getStudentFeeOutstandingSummary(s.id);
            classMap[cls].outstandingAmount += Number(summary?.totalOutstanding || 0);
          });
          validPayments.forEach((p: any) => {
            const st = students.find(s => s.id === p.studentId);
            const cls = p.className || st?.className || 'Unassigned';
            if (!classMap[cls]) classMap[cls] = { classSection: cls, studentsCount: 0, expectedAmount: 0, amount: 0, outstandingAmount: 0 };
            classMap[cls].amount += Number(p.amountPaid ?? p.amount ?? 0);
          });
          Object.values(classMap).forEach(row => {
            row.expectedAmount = row.amount + row.outstandingAmount;
          });
          result = Object.values(classMap);
        }
        break;
      case 'Concession Report':
        result = [
          ...studentDiscounts.map((sd: any) => {
            const st = students.find(s => s.id === sd.studentId);
            return {
              studentName: st ? `${st.firstName} ${st.lastName}` : sd.studentId,
              admissionNo: st?.admissionNo || '',
              classSection: st ? `${st.className}-${st.section}` : '',
              concessionType: sd.discountName || 'Discount',
              appliedDate: sd.appliedDate || '',
              amount: 0,
            };
          }),
          ...validPayments
            .filter((p: any) => Number(p.discount || 0) > 0)
            .map((p: any) => ({
              studentName: p.studentName,
              admissionNo: p.receiptNo,
              classSection: p.className,
              concessionType: 'Receipt Discount',
              appliedDate: normalizeDateStr(p.paymentDate),
              amount: Number(p.discount || 0),
            })),
        ];
        break;
      case 'Discount Report':
        result = studentDiscounts.map((sd: any) => {
          const st = students.find(s => s.id === sd.studentId);
          return {
            studentName: st ? `${st.firstName} ${st.lastName}` : sd.studentId,
            admissionNo: st?.admissionNo || '',
            classSection: st ? `${st.className}-${st.section}` : '',
            discountName: sd.discountName,
            appliedDate: sd.appliedDate || '',
          };
        });
        break;
      case 'Scholarship Report':
        result = studentScholarships.map((s: any) => ({
          studentName: s.studentName,
          scholarshipName: s.scholarshipName,
          discount: `${formatCurrency(s.discountValue)} (${s.discountType})`,
          amount: Number(s.discountValue || 0),
          appliedDate: s.appliedDate,
        }));
        break;
      case 'Fee Structure Assign':
        result = studentFeeAssignments.map((a: any) => ({
          studentName: a.studentName,
          admissionNo: a.admissionNo,
          classSection: `${a.className || ''}${a.section ? `-${a.section}` : ''}`,
          academicYear: a.academicYear || activeYear,
          baseFeeAmount: Number(a.baseFeeTotal || 0),
          amount: Number(a.netTotal ?? a.baseFeeTotal ?? 0),
        }));
        break;
      case 'Student Ledger':
        result = students
          .map(st => {
            const ledger = getStudentFeeLedger(st.id, activeYear);
            if (!ledger) return null;
            return {
              studentName: `${st.firstName} ${st.lastName}`,
              admissionNo: st.admissionNo,
              classSection: `${st.className}-${st.section}`,
              grossAmount: Number(ledger.grossAmount || 0),
              paidAmount: Number(ledger.paidAmount || 0),
              amount: Number(ledger.dueBalance || 0),
            };
          })
          .filter(Boolean);
        break;
      case 'Structure Matrix':
        result = dynamicFeeStructures.map((s: any) => ({
          structureName: s.name || s.className,
          classSection: s.className,
          academicYear: s.academicYear,
          studentType: s.studentType || 'All',
          status: s.status || 'Active',
          amount: Number(s.totalAmount || 0),
        }));
        break;
      case 'Schedule Status':
        academicYearFeeSchedules.forEach((sch: any) => {
          (sch.terms || []).forEach((t: any) => {
            result.push({
              academicYear: sch.academicYear,
              termName: t.termName,
              startDate: t.startDate,
              dueDate: t.dueDate,
              sharePercent: `${t.percentageShare ?? 0}%`,
              status: t.status || sch.status,
            });
          });
        });
        break;
      case 'Fine Collection':
        result = validPayments
          .filter((p: any) => Number(p.fineAmount || 0) > 0)
          .map((p: any) => ({
            receiptNo: p.receiptNo,
            studentName: p.studentName,
            classSection: p.className,
            paymentMode: p.paymentMode,
            paymentDate: normalizeDateStr(p.paymentDate),
            amount: Number(p.fineAmount || 0),
          }));
        break;
      case 'Head Master':
        result = feeHeads.map((h: any) => ({
          code: h.code,
          feeHeadName: h.name,
          category: h.category,
          frequency: h.frequency,
          status: h.status,
          amount: Number(h.defaultAmount ?? h.amount ?? 0),
        }));
        break;
      case 'Hostel Collection':
        result = studentHostels.map(h => ({
          studentName: h.studentName,
          hostelName: h.hostelName,
          roomNo: h.roomNo,
          amount: h.feeAmount,
        }));
        break;
      case 'Transport Collection':
        result = studentTransports.map(t => ({
          studentName: t.studentName,
          admissionNo: t.admissionNo,
          routeName: t.routeName,
          feePlan: t.feePlan,
          amount: t.feeAmount,
        }));
        break;
      default:
        result = validPayments.map((p: any) => {
          const { studentId, studentName, classSection } = getPaymentDisplay(p);
          return {
            receiptNo: p.receiptNo,
            studentId,
            studentName,
            classSection,
            amount: Number(p.amountPaid ?? p.amount ?? 0),
            paymentMode: p.paymentMode,
            paymentDate: normalizeDateStr(p.paymentDate),
          };
        });
        break;
    }

    // Apply Filters
    if (filterClass !== 'All') {
      result = result.filter(item => {
        const val = item.classSection || item.class || '';
        return val.toLowerCase().includes(filterClass.toLowerCase());
      });
    }
    if (filterSection !== 'All') {
      result = result.filter(item => {
        const val = item.classSection || item.class || '';
        return val.toLowerCase().includes(`-${filterSection}`.toLowerCase()) || val.toLowerCase().endsWith(filterSection.toLowerCase());
      });
    }
    if (filterStartDate) {
      result = result.filter(item => {
        const d = item.paymentDate || item.appliedDate || '';
        return !d || new Date(d) >= new Date(filterStartDate);
      });
    }
    if (filterEndDate) {
      result = result.filter(item => {
        const d = item.paymentDate || item.appliedDate || '';
        return !d || new Date(d) <= new Date(filterEndDate);
      });
    }
    if (showPaymentModeFilter && filterPaymentMode !== 'All') {
      result = result.filter(item => item.paymentMode === filterPaymentMode);
    }
    if (showHostelFilter && filterHostelName !== 'All') {
      result = result.filter(item => item.hostelName === filterHostelName);
    }
    if (showRouteFilter && filterRouteName !== 'All') {
      result = result.filter(item => item.routeName === filterRouteName);
    }

    setCurrentData(result);
    setGeneratedReportType(selectedReport);
    setIsGenerated(true);
  };

  // Search filter
  const displayedData = currentData.filter(item => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return Object.values(item).some(
      val => val !== null && val !== undefined && String(val).toLowerCase().includes(q)
    );
  });

  // Totals calculations
  const totalAmountSum = displayedData.reduce(
    (sum, item) => sum + Number(item.amount ?? item.dueFee ?? item.fee ?? 0),
    0
  );

  // Pagination calculations
  const totalRecords = displayedData.length;
  const totalPages = Math.ceil(totalRecords / pageSize);
  const paginatedData = displayedData.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const logoUrl = resolveMediaUrl(schoolProfile?.logoUrl);
    const schoolName = schoolProfile?.name || 'School Management System';
    const tagline = schoolProfile?.tagline || 'Empowering Minds, Shaping Tomorrow';
    const address = schoolProfile?.address || '';
    const phone = schoolProfile?.phone || '+91 9123456789';
    const email = schoolProfile?.email || 'contact@pirnavschools.edu';
    const academicYearStr = schoolProfile?.academicYear || '';

    const headers = Object.keys(currentData[0] || {}).slice(0, 7);
    const rowsHtml = displayedData.map(row => `
      <tr>
        ${headers.map(h => `<td style="padding:8px; border:1px solid #ddd;">${row[h] !== undefined ? row[h] : ''}</td>`).join('')}
      </tr>
    `).join('');

    printWindow.document.write(`
      <html>
        <head>
          <title>${generatedReportType} Report</title>
          <style>
            body { font-family: 'Segoe UI', sans-serif; padding: 20px; color: #1e293b; }
            .header-container { display: flex; align-items: center; justify-content: space-between; gap: 20px; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; }
            .school-logo { width: 110px; height: 110px; object-fit: contain; flex-shrink: 0; border-radius: 14px; }
            .school-details { flex: 1; text-align: center; }
            .school-name { font-size: 24px; font-weight: 900; color: #0f172a; text-transform: uppercase; letter-spacing: 0.8px; margin: 0; text-align: center; }
            .school-tagline { font-size: 12px; font-weight: 700; color: #0369a1; font-style: italic; margin-top: 2px; text-align: center; }
            .school-address { font-size: 11px; font-weight: 600; color: #475569; margin-top: 3px; text-align: center; }
            .school-meta { font-size: 10px; font-weight: 700; color: #64748b; margin-top: 4px; display: flex; justify-content: center; align-items: center; gap: 8px; flex-wrap: wrap; text-align: center; }
            .report-title-bar { margin-top: 14px; padding-top: 10px; border-top: 1px solid #e2e8f0; text-align: center; }
            .report-title { font-size: 14px; font-weight: 900; text-transform: uppercase; color: #0f172a; }
            .report-subtitle { font-size: 11px; color: #64748b; margin-top: 2px; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 16px; }
            th { background: #f1f5f9; padding: 8px; border: 1px solid #cbd5e1; text-align: left; font-weight: 800; }
          </style>
        </head>
        <body>
          <div class="header-container">
            ${logoUrl ? `<img src="${logoUrl}" alt="${schoolName}" class="school-logo" />` : `<div style="width:100px; height:100px; background:#0284c7; color:#ffffff; border-radius:16px; display:flex; align-items:center; justify-content:center; font-weight:900; font-size:36px; flex-shrink:0;">P</div>`}
            <div class="school-details">
              <h1 class="school-name">${schoolName}</h1>
              ${tagline ? `<div class="school-tagline">${tagline}</div>` : ''}
              <div class="school-address">${address}</div>
              <div class="school-meta">Ph: ${phone} • Email: ${email} • Acad. Year: ${academicYearStr}</div>
            </div>
          </div>
          <div class="report-title-bar">
            <div class="report-title">Finance Report — ${generatedReportType}</div>
            <div class="report-subtitle">Generated Date: ${new Date().toLocaleDateString()} • Total Records: ${totalRecords} • Filtered Total: ${formatCurrency(totalAmountSum)}</div>
          </div>
          <table>
            <thead>
              <tr>${headers.map(h => `<th>${h.toUpperCase()}</th>`).join('')}</tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
          <script>
            window.onload = function() { window.print(); }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      {/* Title */}
      <div className="no-print">
        <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
          <FileSpreadsheet className="w-6 h-6 text-[var(--primary-color)]" />Finance Reports
        </h2>
      </div>

      {/* KPI Cards (Hidden in Print) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5 no-print">
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl space-y-1.5 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] bg-white/70 dark:bg-slate-900/60 shadow-sm hover:shadow-md transition-all">
          <span className="text-[10px] font-extrabold text-slate-400 uppercase">Today's Collection</span>
          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">{formatCurrency(todayCollection)}</h4>
          <span className="text-[9px] text-[var(--primary-color)] font-bold">Daily Receipts</span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl space-y-1.5 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] bg-white/70 dark:bg-slate-900/60 shadow-sm hover:shadow-md transition-all">
          <span className="text-[10px] font-extrabold text-slate-400 uppercase">Monthly Collection</span>
          <h4 className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 truncate">{formatCurrency(monthlyCollection)}</h4>
          <span className="text-[9px] text-emerald-500 font-bold">Monthly Receipts</span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl space-y-1.5 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] bg-white/70 dark:bg-slate-900/60 shadow-sm hover:shadow-md transition-all">
          <span className="text-[10px] font-extrabold text-slate-400 uppercase">Pending Dues</span>
          <h4 className="text-sm sm:text-base font-black text-rose-600 dark:text-rose-400 truncate">{formatCurrency(pendingFees)}</h4>
          <span className="text-[9px] text-rose-500 font-bold">Outstanding dues</span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl space-y-1.5 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] bg-white/70 dark:bg-slate-900/60 shadow-sm hover:shadow-md transition-all">
          <span className="text-[10px] font-extrabold text-slate-400 uppercase">Students Paid</span>
          <h4 className="text-sm sm:text-base font-black text-[var(--primary-color)] truncate">{distinctPaidStudents} Students</h4>
          <span className="text-[9px] text-slate-400 font-bold">Distinct Payees</span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl space-y-1.5 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] bg-white/70 dark:bg-slate-900/60 shadow-sm hover:shadow-md transition-all">
          <span className="text-[10px] font-extrabold text-slate-400 uppercase">Scholarships & Discounts</span>
          <h4 className="text-sm sm:text-base font-black text-[var(--primary-color)] truncate">{formatCurrency(totalScholarshipsAmount + totalDiscountsAmount)}</h4>
          <span className="text-[9px] text-slate-400 font-bold">Total Concessions</span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl space-y-1.5 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] bg-white/70 dark:bg-slate-900/60 shadow-sm hover:shadow-md transition-all">
          <span className="text-[10px] font-extrabold text-slate-400 uppercase">Transport & Hostel</span>
          <h4 className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 truncate">{formatCurrency(transportRevenue + hostelRevenue)}</h4>
          <span className="text-[9px] text-slate-400 font-bold">Services Collection</span>
        </div>
      </div>

      {/* Report Selector & Filter Panel (Hidden in Print) */}
      <div className="relative z-20 glass-card p-4 sm:p-5 rounded-2xl bg-white/70 dark:bg-slate-900/60 border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-sm space-y-4 no-print">
        <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Report Selection & Parameters</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          {/* Level 1: Report Category Dropdown */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Report Category</label>
            <select
              value={selectedCategory}
              onChange={e => handleCategoryChange(e.target.value as ReportCategory)}
              className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
            >
              {REPORT_CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          {/* Level 2: Report Dropdown */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Report</label>
            <select
              value={selectedReport}
              onChange={e => handleReportChange(e.target.value)}
              className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
            >
              {(REPORTS_BY_CATEGORY[selectedCategory] || []).map(rep => (
                <option key={rep} value={rep}>{rep}</option>
              ))}
            </select>
          </div>

          {/* Class */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Class</label>
            <select
              value={filterClass}
              onChange={e => setFilterClass(e.target.value)}
              className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
            >
              <option value="All">All Classes</option>
              {classesList.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Section */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Section</label>
            <select
              value={filterSection}
              onChange={e => setFilterSection(e.target.value)}
              className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
            >
              <option value="All">All Sections</option>
              {sectionsList.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Dynamic / Optional Filters Panel + Generate Action */}
        {(showPaymentModeFilter || showHostelFilter || showRouteFilter || showFeeHeadFilter || filterStartDate || filterEndDate) ? (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end animate-in fade-in duration-200">
            {/* Payment Mode */}
            {showPaymentModeFilter && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Payment Mode</label>
                <select
                  value={filterPaymentMode}
                  onChange={e => setFilterPaymentMode(e.target.value)}
                  className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
                >
                  <option value="All">All Modes</option>
                  {paymentModes.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Hostel Selector */}
            {showHostelFilter && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Select Hostel</label>
                <select
                  value={filterHostelName}
                  onChange={e => setFilterHostelName(e.target.value)}
                  className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
                >
                  <option value="All">All Hostels</option>
                  {hostelNames.map(h => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Route Selector */}
            {showRouteFilter && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Select Route</label>
                <select
                  value={filterRouteName}
                  onChange={e => setFilterRouteName(e.target.value)}
                  className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
                >
                  <option value="All">All Routes</option>
                  {routeNames.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Fee Head (for Fee Head Wise Collection) */}
            {showFeeHeadFilter && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Select Fee Head</label>
                <select
                  value={filterFeeHead}
                  onChange={e => setFilterFeeHead(e.target.value)}
                  className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
                >
                  <option value="All">All Fee Types</option>
                  <option value="Tuition Fee">Tuition Fee</option>
                  <option value="Admission Fee">Admission Fee</option>
                  <option value="Books Fee">Books Fee</option>
                  <option value="Hostel Fee">Hostel Fee</option>
                  <option value="Transport Fee">Transport Fee</option>
                </select>
              </div>
            )}

            {/* Date Range Start */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Start Date</label>
              <input
                type="date"
                value={filterStartDate}
                onChange={e => setFilterStartDate(e.target.value)}
                className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
              />
            </div>

            {/* Date Range End */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">End Date</label>
              <input
                type="date"
                value={filterEndDate}
                onChange={e => setFilterEndDate(e.target.value)}
                className="w-full h-[40px] px-3.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold outline-none text-slate-800 dark:text-slate-200 cursor-pointer shadow-xs transition hover:border-slate-300 dark:hover:border-slate-600"
              />
            </div>

            {/* Generate Primary Button aligned in 4th column */}
            <div className="lg:col-start-4">
              <button
                onClick={handleGenerate}
                className="w-full h-[40px] px-5 text-xs font-bold text-white bg-[var(--primary-color)] hover:opacity-90 rounded-xl shadow-md shadow-[var(--primary-color)]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 shrink-0" /> Generate Report
              </button>
            </div>
          </div>
        ) : (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-start-2 lg:col-start-4">
              <button
                onClick={handleGenerate}
                className="w-full h-[40px] px-5 text-xs font-bold text-white bg-[var(--primary-color)] hover:opacity-90 rounded-xl shadow-md shadow-[var(--primary-color)]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 shrink-0" /> Generate Report
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Generated Report Output */}
      {isGenerated ? (
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-sm space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[var(--primary-color)]" /> {generatedReportType}
              </h3>
              <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Total Records Found: {totalRecords} • Current Page: {currentPage} / {totalPages || 1}</p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={handlePrint}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all flex items-center gap-2 border border-slate-200 dark:border-slate-700"
              >
                <Printer className="w-4 h-4 text-slate-500" /> Print
              </button>
              <ExportButton data={displayedData} filename={`report_${generatedReportType.toLowerCase().replace(/\s+/g, '_')}`} />
            </div>
          </div>

          {/* Search Box & Page Size */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="w-full sm:w-72">
              <ValidatedSearchInput
                placeholder="Search name, receipt, admission..."
                value={searchQuery}
                onChange={val => {
                  setSearchQuery(val);
                  setCurrentPage(1);
                }}
              />
            </div>

            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 self-end sm:self-auto">
              <span>Show</span>
              <select
                value={pageSize}
                onChange={e => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-extrabold text-slate-800 dark:text-slate-200"
              >
                <option value={5}>5 Rows</option>
                <option value={10}>10 Rows</option>
                <option value={25}>25 Rows</option>
                <option value={50}>50 Rows</option>
              </select>
            </div>
          </div>

          {/* Dynamic Table */}
          <div id="printable-content" className="overflow-x-auto border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 rounded-2xl p-3 print:p-0 print:border-none">
            <SchoolPrintHeader
              title={`Finance Report - ${generatedReportType}`}
              subtitle={`Total Filtered Records: ${currentData.length}`}
            />
            <table className="w-full text-center border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                  {Object.keys(currentData[0] || { Record: '' }).map(key => (
                    <th key={key} className="py-3 px-3 text-center align-middle capitalize">{key.replace(/([A-Z])/g, ' $1')}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                {paginatedData.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400 font-bold">No records matching search query.</td>
                  </tr>
                ) : (
                  paginatedData.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      {Object.entries(row).map(([key, val]: any, valIdx) => (
                        <td key={valIdx} className="py-3 px-3 text-center align-middle font-bold text-slate-900 dark:text-white">
                          {key.toLowerCase().includes('amount') || key.toLowerCase().includes('fee') || key === 'cost' ? formatCurrency(val) : String(val)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Table Totals Summary Bar */}
          {displayedData.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[var(--primary-color)]/5 border border-[var(--primary-color)]/20 flex items-center justify-between text-xs font-bold text-[var(--primary-color)]">
              <span>Filtered Summary (Sum of Amounts):</span>
              <span className="font-black text-sm">{formatCurrency(totalAmountSum)}</span>
            </div>
          )}

          {/* Pagination Controls */}
          {totalRecords > 0 && (
            <div className="pt-2">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                totalItems={totalRecords}
                pageSize={pageSize}
              />
            </div>
          )}
        </div>
      ) : (
        /* Empty State */
        <div className="glass-card p-8 text-center rounded-2xl border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 bg-white dark:bg-slate-900 flex flex-col items-center justify-center space-y-3 shadow-sm">
          <div className="p-3.5 rounded-2xl bg-[var(--primary-color)]/10 text-[var(--primary-color)]">
            <Info className="w-6 h-6" />
          </div>
          <div>
            <h4 className="font-bold text-slate-800 dark:text-white text-sm">No Report Generated Yet</h4>
            <p className="text-xs text-slate-400 max-w-sm mt-1">Select a report type, configure target search parameters/filters, and click "Generate Report" to view analytics.</p>
          </div>
        </div>
      )}
    </div>
  );
};
