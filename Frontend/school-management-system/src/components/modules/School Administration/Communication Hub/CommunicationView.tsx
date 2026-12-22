// @ts-nocheck
import React, { useState, useMemo, useEffect } from 'react';
import { 
  Megaphone, Send, Calendar, Clock, Plus, X, Edit3, Trash2, Pin, CheckCircle2, 
  ShieldAlert, MessagesSquare
} from 'lucide-react';
import { useData } from '../../../../context/DataContext';
import { useToast } from '../../../../context/ToastContext';
import { useAuth } from '../../../../context/AuthContext';
import { MeetingsView } from './MeetingsView';
import { ChatView } from './ChatView';
import { WardenCommunicationHubView } from './WardenCommunicationHubView';
import { fetchNotificationsApi, createNotificationApi, updateNotificationApi, deleteNotificationApi } from '../../../../api/communication';
import { DateInput } from '../../../common/DateInput';
import { isAnnouncementAudienceMatch } from '../../../../utils/rbac';
import { usePermission } from '../../../common/PermissionGate';
import { TimeInput } from '../../../common/TimeInput';

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  targetAudience: string;
  category: string;
  date: string;
  time?: string;
  author?: string;
  targetClass?: string;
  targetSection?: string;
  isPinned?: boolean;
  recipientsCount?: number;
  deliveryChannels?: string;
  branch?: string;
  academicYear?: string;
}

export interface CommunicationViewProps {
  initialTab?: 'notifications' | 'chat' | 'meetings';
  preselectedContactId?: string;
}

export const CommunicationView: React.FC<CommunicationViewProps> = ({
  initialTab = 'notifications',
  preselectedContactId
}) => {
  const { user, role, selectedBranch, selectedAcademicYear } = useAuth();
  const userRole = (user?.role || role || '').toLowerCase();
  const { announcements: contextAnnouncements, addAnnouncement, saveAnnouncements, students = [], staff = [] } = useData();
  const { addToast } = useToast();

  const totalUserCount = useMemo(() => {
    const sCount = students?.length || 0;
    const stCount = staff?.length || 0;
    return (sCount * 2) + stCount; // Students + Parents + Staff
  }, [students, staff]);

  const getTargetRecipientsCount = (targetAudience: string) => {
    const sCount = students?.length || 0;
    const stCount = staff?.length || 0;
    switch (targetAudience?.toUpperCase()) {
      case 'STUDENTS ONLY':
      case 'STUDENTS':
        return sCount;
      case 'STAFF ONLY':
      case 'STAFF':
        return stCount;
      case 'PARENTS ONLY':
      case 'PARENTS':
        return sCount;
      case 'ALL':
      default:
        return (sCount * 2) + stCount;
    }
  };

  const [activeTab, setActiveTab] = useState<'notifications' | 'chat' | 'meetings'>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    const handleOpenChatContact = () => {
      setActiveTab('chat');
    };
    window.addEventListener('open_chat_contact', handleOpenChatContact);
    return () => window.removeEventListener('open_chat_contact', handleOpenChatContact);
  }, []);
  const [isComposeModalOpen, setIsComposeModalOpen] = useState(false);
  const [isEmergencyModalOpen, setIsEmergencyModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AnnouncementItem | null>(null);

  // Pagination & Filtering state
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(5);
  // Date filter state: 'active' (default - removes crossed/past dates) | 'past' | 'all'
  const [dateFilter, setDateFilter] = useState<'active' | 'past' | 'all'>('active');

  const isLibrarianRole = userRole.includes('librarian') || userRole.includes('library');
  const isWardenRole = userRole.includes('warden');
  const isDriverRole = userRole.includes('driver') || userRole.includes('chauffeur');
  const isCanteenRole =
    /canteen|cafeteria|kitchen|mess supervisor|mess manager|chef/.test(
      `${userRole} ${(user as any)?.designation || ''} ${(user as any)?.department || ''}`.toLowerCase()
    ) &&
    !userRole.includes('admin') &&
    !userRole.includes('principal');
  const { can } = usePermission();
  const canCreateCircular = can('communication.hub.circulars_emergency.create');
  const canEditCircular = can('communication.hub.circulars_emergency.edit');
  const canDeleteCircular = can('communication.hub.circulars_emergency.delete');
  const canModify = canCreateCircular || canEditCircular || canDeleteCircular;

  // Form State
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [broadcastDate, setBroadcastDate] = useState('');
  const [broadcastTime, setBroadcastTime] = useState('');
  const todayDateStr = useMemo(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);
  const [emergencyDate, setEmergencyDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [emergencyTime, setEmergencyTime] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  const [customEmergTitle, setCustomEmergTitle] = useState('');
  const [customEmergContent, setCustomEmergContent] = useState('');
  const [target, setTarget] = useState<'STUDENTS' | 'STAFF' | 'PARENTS' | 'ALL' | string>('');
  const [category, setCategory] = useState<'SPORTS' | 'ACADEMIC' | 'ASSEMBLY' | 'URGENT' | 'EXAM' | 'HOLIDAY' | 'GENERAL' | ''>('');
  const [sendSMS, setSendSMS] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [sendPush, setSendPush] = useState(true);

  // Dynamic list state loaded purely from API and DataContext
  const [localList, setLocalList] = useState<AnnouncementItem[]>(() => {
    if (contextAnnouncements && Array.isArray(contextAnnouncements)) {
      const seen = new Set<string>();
      const initialMapped: AnnouncementItem[] = [];
      contextAnnouncements.forEach(a => {
        const id = a.id;
        const title = (a.title || '').trim();
        const date = a.date || new Date().toISOString().split('T')[0];
        const target = (a.targetAudience || 'ALL').trim();
        const contentKey = `${title.toLowerCase()}_${date}_${target.toLowerCase()}`;
        if (!seen.has(id) && !seen.has(contentKey)) {
          seen.add(id);
          seen.add(contentKey);
          initialMapped.push({
            id,
            title,
            content: a.content || '',
            targetAudience: target,
            category: (a.category || 'GENERAL').toUpperCase(),
            date,
            time: (a as any).time || '',
            author: a.author || '',
            isPinned: (a as any).isPinned || false,
            recipientsCount: (a as any).recipientsCount || 0,
            deliveryChannels: (a as any).deliveryChannels || '',
            branch: (a as any).branch || (a as any).branchId || '',
            academicYear: (a as any).academicYear || ''
          });
        }
      });
      return initialMapped;
    }
    return [];
  });

  // Fetch backend broadcast notifications on mount
  const loadBackendNotifications = async () => {
    try {
      const res: any = await fetchNotificationsApi();
      const rawData = res?.data || (Array.isArray(res) ? res : []);
      if (Array.isArray(rawData)) {
        const seen = new Set<string>();
        const mapped: AnnouncementItem[] = [];
        rawData.forEach((item: any) => {
          const id = String(item.id || item.circularId || `ANN-${item.circularId || Math.random()}`);
          const title = (item.title || '').trim();
          const date = item.createdDate || item.date || new Date().toISOString().split('T')[0];
          const target = (item.targetAudience || 'ALL').trim();
          const contentKey = `${title.toLowerCase()}_${date}_${target.toLowerCase()}`;
          if (!seen.has(id) && !seen.has(contentKey)) {
            seen.add(id);
            seen.add(contentKey);

            const channelsList: string[] = [];
            if (item.smsSent) channelsList.push('SMS');
            if (item.emailSent) channelsList.push('Email');
            if (item.pushDelivered) channelsList.push('Push');
            const deliveryChannels = channelsList.join(' & ');

            mapped.push({
              id,
              title,
              content: item.content || '',
              targetAudience: target,
              category: (item.category || 'GENERAL').toUpperCase(),
              date,
              time: item.time || '',
              author: item.author || '',
              isPinned: !!item.isPinned,
              recipientsCount: item.deliveredCount || 0,
              deliveryChannels,
              branch: item.branch || item.branchId || item.campus || '',
              academicYear: item.academicYear || item.academicYearName || ''
            });
          }
        });

        setLocalList(prev => {
          const combined = [...mapped, ...prev];
          const s = new Set<string>();
          const deduped: AnnouncementItem[] = [];
          combined.forEach(it => {
            const kId = String(it.id);
            const kContent = `${(it.title || '').trim().toLowerCase()}_${it.date}_${(it.targetAudience || '').trim().toLowerCase()}`;
            if (!s.has(kId) && !s.has(kContent)) {
              s.add(kId);
              s.add(kContent);
              deduped.push(it);
            }
          });
          return deduped;
        });
      }
    } catch (err) {
      console.warn("Backend notifications load notice:", err);
    }
  };

  useEffect(() => {
    loadBackendNotifications();
  }, [selectedBranch, selectedAcademicYear]);

  // Sync contextAnnouncements into localList if available
  useEffect(() => {
    if (contextAnnouncements && Array.isArray(contextAnnouncements)) {
      const seen = new Set<string>();
      const contextMapped: AnnouncementItem[] = [];
      contextAnnouncements.forEach(a => {
        const id = a.id;
        const title = (a.title || '').trim();
        const date = a.date || new Date().toISOString().split('T')[0];
        const target = (a.targetAudience || 'ALL').trim();
        const contentKey = `${title.toLowerCase()}_${date}_${target.toLowerCase()}`;
        if (!seen.has(id) && !seen.has(contentKey)) {
          seen.add(id);
          seen.add(contentKey);
          contextMapped.push({
            id,
            title,
            content: a.content,
            targetAudience: target,
            category: (a.category || 'GENERAL').toUpperCase(),
            date,
            time: (a as any).time || '',
            author: a.author || '',
            isPinned: (a as any).isPinned || false,
            recipientsCount: (a as any).recipientsCount || 0,
            deliveryChannels: (a as any).deliveryChannels || '',
            branch: (a as any).branch || (a as any).branchId || '',
            academicYear: (a as any).academicYear || ''
          });
        }
      });
      setLocalList(prev => {
        const combined = [...contextMapped, ...prev];
        const s = new Set<string>();
        const deduped: AnnouncementItem[] = [];
        combined.forEach(it => {
          const kId = String(it.id);
          const kContent = `${(it.title || '').trim().toLowerCase()}_${it.date}_${(it.targetAudience || '').trim().toLowerCase()}`;
          if (!s.has(kId) && !s.has(kContent)) {
            s.add(kId);
            s.add(kContent);
            deduped.push(it);
          }
        });
        return deduped;
      });
    }
  }, [contextAnnouncements]);

  // Combined circular list filtered by Branch & Academic Year, sorted by pinned status
  const displayAnnouncements: AnnouncementItem[] = useMemo(() => {
    let list = [...localList];

    // 1. Branch filter
    if (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' && selectedBranch !== 'All Campuses') {
      const cleanSel = selectedBranch.toLowerCase().trim();
      list = list.filter(a => {
        const itemBranch = a.branch || (a as any).branchId || (a as any).campus;
        if (!itemBranch || itemBranch === 'All' || itemBranch === 'All Branches' || itemBranch === 'All Campuses') return true;
        const cleanItem = String(itemBranch).toLowerCase().trim();
        return cleanItem === cleanSel || cleanItem.includes(cleanSel) || cleanSel.includes(cleanItem);
      });
    }

    // 2. Academic Year filter
    if (selectedAcademicYear && selectedAcademicYear !== 'All' && selectedAcademicYear !== 'ALL') {
      const cleanAY = selectedAcademicYear.replace(/[^0-9]/g, '');
      if (cleanAY) {
        const selStart = parseInt(cleanAY.slice(0, 4), 10);
        list = list.filter(a => {
          if (!a.academicYear || a.academicYear === 'All' || a.academicYear === 'ALL') return true;
          const itemAYClean = String(a.academicYear).replace(/[^0-9]/g, '');
          if (itemAYClean) {
            return parseInt(itemAYClean.slice(0, 4), 10) === selStart;
          }
          return a.academicYear === selectedAcademicYear;
        });
      }
    }

    // 3. Audience & Role filter matching Header.tsx notifications logic
    list = list.filter(a => isAnnouncementAudienceMatch(a.targetAudience, a.category, userRole));

    // 4. Date Crossed filter: by default ('active'), remove notifications whose date has already passed
    if (dateFilter === 'active') {
      list = list.filter(a => !a.date || a.date >= todayDateStr);
    } else if (dateFilter === 'past') {
      list = list.filter(a => Boolean(a.date && a.date < todayDateStr));
    }

    const seen = new Set<string>();
    const deduplicated: AnnouncementItem[] = [];
    list.forEach(item => {
      const keyById = String(item.id);
      const keyByContent = `${item.title.trim().toLowerCase()}_${item.date}_${(item.targetAudience || '').toLowerCase()}`;
      if (!seen.has(keyById) && !seen.has(keyByContent)) {
        seen.add(keyById);
        seen.add(keyByContent);
        deduplicated.push(item);
      }
    });
    return deduplicated.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
  }, [localList, userRole, selectedBranch, selectedAcademicYear, dateFilter, todayDateStr]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedBranch, selectedAcademicYear, dateFilter]);

  // Helper to persist list in memory and DataContext
  const updateLocalList = (newList: AnnouncementItem[]) => {
    setLocalList(newList);
    if (saveAnnouncements) {
      saveAnnouncements(newList as any);
    }
    window.dispatchEvent(new Event('announcements_updated'));
  };

  // Pagination calculation
  const totalItems = displayAnnouncements.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return displayAnnouncements.slice(start, start + rowsPerPage);
  }, [displayAnnouncements, currentPage, rowsPerPage]);

  const newDateDate = () => new Date().toISOString().split('T')[0];

  // Helper for current formatted time
  const getCurrentTimeFormatted = () => {
    const now = new Date();
    return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  // Trigger Emergency Dispatch Quick Actions with Date & Time
  const handleTriggerEmergency = async (
    type: 'weather' | 'safety_drill' | 'bandh' | 'bereavement' | 'custom',
    customTitleStr?: string,
    customMsgStr?: string
  ) => {
    let emergencyTitle = '';
    let emergencyContent = '';

    const formattedDateTime = `Dispatched on ${emergencyDate} at ${emergencyTime}`;

    if (type === 'weather') {
      emergencyTitle = '🚨 EMERGENCY ALERT: Heavy Rainfall & Weather Advisory - Unexpected Holiday';
      emergencyContent = `Urgent notification regarding Heavy Rainfall & Weather Advisory - Unexpected Holiday (${formattedDateTime}). All parents and staff members please note the immediate advisory. Further details will be communicated via official SMS.`;
    } else if (type === 'safety_drill') {
      emergencyTitle = '🛡️ EMERGENCY NOTICE: Mandatory Campus Safety & Evacuation Drill';
      emergencyContent = `Special notice regarding Mandatory Campus Safety & Evacuation Drill (${formattedDateTime}). All faculty, staff, and students please prepare for the scheduled campus drill.`;
    } else if (type === 'bandh') {
      emergencyTitle = '🚩 URGENT EMERGENCY ALERT: Unforeseen Bandh / City Strike - School Closed Today';
      emergencyContent = `High priority notification: Due to an unforeseen City-wide Bandh / General Strike (${formattedDateTime}), the school campus will remain CLOSED today for student and staff safety. Please stay safe. Further updates will follow.`;
    } else if (type === 'bereavement') {
      emergencyTitle = '🕊️ EMERGENCY NOTICE: Sudden School Closure & Condolence Advisory';
      emergencyContent = `Solemn notification (${formattedDateTime}): School is closed today due to an unexpected bereavement / emergency announcement. Deepest condolences. Regular classes will resume on the next working day.`;
    } else if (type === 'custom') {
      emergencyTitle = customTitleStr ? `⚡ HIGH PRIORITY EMERGENCY: ${customTitleStr}` : '⚡ URGENT HIGH-PRIORITY EMERGENCY BROADCAST';
      emergencyContent = customMsgStr ? `${customMsgStr} (${formattedDateTime})` : `Urgent emergency advisory (${formattedDateTime}): All parents, students, and staff please take immediate note of this high priority announcement.`;
    }

    let serverId = `ANN-${Date.now()}`;
    try {
      const res = await createNotificationApi({
        title: emergencyTitle,
        content: emergencyContent,
        category: 'URGENT',
        targetAudience: 'ALL',
        createdDate: emergencyDate,
        author: user?.name || role || '',
        isPinned: true,
        deliveredCount: totalUserCount,
        smsSent: true,
        emailSent: true,
        pushDelivered: true,
        branch: selectedBranch || 'All Branches',
        academicYear: selectedAcademicYear || ''
      });
      if (res?.data?.circularId) serverId = res.data.circularId.toString();
      await loadBackendNotifications();
    } catch (err) {
      console.warn("API createNotification emergency error:", err);
    }

    addToast('success', '📱 Instant SMS & Emergency Call Advisory Sent!', `Dispatched ${totalUserCount.toLocaleString()} High-Priority SMS & Push Advisories via SMS Gateway on ${emergencyDate} at ${emergencyTime}!`);
    setIsEmergencyModalOpen(false);
    setCurrentPage(1);
    window.dispatchEvent(new Event('announcements_updated'));
  };

  // Quick Auto Templates Handler - sets Category and Target Audience without forcing hardcoded content or mock dates
  const applyTemplate = (tmplKey: 'SPORTS' | 'ACADEMIC' | 'ASSEMBLY' | 'URGENT' | 'EXAM' | 'HOLIDAY' | 'GENERAL') => {
    setCategory(tmplKey);

    switch (tmplKey) {
      case 'SPORTS':
        setTarget('STUDENTS');
        break;
      case 'ACADEMIC':
        setTarget('STAFF');
        break;
      case 'ASSEMBLY':
        setTarget('ALL');
        break;
      case 'URGENT':
        setTarget('ALL');
        break;
      case 'EXAM':
        setTarget('STUDENTS');
        break;
      case 'HOLIDAY':
        setTarget('ALL');
        break;
      case 'GENERAL':
        setTarget('ALL');
        break;
    }
  };

  const handleOpenCompose = (itemToEdit?: AnnouncementItem) => {
    if (itemToEdit) {
      setEditingItem(itemToEdit);
      setTitle(itemToEdit.title);
      setContent(itemToEdit.content);
      setBroadcastDate(itemToEdit.date);
      setBroadcastTime(itemToEdit.time || '');
      setCategory((itemToEdit.category.toUpperCase() as any) || 'GENERAL');
      setTarget((itemToEdit.targetAudience || 'ALL').toUpperCase().replace(/\s+ONLY$/i, '').trim());
    } else {
      setEditingItem(null);
      setTitle('');
      setContent('');
      setBroadcastDate('');
      setBroadcastTime('');
      setCategory('');
      setTarget('');
    }
    setIsComposeModalOpen(true);
  };

  const handleOpenEmergencyModal = () => {
    setEmergencyDate(newDateDate());
    setEmergencyTime(getCurrentTimeFormatted());
    setIsEmergencyModalOpen(true);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      addToast('warning', 'Validation Error', 'Please enter a Circular Headline / Title.');
      return;
    }
    if (!broadcastDate.trim()) {
      addToast('warning', 'Validation Error', 'Please select or enter a valid Broadcast Date.');
      return;
    }
    if (broadcastDate < todayDateStr) {
      addToast('error', 'Validation Error', 'Broadcast Date cannot be earlier than today.');
      return;
    }
    if (!broadcastTime.trim()) {
      addToast('warning', 'Validation Error', 'Please select or enter a Broadcast Time.');
      return;
    }
    if (!category) {
      addToast('warning', 'Validation Error', 'Please select a Category Tag.');
      return;
    }
    if (!target) {
      addToast('warning', 'Validation Error', 'Please select a Target Audience.');
      return;
    }
    if (!content.trim()) {
      addToast('warning', 'Validation Error', 'Please enter Message Content / Circular Text.');
      return;
    }

    if (editingItem) {
      const numericId = parseInt(editingItem.id.replace(/\D/g, ''), 10);
      if (numericId) {
        try {
          await updateNotificationApi(numericId, {
            title: title.trim(),
            content: content.trim(),
            category: category.toUpperCase(),
            targetAudience: target.toUpperCase(),
            isPinned: editingItem.isPinned
          });
        } catch (err) {
          console.warn("API updateNotification error:", err);
        }
      }
      addToast('success', 'Broadcast Circular Updated', `Saved changes for "${title}"`);
    } else {
      const channelStr = `${sendSMS ? 'SMS' : ''}${sendSMS && sendEmail ? ' & ' : ''}${sendEmail ? 'Email' : ''}${sendPush ? ' & Push' : ''}`;
      const recCount = getTargetRecipientsCount(target);
      try {
        await createNotificationApi({
          title: title.trim(),
          content: content.trim(),
          category: category.toUpperCase(),
          targetAudience: target.toUpperCase(),
          createdDate: broadcastDate,
          author: user?.name || role || '',
          isPinned: false,
          deliveredCount: recCount,
          smsSent: sendSMS,
          emailSent: sendEmail,
          pushDelivered: sendPush,
          branch: selectedBranch || 'All Branches',
          academicYear: selectedAcademicYear || ''
        });
      } catch (err) {
        console.warn("API createNotification error:", err);
      }

      addToast('success', '📢 Broadcast Notification Published!', `Sent circular for ${broadcastDate} at ${broadcastTime} to ${target} via ${channelStr}`);
    }

    await loadBackendNotifications();
    window.dispatchEvent(new Event('announcements_updated'));
    setIsComposeModalOpen(false);
    setCurrentPage(1);
  };

  const handleTogglePin = async (id: string) => {
    const targetItem = localList.find(i => i.id === id);
    const newPinStatus = !targetItem?.isPinned;
    const numericId = parseInt(id.replace(/\D/g, ''), 10);
    if (numericId) {
      try {
        await updateNotificationApi(numericId, { isPinned: newPinStatus });
      } catch (e) {
        console.warn("API pin update error:", e);
      }
    }
    await loadBackendNotifications();
    window.dispatchEvent(new Event('announcements_updated'));
    addToast('info', newPinStatus ? 'Pinned Circular to Top' : 'Unpinned Circular', `Updated pin status for "${targetItem?.title}"`);
  };

  const handleDeleteCircular = async (id: string, titleStr: string) => {
    setLocalList(prev => prev.filter(i => String(i.id) !== String(id)));
    const numericId = parseInt(id.replace(/\D/g, ''), 10);
    if (numericId) {
      try {
        await deleteNotificationApi(numericId);
      } catch (e) {
        console.warn("API delete circular error:", e);
      }
    }
    await loadBackendNotifications();
    window.dispatchEvent(new Event('announcements_updated'));
    addToast('success', 'Circular Removed', `Deleted "${titleStr}"`);
  };

  // Uniform Professional Single-Color Style for All Quick Auto Templates
  const templateButtonClass = "px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/60 text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-sky-400 font-extrabold text-[11px] border border-slate-200/80 dark:border-slate-700 hover:border-sky-300 dark:hover:border-sky-700 transition-all cursor-pointer flex items-center gap-1 shadow-2xs";

  return (
    <div className="space-y-3.5 animate-in fade-in">
      {/* LEVEL 1: Clean Page Title & Action Buttons Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-sky-100 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 rounded-xl border border-sky-200 dark:border-sky-800 shadow-2xs">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">Communication Hub</h2>
          </div>
        </div>

        {/* Action Buttons Aligned Cleanly on Right */}
        {canModify && activeTab === 'notifications' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleOpenEmergencyModal}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-bold text-[11px] sm:text-xs border border-rose-200 dark:border-rose-800 shadow-2xs transition-all cursor-pointer whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              Emergency Trigger
            </button>

            <button
              onClick={() => handleOpenCompose()}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] sm:text-xs shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              Compose Broadcast
            </button>
          </div>
        )}
      </div>

      {/* LEVEL 2: Navigation Bar (Tab Switcher & Date Filter) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5 gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 w-full sm:w-auto overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('notifications')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'notifications'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs border border-slate-200/60 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5 shrink-0" />
            Broadcast Notifications
          </button>
          <button
            onClick={() => setActiveTab('chat')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'chat'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs border border-slate-200/60 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MessagesSquare className="w-3.5 h-3.5 shrink-0" />
            Direct Messages & Chat
          </button>
          <button
            onClick={() => setActiveTab('meetings')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'meetings'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs border border-slate-200/60 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            Meetings & Schedules
          </button>
        </div>

        {activeTab === 'notifications' && (
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 self-start sm:self-auto max-w-full overflow-x-auto no-scrollbar">
            <button
              onClick={() => setDateFilter('active')}
              className={`px-2.5 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                dateFilter === 'active'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Active Circulars
            </button>
            <button
              onClick={() => setDateFilter('past')}
              className={`px-2.5 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                dateFilter === 'past'
                  ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Past (Expired)
            </button>
            <button
              onClick={() => setDateFilter('all')}
              className={`px-2.5 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                dateFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All
            </button>
          </div>
        )}
      </div>

      {activeTab === 'chat' ? (
        <ChatView
          preselectedContactId={preselectedContactId}
          onNavigateToMeetings={() => setActiveTab('meetings')}
        />
      ) : activeTab === 'meetings' ? (
        <MeetingsView />
      ) : (
        <div className="space-y-3 max-w-full">
          {/* Main Cards List */}
          <div className="space-y-2.5">
            {paginatedItems.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                <Megaphone className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {dateFilter === 'active' ? 'No active broadcast notifications' : dateFilter === 'past' ? 'No past expired notifications' : 'No broadcast notifications found'}
                </p>
                <p className="text-xs text-slate-400">
                  {dateFilter === 'active' ? 'All notifications whose date has passed have been removed.' : 'Published circulars will appear here.'}
                </p>
              </div>
            ) : (
              paginatedItems.map((a) => (
              <div
                key={a.id}
                className={`p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-900 border ${
                  a.isPinned ? 'border-amber-300 dark:border-amber-700/60 bg-amber-50/15 dark:bg-amber-950/10' : 'border-slate-200 dark:border-slate-800'
                } hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-2 shadow-2xs`}
              >
                {/* Header Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold text-[10px] tracking-wide uppercase border border-sky-200/60 dark:border-sky-800/60">
                      {a.category} • {a.targetAudience.replace(/\s+ONLY$/i, '')}
                    </span>
                    {a.isPinned && (
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-bold flex items-center gap-1">
                        <Pin className="w-2.5 h-2.5 text-amber-600 fill-amber-600" /> Pinned
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Date & Time Display */}
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>{a.date}</span>
                      {a.time && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600">•</span>
                          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            <Clock className="w-3 h-3 text-slate-400" /> {a.time}
                          </span>
                        </>
                      )}
                    </div>

                    {canModify && (
                      <div className="flex items-center gap-0.5 border-l pl-2 border-slate-200 dark:border-slate-800">
                        <button
                          onClick={() => handleOpenCompose(a)}
                          title="Edit Circular"
                          className="p-1 rounded text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleTogglePin(a.id)}
                          title={a.isPinned ? 'Unpin Circular' : 'Pin to Top'}
                          className={`p-1 rounded transition-colors cursor-pointer ${a.isPinned ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40' : 'text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteCircular(a.id, a.title)}
                          title="Delete Circular"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Title */}
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {a.title}
                </h3>

                {/* Body Text */}
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
                  {a.content}
                </p>

                {/* Card Footer Line */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[11px]">
                  <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Sent {a.deliveryChannels ? `via ${a.deliveryChannels}` : 'successfully'}
                      {a.recipientsCount > 0 ? ` (${a.recipientsCount.toLocaleString()} Recipients)` : ''}
                    </span>
                  </div>

                  {a.author && (
                    <span className="text-slate-400 dark:text-slate-500 italic">
                      Issued by {a.author}
                    </span>
                  )}
                </div>
              </div>
            )))}
          </div>

          {/* Footer Pagination Control */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-medium text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span>
                Showing <strong className="text-slate-900 dark:text-white">{totalItems === 0 ? 0 : (currentPage - 1) * rowsPerPage + 1}</strong> to <strong className="text-slate-900 dark:text-white">{Math.min(currentPage * rowsPerPage, totalItems)}</strong> of <strong className="text-slate-900 dark:text-white">{totalItems}</strong> circulars
              </span>

              <div className="flex items-center gap-1.5">
                <span>Rows:</span>
                <select
                  value={rowsPerPage}
                  onChange={e => { setRowsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                  className="px-2 py-0.5 rounded-lg bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-semibold outline-none cursor-pointer text-xs"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs"
              >
                Previous
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map(pg => (
                <button
                  key={pg}
                  onClick={() => setCurrentPage(pg)}
                  className={`w-7 h-7 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                    currentPage === pg
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {pg}
                </button>
              ))}

              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Emergency Broadcast Trigger Modal with Date & Time Picker */}
      {isEmergencyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="glass-card max-w-lg w-full p-4 sm:p-8 rounded-2xl sm:rounded-[32px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 shadow-2xl overflow-y-auto max-h-[90vh] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <div className="p-3 bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 rounded-2xl border border-rose-200 dark:border-rose-800 shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white">Emergency Broadcast Trigger</h3>
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                    Instant SMS & Call Advisory to {totalUserCount.toLocaleString()} Users
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsEmergencyModalOpen(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Date & Time Input Box */}
            <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-slate-800/60 border border-rose-200 dark:border-slate-700 space-y-2">
              <label className="block text-xs font-black uppercase text-rose-900 dark:text-rose-300">
                📅 Broadcast Dispatch Date & Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">Date</label>
                  <input
                    type="date"
                    required
                    value={emergencyDate}
                    onChange={e => setEmergencyDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-slate-900 dark:text-white font-mono font-bold text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">Time</label>
                  <TimeInput
                    required
                    value={emergencyTime}
                    onChange={e => setEmergencyTime(e.target.value)}
                    placeholder="e.g. 10:00 AM"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-slate-900 dark:text-white font-mono font-bold text-xs outline-none"
                  />
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
              Select emergency category to immediately dispatch high-priority SMS and push notifications to all parents, students, and staff:
            </p>

            <div className="space-y-3">
              {/* Preset 1: Weather */}
              <div
                onClick={() => handleTriggerEmergency('weather')}
                className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:border-rose-400 transition-all flex items-center justify-between cursor-pointer group shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="text-lg">☔</span>
                  <div>
                    <span className="font-black text-xs sm:text-sm text-rose-700 dark:text-rose-300 block">
                      Weather & Rainy Holiday Alert
                    </span>
                    <span className="text-[10px] text-rose-600/80 dark:text-rose-400/80 font-medium">Instant broadcast for heavy rain & unexpected weather holidays</span>
                  </div>
                </div>
                <Send className="w-4 h-4 text-rose-600 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>

              {/* Preset 2: Bandh / City Strike */}
              <div
                onClick={() => handleTriggerEmergency('bandh')}
                className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 hover:border-amber-400 transition-all flex items-center justify-between cursor-pointer group shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="text-lg">🚩</span>
                  <div>
                    <span className="font-black text-xs sm:text-sm text-amber-800 dark:text-amber-300 block">
                      Unforeseen Bandh / City Strike Alert
                    </span>
                    <span className="text-[10px] text-amber-700/80 dark:text-amber-400/80 font-medium">Emergency closure alert for sudden strikes & transportation disruption</span>
                  </div>
                </div>
                <Send className="w-4 h-4 text-amber-600 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>

              {/* Preset 3: Bereavement / Condolence */}
              <div
                onClick={() => handleTriggerEmergency('bereavement')}
                className="p-4 rounded-2xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 hover:border-purple-400 transition-all flex items-center justify-between cursor-pointer group shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="text-lg">🕊️</span>
                  <div>
                    <span className="font-black text-xs sm:text-sm text-purple-800 dark:text-purple-300 block">
                      Sudden Closure & Bereavement Notice
                    </span>
                    <span className="text-[10px] text-purple-700/80 dark:text-purple-400/80 font-medium">High-priority condolence & unexpected campus closure advisory</span>
                  </div>
                </div>
                <Send className="w-4 h-4 text-purple-600 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>

              {/* Preset 4: Safety Drill */}
              <div
                onClick={() => handleTriggerEmergency('safety_drill')}
                className="p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 hover:border-sky-400 transition-all flex items-center justify-between cursor-pointer group shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="text-lg">🛡️</span>
                  <div>
                    <span className="font-black text-xs sm:text-sm text-sky-700 dark:text-sky-300 block">
                      Campus Safety Drill Notice
                    </span>
                    <span className="text-[10px] text-sky-600/80 dark:text-sky-400/80 font-medium">Scheduled evacuation & mandatory safety drill broadcast</span>
                  </div>
                </div>
                <Send className="w-4 h-4 text-sky-600 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>

              {/* Custom High Priority Emergency Section */}
              <div className="p-4 rounded-2xl bg-red-50/90 dark:bg-red-950/40 border-2 border-red-300 dark:border-red-800 space-y-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">⚡</span>
                    <span className="font-black text-xs sm:text-sm text-red-900 dark:text-red-200">
                      Custom High-Priority Emergency Alert
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[9px] font-black uppercase tracking-wider">High Priority</span>
                </div>

                <div className="space-y-2">
                  <input
                    type="text"
                    value={customEmergTitle}
                    onChange={e => setCustomEmergTitle(e.target.value)}
                    placeholder="Emergency Headline (e.g. Unforeseen Bandh / Emergency Closure)"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-red-200 dark:border-slate-700 text-xs font-bold outline-none focus:border-red-500 text-slate-900 dark:text-white"
                  />
                  <textarea
                    rows={2}
                    value={customEmergContent}
                    onChange={e => setCustomEmergContent(e.target.value)}
                    placeholder="Type urgent details/instructions to dispatch immediately to all parents, students & staff..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-red-200 dark:border-slate-700 text-xs font-medium outline-none focus:border-red-500 text-slate-900 dark:text-white resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!customEmergTitle && !customEmergContent) {
                        addToast('warning', 'Empty Emergency Advisory', 'Please enter a title or message for custom emergency alert.');
                        return;
                      }
                      handleTriggerEmergency('custom', customEmergTitle, customEmergContent);
                      setCustomEmergTitle('');
                      setCustomEmergContent('');
                    }}
                    className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Dispatch Custom High-Priority SMS & Push Alert</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsEmergencyModalOpen(false)}
                className="px-5 py-2 font-extrabold text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compose Broadcast Circular Modal with Date & Time Inputs */}
      {isComposeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="glass-card max-w-xl w-full p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl overflow-y-auto max-h-[90vh] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <div className="p-2 bg-sky-100 dark:bg-sky-900/50 rounded-xl text-sky-600 dark:text-sky-400">
                  <Megaphone className="w-4 h-4" />
                </div>
                {editingItem ? 'Edit Broadcast Circular' : 'Compose Broadcast Circular'}
              </h3>
              <button
                onClick={() => setIsComposeModalOpen(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Auto Templates Container */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
              <div className="text-[11px] font-extrabold">
                <span className="text-slate-800 dark:text-slate-200 flex items-center gap-1 uppercase tracking-wide">
                  ✨ Quick Auto Templates:
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => applyTemplate('SPORTS')}
                  className={templateButtonClass}
                >
                  🏀 SPORTS
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('ACADEMIC')}
                  className={templateButtonClass}
                >
                  📚 ACADEMIC
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('ASSEMBLY')}
                  className={templateButtonClass}
                >
                  🎙️ ASSEMBLY
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('URGENT')}
                  className={templateButtonClass}
                >
                  ⚠️ URGENT
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('EXAM')}
                  className={templateButtonClass}
                >
                  📝 EXAM
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('HOLIDAY')}
                  className={templateButtonClass}
                >
                  🌴 HOLIDAY
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('GENERAL')}
                  className={templateButtonClass}
                >
                  📢 GENERAL
                </button>
              </div>
            </div>

            <form onSubmit={handleBroadcast} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1 text-slate-700 dark:text-slate-300">Circular Headline / Title <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Enter broadcast notification title"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-bold outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5 pb-2">
                <div>
                  <label className="block font-bold mb-1 text-slate-700 dark:text-slate-300">Broadcast Date <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <DateInput
                    required
                    min={todayDateStr}
                    placeholder="DD-MM-YYYY"
                    value={broadcastDate}
                    onChange={e => setBroadcastDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-bold outline-none font-mono text-[11px]"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1 text-slate-700 dark:text-slate-300">Broadcast Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <TimeInput
                    required
                    value={broadcastTime}
                    onChange={e => setBroadcastTime(e.target.value)}
                    placeholder="e.g. 10:00 AM"
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-bold outline-none font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-slate-700 dark:text-slate-300">Category Tag <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    required
                    value={category}
                    onChange={e => setCategory(e.target.value as any)}
                    className="w-full px-2 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-bold outline-none cursor-pointer text-[11px]"
                  >
                    <option value="">Select</option>
                    <option value="SPORTS">SPORTS</option>
                    <option value="ACADEMIC">ACADEMIC</option>
                    <option value="ASSEMBLY">ASSEMBLY</option>
                    <option value="URGENT">URGENT</option>
                    <option value="EXAM">EXAM</option>
                    <option value="HOLIDAY">HOLIDAY</option>
                    <option value="GENERAL">GENERAL</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1 text-slate-700 dark:text-slate-300">Target Audience <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    required
                    value={target}
                    onChange={e => setTarget(e.target.value as any)}
                    className="w-full px-2 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-bold outline-none cursor-pointer text-[11px]"
                  >
                    <option value="">Select</option>
                    <option value="STUDENTS">STUDENTS</option>
                    <option value="STAFF">STAFF</option>
                    <option value="PARENTS">PARENTS</option>
                    <option value="ALL">ALL</option>
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 mt-2">
                <label className="block font-bold mb-1.5 text-slate-700 dark:text-slate-300">Notification Delivery Channels</label>
                <div className="flex flex-wrap items-center gap-6 font-bold text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={sendSMS} onChange={e => setSendSMS(e.target.checked)} className="rounded text-sky-600" />
                    <span>SMS Alert</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} className="rounded text-sky-600" />
                    <span>Email Blast</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={sendPush} onChange={e => setSendPush(e.target.checked)} className="rounded text-sky-600" />
                    <span>App Push</span>
                  </label>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Message Content / Circular Text <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">✏️ Editable Text Area</span>
                </div>
                <textarea
                  rows={4}
                  required
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  placeholder="Enter broadcast message or announcement text here..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-medium outline-none leading-relaxed"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsComposeModalOpen(false)}
                  className="px-4 py-2 rounded-xl border font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Send className="w-4 h-4" /> {editingItem ? 'Save Changes' : 'Dispatch Broadcast'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
