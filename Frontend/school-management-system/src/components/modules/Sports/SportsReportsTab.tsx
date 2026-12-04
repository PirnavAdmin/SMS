import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { FileBarChart2, Download, RefreshCw } from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsEventDto,
  SportsLookupsResponse,
  fetchSportsEventsApi,
  fetchSportsReportApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { PrintDropdownMenu } from '../../common/PrintDropdownMenu';
import { exportToExcel } from '../../../utils/excelExport';

interface SportsReportsTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
}

const REPORT_TYPES = [
  { id: 'registrations', label: '1. Student Sports Registration Report' },
  { id: 'sport-participation', label: '2. Sport-wise Participation Report' },
  { id: 'class-participation', label: '3. Class-wise Participation Report' },
  { id: 'attendance', label: '4. Sports Attendance Report' },
  { id: 'coaches', label: '5. Coach Assignment Report' },
  { id: 'teams', label: '6. Team Members Report' },
  { id: 'events', label: '7. Event Participation Report' },
  { id: 'results', label: '8. Sports Results Report' },
  { id: 'achievements', label: '9. Student Achievement Report' },
  { id: 'equipment', label: '10. Equipment Inventory Report' },
] as const;

const LEVELS = ['Intra-School', 'Inter-School', 'District', 'State', 'National'];

export const SportsReportsTab: React.FC<SportsReportsTabProps> = ({
  lookups,
  disciplines,
  coaches,
  academicYear,
  branch,
}) => {
  const { addToast } = useToast();
  const [reportType, setReportType] = useState<string>('registrations');
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [events, setEvents] = useState<SportsEventDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [genderFilter, setGenderFilter] = useState('All');
  const [coachFilter, setCoachFilter] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('All');

  useEffect(() => {
    fetchSportsEventsApi({ academicYear: ayFilter, branch, page: 1, pageSize: 200 })
      .then((res) => setEvents(Array.isArray(res?.data) ? res.data : []))
      .catch(() => {});
  }, [ayFilter, branch]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsReportApi(reportType, {
        academicYear: ayFilter,
        sportId: sportFilter ? Number(sportFilter) : undefined,
        className: classFilter,
        section: sectionFilter,
        gender: genderFilter,
        coachId: coachFilter ? Number(coachFilter) : undefined,
        eventId: eventFilter ? Number(eventFilter) : undefined,
        level: levelFilter,
        branch,
      });
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to generate report.', 'error');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [
    reportType, ayFilter, sportFilter, classFilter, sectionFilter,
    genderFilter, coachFilter, eventFilter, levelFilter, branch, addToast,
  ]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const columns = useMemo(() => {
    if (rows.length === 0) return [];
    return Object.keys(rows[0]);
  }, [rows]);

  const activeReportLabel =
    REPORT_TYPES.find((r) => r.id === reportType)?.label || 'Sports Report';

  const sectionOptions = useMemo(() => {
    const cls = lookups.classes.find((c) => c.className === classFilter);
    const secs = cls ? lookups.sections.filter((s) => s.classId === cls.classId) : lookups.sections;
    return Array.from(new Set(secs.map((s) => s.sectionName)));
  }, [lookups.classes, lookups.sections, classFilter]);

  const formatColHeader = (key: string) =>
    key
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (s) => s.toUpperCase())
      .trim();

  const handleExportExcel = () => {
    if (rows.length === 0) {
      addToast('No report rows available to export.', 'warning');
      return;
    }
    const cleanRows = rows.map((row) => {
      const out: Record<string, any> = {};
      columns.forEach((col) => {
        out[formatColHeader(col)] = row[col] ?? '';
      });
      return out;
    });
    exportToExcel(cleanRows, `Sports_Report_${reportType}`, 'SportsReport');
  };

  return (
    <div className="space-y-4">
      {/* Header + Report Type Selector + Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FileBarChart2 className="w-4 h-4 text-emerald-600" />
            <span>Select Report:</span>
          </div>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="min-w-[260px] px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>{rt.label}</option>
            ))}
          </select>
          <button
            onClick={loadReport}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-xl"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportExcel}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <PrintDropdownMenu
            title={activeReportLabel}
            data={rows}
            filename={`sports-${reportType}-report`}
          />
        </div>
      </div>

      {/* 8 Filter Controls */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2.5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Academic Year</label>
          <select value={ayFilter} onChange={(e) => setAyFilter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="">All Years</option>
            {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sport</label>
          <select value={sportFilter} onChange={(e) => setSportFilter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="">All Sports</option>
            {disciplines.map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Class</label>
          <select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setSectionFilter('All'); }} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="All">All Classes</option>
            {lookups.classes.map((c) => <option key={c.classId} value={c.className}>{c.className}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Section</label>
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="All">All Sections</option>
            {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Gender</label>
          <select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="All">All Genders</option>
            <option value="Male">Boys / Male</option>
            <option value="Female">Girls / Female</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Coach</label>
          <select value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="">All Coaches</option>
            {coaches.map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Event</label>
          <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="">All Events</option>
            {events.map((ev) => <option key={ev.eventId} value={ev.eventId}>{ev.eventName}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Level</label>
          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="All">All Levels</option>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
      </div>

      {/* Report Table */}
      {loading ? (
        <LoadingSpinner text={`Generating ${activeReportLabel}...`} />
      ) : rows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <FileBarChart2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800 dark:text-white">No Records Found</h3>
          <p className="text-xs text-slate-500 mt-1">Adjust report filters or record data in the corresponding Sports tab.</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-800 dark:text-white">{activeReportLabel}</span>
            <span className="text-slate-500">{rows.length} row(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  {columns.map((col) => (
                    <th key={col} className="px-3 py-2.5 whitespace-nowrap">{formatColHeader(col)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 text-slate-400">{idx + 1}</td>
                    {columns.map((col) => (
                      <td key={col} className="px-3 py-2.5 whitespace-nowrap">
                        {row[col] === null || row[col] === undefined ? '—' : String(row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
