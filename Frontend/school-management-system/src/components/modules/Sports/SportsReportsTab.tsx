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
import { SPORTS_UI } from './sportsStyles';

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

const REPORT_FILTERS: Record<string, ReadonlyArray<'academicYear' | 'sport' | 'class' | 'section' | 'gender' | 'coach' | 'event' | 'level'>> = {
  registrations: ['academicYear', 'sport', 'class', 'section', 'gender', 'coach'],
  'sport-participation': ['academicYear', 'sport'],
  'class-participation': ['academicYear', 'sport', 'class'],
  attendance: ['academicYear', 'sport', 'class', 'section', 'coach'],
  coaches: ['coach'],
  teams: ['academicYear', 'sport', 'coach'],
  events: ['academicYear', 'sport', 'event', 'level'],
  results: ['academicYear', 'sport', 'event', 'level'],
  achievements: ['academicYear', 'sport', 'class', 'gender', 'level'],
  equipment: ['sport', 'coach'],
};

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

  const visibleFilters = useMemo(() => new Set(REPORT_FILTERS[reportType] || ['academicYear']), [reportType]);

  useEffect(() => {
    setAyFilter(academicYear || '');
  }, [academicYear]);

  useEffect(() => {
    if (!visibleFilters.has('event')) return;
    fetchSportsEventsApi({ academicYear: ayFilter, branch, page: 1, pageSize: 200 })
      .then((res) => setEvents(Array.isArray(res?.data) ? res.data : []))
      .catch(() => {});
  }, [ayFilter, branch, visibleFilters]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsReportApi(reportType, {
        academicYear: visibleFilters.has('academicYear') ? ayFilter : undefined,
        sportId: visibleFilters.has('sport') && sportFilter ? Number(sportFilter) : undefined,
        className: visibleFilters.has('class') ? classFilter : undefined,
        section: visibleFilters.has('section') ? sectionFilter : undefined,
        gender: visibleFilters.has('gender') ? genderFilter : undefined,
        coachId: visibleFilters.has('coach') && coachFilter ? Number(coachFilter) : undefined,
        eventId: visibleFilters.has('event') && eventFilter ? Number(eventFilter) : undefined,
        competitionLevel: visibleFilters.has('level') ? levelFilter : undefined,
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
    reportType, visibleFilters, ayFilter, sportFilter, classFilter, sectionFilter,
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
      <div className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className={SPORTS_UI.sectionTitle}>
            <FileBarChart2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Select Report:</span>
          </div>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className={`${SPORTS_UI.filterSelect} min-w-[260px]`}
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>{rt.label}</option>
            ))}
          </select>
          <button
            onClick={loadReport}
            className={SPORTS_UI.btnSecondary}
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportExcel}
            disabled={rows.length === 0}
            className={SPORTS_UI.btnPrimary}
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

      {/* Relevant Filters for Active Report Type */}
      <div className={`${SPORTS_UI.panel} grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3`}>
        {visibleFilters.has('academicYear') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Academic Year</label>
            <select value={ayFilter} onChange={(e) => setAyFilter(e.target.value)} className={SPORTS_UI.select}>
              <option value="">All Years</option>
              {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        )}
        {visibleFilters.has('sport') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Sport</label>
            <select value={sportFilter} onChange={(e) => setSportFilter(e.target.value)} className={SPORTS_UI.select}>
              <option value="">All Sports</option>
              {disciplines.map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
            </select>
          </div>
        )}
        {visibleFilters.has('class') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Class</label>
            <select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setSectionFilter('All'); }} className={SPORTS_UI.select}>
              <option value="All">All Classes</option>
              {lookups.classes.map((c) => <option key={c.classId} value={c.className}>{c.className}</option>)}
            </select>
          </div>
        )}
        {visibleFilters.has('section') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Section</label>
            <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className={SPORTS_UI.select}>
              <option value="All">All Sections</option>
              {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        )}
        {visibleFilters.has('gender') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Gender</label>
            <select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)} className={SPORTS_UI.select}>
              <option value="All">All Genders</option>
              <option value="Male">Boys / Male</option>
              <option value="Female">Girls / Female</option>
            </select>
          </div>
        )}
        {visibleFilters.has('coach') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Coach</label>
            <select value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)} className={SPORTS_UI.select}>
              <option value="">All Coaches</option>
              {coaches.map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
            </select>
          </div>
        )}
        {visibleFilters.has('event') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Event</label>
            <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)} className={SPORTS_UI.select}>
              <option value="">All Events</option>
              {events.map((ev) => <option key={ev.eventId} value={ev.eventId}>{ev.eventName}</option>)}
            </select>
          </div>
        )}
        {visibleFilters.has('level') && (
          <div>
            <label className={SPORTS_UI.filterLabel}>Competition Level</label>
            <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className={SPORTS_UI.select}>
              <option value="All">All Levels</option>
              {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* Report Table */}
      {loading ? (
        <LoadingSpinner text={`Generating ${activeReportLabel}...`} />
      ) : rows.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <FileBarChart2 className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Records Found</h3>
          <p className={SPORTS_UI.emptyText}>Adjust report filters or record data in the corresponding Sports tab.</p>
        </div>
      ) : (
        <div className={SPORTS_UI.tableWrapper}>
          <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="font-extrabold text-slate-900 dark:text-white">{activeReportLabel}</span>
            <span className="font-bold text-slate-500 dark:text-slate-400">{rows.length} row(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className={SPORTS_UI.table}>
              <thead>
                <tr className={SPORTS_UI.theadTr}>
                  <th className={SPORTS_UI.th}>#</th>
                  {columns.map((col) => (
                    <th key={col} className={SPORTS_UI.th}>{formatColHeader(col)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={SPORTS_UI.tbody}>
                {rows.map((row, idx) => (
                  <tr key={idx} className={SPORTS_UI.tr}>
                    <td className="py-2.5 px-4 text-slate-400 font-semibold">{idx + 1}</td>
                    {columns.map((col) => (
                      <td key={col} className="py-2.5 px-4 whitespace-nowrap">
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
