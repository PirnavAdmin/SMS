import React, { useState } from 'react';
import { formatCurrency } from '../../../utils/currency';
import {
  Bus, Route as RouteIcon, Users, IndianRupee, CheckCircle, AlertCircle, TrendingUp,
  BarChart2, PieChart, UserCheck, Wrench, FileText, AlertTriangle, Clock, ArrowRight, Eye, Navigation
} from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { VehicleTripDetailsModal } from './VehicleTripDetailsModal';
import { VehicleAssignment } from '../../../types';
import { resolveAllActiveTransportStudents } from './transportData';

interface TransportDashboardViewProps {
  onNavigateToSection?: (section: 'setup' | 'operations' | 'reports') => void;
}

export const TransportDashboardView: React.FC<TransportDashboardViewProps> = ({ onNavigateToSection }) => {
  const {
    staff = [],
    students = [],
    admissions = [],
    vehicleMasters,
    routeMasters,
    driverMasters,
    studentTransports,
    vehicleAssignments,
    checkVehicleCapacity,
    feePayments,
    pickupPoints,
    busAttendants
  } = useData();

  const [selectedAssignment, setSelectedAssignment] = useState<VehicleAssignment | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);

  // Dynamic Drivers (Merged from driverMasters and Staff with Driver role/designation)
  const dynamicDrivers = React.useMemo(() => {
    const list: Array<{ id: string; driverName: string; employeeId?: string; mobileNumber?: string; licenseNumber?: string; licenseExpiryDate?: string; status: string }> = [];
    const seen = new Set<string>();

    (driverMasters || []).forEach(d => {
      if (d && d.driverName && d.driverName.trim() !== '') {
        const key = (d.employeeId || d.driverName).trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push({
            id: String(d.id),
            driverName: d.driverName,
            employeeId: d.employeeId || (d.id ? String(d.id) : ''),
            mobileNumber: d.mobileNumber || '',
            licenseNumber: d.licenseNumber,
            licenseExpiryDate: d.licenseExpiryDate,
            status: d.status || 'Active'
          });
        }
      }
    });

    (staff || []).forEach(s => {
      const isDriver =
        s.designation?.toLowerCase().includes('driver') ||
        s.department?.toLowerCase().includes('driver') ||
        (s as any).role?.toLowerCase().includes('driver');

      if (isDriver && s.firstName) {
        const fullName = `${s.firstName} ${s.lastName || ''}`.trim();
        const empId = s.empId || (s as any).employeeId || `EMP-${s.id}`;
        const key = empId.toLowerCase();
        const nameKey = fullName.toLowerCase();
        if (!seen.has(key) && !seen.has(nameKey)) {
          seen.add(key);
          seen.add(nameKey);
          list.push({
            id: `staff-${s.id}`,
            driverName: fullName,
            employeeId: empId,
            mobileNumber: s.phone || (s as any).mobileNumber || '',
            licenseNumber: (s as any).licenseNumber,
            licenseExpiryDate: (s as any).licenseExpiryDate,
            status: s.status || 'Active'
          });
        }
      }
    });

    return list;
  }, [driverMasters, staff]);

  // Dynamic Bus Attendants (Merged from busAttendants and Non-Teaching Staff)
  const dynamicAttendants = React.useMemo(() => {
    const list: Array<{ id: string; attendantName: string; employeeId?: string; mobileNumber?: string; status: string }> = [];
    const seen = new Set<string>();

    (busAttendants || []).forEach(a => {
      if (a && a.attendantName && a.attendantName.trim() !== '') {
        const key = (a.employeeId || a.attendantName).trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push({
            id: String(a.id),
            attendantName: a.attendantName,
            employeeId: a.employeeId || '',
            mobileNumber: a.mobileNumber || '',
            status: a.status || 'Active'
          });
        }
      }
    });

    // 2. From Staff Directory (only Bus Attendants / Transport Department Attendants)
    (staff || []).forEach(s => {
      const dept = (s.department || '').toLowerCase().trim();
      const desig = (s.designation || '').toLowerCase().trim();
      const role = ((s as any).role || '').toLowerCase().trim();

      const isDriver = desig.includes('driver') || role.includes('driver') || dept.includes('driver');

      const isTransportDept = dept.includes('transport');
      const isAttendantRoleOrDesig =
        desig.includes('attendant') ||
        desig.includes('conductor') ||
        desig.includes('helper') ||
        desig.includes('cleaner') ||
        role.includes('attendant') ||
        role.includes('conductor') ||
        role.includes('helper') ||
        role.includes('cleaner');

      const isBusAttendantStaff = !isDriver && (
        (isTransportDept && (isAttendantRoleOrDesig || (!desig.includes('manager') && !desig.includes('coordinator') && !desig.includes('supervisor') && !desig.includes('mechanic')))) ||
        desig.includes('bus attendant') ||
        role.includes('bus attendant')
      );

      if (isBusAttendantStaff && s.firstName) {
        const fullName = `${s.firstName} ${s.lastName || ''}`.trim();
        const empId = s.empId || (s as any).employeeId || '';
        const key = empId ? empId.toLowerCase() : fullName.toLowerCase();
        const nameKey = fullName.toLowerCase();
        if (!seen.has(key) && !seen.has(nameKey)) {
          if (empId) seen.add(key);
          seen.add(nameKey);
          list.push({
            id: `staff-${s.id}`,
            attendantName: fullName,
            employeeId: empId,
            mobileNumber: s.phone || (s as any).mobileNumber || '',
            status: s.status || 'Active'
          });
        }
      }
    });

    return list;
  }, [busAttendants, staff]);

  // Dynamic Students Using Transport (Unified resolver across all transport views)
  const dynamicTransportStudents = React.useMemo(() => {
    return resolveAllActiveTransportStudents({
      vehicleAssignments,
      studentTransports,
      students,
      admissions,
      routeMasters,
      pickupPoints,
      vehicleMasters
    });
  }, [vehicleAssignments, studentTransports, students, admissions, routeMasters, pickupPoints, vehicleMasters]);

  const totalVehicles = vehicleMasters.length;
  const activeVehicles = vehicleMasters.filter(v => v.status === 'Active').length;
  const vehiclesUnderMaintenance = vehicleMasters.filter(v => v.status === 'Maintenance').length;
  const activeRoutes = routeMasters.filter(r => r.status === 'Active').length;
  const totalDrivers = dynamicDrivers.length;
  const activeDrivers = dynamicDrivers.filter(d => d.status === 'Active').length;
  const totalBusAttendants = dynamicAttendants.length;
  const totalTransportStudents = dynamicTransportStudents.length;

  // Unique Active Vehicle Assignments for Today's Operations
  const activeAssignments = React.useMemo(() => {
    const active = (vehicleAssignments || []).filter(va =>
      va.status === 'Active' || (va.status as any) === true || String(va.status).toLowerCase() === 'true'
    );

    const vehicleMap = new Map<string, VehicleAssignment>();
    active.forEach(va => {
      const key = (va.vehicleNumber ? va.vehicleNumber.trim().toUpperCase() : '') || String(va.vehicleId || va.id);
      if (!vehicleMap.has(key)) {
        vehicleMap.set(key, va);
      } else {
        const existing = vehicleMap.get(key)!;
        const existingHasAttendant = existing.attendantName && existing.attendantName.toLowerCase() !== 'unassigned';
        const currentHasAttendant = va.attendantName && va.attendantName.toLowerCase() !== 'unassigned';
        if (!existingHasAttendant && currentHasAttendant) {
          vehicleMap.set(key, va);
        } else if (Number(va.id) > Number(existing.id)) {
          vehicleMap.set(key, va);
        }
      }
    });

    return Array.from(vehicleMap.values());
  }, [vehicleAssignments]);

  // Today's Trips Metrics - Dynamically calculated from active vehicle assignments and live operations status
  const morningTripsRunning = activeAssignments.filter(va => 
    va.morningTripStatus === 'Running' || va.tripStatus === 'Running'
  ).length;
  const morningTripsCompleted = activeAssignments.filter(va => 
    va.morningTripStatus === 'Completed' || va.tripStatus === 'Completed'
  ).length;
  const eveningTripsPending = activeAssignments.filter(va => 
    va.eveningTripStatus === 'Pending' || (va.eveningTripStatus !== 'Completed' && va.eveningTripStatus !== 'Running')
  ).length;
  const delayedTrips = activeAssignments.filter(va => 
    va.tripStatus === 'Delayed' || va.morningTripStatus === 'Delayed' || va.eveningTripStatus === 'Delayed' || (va as any).isDelayed
  ).length;

  // Expiry counts
  const now = new Date().getTime();
  const expiringVehicleDocs = vehicleMasters.filter(v => {
    const ins = v.insuranceExpiry ? new Date(v.insuranceExpiry).getTime() : 0;
    const pol = v.pollutionExpiry ? new Date(v.pollutionExpiry).getTime() : 0;
    const fit = v.fitnessExpiry ? new Date(v.fitnessExpiry).getTime() : 0;
    const days30 = 30 * 24 * 60 * 60 * 1000;
    return (ins > 0 && ins - now < days30) || (pol > 0 && pol - now < days30) || (fit > 0 && fit - now < days30);
  }).length;

  const expiringDriverLicenses = dynamicDrivers.filter(d => {
    const lic = d.licenseExpiryDate ? new Date(d.licenseExpiryDate).getTime() : 0;
    return lic > 0 && lic - now < 30 * 24 * 60 * 60 * 1000;
  }).length;

  const totalSystemCapacity = vehicleMasters.reduce((acc, v) => acc + v.capacity, 0) || 1;
  const capacityUtilizationPct = Math.min(100, Math.round((totalTransportStudents / totalSystemCapacity) * 100));

  const handleOpenTripDetails = (assignment: VehicleAssignment) => {
    setSelectedAssignment(assignment);
    setIsDetailsModalOpen(true);
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200/60 dark:border-slate-800 bg-gradient-to-r from-sky-50/70 to-white dark:from-slate-900 dark:to-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <TrendingUp className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Transport Dashboard
            </h1>
          </div>
        </div>
        {onNavigateToSection && (
          <button
            onClick={() => onNavigateToSection('operations')}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary-color)] hover:brightness-110 active:scale-[0.98] text-white px-4 py-2 text-xs font-semibold shadow-sm cursor-pointer transition shrink-0"
          >
            <span>Open Transport Operations</span> <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Expiry Warning Alerts Banner */}
      {(expiringVehicleDocs > 0 || expiringDriverLicenses > 0) && (
        <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-600 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold block text-xs">Regulatory Compliance Warning</span>
              <span className="text-[11px]">{expiringVehicleDocs} vehicle document(s) and {expiringDriverLicenses} driver license(s) expiring within 30 days!</span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-200 font-bold text-[10px] self-start sm:self-auto">Action Required</span>
        </div>
      )}

      {/* TOP 8 EXECUTIVE KPI METRICS GRID */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Total Vehicles */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Vehicles</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalVehicles}</p>
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">{activeVehicles} Active</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-[var(--primary-color)] border border-sky-200/70 dark:border-sky-800">
            <Bus className="h-4 w-4" />
          </div>
        </div>

        {/* Card 2: Active Routes */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Active Routes</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{activeRoutes}</p>
              <span className="text-[10px] font-semibold text-slate-400 truncate">Configured</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-[var(--primary-color)] border border-sky-200/70 dark:border-sky-800">
            <RouteIcon className="h-4 w-4" />
          </div>
        </div>

        {/* Card 3: Total Drivers */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Drivers</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalDrivers}</p>
              <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 truncate">{activeDrivers} Active</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/70 dark:border-indigo-800">
            <Users className="h-4 w-4" />
          </div>
        </div>

        {/* Card 4: Bus Attendants */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Bus Attendants</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalBusAttendants}</p>
              <span className="text-[10px] font-semibold text-slate-400 truncate">Assigned</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800">
            <UserCheck className="h-4 w-4" />
          </div>
        </div>

        {/* Card 5: Transport Students */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Transport Students</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalTransportStudents}</p>
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">Enrolled</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800">
            <CheckCircle className="h-4 w-4" />
          </div>
        </div>

        {/* Card 6: Vehicles Under Maintenance */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Under Maintenance</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{vehiclesUnderMaintenance}</p>
              <span className="text-[10px] font-semibold text-slate-400 truncate">In Service</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800">
            <Wrench className="h-4 w-4" />
          </div>
        </div>

        {/* Card 7: Expiring Vehicle Documents */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Expiring Vehicle Docs</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{expiringVehicleDocs}</p>
              <span className={`text-[10px] font-semibold truncate ${
                expiringVehicleDocs > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}>
                {expiringVehicleDocs > 0 ? 'Action' : 'Clear'}
              </span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800">
            <FileText className="h-4 w-4" />
          </div>
        </div>

        {/* Card 8: Expiring Driver Licenses */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Expiring Licenses</p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{expiringDriverLicenses}</p>
              <span className="text-[10px] font-semibold text-slate-400 truncate">30 Days</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800">
            <AlertCircle className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* TODAY'S TRIPS WIDGET */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[var(--primary-color)]" />
            Today's Transport Status
          </h3>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Active Vehicles</p>
            <p className="mt-0.5 text-lg font-extrabold text-sky-600 dark:text-sky-400 leading-tight">{activeVehicles}</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Morning Running</p>
            <p className="mt-0.5 text-lg font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight">{morningTripsRunning}</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Morning Completed</p>
            <p className="mt-0.5 text-lg font-extrabold text-indigo-600 dark:text-indigo-400 leading-tight">{morningTripsCompleted}</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Evening Pending</p>
            <p className="mt-0.5 text-lg font-extrabold text-amber-600 dark:text-amber-400 leading-tight">{eveningTripsPending}</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Delayed Trips</p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{delayedTrips}</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Under Maintenance</p>
            <p className="mt-0.5 text-lg font-extrabold text-rose-600 dark:text-rose-400 leading-tight">{vehiclesUnderMaintenance}</p>
          </div>
        </div>

        {/* Interactive Today's Trips List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activeAssignments.map(a => (
            <div
              key={a.id}
              onClick={() => handleOpenTripDetails(a)}
              className="p-3.5 rounded-xl bg-slate-50/60 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition cursor-pointer flex items-center justify-between gap-3 group shadow-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400 group-hover:underline">{a.vehicleNumber}</span>
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{a.routeName}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 truncate">
                  Driver: <strong className="text-sky-600 dark:text-sky-400">{a.driverName}</strong> • Attendant: <strong className="text-emerald-600">{a.attendantName || 'Unassigned'}</strong>
                </p>
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenTripDetails(a);
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-[var(--primary-color)] hover:text-white text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 text-xs font-semibold transition shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Details
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Visual Graphs & Occupancy Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Vehicle Occupancy Progress */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-[var(--primary-color)]" /> Vehicle Seat Occupancy Matrix
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
              {capacityUtilizationPct}% Overall
            </span>
          </div>
          <div className="space-y-3">
            {vehicleMasters.map(v => {
              const cap = checkVehicleCapacity(v.id);
              const pct = cap.totalCapacity > 0 ? Math.min(100, Math.round((cap.assignedCount / cap.totalCapacity) * 100)) : 0;

              return (
                <div key={v.id} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-900 dark:text-white">{v.vehicleNumber} ({v.vehicleType})</span>
                    <span className="font-mono text-sky-600 dark:text-sky-400 text-[11px]">{cap.assignedCount} / {cap.totalCapacity} Seats ({pct}%)</span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${pct >= 100 ? 'bg-rose-500' : 'bg-gradient-to-r from-sky-500 to-indigo-600'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Route-wise Student Distribution */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PieChart className="w-4 h-4 text-[var(--primary-color)]" /> Route-wise Student Distribution
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
              {routeMasters.length} Routes
            </span>
          </div>
          <div className="space-y-2.5">
            {routeMasters.map(r => {
              const routeStudents = dynamicTransportStudents.filter(s =>
                (s.routeId && String(s.routeId) === String(r.id)) ||
                (s.routeName && (s.routeName.trim().toLowerCase() === r.routeName.trim().toLowerCase() || s.routeName.trim().toLowerCase() === (r.routeCode || '').trim().toLowerCase()))
              ).length;
              return (
                <div key={r.id} className="p-3 rounded-xl bg-slate-50/60 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)] transition flex items-center justify-between text-xs shadow-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{r.routeName}</p>
                    <p className="text-[10px] font-mono text-slate-400 font-semibold">{r.routeCode} • {r.totalDistanceKm} KM</p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800">
                    {routeStudents} Students
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* VEHICLE TRIP DETAILS MODAL */}
      <VehicleTripDetailsModal
        assignment={selectedAssignment}
        isOpen={isDetailsModalOpen}
        onClose={() => setIsDetailsModalOpen(false)}
      />
    </div>
  );
};
