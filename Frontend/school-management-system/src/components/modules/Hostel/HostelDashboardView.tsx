import React, { useState, useEffect, useCallback } from 'react';
import { Home, Building2, Bed, Users, IndianRupee, Shield, Plus, CheckCircle2, AlertCircle, ArrowUpRight, TrendingUp, PieChart, Layers, Search, Eye, X } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../context/AuthContext';
import { useData } from '../../../context/DataContext';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { getHostelBlocks, getRooms, getAllocations, getWardens, formatRoomNumber, HostelBlock, HostelRoom, BedAllocation } from '../../../api/hostel';
import { formatCurrency } from '../../../utils/currency';
import { isClassInRange } from '../../../utils/classSorter';
import { validateSearchQuery } from '../../../utils/validation';

interface HostelDashboardViewProps {
  onNavigate?: (tab: string) => void;
}

export const HostelDashboardView: React.FC<HostelDashboardViewProps> = ({
  onNavigate,
}) => {
  const { addToast } = useToast();
  const dataContext = useData();
  const students = Array.isArray(dataContext?.students)
    ? dataContext.students
    : [];
  const staff = Array.isArray(dataContext?.staff)
    ? dataContext.staff
    : [];

  const [blocks, setBlocks] = useState<HostelBlock[]>([]);
  const [rooms, setRooms] = useState<HostelRoom[]>([]);
  const [allocations, setAllocations] = useState<BedAllocation[]>([]);
  const [wardens, setWardens] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Pagination states
  const [blockPage, setBlockPage] = useState(1);
  const blocksPerPage = 3;

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [blocksData, roomsData, allocationsData, wardensData] = await Promise.all([
        getHostelBlocks().catch(() => []),
        getRooms().catch(() => []),
        getAllocations().catch(() => []),
        getWardens().catch(() => []),
      ]);
      setBlocks(Array.isArray(blocksData) ? blocksData : []);
      setRooms(Array.isArray(roomsData) ? roomsData : []);
      setAllocations(Array.isArray(allocationsData) ? allocationsData : []);
      setWardens(Array.isArray(wardensData) ? wardensData : []);
    } catch (error: any) {
      addToast("error", "Failed to load dashboard data", error?.message);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  const { user, role, selectedBranch, selectedAcademicYear } = useAuth();
  const userRole = (role || user?.role || "").toLowerCase();
  const isWarden = userRole.includes("warden");

  useEffect(() => {
    loadData();
    const handleSync = () => {
      loadData();
    };
    window.addEventListener("residential_students_updated", handleSync);
    window.addEventListener("hostel_allocations_updated", handleSync);
    window.addEventListener("hostel_students_updated", handleSync);
    window.addEventListener("students_updated", handleSync);
    window.addEventListener("finance_data_updated", handleSync);
    window.addEventListener("global_context_branch_changed", handleSync);
    window.addEventListener("global_context_academic_year_changed", handleSync);
    window.addEventListener("global_filters_changed", handleSync);
    return () => {
      window.removeEventListener("residential_students_updated", handleSync);
      window.removeEventListener("hostel_allocations_updated", handleSync);
      window.removeEventListener("hostel_students_updated", handleSync);
      window.removeEventListener("students_updated", handleSync);
      window.removeEventListener("finance_data_updated", handleSync);
      window.removeEventListener("global_context_branch_changed", handleSync);
      window.removeEventListener("global_context_academic_year_changed", handleSync);
      window.removeEventListener("global_filters_changed", handleSync);
    };
  }, [loadData, selectedBranch, selectedAcademicYear]);

  const wardenAssignedBlocks = React.useMemo(() => {
    if (!isWarden) return blocks;
    const uName = (user?.name || "").toLowerCase().trim();
    const uFirst = uName ? uName.split(" ")[0] : "";
    const uEmail = (user?.email || "").toLowerCase().trim();

    const matched = blocks.filter((b) => {
      const wName = (b.wardenName || (b as any).warden || "")
        .toLowerCase()
        .trim();
      const wEmail = (b.email || (b as any).wardenEmail || "")
        .toLowerCase()
        .trim();
      if (uEmail && wEmail && wEmail === uEmail) return true;
      if (
        uFirst &&
        wName &&
        (wName.includes(uFirst) || uFirst.includes(wName.split(" ")[0]))
      )
        return true;
      return false;
    });

    const activeList = matched;

    return activeList.map((b) => ({
      ...b,
      wardenName: user?.name || b.wardenName,
      email: user?.email || b.email,
      primaryMobileNumber:
        user?.phone || (user as any)?.mobileNumber || b.primaryMobileNumber,
    }));
  }, [blocks, isWarden, user]);

  const baseBlocks = isWarden ? wardenAssignedBlocks : blocks;

  // Filter blocks strictly according to the globally selected Branch
  const displayBlocks = React.useMemo(() => {
    if (!selectedBranch || selectedBranch === 'All' || selectedBranch === 'All Branches' || selectedBranch === 'All Campuses') {
      return baseBlocks;
    }
    const sel = selectedBranch.toLowerCase().trim();

    // 1. Direct match on address, hostelName, or hostelCode
    const directMatch = baseBlocks.filter((b) => {
      const addr = (b.address || '').toLowerCase();
      const name = (b.hostelName || '').toLowerCase();
      const code = (b.hostelCode || '').toLowerCase();
      return addr.includes(sel) || name.includes(sel) || code.includes(sel);
    });

    if (directMatch.length > 0) return directMatch;

    // 2. Cross-reference with DataContext hostelMasters if available
    const ctxMasters = Array.isArray(dataContext?.hostelMasters) ? dataContext.hostelMasters : [];
    if (ctxMasters.length > 0) {
      const matchedNames = new Set(ctxMasters.map((m: any) => (m.hostelName || m.name || '').toLowerCase().trim()));
      const matchedCodes = new Set(ctxMasters.map((m: any) => (m.hostelCode || m.code || '').toLowerCase().trim()));
      const matchedIds = new Set(ctxMasters.map((m: any) => String(m.id || m.hostelId || '')));

      const matched = baseBlocks.filter((b) => {
        const bName = (b.hostelName || '').toLowerCase().trim();
        const bCode = (b.hostelCode || '').toLowerCase().trim();
        const bId = String(b.hostelId);
        return matchedNames.has(bName) || matchedCodes.has(bCode) || matchedIds.has(bId);
      });
      if (matched.length > 0) return matched;
    }

    // If selected branch has no matching hostels, return empty list
    return [];
  }, [baseBlocks, selectedBranch, dataContext?.hostelMasters]);

  const totalHostels = displayBlocks.length;

  const activeBlockIds = new Set(displayBlocks.map((b) => String(b.hostelId)));

  // Rooms belonging strictly to active blocks
  const activeBlockRooms = rooms.filter(
    (r) => r && activeBlockIds.has(String(r.hostelId)),
  );

  // Room capacity sum for active blocks
  const roomsCapacitySum = activeBlockRooms.reduce(
    (acc, r) => acc + (Number(r.bedCapacity) || Number(r.capacity) || 0),
    0,
  );
  const blocksCapacitySum = displayBlocks.reduce(
    (acc, b) => acc + (Number(b.totalCapacity) || 0),
    0,
  );
  const totalCapacity =
    roomsCapacitySum > 0 ? roomsCapacitySum : blocksCapacitySum;

  // Merge live context allocations and local allocations
  const allRawAllocations = React.useMemo(() => {
    const list = [...(allocations || [])];
    const ctxAllocs = Array.isArray(dataContext?.studentHostelAssignments)
      ? dataContext.studentHostelAssignments
      : [];
    ctxAllocs.forEach((ca: any) => {
      const caId = String(ca.allocationId || ca.id || "");
      if (
        ca &&
        !list.some(
          (a) => String(a.allocationId || (a as any).id || "") === caId,
        )
      ) {
        list.push(ca as any);
      }
    });
    return list;
  }, [allocations, dataContext?.studentHostelAssignments]);

  // Active bed allocations belonging strictly to active blocks
  const validAllocations = allRawAllocations.filter(
    (a) =>
      a &&
      (a.status === "Active" || !a.isPendingAdmitted) &&
      (activeBlockIds.has(String(a.hostelId)) ||
        activeBlockRooms.some((r) => Number(r.roomId) === Number(a.roomId))),
  );
  const occupiedBeds = validAllocations.length;

  // Vacant beds
  const vacantBeds = Math.max(0, totalCapacity - occupiedBeds);

  // Accurate, bounded Occupancy Rate
  const rawPercentage =
    totalCapacity > 0 ? Math.round((occupiedBeds / totalCapacity) * 100) : 0;
  const occupancyPercentage = Math.min(100, Math.max(0, rawPercentage));
  const vacantPercentage = 100 - occupancyPercentage;

  // Hostellers count matching active occupied beds
  const enrolledHostellers = occupiedBeds;

  // Dynamic Hostel Revenue calculation from feePayments and active hostel fee configs
  const dynamicHostelRevenue = React.useMemo(() => {
    const payments = Array.isArray(dataContext?.feePayments)
      ? dataContext.feePayments
      : [];

    // 1. Total payments for hostel (hostel fee, security deposit, room fee)
    const totalCollected = payments.reduce((sum, p) => {
      const pAny = p as any;
      if (typeof pAny.hostelFee === "number" && pAny.hostelFee > 0)
        return sum + pAny.hostelFee;
      if (
        Array.isArray(p.paymentAllocation) &&
        p.paymentAllocation.length > 0
      ) {
        const alloc = p.paymentAllocation
          .filter((a) => {
            const h = (a.feeHeadName || "").toLowerCase();
            const t = (a.termName || "").toLowerCase();
            return (
              h.includes("hostel") ||
              t.includes("hostel") ||
              h.includes("security deposit") ||
              t.includes("security deposit")
            );
          })
          .reduce((s, a) => s + (Number(a.amount) || 0), 0);
        if (alloc > 0) return sum + alloc;
      }
      const isHst =
        pAny.feeHeadId === "FH-HST" ||
        pAny.feeHeadId === "FH-HST-DEP" ||
        (pAny.feeHeadName || "").toLowerCase().includes("hostel") ||
        (pAny.feeHeadName || "").toLowerCase().includes("security deposit") ||
        (pAny.category || "").toLowerCase().includes("hostel") ||
        (pAny.remarks || "").toLowerCase().includes("hostel") ||
        (pAny.remarks || "").toLowerCase().includes("security deposit");
      return sum + (isHst ? Number(p.amountPaid ?? pAny.amount ?? 0) : 0);
    }, 0);

    // 2. Expected monthly revenue from room configs or occupied beds
    const configs = dataContext?.financeHostelConfigs || [];
    let expectedAnnualFromOccupied = 0;
    validAllocations.forEach((a) => {
      const rm = rooms.find(
        (r) =>
          Number(r.roomId) === Number(a.roomId) ||
          r.roomNumber === a.roomNumber,
      );
      const rmSpec = rm?.roomTypeSpecification || "";
      const st = students.find(
        (s) =>
          String(s.id) === String(a.studentId) ||
          (s.admissionNo && s.admissionNo === a.admissionNo),
      );
      const stClass = st?.className || "";
      const cfg = configs.find(
        (c) =>
          c.status === "Active" &&
          (!stClass ||
            isClassInRange(
              stClass,
              c.startClass,
              c.endClass,
              c.classRange,
              dataContext?.academicClasses,
            )) &&
          (!rmSpec ||
            (c.roomTypeName &&
              c.roomTypeName.toLowerCase().includes(rmSpec.toLowerCase()))),
      );
      if (cfg) {
        const annual =
          Number((cfg as any).annualFee || cfg.hostelFee) ||
          Number((cfg as any).termFee || 0) * 3 ||
          0;
        expectedAnnualFromOccupied += annual;
      }
    });

    const expectedMonthly = Math.round(expectedAnnualFromOccupied / 12);
    const totalExpected =
      expectedAnnualFromOccupied > 0
        ? expectedAnnualFromOccupied
        : totalCollected;
    const totalPendingDues = Math.max(0, totalExpected - totalCollected);
    const displayRevenue =
      totalCollected > 0 ? totalCollected : expectedMonthly;

    const hostellersFeeStatus = validAllocations.map((a) => {
      const st = students.find(
        (s) =>
          String(s.id) === String(a.studentId) ||
          (s.admissionNo && s.admissionNo === a.admissionNo),
      );
      const stId = String(a.studentId || "");
      const stAdm = String(a.admissionNo || "");
      const stPayments = payments.filter((p) => {
        const pid = String(p.studentId || "");
        const padm = String(p.admissionNo || "");
        const pname = String(p.studentName || "")
          .toLowerCase()
          .trim();
        const matchesId =
          (stId && (pid === stId || padm === stId)) ||
          (stAdm && (pid === stAdm || padm === stAdm)) ||
          (pname &&
            pname ===
              String(a.studentName || "")
                .toLowerCase()
                .trim());
        const isHst =
          (p as any).feeHeadId === "FH-HST" ||
          (p as any).feeHeadId === "FH-HST-DEP" ||
          (p.feeHeadName || "").toLowerCase().includes("hostel") ||
          (p.feeHeadName || "").toLowerCase().includes("security deposit") ||
          (p.remarks || "").toLowerCase().includes("hostel") ||
          (p.remarks || "").toLowerCase().includes("security deposit");
        return matchesId && isHst;
      });
      const paid = stPayments.reduce(
        (sum, p) => sum + Number(p.amountPaid ?? (p as any).amount ?? 0),
        0,
      );
      const ledger = dataContext?.getStudentFeeLedger
        ? dataContext.getStudentFeeLedger(stId, st)
        : null;
      let expected = 0;
      if (ledger?.feeItems) {
        expected = ledger.feeItems
          .filter(
            (i) =>
              i.isApplicable &&
              (i.headId === "FH-HST" ||
                i.headId === "FH-HST-DEP" ||
                (i.category || "").toLowerCase().includes("hostel") ||
                (i.headName || "").toLowerCase().includes("security deposit")),
          )
          .reduce(
            (sum, i) => sum + (i.finalAmount || i.originalAmount || 0),
            0,
          );
      }
      if (expected === 0) {
        const cfg = (dataContext?.financeHostelConfigs || []).find(
          (c) => c.status === "Active",
        );
        expected =
          Number(cfg?.hostelFee || 0) + Number(cfg?.securityDeposit || 0);
      }
      const due = Math.max(0, expected - paid);
      const isDepPaid = Boolean(
        st?.hostelSecurityDepositPaid ||
        stPayments.some(
          (p) =>
            (p.feeHeadName || "").toLowerCase().includes("security deposit") ||
            (p.remarks || "").toLowerCase().includes("security deposit"),
        ),
      );
      return {
        allocationId: a.allocationId,
        studentName: a.studentName || "Student",
        admissionNo: a.admissionNo || "ADM",
        hostelName: a.hostelName || "Hostel",
        roomNumber: a.roomNumber || "101",
        bedNumber: a.bedNumber || "BED-1",
        isDepositPaid: isDepPaid,
        expected,
        paid,
        due,
        status: due === 0 ? "Paid" : paid > 0 ? "Partial" : "Due",
      };
    });

    return {
      totalCollected,
      totalExpected,
      totalPendingDues,
      expectedMonthly,
      displayRevenue,
      hostellersFeeStatus,
    };
  }, [
    dataContext?.feePayments,
    dataContext?.financeHostelConfigs,
    dataContext?.academicClasses,
    dataContext?.getStudentFeeLedger,
    validAllocations,
    rooms,
    students,
  ]);

  const estMonthlyRevenue = dynamicHostelRevenue.displayRevenue;

  // Unique Active Wardens count (excluding 'Unassigned' and 'N/A')
  const activeWardensCount = new Set(
    displayBlocks
      .map((b) => b.wardenName)
      .filter(
        (w) =>
          w && w !== "Unassigned" && w !== "N/A" && w !== "Not Assigned Yet",
      ),
  ).size;

  const [dashboardBlockFilter, setDashboardBlockFilter] = useState<string>('');
  const [dashboardSearchQuery, setDashboardSearchQuery] = useState('');
  const [dashboardSearchError, setDashboardSearchError] = useState<string | undefined>(undefined);

  const handleDashboardSearchChange = (value: string) => {
    setDashboardSearchQuery(value);
    const check = validateSearchQuery(value, 60);
    setDashboardSearchError(check.isValid ? undefined : check.error);
  };

  const filteredBlocksList = displayBlocks.filter((b) => {
    const blockTitle =
      b.hostelName ||
      (b as any).name ||
      (b as any).blockName ||
      `Hostel Block #${b.hostelId}`;
    const codeVal = b.hostelCode || (b as any).code || "HST-01";

    const matchesFilter =
      !dashboardBlockFilter ||
      dashboardBlockFilter === "All" ||
      blockTitle === dashboardBlockFilter ||
      (b.hostelType || "")
        .toLowerCase()
        .includes(dashboardBlockFilter.toLowerCase());

    const matchesSearch =
      !dashboardSearchQuery.trim() ||
      blockTitle.toLowerCase().includes(dashboardSearchQuery.toLowerCase()) ||
      codeVal.toLowerCase().includes(dashboardSearchQuery.toLowerCase());

    return matchesFilter && matchesSearch;
  });

  const totalPages = Math.ceil(filteredBlocksList.length / blocksPerPage);
  const paginatedBlocks = filteredBlocksList.slice(
    (blockPage - 1) * blocksPerPage,
    blockPage * blocksPerPage,
  );

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200/60 dark:border-slate-800 bg-gradient-to-r from-sky-50/70 to-white dark:from-slate-900 dark:to-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <Home className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Hostel Dashboard
            </h1>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="min-h-[calc(100dvh-200px)] flex items-center justify-center">
          <LoadingSpinner text="Loading..." />
        </div>
      ) : (
        <>
          {/* TOP 8 EXECUTIVE KPI METRICS GRID */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Card 1: Total Hostels */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Hostels</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalHostels}</p>
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">Active</span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-[var(--primary-color)] border border-sky-200/70 dark:border-sky-800">
                <Building2 className="h-4 w-4" />
              </div>
            </div>

            {/* Card 2: Total Bed Capacity */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Capacity</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate">{totalCapacity} Beds</p>
                  <span className="text-[10px] font-semibold text-slate-400 truncate">Max Cap</span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-[var(--primary-color)] border border-sky-200/70 dark:border-sky-800">
                <Bed className="h-4 w-4" />
              </div>
            </div>

            {/* Card 3: Occupancy Rate */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Occupancy Rate</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{occupancyPercentage}%</p>
                  <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 truncate">Optimal</span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/70 dark:border-indigo-800">
                <PieChart className="h-4 w-4" />
              </div>
            </div>

            {/* Card 4: Occupied Beds */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Occupied Beds</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{occupiedBeds}</p>
                  <span className="text-[10px] font-semibold text-slate-400 truncate">Assigned</span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800">
                <Users className="h-4 w-4" />
              </div>
            </div>

            {/* Card 5: Available Vacant Beds */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Vacant Beds</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{vacantBeds}</p>
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">Available</span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800">
                <Home className="h-4 w-4" />
              </div>
            </div>

            {/* Card 6: Enrolled Hostellers */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Hostellers</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{enrolledHostellers}</p>
                  <span className="text-[10px] font-semibold text-slate-400 truncate">Students</span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800">
                <Users className="h-4 w-4" />
              </div>
            </div>

            {/* Card 7: Dynamic Hostel Fee Revenue & Collections */}
            <div
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm"
              title={`Collected: ${formatCurrency(dynamicHostelRevenue.totalCollected)} • Due Balance: ${formatCurrency(dynamicHostelRevenue.totalPendingDues)}`}
            >
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Hostel Revenue</p>
                <div className="mt-0.5 flex items-baseline gap-2 min-w-0">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                    {formatCurrency(dynamicHostelRevenue.totalCollected)}
                  </p>
                  <span className="text-[10px] font-semibold text-rose-500 truncate">
                    Due: {formatCurrency(dynamicHostelRevenue.totalPendingDues)}
                  </span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800">
                <IndianRupee className="h-4 w-4" />
              </div>
            </div>

            {/* Card 8: Active Wardens */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Active Wardens</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{activeWardensCount}</p>
                  <span className="text-[10px] font-semibold text-slate-400 truncate">Supervising</span>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800">
                <Shield className="h-4 w-4" />
              </div>
            </div>
          </div>

          {/* OCCUPANCY BREAKDOWN & PROGRESS BAR */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <PieChart className="w-4 h-4 text-[var(--primary-color)]" />
                Overall Hostel Bed Occupancy
              </h3>
              <span className="text-xs font-mono font-semibold text-sky-600 dark:text-sky-400">
                {occupiedBeds} Occupied / {vacantBeds} Vacant ({totalCapacity}{" "}
                Total Capacity)
              </span>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${occupancyPercentage}%` }}
                className="h-full bg-gradient-to-r from-sky-500 to-indigo-600 rounded-l-full transition-all duration-500"
                title={`Occupied: ${occupiedBeds} beds (${occupancyPercentage}%)`}
              />
              <div
                style={{ width: `${100 - occupancyPercentage}%` }}
                className="h-full bg-emerald-400 dark:bg-emerald-600 rounded-r-full transition-all duration-500"
                title={`Vacant: ${vacantBeds} beds (${100 - occupancyPercentage}%)`}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 pt-1">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />{" "}
                  Occupied Beds ({occupancyPercentage}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />{" "}
                  Vacant Beds ({100 - occupancyPercentage}%)
                </span>
              </div>
              <span className="font-mono text-slate-400 font-bold">
                Live Status
              </span>
            </div>
          </div>

          {/* HOSTEL BLOCK OVERVIEW */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-xs">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex flex-col sm:flex-row items-start justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 sm:h-[34px]">
                  <Building2 className="w-4 h-4 text-[var(--primary-color)]" /> Hostel Block
                  Overview
                </h3>
                {!isWarden && (
                  <div className="flex items-start gap-2.5 w-full sm:w-auto flex-wrap sm:flex-nowrap">
                    {/* Optional Search Input */}
                    <div className="w-full sm:w-56">
                      <div className="relative">
                        <Search
                          className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                            dashboardSearchError ? 'text-rose-500' : 'text-slate-400'
                          }`}
                        />
                        <input
                          type="text"
                          maxLength={65}
                          placeholder="Search block name or code..."
                          value={dashboardSearchQuery}
                          onChange={(e) => handleDashboardSearchChange(e.target.value)}
                          onBlur={() => {
                            const check = validateSearchQuery(dashboardSearchQuery, 60);
                            setDashboardSearchError(check.isValid ? undefined : check.error);
                          }}
                          aria-invalid={Boolean(dashboardSearchError)}
                          className={`w-full h-[34px] pl-8 pr-8 rounded-xl bg-slate-50 dark:bg-slate-800 border text-xs text-slate-900 dark:text-white outline-none focus:ring-2 transition-colors ${
                            dashboardSearchError
                              ? 'border-rose-500 dark:border-rose-500 focus:border-rose-500 focus:ring-rose-500/25'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-sky-500/20'
                          }`}
                        />
                        {dashboardSearchQuery && (
                          <button
                            type="button"
                            onClick={() => handleDashboardSearchChange('')}
                            title="Clear search"
                            className="p-0.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {dashboardSearchError && (
                        <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 sm:whitespace-nowrap">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          {dashboardSearchError}
                        </p>
                      )}
                    </div>

                    {/* Block Name Filter Dropdown */}
                    <select
                      value={dashboardBlockFilter}
                      onChange={(e) => setDashboardBlockFilter(e.target.value)}
                      className="w-full sm:w-auto h-[34px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs font-bold text-sky-900 dark:text-sky-100 outline-none hover:border-sky-400 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer shrink-0"
                    >
                      <option value="" className="bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-100">Select Hostel Block</option>
                      <option value="All" className="bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-100">All Hostel Blocks</option>
                      {(displayBlocks || [])
                        .filter((b) => b != null)
                        .map((b, idx) => {
                          const rawName =
                            b.hostelName ||
                            (b as any).name ||
                            (b as any).blockName ||
                            "";
                          const title =
                            rawName && isNaN(Number(rawName))
                              ? rawName
                              : `Hostel Block #${b.hostelId || idx + 1}`;
                          const idKey =
                            b.hostelId !== undefined && b.hostelId !== null
                              ? String(b.hostelId)
                              : `dash_blk_${idx}`;
                          return (
                            <option
                              key={`dash_opt_${idKey}_${idx}`}
                              value={title}
                            >
                              {title}
                            </option>
                          );
                        })}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Render Empty State Prompt if not selected or no blocks found for branch */}
            {displayBlocks.length === 0 ? (
              <div className="py-12 px-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2 bg-slate-50/50 dark:bg-slate-800/30">
                <Building2 className="w-8 h-8 text-slate-400 mx-auto opacity-70" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  No Hostel Blocks Found
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  No hostel facilities are currently configured for {selectedBranch || 'the selected branch'}.
                </p>
              </div>
            ) : !dashboardBlockFilter &&
            !dashboardSearchQuery.trim() &&
            !isWarden ? (
              <div className="py-12 px-6 rounded-2xl border border-sky-200/80 dark:border-sky-900/50 text-center space-y-2 bg-slate-50/50 dark:bg-slate-800/30">
                <Building2 className="w-8 h-8 text-sky-500 mx-auto opacity-70" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Select a Hostel Block
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Please select a hostel block from the dropdown above or click below to view all operational blocks.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setDashboardBlockFilter('All')}
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 transition-all cursor-pointer hover:scale-105 active:scale-95"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View All Hostel Blocks</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {paginatedBlocks.map((b) => {
                  const rawName =
                    b.hostelName ||
                    (b as any).name ||
                    (b as any).blockName ||
                    "";
                  const blockTitle =
                    rawName && isNaN(Number(rawName))
                      ? rawName
                      : `Hostel Block #${b.hostelId || ""}`;
                  const codeVal =
                    b.hostelCode ||
                    (b as any).code ||
                    `HST-${b.hostelId || "01"}`;
                  const matchedW = wardens.find((w: any) => String(w.hostelId) === String(b.hostelId));
                  let effectiveW = matchedW?.wardenName || "";
                  if (!effectiveW && b.wardenName) {
                    const matchingStaff = staff.find((s: any) => {
                      const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
                      const bw = (b.wardenName || '').trim().toLowerCase();
                      return sFullName && sFullName === bw;
                    });
                    if (matchingStaff) {
                      effectiveW = `${matchingStaff.firstName || ''} ${matchingStaff.lastName || ''}`.trim();
                    }
                  }
                  const wardenVal = effectiveW || "Not Assigned";
                  const phoneVal =
                    b.primaryMobileNumber || (b as any).contactNumber || "N/A";
                  const addressVal = b.address || (b as any).branch || "";
                  const blockRooms = rooms.filter(
                    (r) => String(r.hostelId) === String(b.hostelId),
                  );
                  const roomsVal =
                    blockRooms.length > 0
                      ? blockRooms.length
                      : Number(b.totalRooms) || 0;
                  const occBedsVal = validAllocations.filter(
                    (a) => String(a.hostelId) === String(b.hostelId),
                  ).length;
                  const roomsCap = blockRooms.reduce(
                    (sum, r) =>
                      sum + (Number(r.bedCapacity) || Number(r.capacity) || 0),
                    0,
                  );
                  const capVal =
                    roomsCap > 0 ? roomsCap : Number(b.totalCapacity) || 0;
                  const blockOccupancy =
                    capVal > 0 ? Math.round((occBedsVal / capVal) * 100) : 0;

                  return (
                    <div
                      key={b.hostelId}
                      className="p-4 rounded-xl bg-slate-50/60 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-3 shadow-xs hover:border-[var(--primary-color)] transition"
                    >
                      <div className="flex justify-between items-center border-b border-slate-200/80 dark:border-slate-700 pb-2.5">
                        <div>
                          <span className="font-extrabold text-sm text-slate-900 dark:text-white block">
                            {blockTitle}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 font-bold">
                            Code: {codeVal}
                          </span>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300">
                          {b.hostelType || "Boys Hostel"}
                        </span>
                      </div>

                      <div className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300 font-medium">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">
                            Assigned Warden:
                          </span>
                          <strong className="text-sky-600 dark:text-sky-400 font-bold">
                            {wardenVal}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">
                            Warden Contact:
                          </span>
                          <span className="font-mono text-slate-700 dark:text-slate-300 font-semibold">
                            {phoneVal}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">Location:</span>
                          <span className="text-slate-700 dark:text-slate-300 truncate max-w-[140px]">
                            {addressVal}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">Total Rooms:</span>
                          <strong className="font-mono text-slate-800 dark:text-slate-200">
                            {roomsVal} Rooms
                          </strong>
                        </div>
                      </div>

                      {/* Block Bed Occupancy Bar */}
                      <div className="space-y-1 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span className="text-slate-500 uppercase">
                            Occupancy
                          </span>
                          <span className="font-mono text-sky-600 dark:text-sky-400">
                            {occBedsVal}/{capVal} Beds ({blockOccupancy}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${blockOccupancy}%` }}
                            className="h-full bg-sky-600 rounded-full"
                          />
                        </div>
                      </div>

                      <div className="flex justify-between items-center pt-2">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          Active
                        </span>
                        <button
                          onClick={() =>
                            onNavigate && onNavigate("hostel-masters")
                          }
                          className="text-[11px] font-bold text-sky-600 hover:text-sky-700 flex items-center gap-1"
                        >
                          Manage Block <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Neat Table/Card Footer with Integrated Pagination */}
            {displayBlocks.length > blocksPerPage && (
              <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 rounded-b-xl -mx-4 -mb-4 mt-4">
                <Pagination
                  currentPage={blockPage}
                  totalItems={displayBlocks.length}
                  itemsPerPage={blocksPerPage}
                  onPageChange={setBlockPage}
                  showBorder={false}
                  className="pt-0 pb-0"
                />
              </div>
            )}
          </div>

          {/* DYNAMIC HOSTEL FEE COLLECTIONS & DUE BALANCE REGISTER */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <IndianRupee className="w-4 h-4 text-emerald-500" /> Hosteller
                  Fee Payment & Due Balance Register
                </h3>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold">
                  Collected:{" "}
                  {formatCurrency(dynamicHostelRevenue.totalCollected)}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-bold">
                  Remaining Due:{" "}
                  {formatCurrency(dynamicHostelRevenue.totalPendingDues)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[10px] font-extrabold uppercase text-slate-400">
                    <th className="py-2.5 px-3 text-center">Student</th>
                    <th className="py-2.5 px-3 text-center">Room & Bed</th>
                    <th className="py-2.5 px-3 text-center">
                      Security Deposit
                    </th>
                    <th className="py-2.5 px-3 text-center">Expected Fee</th>
                    <th className="py-2.5 px-3 text-center">Amount Paid</th>
                    <th className="py-2.5 px-3 text-center">Remaining Due</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {(dynamicHostelRevenue.hostellersFeeStatus || []).length ===
                  0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-6 text-center text-slate-400 font-semibold italic text-xs"
                      >
                        No active bed allocations or hosteller records found.
                      </td>
                    </tr>
                  ) : (
                    dynamicHostelRevenue.hostellersFeeStatus.map((h, i) => (
                      <tr
                        key={h.allocationId || i}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 text-center">
                          <span className="font-bold text-slate-900 dark:text-white block">
                            {h.studentName}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {h.admissionNo}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                          {formatRoomNumber(h.roomNumber)} • {h.bedNumber}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {h.isDepositPaid ? (
                            <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              ✓ Paid
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {formatCurrency(h.expected)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(h.paid)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-rose-600 dark:text-rose-400">
                          {formatCurrency(h.due)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              h.status === "Paid"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : h.status === "Partial"
                                  ? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                                  : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                            }`}
                          >
                            {h.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* RECENT ACTIVITY SUMMARY TABLES */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Recent Bed Allocations Card */}
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Recent
                  Bed Allocations
                </h3>
                <button
                  onClick={() =>
                    onNavigate && onNavigate("hostel-student-hostel")
                  }
                  className="text-xs font-semibold text-[var(--primary-color)] hover:underline cursor-pointer"
                >
                  View All
                </button>
              </div>

              <div className="space-y-2">
                {validAllocations.length === 0 ? (
                  <div className="py-4 text-center text-slate-400 text-xs font-semibold">
                    No active student allocations found.
                  </div>
                ) : (
                  validAllocations.slice(0, 3).map((a, idx) => (
                    <div
                      key={`alloc-${a.allocationId || idx}`}
                      className="p-3 bg-slate-50/70 dark:bg-slate-800/50 rounded-xl flex items-center justify-between text-xs border border-slate-200/70 dark:border-slate-700/70"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">
                          {a.studentName || "Student"}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {a.admissionNo || (a as any).registrationNo || "ADM"}{" "}
                          • {a.hostelName || "Hostel"}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold text-emerald-600 block text-[11px]">
                          {formatRoomNumber(a.roomNumber)} (
                          {a.bedNumber || "BED-1"})
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          Joined:{" "}
                          {a.joiningDate
                            ? new Date(a.joiningDate).toLocaleDateString()
                            : "Active"}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Pending Outpass Requests Card */}
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-500" /> Active
                  Outpass & Leave Requests
                </h3>
                <button
                  onClick={() =>
                    onNavigate && onNavigate("hostel-student-hostel")
                  }
                  className="text-xs font-semibold text-[var(--primary-color)] hover:underline cursor-pointer"
                >
                  View All
                </button>
              </div>

              <div className="space-y-2">
                <div className="py-4 text-center text-slate-400 text-xs font-semibold">
                  No pending outpass or leave requests.
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
