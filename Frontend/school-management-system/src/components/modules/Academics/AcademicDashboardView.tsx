import React, { useMemo } from 'react';
import { School, Layers, BookOpen, Users, Plus, Play, UserCheck, ArrowRight, GraduationCap, ClipboardList, Zap, Calendar } from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { Badge } from '../../common/Badge';

interface AcademicDashboardViewProps {
  onNavigate: (module: string) => void;
  setSelectedClassId: (id: string) => void;
  setClassWorkspaceTab: (tab: any) => void;
  setAutoOpenClassModal?: (open: boolean) => void;
}

export const AcademicDashboardView: React.FC<AcademicDashboardViewProps> = ({
  onNavigate,
  setSelectedClassId,
  setClassWorkspaceTab,
  setAutoOpenClassModal
}) => {
  const { academicClasses = [], students = [], subjects = [] } = useData();

  const safeClasses = Array.isArray(academicClasses) ? academicClasses : [];
  const safeStudents = Array.isArray(students) ? students : [];
  const safeSubjects = Array.isArray(subjects) ? subjects : [];

  // Core KPIs
  const totalClasses = safeClasses.length;
  const totalSections = useMemo(() => {
    return safeClasses.reduce((acc, c) => acc + ((c && Array.isArray(c.sections)) ? c.sections.length : 0), 0);
  }, [safeClasses]);
  const totalSubjects = safeSubjects.length;
  const totalStudents = safeStudents.length;

  // Class Summary List
  const classSummaryList = useMemo(() => {
    const list = safeClasses.map(cl => {
      const clStudents = safeStudents.filter(s => s && s.className === cl?.name);
      const sections = (cl && Array.isArray(cl.sections)) ? cl.sections : [];
      const status = sections.length === 0 ? 'Draft' : 'Configured';

      return {
        class: cl,
        sectionsCount: sections.length,
        studentsCount: clStudents.length,
        status
      };
    });

    const getGradeWeight = (name: string) => {
      const normalized = name.toLowerCase().trim();
      if (normalized.includes('nursery')) return 0.1;
      if (normalized.includes('lkg')) return 0.2;
      if (normalized.includes('ukg')) return 0.3;
      
      const match = normalized.match(/\d+/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (normalized.includes('intermediate') && normalized.includes('1st')) {
          return 11;
        }
        if (normalized.includes('intermediate') && normalized.includes('2nd')) {
          return 12;
        }
        return num;
      }
      return 99;
    };

    return list.sort((a, b) => {
      const orderA = (a.class as any).displayOrder;
      const orderB = (b.class as any).displayOrder;
      const hasOrderA = orderA !== undefined && orderA !== null && orderA !== '';
      const hasOrderB = orderB !== undefined && orderB !== null && orderB !== '';
      if (hasOrderA && hasOrderB) {
        return parseInt(orderA, 10) - parseInt(orderB, 10);
      }
      if (hasOrderA) return -1;
      if (hasOrderB) return 1;

      const wA = getGradeWeight(a.class.name);
      const wB = getGradeWeight(b.class.name);
      if (wA !== wB) return wA - wB;

      return a.class.name.localeCompare(b.class.name, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [safeClasses, safeStudents]);

  const handleOpenClass = (classId: string, tab: any = 'overview') => {
    setSelectedClassId(classId);
    setClassWorkspaceTab(tab);
    onNavigate('academic-class');
  };

  const handleQuickAction = (actionType: string) => {
    if (actionType === 'create-class') {
      setSelectedClassId('');
      if (setAutoOpenClassModal) setAutoOpenClassModal(true);
      onNavigate('academic-class');
    } else if (actionType === 'class-management') {
      setSelectedClassId('');
      setClassWorkspaceTab('overview');
      onNavigate('academic-class');
    } else if (actionType === 'subject-management') {
      onNavigate('subjects');
    } else if (actionType === 'timetable') {
      onNavigate('timetable');
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in pb-12 text-slate-900 dark:text-slate-100 text-left">
      
      {/* Header Cockpit Card - Compact */}
      <div className="glass-card py-2.5 px-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <GraduationCap className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Academic Dashboard
          </h2>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div 
          onClick={() => {
            setSelectedClassId('');
            setClassWorkspaceTab('overview');
            onNavigate('academic-class');
          }}
          className="group px-4 py-2.5 bg-gradient-to-br from-sky-50/95 via-sky-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-sky-100/80 dark:border-slate-800 hover:border-[var(--primary-color)] rounded-xl flex items-center justify-between gap-3 cursor-pointer shadow-xs hover:shadow-sm hover:-translate-y-0.5 transition-all"
        >
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold uppercase tracking-wider truncate">Total Classes</span>
            <span className="mt-0.5 block text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalClasses}</span>
          </div>
          <div className="w-8 h-8 bg-[#087bae] text-white rounded-lg shadow-sm flex items-center justify-center shrink-0">
            <School className="w-4 h-4" />
          </div>
        </div>

        <div 
          onClick={() => {
            setSelectedClassId('');
            setClassWorkspaceTab('sections');
            onNavigate('academic-class');
          }}
          className="group px-4 py-2.5 bg-gradient-to-br from-emerald-50/95 via-emerald-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-emerald-100/80 dark:border-slate-800 hover:border-[var(--primary-color)] rounded-xl flex items-center justify-between gap-3 cursor-pointer shadow-xs hover:shadow-sm hover:-translate-y-0.5 transition-all"
        >
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold uppercase tracking-wider truncate">Total Sections</span>
            <span className="mt-0.5 block text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalSections}</span>
          </div>
          <div className="w-8 h-8 bg-emerald-600 text-white rounded-lg shadow-sm flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div 
          onClick={() => onNavigate('subjects')}
          className="group px-4 py-2.5 bg-gradient-to-br from-amber-50/95 via-amber-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-amber-100/80 dark:border-slate-800 hover:border-[var(--primary-color)] rounded-xl flex items-center justify-between gap-3 cursor-pointer shadow-xs hover:shadow-sm hover:-translate-y-0.5 transition-all"
        >
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold uppercase tracking-wider truncate">Total Subjects</span>
            <span className="mt-0.5 block text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalSubjects}</span>
          </div>
          <div className="w-8 h-8 bg-amber-500 text-white rounded-lg shadow-sm flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
        </div>

        <div 
          onClick={() => onNavigate('students')}
          className="group px-4 py-2.5 bg-gradient-to-br from-indigo-50/95 via-indigo-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-indigo-100/80 dark:border-slate-800 hover:border-[var(--primary-color)] rounded-xl flex items-center justify-between gap-3 cursor-pointer shadow-xs hover:shadow-sm hover:-translate-y-0.5 transition-all"
        >
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold uppercase tracking-wider truncate">Total Students</span>
            <span className="mt-0.5 block text-lg font-extrabold text-slate-900 dark:text-white leading-tight">{totalStudents}</span>
          </div>
          <div className="w-8 h-8 bg-indigo-500 text-white rounded-lg shadow-sm flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-slate-800 rounded-xl space-y-3 shadow-xs">
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
          Quick Actions
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <button 
            onClick={() => handleQuickAction('create-class')}
            className="px-3.5 py-2.5 bg-slate-50 hover:bg-sky-50/80 dark:bg-slate-800/80 dark:hover:bg-sky-950/40 text-slate-900 dark:text-white border border-slate-200/70 hover:border-sky-300 dark:border-slate-700/80 dark:hover:border-sky-800 rounded-lg text-left flex items-center justify-between transition-all font-bold group cursor-pointer shadow-2xs hover:shadow-xs"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-1 rounded-md bg-sky-100 dark:bg-sky-900/50 text-sky-600 dark:text-sky-400 group-hover:scale-105 transition-transform">
                <Plus className="w-3.5 h-3.5" />
              </div>
              <span>Create Class</span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 group-hover:translate-x-0.5 transition-all" />
          </button>

          <button 
            onClick={() => handleQuickAction('class-management')}
            className="px-3.5 py-2.5 bg-slate-50 hover:bg-sky-50/80 dark:bg-slate-800/80 dark:hover:bg-sky-950/40 text-slate-900 dark:text-white border border-slate-200/70 hover:border-sky-300 dark:border-slate-700/80 dark:hover:border-sky-800 rounded-lg text-left flex items-center justify-between transition-all font-bold group cursor-pointer shadow-2xs hover:shadow-xs"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-1 rounded-md bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 group-hover:scale-105 transition-transform">
                <Layers className="w-3.5 h-3.5" />
              </div>
              <span>Class Management</span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
          </button>

          <button 
            onClick={() => handleQuickAction('subject-management')}
            className="px-3.5 py-2.5 bg-slate-50 hover:bg-sky-50/80 dark:bg-slate-800/80 dark:hover:bg-sky-950/40 text-slate-900 dark:text-white border border-slate-200/70 hover:border-sky-300 dark:border-slate-700/80 dark:hover:border-sky-800 rounded-lg text-left flex items-center justify-between transition-all font-bold group cursor-pointer shadow-2xs hover:shadow-xs"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-1 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 group-hover:scale-105 transition-transform">
                <BookOpen className="w-3.5 h-3.5" />
              </div>
              <span>Subject Management</span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all" />
          </button>

          <button 
            onClick={() => handleQuickAction('timetable')}
            className="px-3.5 py-2.5 bg-slate-50 hover:bg-sky-50/80 dark:bg-slate-800/80 dark:hover:bg-sky-950/40 text-slate-900 dark:text-white border border-slate-200/70 hover:border-sky-300 dark:border-slate-700/80 dark:hover:border-sky-800 rounded-lg text-left flex items-center justify-between transition-all font-bold group cursor-pointer shadow-2xs hover:shadow-xs"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-1 rounded-md bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 group-hover:scale-105 transition-transform">
                <Calendar className="w-3.5 h-3.5" />
              </div>
              <span>Timetable</span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all" />
          </button>
        </div>
      </div>

      {/* Class Summary Table */}
      <div className="p-5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-slate-800 rounded-xl space-y-4">
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-sky-600" />
          Class Summary
        </h3>
        
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/40 uppercase text-[10px] text-slate-500 dark:text-slate-400 font-extrabold tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Class</th>
                <th className="py-3 px-3 text-center">Sections</th>
                <th className="py-3 px-3 text-center">Students</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-semibold text-slate-700 dark:text-slate-300">
              {classSummaryList.map(item => (
                <tr key={item.class.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/20 transition-colors">
                  <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-white">{item.class.name}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200">{item.sectionsCount}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200">{item.studentsCount}</td>
                  <td className="py-3 px-3 text-center">
                    <Badge variant={item.status === 'Configured' ? 'success' : 'warning'}>
                      {item.status}
                    </Badge>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <div className="flex items-center justify-center">
                      <button 
                        onClick={() => handleOpenClass(item.class.id, 'overview')}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-brand-600 text-slate-800 hover:text-white dark:bg-slate-800 dark:hover:bg-brand-600 dark:text-white dark:hover:text-white font-extrabold text-xs rounded-lg transition-all inline-flex items-center justify-center gap-1.5 shadow-2xs border border-slate-300 dark:border-slate-700 cursor-pointer"
                      >
                        {item.status === 'Draft' ? 'Continue' : 'Open'} <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {classSummaryList.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400 font-bold">
                    No classes configured yet. Click "+ Create Class" to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
