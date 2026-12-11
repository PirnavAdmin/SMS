// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Send, Search, Users, User, Video, Calendar, Paperclip, Smile, 
  CheckCheck, Clock, Plus, Phone, FileText, Image as ImageIcon, 
  Sparkles, MessageSquare, AlertCircle, X, ExternalLink, ThumbsUp, 
  Heart, Star, Check, BookOpen, GraduationCap, ArrowRight, ShieldCheck,
  ChevronDown, ChevronLeft, RefreshCw, Loader2, Trash2, CheckSquare, Square,
  Reply, Copy, Forward, Pin, UserPlus
} from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { useToast } from '../../../../context/ToastContext';
import { useData } from '../../../../context/DataContext';
import { useDirectCall } from './DirectCallProvider';
import { DateInput } from '../../../common/DateInput';
import { TimeInput } from '../../../common/TimeInput';
import { LoadingSpinner } from '../../../common/LoadingSpinner';
import { 
  fetchChatContactsApi, 
  fetchChatMessagesApi, 
  sendChatMessageApi, 
  sendChatHeartbeatApi,
  deleteConversationApi,
  deleteSpecificMessagesApi,
  togglePinChatMessageApi,
  toggleStarChatMessageApi,
  toggleReactChatMessageApi,
  peekPendingChatTarget,
  clearPendingChatTarget,
  sortContactsByRecency,
  ChatContact,
  ChatMessage 
} from '../../../../api/chatApi';
import { scheduleMeetingApi } from '../../../../api/communication';

interface ChatViewProps {
  preselectedContactId?: string;
  onNavigateToMeetings?: () => void;
}

export const ChatView: React.FC<ChatViewProps> = ({ 
  preselectedContactId,
  onNavigateToMeetings 
}) => {
  const { user, role, selectedBranch, selectedAcademicYear } = useAuth();
  const { addToast } = useToast();
  const { academicClasses, students, staff, refreshMeetings } = useData();
  const { startDirectCall, addParticipantToCall, isInCall } = useDirectCall();

  // Live Contacts & Messages state loaded from Backend
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState<boolean>(true);
  const [currentUserProfile, setCurrentUserProfile] = useState<{
    id: string;
    name: string;
    role: string;
    className?: string;
    section?: string;
  } | null>(null);

  const effectiveRole = (currentUserProfile?.role || user?.role || role || '').toLowerCase();
  const safeRole = effectiveRole.includes('student')
    ? 'student'
    : effectiveRole.includes('parent')
    ? 'parent'
    : effectiveRole.includes('admin') || effectiveRole.includes('principal')
    ? 'admin'
    : effectiveRole.includes('teacher')
    ? 'teacher'
    : 'staff';
  const currentUserId = String(currentUserProfile?.id || user?.id || user?.email || '');
  const currentUserName = currentUserProfile?.name || user?.name || (user as any)?.username || 'You';

  const [selectedContactId, setSelectedContactId] = useState<string>(preselectedContactId || '');
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(Boolean(preselectedContactId));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [activeContactOnlineOverride, setActiveContactOnlineOverride] = useState<Record<string, boolean>>({});
  const messagesScrollContainerRef = useRef<HTMLDivElement>(null);
  const composeInputRef = useRef<HTMLInputElement>(null);
  const lastLoadedMsgIdRef = useRef<number | null>(null);

  // Conversation & Message Deletion
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [contactToDelete, setContactToDelete] = useState<ChatContact | null>(null);
  const [isDeletingConversation, setIsDeletingConversation] = useState<boolean>(false);
  const [isSelectionMode, setIsSelectionMode] = useState<boolean>(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<Set<number>>(new Set());
  const [isDeletingSelected, setIsDeletingSelected] = useState<boolean>(false);

  // Message Action Dropdown, Reply & Forward
  const [openMenuMessageId, setOpenMenuMessageId] = useState<number | null>(null);
  const [replyingToMessage, setReplyingToMessage] = useState<ChatMessage | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState<string>('');
  const [isForwarding, setIsForwarding] = useState<boolean>(false);

  // Filters
  const [contactFilter, setContactFilter] = useState<'all' | 'teaching' | 'non-teaching' | 'students' | 'parents'>('all');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [apiClasses, setApiClasses] = useState<string[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  // Extract all dynamic classes from API & context for filtering
  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(apiClasses)) {
      apiClasses.forEach((c) => {
        if (typeof c === 'string' && c.trim()) set.add(c.trim());
      });
    }
    if (Array.isArray(academicClasses)) {
      academicClasses.forEach((c: any) => {
        const name = c.name || c.className;
        if (name && typeof name === 'string' && name.trim()) set.add(name.trim());
      });
    }
    contacts.forEach(c => {
      if (c.className && typeof c.className === 'string' && c.className.trim()) {
        set.add(c.className.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  }, [apiClasses, academicClasses, contacts]);

  // Live Presence: Backend-synchronized heartbeat ping
  useEffect(() => {
    let isMounted = true;
    const pingPresence = async () => {
      try {
        if (isMounted) await sendChatHeartbeatApi();
      } catch {
        // Ignore transient network failures during heartbeat
      }
    };
    pingPresence();
    const interval = setInterval(pingPresence, 20000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [currentUserProfile?.id, user?.id]);

  // Helper to check contact online status from live API state
  const resolveContactOnline = useCallback((contact: ChatContact | null | undefined): boolean => {
    if (!contact) return false;
    if (contact.id in activeContactOnlineOverride) {
      return activeContactOnlineOverride[contact.id];
    }
    return Boolean(contact.isOnline);
  }, [activeContactOnlineOverride]);

  // 1. Fetch Contacts from Backend API
  const loadContacts = async (preserveSelectedId?: string, classFilterParam?: string, isSilent = false) => {
    try {
      if (!isSilent) setLoadingContacts(true);
      const activeClass = classFilterParam !== undefined ? classFilterParam : selectedClassFilter;
      const res = await fetchChatContactsApi(activeClass);
      if (res && res.success && Array.isArray(res.data)) {
        const incomingContacts = sortContactsByRecency(res.data);
        setContacts(prev => {
          if (
            prev.length === incomingContacts.length &&
            prev.every((c, idx) =>
              c.id === incomingContacts[idx].id &&
              c.name === incomingContacts[idx].name &&
              c.lastMessage === incomingContacts[idx].lastMessage &&
              c.lastMessageTime === incomingContacts[idx].lastMessageTime &&
              c.unreadCount === incomingContacts[idx].unreadCount &&
              c.isOnline === incomingContacts[idx].isOnline
            )
          ) {
            return prev;
          }
          return incomingContacts;
        });
        setActiveContactOnlineOverride(prev => {
          let changed = false;
          const next = { ...prev };
          for (const c of incomingContacts) {
            const val = Boolean(c.isOnline);
            if (next[c.id] !== val) {
              next[c.id] = val;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        if (Array.isArray(res.classes) && res.classes.length > 0) {
          setApiClasses(prev =>
            prev.length === res.classes!.length && prev.every((v, i) => v === res.classes![i]) ? prev : res.classes!
          );
        }
        if (res.currentUser) {
          setCurrentUserProfile(prev =>
            prev && prev.id === res.currentUser!.id && prev.name === res.currentUser!.name && prev.role === res.currentUser!.role
              ? prev
              : res.currentUser!
          );
        }

        const getPendingTarget = () => {
          const pending = peekPendingChatTarget();
          return {
            targetId: (preserveSelectedId || preselectedContactId || pending?.id || selectedContactId || '').trim(),
            targetName: (pending?.name || '').trim().toLowerCase(),
          };
        };

        const { targetId: rawTargetId, targetName: pendingName } = getPendingTarget();
        const lowerTargetId = rawTargetId.toLowerCase();
        const matchedContact = rawTargetId || pendingName
          ? incomingContacts.find(
              (c) =>
                (lowerTargetId &&
                  (c.id.toLowerCase() === lowerTargetId ||
                    (Array.isArray(c.aliases) &&
                      c.aliases.some((a) => String(a).toLowerCase() === lowerTargetId)))) ||
                (pendingName &&
                  (c.name.trim().toLowerCase() === pendingName ||
                    c.name.trim().toLowerCase().startsWith(`${pendingName} (`)))
            )
          : undefined;

        if (matchedContact) {
          if (selectedContactId !== matchedContact.id) {
            setSelectedContactId(matchedContact.id);
          }
          setMobileShowThread(true);
          clearPendingChatTarget();
        } else if (incomingContacts.length > 0 && !selectedContactId) {
          setSelectedContactId(incomingContacts[0].id);
        }
      }
    } catch (err: any) {
      console.warn("Failed to load chat contacts from backend:", err);
    } finally {
      if (!isSilent) setLoadingContacts(false);
    }
  };

  useEffect(() => {
    const initialTargetId = preselectedContactId || peekPendingChatTarget()?.id || '';
    loadContacts(initialTargetId);
    if (initialTargetId) {
      setSelectedContactId(initialTargetId);
      setMobileShowThread(true);
    }
  }, [preselectedContactId]);

  useEffect(() => {
    const handleOpenChatContact = (e: Event) => {
      const targetId = (e as CustomEvent<string>)?.detail || '';
      const pendingName = (peekPendingChatTarget()?.name || '').trim().toLowerCase();
      const lowerTarget = targetId.trim().toLowerCase();
      if (targetId || pendingName) {
        const match = contacts.find(
          (c) =>
            (lowerTarget &&
              (c.id.toLowerCase() === lowerTarget ||
                (Array.isArray(c.aliases) &&
                  c.aliases.some((a) => String(a).toLowerCase() === lowerTarget)))) ||
            (pendingName &&
              (c.name.trim().toLowerCase() === pendingName ||
                c.name.trim().toLowerCase().startsWith(`${pendingName} (`)))
        );
        setSelectedContactId(match ? match.id : targetId);
        setMobileShowThread(true);
        if (match) {
          clearPendingChatTarget();
        }
      }
    };
    window.addEventListener('open_chat_contact', handleOpenChatContact);
    return () => window.removeEventListener('open_chat_contact', handleOpenChatContact);
  }, [contacts]);

  // 2. Resolve Active Contact & Live Presence Status
  const activeContact = useMemo(() => {
    const lowerSelected = (selectedContactId || '').trim().toLowerCase();
    const pendingName = (peekPendingChatTarget()?.name || '').trim().toLowerCase();
    const matched =
      (lowerSelected
        ? contacts.find(
            (c) =>
              c.id.toLowerCase() === lowerSelected ||
              (Array.isArray(c.aliases) &&
                c.aliases.some((a) => String(a).toLowerCase() === lowerSelected))
          )
        : undefined) ||
      (pendingName
        ? contacts.find(
            (c) =>
              c.name.trim().toLowerCase() === pendingName ||
              c.name.trim().toLowerCase().startsWith(`${pendingName} (`)
          )
        : undefined);
    return matched || contacts[0] || null;
  }, [contacts, selectedContactId]);

  const isActiveContactOnline = useMemo(() => {
    return resolveContactOnline(activeContact);
  }, [activeContact, resolveContactOnline]);

  // 3. Fetch Messages for Active Contact from Backend API (never scroll outer page)
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = messagesScrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  const isNearBottom = useCallback(() => {
    const el = messagesScrollContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }, []);

  const loadMessages = async (contactId: string, isSilent = false) => {
    if (!contactId) return;
    if (!isSilent) setLoadingMessages(true);
    const shouldStickToBottom = !isSilent || isNearBottom();
    try {
      const res = await fetchChatMessagesApi(contactId);
      if (res && res.success && Array.isArray(res.data)) {
        const incoming = res.data;
        const latestIncomingId = incoming.length > 0 ? incoming[incoming.length - 1].id : null;
        const hasNewMessage = latestIncomingId !== null && latestIncomingId !== lastLoadedMsgIdRef.current;
        lastLoadedMsgIdRef.current = latestIncomingId;

        if (incoming.length > 0 && hasNewMessage) {
          const latestMsg = incoming[incoming.length - 1];
          setContacts(prev =>
            sortContactsByRecency(
              prev.map(c =>
                c.id === contactId
                  ? {
                      ...c,
                      lastMessage: latestMsg.text,
                      lastMessageTime: latestMsg.timestamp,
                      lastMessageAt: latestMsg.createdAt,
                      lastActivityAt: latestMsg.createdAt
                    }
                  : c
              )
            )
          );
        }

        setMessages(prev => {
          if (
            prev.length === incoming.length &&
            prev.every((m, idx) =>
              m.id === incoming[idx].id &&
              m.isRead === incoming[idx].isRead &&
              m.isPinned === incoming[idx].isPinned &&
              m.isStarred === incoming[idx].isStarred &&
              JSON.stringify(m.reactions || []) === JSON.stringify(incoming[idx].reactions || [])
            )
          ) {
            return prev;
          }
          return incoming;
        });

        if (typeof res.isContactOnline === 'boolean') {
          const onlineBool = Boolean(res.isContactOnline);
          setActiveContactOnlineOverride(prev =>
            prev[contactId] === onlineBool ? prev : { ...prev, [contactId]: onlineBool }
          );
        }

        // Mark contact unread count as 0 locally and notify header unread count badge immediately
        setContacts(prev => {
          const target = prev.find(c => c.id === contactId);
          if (!target || target.unreadCount === 0) return prev;
          return prev.map(c => (c.id === contactId ? { ...c, unreadCount: 0 } : c));
        });
        if (!isSilent || hasNewMessage) {
          window.dispatchEvent(new Event('chat_unread_updated'));
        }

        if ((!isSilent || hasNewMessage) && shouldStickToBottom && incoming.length > 0) {
          requestAnimationFrame(() => scrollToBottom(isSilent ? 'smooth' : 'auto'));
        }
      }
    } catch (err: any) {
      console.warn("Failed to load messages from backend:", err);
    } finally {
      if (!isSilent) setLoadingMessages(false);
    }
  };

  useEffect(() => {
    lastLoadedMsgIdRef.current = null;
    if (activeContact?.id) {
      loadMessages(activeContact.id);
    }
  }, [activeContact?.id]);

  // 4. Polling for live message delivery every 4 seconds + immediate refresh on call updates
  useEffect(() => {
    if (!activeContact?.id) return;
    const handleCallUpdated = () => {
      loadMessages(activeContact.id, true);
    };
    window.addEventListener('chat_call_updated', handleCallUpdated);
    const interval = setInterval(() => {
      loadMessages(activeContact.id, true);
    }, 4000);
    return () => {
      window.removeEventListener('chat_call_updated', handleCallUpdated);
      clearInterval(interval);
    };
  }, [activeContact?.id]);

  // 5. Periodic silent refresh of contacts every 15 seconds to keep presence/online status fresh across all contacts
  useEffect(() => {
    const handleMarkedAllRead = () => {
      setContacts(prev => prev.map(c => (c.unreadCount > 0 ? { ...c, unreadCount: 0 } : c)));
    };
    const handleGlobalCallUpdate = () => {
      loadContacts(selectedContactId, undefined, true);
    };
    window.addEventListener('chat_marked_all_read', handleMarkedAllRead);
    window.addEventListener('chat_call_updated', handleGlobalCallUpdate);
    const presenceInterval = setInterval(() => {
      loadContacts(selectedContactId, undefined, true);
    }, 15000);
    return () => {
      window.removeEventListener('chat_marked_all_read', handleMarkedAllRead);
      window.removeEventListener('chat_call_updated', handleGlobalCallUpdate);
      clearInterval(presenceInterval);
    };
  }, [selectedContactId, selectedClassFilter]);

  // Scroll inner messages list when switching active contact
  const chatBottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (messages.length > 0) {
      requestAnimationFrame(() => scrollToBottom('auto'));
    }
  }, [selectedContactId, scrollToBottom]);

  // Helper to extract official Student ID number (e.g. STU-2026-0120) instead of admission number (ADM-2026-0120)
  const getDisplayStudentId = (contact: ChatContact): string => {
    // 1. Dedicated studentId starting with STU-
    if (contact.studentId && contact.studentId.trim() && !contact.studentId.toUpperCase().startsWith('ADM-')) {
      const clean = contact.studentId.trim();
      return clean.toUpperCase().startsWith('STU-') ? clean : `STU-${clean}`;
    }

    // 2. Check rollNo if formatted as STU-
    if (contact.rollNo && contact.rollNo.trim()) {
      const cleanRoll = contact.rollNo.trim();
      if (cleanRoll.toUpperCase().startsWith('STU-')) {
        return cleanRoll;
      }
    }

    // 3. Find in DataContext students
    if (Array.isArray(students) && students.length > 0) {
      const matched = students.find((s: any) =>
        (contact.admissionNo && (s.admissionNo === contact.admissionNo || s.admissionNumber === contact.admissionNo)) ||
        (contact.id && (String(s.id) === contact.id || `STU-${s.id}` === contact.id || String((s as any).studentId) === contact.id || `STU-${(s as any).studentId}` === contact.id)) ||
        (`${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase() === contact.name.trim().toLowerCase())
      );
      if (matched) {
        const candidates = [
          matched.rollNo,
          (matched as any).rollNumber,
          matched.studentId,
          (matched as any).student_id,
        ];
        for (const c of candidates) {
          if (typeof c === 'string' && c.toUpperCase().startsWith('STU-')) {
            return c.trim();
          }
        }
      }
    }

    // 4. Derive official Student ID from admission number (e.g. ADM-2026-0120 -> STU-2026-0120)
    if (contact.admissionNo && /^ADM-/i.test(contact.admissionNo.trim())) {
      return contact.admissionNo.trim().replace(/^ADM-/i, 'STU-');
    }

    // 5. Fallback to contact.id if it starts with STU-
    if (contact.id && contact.id.startsWith('STU-')) {
      return contact.id;
    }

    if (contact.rollNo && contact.rollNo.trim()) {
      return `STU-${contact.rollNo.trim()}`;
    }

    return contact.id ? (contact.id.startsWith('STU-') ? contact.id : `STU-${contact.id}`) : '';
  };

  // Helper to extract official Staff ID number (e.g. TCH-2026-001 or NTS-2026-001) for teaching & non-teaching staff
  const getDisplayStaffId = (contact: ChatContact): string => {
    // 1. Direct employeeId / empId from contact payload
    if (contact.employeeId && contact.employeeId.trim()) {
      return contact.employeeId.trim();
    }
    if ((contact as any).empId && String((contact as any).empId).trim()) {
      return String((contact as any).empId).trim();
    }

    // 2. Look up in DataContext staff
    if (Array.isArray(staff) && staff.length > 0) {
      const contactNumId = contact.id.replace(/\D/g, '');
      const matched = staff.find((s: any) =>
        (contact.id && (String(s.id) === contact.id || `TEA-${s.id}` === contact.id || String(s.staffId) === contact.id || (contactNumId && String(s.id) === contactNumId))) ||
        (contact.email && s.email && s.email.toLowerCase() === contact.email.toLowerCase()) ||
        (`${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase() === contact.name.trim().toLowerCase())
      );
      if (matched) {
        const idVal = matched.empId || (matched as any).employeeId || (matched as any).employee_id;
        if (idVal && String(idVal).trim()) return String(idVal).trim();
      }
    }

    // 3. Fallback based on staff category and ID
    if (contact.id && contact.id.startsWith('TEA-')) {
      const num = contact.id.replace('TEA-', '');
      const isNonTeaching = contact.staffCategory?.toLowerCase().includes('non-teaching');
      return isNonTeaching ? `NTS-${num}` : `TCH-${num}`;
    }

    return contact.id || '';
  };

  // Filtered Contacts List with Category, Class Filters & Recent Chat/Call Top Sorting
  const filteredContacts = useMemo(() => {
    const filtered = contacts.filter(c => {
      // Teaching Staff filter
      if (contactFilter === 'teaching') {
        if (c.role !== 'teacher') return false;
        const isNonTeaching = c.staffCategory && c.staffCategory.toLowerCase().includes('non-teaching');
        if (isNonTeaching) return false;
      }
      // Non-Teaching Staff filter
      if (contactFilter === 'non-teaching') {
        if (c.role !== 'teacher') return false;
        const isNonTeaching = c.staffCategory && c.staffCategory.toLowerCase().includes('non-teaching');
        if (!isNonTeaching) return false;
      }
      if (contactFilter === 'students' && c.role !== 'student') return false;
      if (contactFilter === 'parents' && c.role !== 'parent') return false;

      // Filter by class (for students and parents)
      if (selectedClassFilter !== 'all') {
        if (c.role === 'student' || c.role === 'parent') {
          if (!c.className || !c.className.toLowerCase().includes(selectedClassFilter.toLowerCase())) {
            return false;
          }
        } else if (c.role === 'teacher' && contactFilter !== 'teaching' && contactFilter !== 'non-teaching') {
          // Under 'All', when a specific class is chosen, focus on that class's students & parents
          return false;
        }
      }

      if (contactSearch.trim()) {
        const q = contactSearch.toLowerCase();
        const stuId = getDisplayStudentId(c).toLowerCase();
        const staffId = getDisplayStaffId(c).toLowerCase();
        return (
          c.name.toLowerCase().includes(q) || 
          (c.subject && c.subject.toLowerCase().includes(q)) ||
          (c.className && c.className.toLowerCase().includes(q)) ||
          (c.designation && c.designation.toLowerCase().includes(q)) ||
          (c.staffCategory && c.staffCategory.toLowerCase().includes(q)) ||
          (c.department && c.department.toLowerCase().includes(q)) ||
          (c.admissionNo && c.admissionNo.toLowerCase().includes(q)) ||
          (c.studentId && c.studentId.toLowerCase().includes(q)) ||
          (c.employeeId && c.employeeId.toLowerCase().includes(q)) ||
          (c.rollNo && c.rollNo.toLowerCase().includes(q)) ||
          (c.id && c.id.toLowerCase().includes(q)) ||
          stuId.includes(q) ||
          staffId.includes(q)
        );
      }
      return true;
    });
    return sortContactsByRecency(filtered);
  }, [contacts, contactFilter, contactSearch, selectedClassFilter]);

  // Send Direct Message via Backend API (with smooth optimistic UI)
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || !activeContact || isSending) return;

    const replyHeader = replyingToMessage
      ? `⟦Reply to ${replyingToMessage.senderName}: "${parseReplyContent(replyingToMessage.text).body.slice(0, 50).replace(/\n/g, ' ')}"⟧\n`
      : '';
    const textToSend = `${replyHeader}${inputText.trim()}`;
    const tempId = -Date.now();
    const optimisticMsg: ChatMessage = {
      id: tempId,
      senderId: currentUserId,
      senderName: currentUserName,
      senderRole: safeRole,
      receiverId: activeContact.id,
      receiverName: activeContact.name,
      receiverRole: activeContact.role,
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: new Date().toISOString(),
      isRead: false,
      isOutgoing: true
    };

    setMessages(prev => [...prev, optimisticMsg]);
    setInputText('');
    setShowEmojiPicker(false);
    setReplyingToMessage(null);
    setIsSending(true);
    requestAnimationFrame(() => {
      scrollToBottom('smooth');
      composeInputRef.current?.focus();
    });

    try {
      const res = await sendChatMessageApi({
        receiverId: activeContact.id,
        receiverName: activeContact.name,
        receiverRole: activeContact.role,
        messageText: textToSend
      });

      if (res && res.success && res.data) {
        setMessages(prev => prev.map(m => (m.id === tempId ? res.data : m)));

        // Update last message preview & timestamp in contacts list (backend-persisted order)
        setContacts(prev =>
          sortContactsByRecency(
            prev.map(c =>
              c.id === activeContact.id
                ? {
                    ...c,
                    lastMessage: textToSend,
                    lastMessageTime: res.data.timestamp,
                    lastMessageAt: res.data.createdAt,
                    lastActivityAt: res.data.createdAt
                  }
                : c
            )
          )
        );
      } else {
        setMessages(prev => prev.filter(m => m.id !== tempId));
      }
    } catch (err: any) {
      setMessages(prev => prev.filter(m => m.id !== tempId));
      setInputText(inputText.trim());
      const msg = err?.response?.data?.message || err?.message || 'Failed to send message.';
      addToast('error', 'Message Delivery Failed', msg);
    } finally {
      setIsSending(false);
      requestAnimationFrame(() => composeInputRef.current?.focus());
    }
  };

  // Launch Direct In-App Voice Call (or add user to ongoing call like WhatsApp)
  const handleLaunchInstantVoiceCall = async () => {
    if (!activeContact) return;
    if (isInCall) {
      await addParticipantToCall(activeContact);
      return;
    }
    const chatMessage = await startDirectCall(activeContact, 'audio');
    if (chatMessage) {
      setMessages(prev => (prev.some(m => m.id === chatMessage.id) ? prev : [...prev, chatMessage]));
    }
  };

  // Launch Direct In-App Video Call (or add user to ongoing call like WhatsApp)
  const handleLaunchInstantVideoCall = async () => {
    if (!activeContact) return;
    if (isInCall) {
      await addParticipantToCall(activeContact);
      return;
    }
    const chatMessage = await startDirectCall(activeContact, 'video');
    if (chatMessage) {
      setMessages(prev => (prev.some(m => m.id === chatMessage.id) ? prev : [...prev, chatMessage]));
    }
  };

  // Delete Conversation (Clear all messages with contact in database)
  const handleDeleteConversation = async () => {
    const target = contactToDelete || activeContact;
    if (!target?.id) return;
    setIsDeletingConversation(true);
    try {
      await deleteConversationApi(target.id);

      if (activeContact?.id === target.id) {
        setMessages([]);
      }

      setContacts(prev => prev.map(c => {
        if (c.id === target.id) {
          return {
            ...c,
            lastMessage: undefined,
            lastMessageTime: undefined,
            unreadCount: 0
          };
        }
        return c;
      }));

      window.dispatchEvent(new Event('chat_unread_updated'));
      setIsDeleteDialogOpen(false);
      setContactToDelete(null);
      addToast('success', 'Conversation Deleted', `All messages with ${target.name} have been cleared.`);
    } catch (err: any) {
      addToast('error', 'Delete Failed', err?.message || 'Could not delete conversation.');
    } finally {
      setIsDeletingConversation(false);
    }
  };

  // Helper to parse quoted reply content if formatted in message
  const parseReplyContent = (rawText: string) => {
    if (!rawText) return { isReply: false, replyTo: '', replySnippet: '', body: '' };
    const match = rawText.match(/^⟦Reply to (.*?): "(.*?)"⟧\n([\s\S]*)$/);
    if (match) {
      return {
        isReply: true,
        replyTo: match[1],
        replySnippet: match[2],
        body: match[3]
      };
    }
    return { isReply: false, replyTo: '', replySnippet: '', body: rawText };
  };

  // Pinned messages for active contact (database-backed)
  const pinnedMessages = useMemo(() => {
    return messages.filter(m => Boolean(m.isPinned));
  }, [messages]);

  // Reset selection mode, menu & reply state if contact changes
  useEffect(() => {
    setIsSelectionMode(false);
    setSelectedMessageIds(new Set());
    setOpenMenuMessageId(null);
    setReplyingToMessage(null);
  }, [selectedContactId]);

  // 1. Reply
  const handleInitiateReply = (msg: ChatMessage) => {
    setReplyingToMessage(msg);
    setOpenMenuMessageId(null);
    requestAnimationFrame(() => composeInputRef.current?.focus());
  };

  // 2. Copy
  const handleCopyMessage = (msg: ChatMessage) => {
    const { body } = parseReplyContent(msg.text);
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(body);
      addToast('success', 'Copied to Clipboard', 'Message text copied.');
    }
    setOpenMenuMessageId(null);
  };

  // 3. Pin Toggle (DB-persisted)
  const handleTogglePin = async (msgId: number) => {
    setOpenMenuMessageId(null);
    setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, isPinned: !m.isPinned } : m)));
    try {
      const res = await togglePinChatMessageApi(msgId);
      if (res?.success) {
        setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, isPinned: res.isPinned } : m)));
        addToast(res.isPinned ? 'success' : 'info', res.isPinned ? 'Message Pinned' : 'Message Unpinned', res.isPinned ? 'Message pinned to top of conversation.' : 'Message unpinned.');
      }
    } catch {
      setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, isPinned: !m.isPinned } : m)));
      addToast('error', 'Action Failed', 'Could not update pin status.');
    }
  };

  // 4. Star Toggle (DB-persisted)
  const handleToggleStar = async (msgId: number) => {
    setOpenMenuMessageId(null);
    setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, isStarred: !m.isStarred } : m)));
    try {
      const res = await toggleStarChatMessageApi(msgId);
      if (res?.success) {
        setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, isStarred: res.isStarred } : m)));
        addToast(res.isStarred ? 'success' : 'info', res.isStarred ? 'Message Starred' : 'Message Unstarred', res.isStarred ? 'Added to starred messages.' : 'Removed from starred messages.');
      }
    } catch {
      setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, isStarred: !m.isStarred } : m)));
      addToast('error', 'Action Failed', 'Could not update star status.');
    }
  };

  // 5. Select from Menu
  const handleSelectMessageFromMenu = (msgId: number) => {
    setIsSelectionMode(true);
    setSelectedMessageIds(new Set([msgId]));
    setOpenMenuMessageId(null);
  };

  // 6. Toggle Reaction (DB-persisted)
  const handleToggleReaction = async (msgId: number, emoji: string) => {
    setOpenMenuMessageId(null);
    const previousMsg = messages.find(m => m.id === msgId);
    setMessages(prev => prev.map(m => {
      if (m.id !== msgId) return m;
      const current = m.reactions || [];
      const next = current.includes(emoji) ? current.filter(e => e !== emoji) : [...current, emoji];
      return { ...m, reactions: next };
    }));
    try {
      const res = await toggleReactChatMessageApi(msgId, emoji);
      if (res?.success && Array.isArray(res.reactions)) {
        setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, reactions: res.reactions } : m)));
      }
    } catch {
      if (previousMsg) {
        setMessages(prev => prev.map(m => (m.id === msgId ? previousMsg : m)));
      }
      addToast('error', 'Reaction Failed', 'Could not save reaction.');
    }
  };

  // 7. Execute Forward Message to Selected Contact
  const handleExecuteForward = async (targetContact: ChatContact) => {
    if (!forwardingMessage) return;
    setIsForwarding(true);
    try {
      const { body } = parseReplyContent(forwardingMessage.text);
      const forwardPayload = `[Forwarded]:\n${body}`;
      await sendChatMessageApi({
        receiverId: targetContact.id,
        receiverName: targetContact.name,
        receiverRole: targetContact.role,
        messageText: forwardPayload
      });
      addToast('success', 'Message Forwarded', `Message forwarded to ${targetContact.name}.`);
      setForwardingMessage(null);
      setForwardSearch('');
      if (targetContact.id === activeContact?.id) {
        loadMessages(targetContact.id, true);
      }
    } catch (err: any) {
      addToast('error', 'Forward Failed', 'Could not forward message.');
    } finally {
      setIsForwarding(false);
    }
  };

  // Toggle selection for a single message
  const toggleSelectMessage = (msgId: number) => {
    setSelectedMessageIds(prev => {
      const next = new Set(prev);
      if (next.has(msgId)) {
        next.delete(msgId);
      } else {
        next.add(msgId);
      }
      return next;
    });
  };

  // Toggle Select All / Deselect All messages
  const toggleSelectAllMessages = () => {
    if (selectedMessageIds.size === messages.length) {
      setSelectedMessageIds(new Set());
    } else {
      setSelectedMessageIds(new Set(messages.map(m => m.id)));
    }
  };

  // Delete Selected Messages (database-backed)
  const handleDeleteSelectedMessages = async () => {
    if (selectedMessageIds.size === 0) return;
    const idsToDelete = Array.from(selectedMessageIds);
    setIsDeletingSelected(true);
    try {
      await deleteSpecificMessagesApi(idsToDelete);

      const remaining = messages.filter(m => !selectedMessageIds.has(m.id));
      setMessages(remaining);

      if (activeContact) {
        const lastRemaining = remaining[remaining.length - 1];
        setContacts(prev => prev.map(c =>
          c.id === activeContact.id
            ? {
                ...c,
                lastMessage: lastRemaining ? lastRemaining.text : undefined,
                lastMessageTime: lastRemaining ? lastRemaining.timestamp : undefined
              }
            : c
        ));
      }

      window.dispatchEvent(new Event('chat_unread_updated'));
      addToast('success', 'Messages Deleted', `${idsToDelete.length} ${idsToDelete.length === 1 ? 'message' : 'messages'} removed successfully.`);
      setSelectedMessageIds(new Set());
      setIsSelectionMode(false);
    } catch (err: any) {
      addToast('error', 'Delete Failed', err?.message || 'Failed to delete selected messages.');
    } finally {
      setIsDeletingSelected(false);
    }
  };

  // Delete a single message directly (database-backed)
  const handleDeleteSingleMessage = async (msgId: number) => {
    try {
      await deleteSpecificMessagesApi([msgId]);

      const remaining = messages.filter(m => m.id !== msgId);
      setMessages(remaining);

      if (activeContact) {
        const lastRemaining = remaining[remaining.length - 1];
        setContacts(prev => prev.map(c =>
          c.id === activeContact.id
            ? {
                ...c,
                lastMessage: lastRemaining ? lastRemaining.text : undefined,
                lastMessageTime: lastRemaining ? lastRemaining.timestamp : undefined
              }
            : c
        ));
      }

      window.dispatchEvent(new Event('chat_unread_updated'));
      addToast('success', 'Message Deleted', 'Message removed from conversation.');
    } catch (err: any) {
      addToast('error', 'Delete Failed', err?.message || 'Failed to delete message.');
    }
  };

  // 5. In-Chat Formal Meeting Scheduler Modal (Connected to backend meetings)
  const getLocalDateTimeDefaults = (offsetMinutes = 15) => {
    const start = new Date(Date.now() + offsetMinutes * 60000);
    const end = new Date(start.getTime() + 30 * 60000);
    const fmtDate = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const fmtTime = (d: Date) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return {
      todayDate: fmtDate(new Date()),
      nowTime: fmtTime(new Date()),
      date: fmtDate(start),
      startTime: fmtTime(start),
      endTime: fmtTime(end)
    };
  };

  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(() => getLocalDateTimeDefaults().date);
  const [meetingStartTime, setMeetingStartTime] = useState(() => getLocalDateTimeDefaults().startTime);
  const [meetingEndTime, setMeetingEndTime] = useState(() => getLocalDateTimeDefaults().endTime);
  const [meetingMode, setMeetingMode] = useState<'Online' | 'In-Person'>('Online');
  const [meetingRoomVenue, setMeetingRoomVenue] = useState('');
  const [meetingAgenda, setMeetingAgenda] = useState('');

  const openScheduleMeetingModal = () => {
    if (!activeContact) return;
    const defaults = getLocalDateTimeDefaults(15);
    const defaultTopic = safeRole === 'student' 
      ? (activeContact.role === 'teacher' ? `Academic Doubt Session with ${activeContact.name}` : `Peer Study Group with ${activeContact.name}`)
      : safeRole === 'parent'
      ? `Parent-Teacher Conference with ${activeContact.name}`
      : `Meeting with ${activeContact.name}`;
    setMeetingTitle(defaultTopic);
    setMeetingDate(defaults.date);
    setMeetingStartTime(defaults.startTime);
    setMeetingEndTime(defaults.endTime);
    setIsMeetingModalOpen(true);
  };

  const handleConfirmMeetingSchedule = async () => {
    if (!meetingTitle.trim() || !activeContact) {
      addToast('warning', 'Title Required', 'Please enter a title or topic for the meeting.');
      return;
    }

    const { todayDate, nowTime } = getLocalDateTimeDefaults(0);
    if (!meetingDate || meetingDate < todayDate) {
      addToast('error', 'Past Date Blocked', 'You cannot schedule a meeting on a past date.');
      return;
    }
    if (!meetingStartTime || (meetingDate === todayDate && meetingStartTime < nowTime)) {
      addToast('error', 'Past Time Blocked', 'You cannot schedule a meeting in a past time. Please select a current or upcoming time.');
      return;
    }

    const [sh, sm] = meetingStartTime.split(':').map(Number);
    const endDt = new Date();
    endDt.setHours(sh, sm + 30, 0, 0);
    const computedEndTime = `${String(endDt.getHours()).padStart(2, '0')}:${String(endDt.getMinutes()).padStart(2, '0')}`;

    const videoUrl = meetingMode === 'Online' 
      ? `https://meet.jit.si/SMS-Meet-${Date.now().toString(36)}`
      : undefined;

    const isNonTeachingParticipant =
      activeContact.role === 'teacher' &&
      (activeContact.staffCategory?.toLowerCase().includes('non-teaching') || false);
    const resolvedParticipantType =
      activeContact.role === 'admin'
        ? 'Admin'
        : isNonTeachingParticipant
        ? 'Non-Teaching Staff'
        : activeContact.role === 'teacher'
        ? 'Teaching Staff'
        : activeContact.role === 'student'
        ? 'Student'
        : 'Parent';
    const resolvedOrganizerRole =
      safeRole === 'student'
        ? 'Student'
        : safeRole === 'parent'
        ? 'Parent'
        : safeRole.includes('admin') || safeRole.includes('principal')
        ? 'Admin'
        : 'Teacher';

    try {
      // 1. Post to Backend Meetings API
      await scheduleMeetingApi({
        meetingAudience: 'Individual Meeting',
        participantType: resolvedParticipantType,
        participantName: activeContact.name,
        participantPhone: activeContact.phone || '',
        wardStudentName: activeContact.role === 'student' ? activeContact.name : undefined,
        wardAdmissionNo: activeContact.admissionNo,
        wardClass: activeContact.className,
        meetingTitle: meetingTitle.trim(),
        agenda: meetingAgenda || `Scheduled via Direct Chat between ${currentUserName} and ${activeContact.name}`,
        meetingMode: meetingMode,
        meetingRoom: meetingMode === 'In-Person' ? meetingRoomVenue : undefined,
        onlineMeetingUrl: videoUrl,
        meetingDate: meetingDate,
        startTime: meetingStartTime,
        endTime: computedEndTime || meetingEndTime,
        meetingStatus: 'SCHEDULED',
        organizerName: currentUserName,
        organizerRole: resolvedOrganizerRole
      });

      // 2. Dispatch Invitation Message in Direct Chat stream
      const msgText = videoUrl 
        ? `I have scheduled an online meeting with you: "${meetingTitle.trim()}" on ${meetingDate} from ${meetingStartTime} to ${computedEndTime || meetingEndTime}.`
        : `I have scheduled an in-person meeting with you: "${meetingTitle.trim()}" on ${meetingDate} at ${meetingRoomVenue} (${meetingStartTime} - ${computedEndTime || meetingEndTime}).`;

      await sendChatMessageApi({
        receiverId: activeContact.id,
        receiverName: activeContact.name,
        receiverRole: activeContact.role,
        messageText: msgText,
        callType: videoUrl ? 'meeting' : undefined,
        callMeetingUrl: videoUrl
      });

      // Refresh messages and meetings list
      loadMessages(activeContact.id, true);
      refreshMeetings?.();

      setIsMeetingModalOpen(false);
      addToast('success', 'Meeting Scheduled', `Meeting invitation sent to ${activeContact.name} in Direct Chat and added to Meetings & Schedules.`);
    } catch (err: any) {
      addToast('error', 'Failed to Schedule Meeting', err?.message || 'Could not save meeting.');
    }
  };

  // Add Emoji to Input
  const handleAddEmoji = (emoji: string) => {
    setInputText(prev => prev + emoji);
  };

  // Notify FloatingQuickActionDock to hide on mobile while ChatView is active so it doesn't cover the Send button
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('chat_view_active', { detail: true }));
    return () => {
      window.dispatchEvent(new CustomEvent('chat_view_active', { detail: false }));
    };
  }, []);

  return (
    <div className="h-[calc(100dvh-225px)] sm:h-[calc(100dvh-195px)] lg:h-[calc(100vh-175px)] min-h-[260px] sm:min-h-[440px] lg:min-h-[500px] flex flex-col lg:flex-row rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden backdrop-blur-xl animate-in fade-in">
      
      {/* ========================================================================= */}
      {/* LEFT SIDEBAR: CONTACTS & CHAT DIRECTORY */}
      {/* ========================================================================= */}
      <div className={`${mobileShowThread ? 'hidden lg:flex' : 'flex'} w-full lg:w-80 xl:w-96 flex-1 lg:flex-none flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 shrink-0 min-h-0`}>
        
        {/* Header & Role Badge */}
        <div className="p-3 sm:p-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-500 to-sky-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">Direct Messages</h3>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                {safeRole === 'student' ? (
                  currentUserProfile?.className 
                    ? `Classmates (${currentUserProfile.className}${currentUserProfile.section ? `-${currentUserProfile.section}` : ''}) & Teachers`
                    : 'Classmates & Teachers'
                ) : safeRole === 'parent' ? (
                  'Ward Teachers & Faculty'
                ) : (
                  'Students, Parents & Faculty'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => loadContacts()}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
              title="Refresh Contacts"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Student Policy Notice Badge */}
        {safeRole === 'student' && (
          <div className="px-4 py-2 bg-sky-50/80 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex items-center gap-2 text-[11px] text-sky-800 dark:text-sky-300 font-medium">
            <ShieldCheck className="w-4 h-4 text-sky-500 shrink-0" />
            <span>You can message peers in your enrolled class and any school teacher.</span>
          </div>
        )}

        {/* Search Bar */}
        <div className="p-3 border-b border-slate-200/60 dark:border-slate-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-skip-global-validation="true"
              placeholder="Search"
              value={contactSearch}
              onChange={e => setContactSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>

          {/* Filters Bar: Role/Category Dropdown & Class Dropdown */}
          <div className="mt-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2">
            {/* Category / Role Filter Dropdown */}
            <div className="relative flex-1 min-w-[115px]">
              <Users className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <select
                value={contactFilter}
                onChange={(e) => {
                  const newFilter = e.target.value as any;
                  setContactFilter(newFilter);
                  if (newFilter !== 'students' && newFilter !== 'parents' && selectedClassFilter !== 'all') {
                    setSelectedClassFilter('all');
                    loadContacts(selectedContactId, 'all');
                  }
                }}
                className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 appearance-none cursor-pointer transition-all hover:bg-slate-200/70 dark:hover:bg-slate-700/70 truncate"
              >
                <option value="all">All</option>
                <option value="teaching">Teaching</option>
                <option value="non-teaching">Non-Teaching</option>
                <option value="students">{safeRole === 'student' ? 'Classmates' : 'Students'}</option>
                {safeRole !== 'student' && <option value="parents">Parents</option>}
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            {/* Dynamic Class Filter Bar: Available ONLY when Student or Parent is selected in dropdown */}
            {safeRole !== 'student' && (contactFilter === 'students' || contactFilter === 'parents') && (
              <div className="relative flex-1 min-w-[115px]">
                <GraduationCap className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <select
                  value={selectedClassFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedClassFilter(val);
                    loadContacts(selectedContactId, val);
                  }}
                  className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 appearance-none cursor-pointer transition-all hover:bg-slate-200/70 dark:hover:bg-slate-700/70 truncate"
                >
                  <option value="all">All Classes</option>
                  {availableClasses.map(cls => (
                    <option key={cls} value={cls}>{cls}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            )}

            {/* Clear Button if any filter is active */}
            {(contactFilter !== 'all' || (safeRole !== 'student' && selectedClassFilter !== 'all')) && (
              <button
                onClick={() => {
                  setContactFilter('all');
                  if (safeRole !== 'student') {
                    setSelectedClassFilter('all');
                    loadContacts(selectedContactId, 'all');
                  }
                }}
                className="px-2 py-1.5 text-[10px] font-extrabold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 rounded-xl hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors shrink-0 border border-sky-200/60 dark:border-sky-800/60"
                title="Reset Filters"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Contacts Scrollable List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 p-2 space-y-1">
          {loadingContacts ? (
            <div className="p-8 min-h-[200px] text-center text-slate-400 flex flex-col items-center justify-center gap-2">
              <LoadingSpinner size="sm" text="Loading..." />
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="p-8 text-center text-slate-400 space-y-1.5">
              <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">No contacts found</p>
              <p className="text-[11px] text-slate-400">
                {selectedClassFilter !== 'all' 
                  ? `No contacts found in ${selectedClassFilter}.` 
                  : (safeRole === 'student' ? 'No peers found matching your enrolled class.' : 'Try adjusting your search criteria.')}
              </p>
            </div>
          ) : (
            filteredContacts.map((contact) => {
              const isSelected = contact.id === selectedContactId;
              const isAdminContact = contact.role === 'admin';
              const isTeacherContact = contact.role === 'teacher';
              const isStudentContact = contact.role === 'student';
              const isNonTeachingContact = isTeacherContact && (contact.staffCategory?.toLowerCase().includes('non-teaching') || false);

              return (
                <div
                  key={contact.id}
                  onClick={() => {
                    setSelectedContactId(contact.id);
                    setMobileShowThread(true);
                  }}
                  className={`group p-3 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-all duration-200 border ${
                    isSelected
                      ? 'bg-white dark:bg-slate-900 border-sky-300 dark:border-sky-800 shadow-sm'
                      : 'border-transparent hover:bg-white/80 dark:hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Avatar */}
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xs font-extrabold text-white shadow-xs bg-gradient-to-tr from-sky-500 to-sky-600">
                        {contact.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                      </div>
                      {Boolean(resolveContactOnline(contact)) && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" title="Online" />
                      )}
                    </div>

                    {/* Contact Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <h4 className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {contact.name}
                        </h4>
                        {contact.lastMessageTime && (
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            {contact.lastMessageTime}
                          </span>
                        )}
                      </div>

                      {/* Student ID displayed below student name in small font */}
                      {isStudentContact && (
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 -mt-0.5 mb-1 flex items-center gap-1 truncate">
                          <span className="font-semibold text-slate-400 dark:text-slate-500">ID:</span>
                          <span className="font-bold text-sky-600 dark:text-sky-400">
                            {getDisplayStudentId(contact) || contact.id}
                          </span>
                        </div>
                      )}

                      {/* Employee ID displayed below staff/admin name */}
                      {(isTeacherContact || isAdminContact) && (
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 -mt-0.5 mb-1 flex items-center gap-1 truncate">
                          <span className={`font-bold ${
                            isAdminContact
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : isNonTeachingContact
                              ? 'text-purple-600 dark:text-purple-400'
                              : 'text-sky-600 dark:text-sky-400'
                          }`}>
                            {getDisplayStaffId(contact) || contact.employeeId || contact.id}
                          </span>
                        </div>
                      )}

                      {!isStudentContact && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-1.5 py-0.2 rounded-md text-[9px] font-black uppercase tracking-wider ${
                            isAdminContact
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80'
                              : isNonTeachingContact
                              ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/80'
                              : isTeacherContact
                              ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80'
                          }`}>
                            {isAdminContact ? 'Admin' : isNonTeachingContact ? 'Non-Teaching' : isTeacherContact ? 'Teaching' : 'Parent'}
                          </span>

                          {(isTeacherContact || isAdminContact) && (contact.department || contact.subject) && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate max-w-[140px]">
                              {contact.department || contact.subject}
                            </span>
                          )}
                          {contact.className && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                              {contact.className}{contact.section ? `-${contact.section}` : ''}
                            </span>
                          )}
                        </div>
                      )}

                      {contact.lastMessage && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
                          {contact.lastMessage}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {contact.unreadCount > 0 && (
                      <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
                        {contact.unreadCount}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isInCall) {
                          void addParticipantToCall(contact);
                        } else {
                          void startDirectCall(contact, 'audio');
                        }
                      }}
                      className="opacity-85 sm:opacity-0 sm:group-hover:opacity-100 p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-all cursor-pointer"
                      title={isInCall ? `Add ${contact.name} to active call` : `Voice call ${contact.name}`}
                    >
                      {isInCall ? <UserPlus className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
                    </button>
                    {!isInCall && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void startDirectCall(contact, 'video');
                        }}
                        className="opacity-85 sm:opacity-0 sm:group-hover:opacity-100 p-1.5 rounded-lg text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-all cursor-pointer"
                        title={`Video call ${contact.name}`}
                      >
                        <Video className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setContactToDelete(contact);
                        setIsDeleteDialogOpen(true);
                      }}
                      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all cursor-pointer"
                      title={`Delete conversation with ${contact.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RIGHT MAIN CHAT AREA */}
      {/* ========================================================================= */}
      <div className={`${mobileShowThread ? 'flex' : 'hidden lg:flex'} flex-1 flex-col bg-white dark:bg-slate-900 min-w-0 min-h-0`}>
        
        {activeContact ? (
          <div key={activeContact.id} className="flex-1 flex flex-col min-h-0 animate-in fade-in duration-150">
            {/* Chat Top Banner */}
            <div className="p-2.5 sm:p-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  className="lg:hidden p-1.5 -ml-1 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  title="Back to Contacts"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div className="relative shrink-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-xs font-black text-white shadow-xs bg-gradient-to-tr from-sky-500 to-sky-600">
                    {activeContact.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                  </div>
                  {Boolean(isActiveContactOnline) && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" title="Online" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                    <h3 className="text-[13px] sm:text-sm font-extrabold text-slate-900 dark:text-white truncate max-w-full">
                      {activeContact.name}
                    </h3>
                    {activeContact.role !== 'student' && (
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border shrink-0 ${
                        activeContact.role === 'admin'
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                          : activeContact.role === 'teacher' && activeContact.staffCategory?.toLowerCase().includes('non-teaching')
                          ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                          : activeContact.role === 'teacher'
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      }`}>
                        {activeContact.role === 'admin'
                          ? 'Admin'
                          : activeContact.role === 'teacher' && activeContact.staffCategory?.toLowerCase().includes('non-teaching')
                          ? 'Non-Teaching Staff'
                          : activeContact.role === 'teacher'
                          ? 'Teaching Staff'
                          : 'Parent'}
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-snug mt-0.5 break-words">
                    {(() => {
                      const details: string[] = [];
                      if (activeContact.role === 'teacher' || activeContact.role === 'admin') {
                        const empId = getDisplayStaffId(activeContact) || activeContact.employeeId || activeContact.id;
                        if (empId) {
                          details.push(empId);
                        }
                        const dept = activeContact.department || activeContact.subject;
                        if (dept) {
                          details.push(dept);
                        }
                      } else if (activeContact.role === 'student') {
                        details.push(`ID: ${getDisplayStudentId(activeContact) || activeContact.id}`);
                      } else {
                        if (activeContact.className) {
                          const rawClass = activeContact.className.trim();
                          const cleanClass = rawClass.toLowerCase().startsWith('class')
                            ? rawClass
                            : `Class ${rawClass}`;
                          const sec = activeContact.section ? `-${activeContact.section}` : '';
                          details.push(`${cleanClass}${sec}`);
                        }
                        if (activeContact.admissionNo) {
                          details.push(`Adm: ${activeContact.admissionNo}`);
                        }
                      }
                      return details.join(' • ');
                    })()}
                  </p>
                </div>
              </div>

              {/* Quick Actions in Header */}
              <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 sm:border-t-0 sm:pt-0 sm:flex sm:items-center sm:gap-2 shrink-0">
                <button
                  onClick={openScheduleMeetingModal}
                  className="h-8 px-2 sm:w-auto sm:px-3 sm:py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/25 text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95 shrink-0"
                  title="Schedule a formal meeting with this person"
                >
                  <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="sm:hidden truncate">Meeting</span>
                  <span className="hidden sm:inline">Schedule Meeting</span>
                </button>

                <button
                  onClick={handleLaunchInstantVoiceCall}
                  className="h-8 px-2 sm:w-8 sm:px-0 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-md shadow-emerald-500/20 transition-all cursor-pointer active:scale-95 shrink-0"
                  title="Start instant voice call"
                >
                  <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span className="sm:hidden truncate">Voice</span>
                </button>

                <button
                  onClick={handleLaunchInstantVideoCall}
                  className="h-8 px-2 sm:w-8 sm:px-0 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-md shadow-sky-500/20 transition-all cursor-pointer active:scale-95 shrink-0"
                  title="Start instant video call"
                >
                  <Video className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span className="sm:hidden truncate">Video</span>
                </button>
              </div>
            </div>

            {/* Messages Stream Area */}
            <div
              ref={messagesScrollContainerRef}
              className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 bg-slate-50/50 dark:bg-slate-950/30 scroll-smooth flex flex-col"
            >
              
              {/* Channel Header Banner */}
              <div className="flex items-center justify-center my-1 sm:my-2 shrink-0">
                <span className="px-3 py-1 rounded-2xl sm:rounded-full text-[10px] font-bold bg-slate-200/80 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 border border-slate-300/50 dark:border-slate-700/50 text-center max-w-full leading-snug">
                  Official School Communication Channel • Secure Database Persistence
                </span>
              </div>

              {/* Pinned Messages Banner */}
              {pinnedMessages.length > 0 && (
                <div className="sticky top-0 z-15 px-3.5 py-2 bg-amber-50/95 dark:bg-amber-950/80 border border-amber-200/90 dark:border-amber-900/60 rounded-2xl shadow-xs flex items-center justify-between gap-2.5 mb-2 backdrop-blur-xs animate-in fade-in">
                  <div className="flex items-center gap-2 min-w-0">
                    <Pin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-amber-500 shrink-0" />
                    <div className="text-xs text-amber-800 dark:text-amber-200 truncate">
                      <span className="font-extrabold mr-1">Pinned:</span>
                      {parseReplyContent(pinnedMessages[0].text).body}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTogglePin(pinnedMessages[0].id)}
                    className="text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200 underline shrink-0 cursor-pointer"
                  >
                    Unpin
                  </button>
                </div>
              )}

              {/* Sticky Selection Action Bar */}
              {isSelectionMode && (
                <div className="sticky top-0 z-20 px-2.5 sm:px-3.5 py-2 sm:py-2.5 bg-rose-50/95 dark:bg-rose-950/90 border border-rose-200 dark:border-rose-900/60 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-2 animate-in fade-in slide-in-from-top-2 backdrop-blur-xs mb-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleSelectAllMessages}
                      className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-rose-100 cursor-pointer"
                    >
                      {selectedMessageIds.size === messages.length && messages.length > 0 ? (
                        <>
                          <CheckSquare className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                          <span>Deselect All</span>
                        </>
                      ) : (
                        <>
                          <Square className="w-4 h-4 text-rose-500 dark:text-rose-400" />
                          <span>Select All ({messages.length})</span>
                        </>
                      )}
                    </button>
                    <span className="text-xs text-rose-600/80 dark:text-rose-400 font-semibold border-l border-rose-200 dark:border-rose-800 pl-2">
                      <strong className="font-extrabold text-rose-700 dark:text-rose-300">{selectedMessageIds.size}</strong> selected
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectionMode(false);
                        setSelectedMessageIds(new Set());
                      }}
                      className="px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-rose-100/70 dark:hover:bg-rose-900/50 rounded-xl transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={selectedMessageIds.size === 0 || isDeletingSelected}
                      onClick={handleDeleteSelectedMessages}
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow-sm flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                    >
                      {isDeletingSelected ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Deleting...</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="sm:hidden">Delete ({selectedMessageIds.size})</span>
                          <span className="hidden sm:inline">Delete Selected ({selectedMessageIds.size})</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {loadingMessages ? (
                <div className="p-6 sm:p-8 min-h-[180px] sm:min-h-[240px] my-auto text-center text-slate-400 flex flex-col items-center justify-center gap-2">
                  <LoadingSpinner size="sm" text="Loading..." />
                </div>
              ) : messages.length === 0 ? (
                <div className="p-5 sm:p-12 my-auto text-center text-slate-400 space-y-2 animate-in fade-in duration-200">
                  <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-900 flex items-center justify-center mx-auto">
                    <MessageSquare className="w-6 h-6 text-sky-500" />
                  </div>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">No messages yet with {activeContact.name}</p>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                    {safeRole === 'student' && activeContact.role === 'teacher'
                      ? 'Ask your teacher a doubt or question regarding today\'s topics.'
                      : safeRole === 'student'
                      ? 'Send a message to your classmate for homework discussion or study sync.'
                      : `Start a direct conversation with ${activeContact.name}.`}
                  </p>
                </div>
              ) : (
                messages.map((msg, msgIndex) => {
                  const isMine = msg.isOutgoing || (Boolean(currentUserId) && msg.senderId === currentUserId);
                  const isSelected = selectedMessageIds.has(msg.id);
                  const isStarred = Boolean(msg.isStarred);
                  const isPinned = Boolean(msg.isPinned);
                  const reactions = msg.reactions || [];
                  const { isReply, replyTo, replySnippet, body } = parseReplyContent(msg.text);
                  const isMenuOpen = openMenuMessageId === msg.id;

                  const getDateLabel = (iso?: string) => {
                    if (!iso) return '';
                    const d = new Date(iso);
                    if (isNaN(d.getTime())) return '';
                    const today = new Date();
                    const yesterday = new Date();
                    yesterday.setDate(today.getDate() - 1);
                    if (d.toDateString() === today.toDateString()) return 'Today';
                    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
                    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
                  };
                  const currentDateLabel = getDateLabel(msg.createdAt);
                  const prevDateLabel = msgIndex > 0 ? getDateLabel(messages[msgIndex - 1].createdAt) : '';
                  const showDateDivider = Boolean(currentDateLabel && currentDateLabel !== prevDateLabel);

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="flex items-center justify-center my-2">
                          <span className="px-3 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/70 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400">
                            {currentDateLabel}
                          </span>
                        </div>
                      )}
                    <div
                      onClick={() => {
                        if (isSelectionMode) {
                          toggleSelectMessage(msg.id);
                        }
                      }}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} group relative animate-in fade-in slide-in-from-bottom-1 duration-150 ${
                        isSelectionMode ? 'cursor-pointer select-none' : ''
                      }`}
                    >
                      <div className={`flex items-end gap-2 max-w-[88%] sm:max-w-[75%] min-w-0 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                        {/* Checkbox for selection mode */}
                        {isSelectionMode && (
                          <div 
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectMessage(msg.id);
                            }}
                            className="self-center p-1 rounded-lg hover:bg-rose-100/50 dark:hover:bg-rose-900/40 cursor-pointer shrink-0 transition-colors"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 dark:text-slate-500 hover:text-rose-500" />
                            )}
                          </div>
                        )}

                        {!isMine && (
                          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-sky-500 to-sky-600 flex items-center justify-center text-xs font-bold text-white shadow-xs shrink-0 mb-1">
                            {msg.senderName.charAt(0)}
                          </div>
                        )}

                        <div
                          className={`rounded-2xl p-3 sm:p-3.5 shadow-xs transition-all relative pr-8 ${
                            isSelected
                              ? 'ring-2 ring-rose-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900 '
                              : ''
                          }${
                            isMine
                              ? 'bg-gradient-to-r from-sky-500 to-sky-600 text-white rounded-br-xs'
                              : 'bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-slate-900 dark:text-white rounded-bl-xs'
                          }`}
                        >
                          {/* Dropdown Chevron Trigger on Bubble (like WhatsApp) */}
                          {!isSelectionMode && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuMessageId(isMenuOpen ? null : msg.id);
                              }}
                              className={`absolute top-2 right-2 p-1 rounded-lg transition-all cursor-pointer z-10 ${
                                isMenuOpen
                                  ? 'opacity-100 bg-black/20 dark:bg-white/20'
                                  : 'opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/15 dark:hover:bg-white/15'
                              } ${isMine ? 'text-white' : 'text-slate-500 dark:text-slate-300'}`}
                              title="Message options"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Message Actions Dropdown Menu */}
                          {isMenuOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-30 cursor-default"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuMessageId(null);
                                }}
                              />
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className={`absolute z-40 mt-1 min-w-[195px] sm:min-w-[210px] max-w-[calc(100vw-3rem)] p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/90 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-150 ${
                                  isMine ? 'right-0 top-full' : 'left-0 top-full'
                                }`}
                              >
                                {/* Quick Reaction Bar at top (just like WhatsApp) */}
                                <div className="flex items-center justify-between px-2 py-1.5 mb-1 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/60">
                                  {['👍', '❤️', '😂', '😮', '😢', '🙏'].map(emoji => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => handleToggleReaction(msg.id, emoji)}
                                      className="p-1 hover:scale-130 transition-transform rounded-lg hover:bg-white dark:hover:bg-slate-700 cursor-pointer text-base"
                                      title={`React ${emoji}`}
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>

                                <div className="space-y-0.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                                  {/* 1. Reply */}
                                  <button
                                    type="button"
                                    onClick={() => handleInitiateReply(msg)}
                                    className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer"
                                  >
                                    <Reply className="w-4 h-4 text-sky-500" />
                                    <span>Reply</span>
                                  </button>

                                  {/* 2. Copy */}
                                  <button
                                    type="button"
                                    onClick={() => handleCopyMessage(msg)}
                                    className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer"
                                  >
                                    <Copy className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                                    <span>Copy</span>
                                  </button>

                                  {/* 3. Forward */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setForwardingMessage(msg);
                                      setOpenMenuMessageId(null);
                                    }}
                                    className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer"
                                  >
                                    <Forward className="w-4 h-4 text-emerald-500" />
                                    <span>Forward</span>
                                  </button>

                                  {/* 4. Pin */}
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePin(msg.id)}
                                    className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer"
                                  >
                                    <Pin className={`w-4 h-4 ${isPinned ? 'text-amber-500 fill-amber-500' : 'text-amber-500'}`} />
                                    <span>{isPinned ? 'Unpin' : 'Pin'}</span>
                                  </button>

                                  {/* 5. Star */}
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStar(msg.id)}
                                    className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer"
                                  >
                                    <Star className={`w-4 h-4 ${isStarred ? 'text-amber-400 fill-amber-400' : 'text-amber-400'}`} />
                                    <span>{isStarred ? 'Unstar' : 'Star'}</span>
                                  </button>

                                  {/* 6. Select */}
                                  <button
                                    type="button"
                                    onClick={() => handleSelectMessageFromMenu(msg.id)}
                                    className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer"
                                  >
                                    <CheckSquare className="w-4 h-4 text-indigo-500" />
                                    <span>Select</span>
                                  </button>

                                  {/* 7. Delete */}
                                  <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleDeleteSingleMessage(msg.id);
                                        setOpenMenuMessageId(null);
                                      }}
                                      className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors text-left cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4 text-rose-500" />
                                      <span>Delete</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </>
                          )}

                          {!isMine && (
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="text-[11px] font-extrabold text-sky-600 dark:text-sky-400">
                                {msg.senderName}
                              </span>
                              <span className="text-[9px] px-1.5 py-0.2 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 font-bold uppercase">
                                {msg.senderRole}
                              </span>
                            </div>
                          )}

                          {/* Quoted Reply Card preview if formatted */}
                          {isReply && (
                            <div className={`mb-2 p-2 rounded-xl border-l-4 text-left text-xs ${
                              isMine 
                                ? 'bg-black/15 border-white/60 text-white/95' 
                                : 'bg-slate-100 dark:bg-slate-700/60 border-sky-500 text-slate-700 dark:text-slate-200'
                            }`}>
                              <div className="font-extrabold text-[10px] uppercase tracking-wide opacity-90">{replyTo}</div>
                              <div className="italic text-[11px] truncate opacity-85 mt-0.5">{replySnippet}</div>
                            </div>
                          )}

                          {/* Direct Call Log Card (WhatsApp / Telegram style) OR Scheduled Meeting Card */}
                          {(msg.callType === 'audio' || (msg.callType === 'video' && !msg.callMeetingUrl)) ? (
                            <div className={`flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3 py-2 rounded-xl border ${
                              isMine
                                ? 'bg-black/15 border-white/15 text-white'
                                : 'bg-slate-50 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                            }`}>
                              <div className="flex items-center gap-2 min-w-0">
                                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                  body.toLowerCase().includes('missed') || body.toLowerCase().includes('declined')
                                    ? 'bg-rose-500/20 text-rose-400'
                                    : msg.callType === 'audio'
                                    ? 'bg-emerald-500/20 text-emerald-400'
                                    : 'bg-sky-500/20 text-sky-400'
                                }`}>
                                  {msg.callType === 'audio' ? <Phone className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[11px] font-bold truncate">
                                    {body && body.trim() ? body : (msg.callType === 'audio' ? 'Voice call' : 'Video call')}
                                  </div>
                                  <div className={`text-[9.5px] font-medium truncate ${isMine ? 'text-white/80' : 'text-slate-400'}`}>
                                    {msg.callType === 'audio' ? 'Direct Voice Call' : 'Direct Video Call'}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isInCall}
                                onClick={() => startDirectCall(activeContact, msg.callType === 'audio' ? 'audio' : 'video')}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer disabled:opacity-40 shrink-0 ${
                                  isMine
                                    ? 'bg-white/20 hover:bg-white/30 text-white'
                                    : 'bg-sky-600 hover:bg-sky-500 text-white'
                                }`}
                              >
                                Call Back
                              </button>
                            </div>
                          ) : (
                            <>
                              {/* Message Text */}
                              <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words font-medium">
                                {body}
                              </p>

                              {msg.callMeetingUrl ? (
                                <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-sky-500/30 text-slate-900 dark:text-white shadow-sm space-y-2">
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                                    <div className="flex items-center gap-1.5">
                                      <Calendar className="w-4 h-4 text-sky-500 shrink-0" />
                                      <span className="text-xs font-bold truncate">
                                        Scheduled Online Meeting
                                      </span>
                                    </div>
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                      Invite
                                    </span>
                                  </div>

                                  <a
                                    href={msg.callMeetingUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="w-full mt-1 py-1.5 px-3 rounded-lg text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer bg-sky-600 hover:bg-sky-500"
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                    <span>Join Meeting</span>
                                    <ExternalLink className="w-3 h-3 ml-0.5" />
                                  </a>
                                </div>
                              ) : null}
                            </>
                          )}

                          {/* Attachment preview if any */}
                          {msg.attachmentUrl && (
                            <div className="mt-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText className="w-4 h-4 text-sky-500 shrink-0" />
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">{msg.attachmentName || 'Attachment'}</span>
                              </div>
                              <a
                                href={msg.attachmentUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2 py-0.5 rounded-lg bg-sky-500 text-white text-[11px] font-bold hover:bg-sky-400"
                              >
                                Open
                              </a>
                            </div>
                          )}

                          {/* Timestamp & Delivery status */}
                          <div className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                            isMine ? 'text-white/90' : 'text-slate-400'
                          }`}>
                            {isPinned && <span title="Pinned"><Pin className={`w-3 h-3 shrink-0 ${isMine ? 'text-white fill-white' : 'text-amber-400 fill-amber-400'}`} /></span>}
                            {isStarred && <span title="Starred"><Star className={`w-3 h-3 shrink-0 ${isMine ? 'text-white fill-white' : 'text-amber-400 fill-amber-400'}`} /></span>}
                            <span>{msg.timestamp}</span>
                            {isMine && (
                              msg.id < 0
                                ? <Clock className="w-3 h-3 text-white/80" />
                                : msg.isRead
                                ? <CheckCheck className="w-3 h-3 text-white" />
                                : <Check className="w-3 h-3 text-white/80" />
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Emoji Reactions Pill beneath bubble */}
                      {reactions.length > 0 && (
                        <div className={`flex items-center gap-0.5 mt-0.5 px-2 py-0.5 rounded-full text-xs shadow-xs border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 w-fit ${
                          isMine ? 'mr-1' : 'ml-9'
                        }`}>
                          {reactions.map((em, idx) => (
                            <span key={idx}>{em}</span>
                          ))}
                        </div>
                      )}
                    </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Message Input Compose Bar */}
            <div className="p-2.5 sm:p-4 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 relative">
              
              {/* Active Replying Quoted Preview Bar */}
              {replyingToMessage && (
                <div className="mb-2 px-3.5 py-2 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 rounded-2xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2">
                  <div className="flex items-center gap-2.5 min-w-0 border-l-3 border-sky-500 pl-2.5 py-0.5">
                    <Reply className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300">
                        Replying to {replyingToMessage.senderName}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {parseReplyContent(replyingToMessage.text).body}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingToMessage(null)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                    title="Cancel reply"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Emoji Quick Picker Overlay */}
              {showEmojiPicker && (
                <div className="absolute bottom-16 left-2 right-2 sm:right-auto sm:left-4 z-20 p-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xl flex items-center gap-1.5 flex-wrap sm:max-w-xs animate-in zoom-in-95">
                  {['👍', '❤️', '👏', '😊', '🙌', '💡', '🎉', '🔥', '📚', '❓', '✅'].map(emoji => (
                    <button
                      key={emoji}
                      onClick={() => handleAddEmoji(emoji)}
                      className="p-1.5 text-lg hover:scale-125 transition-transform rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleSendMessage} data-skip-global-validation="true" className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  title="Insert emoji"
                >
                  <Smile className="w-5 h-5" />
                </button>

                <input
                  ref={composeInputRef}
                  type="text"
                  data-skip-global-validation="true"
                  placeholder={`Message ${activeContact.name}...`}
                  value={inputText}
                  onChange={e => setInputText(e.target.value)}
                  className="flex-1 min-w-0 px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 transition-all"
                />

                <button
                  type="submit"
                  disabled={!inputText.trim() || isSending}
                  className="p-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed text-white shadow-md shadow-sky-600/30 transition-all cursor-pointer active:scale-95 shrink-0"
                >
                  {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-3">
            <MessageSquare className="w-12 h-12 text-slate-300 dark:text-slate-600" />
            <h3 className="text-base font-extrabold text-slate-700 dark:text-slate-200">Select a Contact to Start Messaging</h3>
            <p className="text-xs max-w-sm">
              {safeRole === 'student'
                ? 'Choose a teacher to resolve doubts or a classmate to collaborate on projects.'
                : 'Choose a student, parent, or teacher from the left sidebar to begin.'}
            </p>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SCHEDULE MEETING MODAL */}
      {/* ========================================================================= */}
      {isMeetingModalOpen && activeContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-6 shadow-2xl space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Schedule Meeting</h3>
                  <p className="text-[11px] text-slate-500">Attendees: You & {activeContact.name} (Invite sent in Chat & Meetings tab)</p>
                </div>
              </div>
              <button onClick={() => setIsMeetingModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs font-semibold">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Meeting Topic / Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={meetingTitle}
                  onChange={e => setMeetingTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Meeting Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setMeetingMode('Online')}
                    className={`py-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      meetingMode === 'Online'
                        ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>Online (Video)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeetingMode('In-Person')}
                    className={`py-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      meetingMode === 'In-Person'
                        ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>In-Person</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    min={getLocalDateTimeDefaults(0).todayDate}
                    value={meetingDate}
                    onChange={e => {
                      const val = e.target.value;
                      const { todayDate, nowTime } = getLocalDateTimeDefaults(0);
                      if (val && val < todayDate) {
                        addToast('warning', 'Past Date Blocked', 'Please select today or a future date.');
                        setMeetingDate(todayDate);
                        return;
                      }
                      setMeetingDate(val);
                      if (val === todayDate && meetingStartTime < nowTime) {
                        const bumped = getLocalDateTimeDefaults(15);
                        setMeetingStartTime(bumped.startTime);
                        setMeetingEndTime(bumped.endTime);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Start Time</label>
                  <input
                    type="time"
                    min={meetingDate === getLocalDateTimeDefaults(0).todayDate ? getLocalDateTimeDefaults(0).nowTime : undefined}
                    value={meetingStartTime}
                    onChange={e => {
                      const val = e.target.value;
                      const { todayDate, nowTime } = getLocalDateTimeDefaults(0);
                      if (meetingDate === todayDate && val && val < nowTime) {
                        addToast('warning', 'Past Time Blocked', 'Please choose a present or upcoming time.');
                        return;
                      }
                      setMeetingStartTime(val);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs font-bold"
                  />
                </div>
              </div>
              {meetingDate === getLocalDateTimeDefaults(0).todayDate && meetingStartTime < getLocalDateTimeDefaults(0).nowTime && (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  Selected time has already passed. Please choose an upcoming time.
                </p>
              )}

              {meetingMode === 'In-Person' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Room / Venue</label>
                  <input
                    type="text"
                    value={meetingRoomVenue}
                    onChange={e => setMeetingRoomVenue(e.target.value)}
                    placeholder="e.g. Conference Room 102"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Agenda / Details</label>
                <textarea
                  rows={2}
                  value={meetingAgenda}
                  onChange={e => setMeetingAgenda(e.target.value)}
                  placeholder="Key questions or topics to discuss..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsMeetingModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmMeetingSchedule}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md shadow-sky-600/20 transition-all cursor-pointer"
              >
                Schedule & Send Invite
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Conversation Confirmation Modal */}
      {isDeleteDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-200 dark:border-rose-900/50">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Delete Conversation
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Choose whether to select specific messages to delete or permanently clear the entire conversation with <span className="font-bold text-slate-700 dark:text-slate-200">{contactToDelete?.name || activeContact?.name || 'this contact'}</span>.
                </p>
              </div>
            </div>

            {/* Two Choices: Select Specific Messages VS Delete Entire Conversation */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const targetId = contactToDelete?.id || activeContact?.id;
                  if (targetId && targetId !== selectedContactId) {
                    setSelectedContactId(targetId);
                  }
                  setIsDeleteDialogOpen(false);
                  setContactToDelete(null);
                  setIsSelectionMode(true);
                  setSelectedMessageIds(new Set());
                }}
                className="w-full p-3.5 rounded-2xl border border-sky-200/80 dark:border-sky-800/80 bg-sky-50/50 dark:bg-sky-950/30 hover:bg-sky-50 dark:hover:bg-sky-900/40 text-left flex items-center justify-between group transition-all cursor-pointer shadow-xs active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/60 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0 border border-sky-200/60 dark:border-sky-800/60">
                    <CheckSquare className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                      Select Specific Messages to Delete
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
                      Choose individual chats with checkboxes to delete
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
              </button>

              <button
                type="button"
                onClick={handleDeleteConversation}
                disabled={isDeletingConversation}
                className="w-full p-3.5 rounded-2xl border border-rose-200/80 dark:border-rose-900/80 bg-rose-50/50 dark:bg-rose-950/30 hover:bg-rose-50 dark:hover:bg-rose-900/40 text-left flex items-center justify-between group transition-all cursor-pointer shadow-xs active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0 border border-rose-200/60 dark:border-rose-800/60">
                    {isDeletingConversation ? <Loader2 className="w-5 h-5 animate-spin" /> : <Trash2 className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-rose-600 dark:text-rose-400 group-hover:text-rose-700 transition-colors">
                      Delete Entire Conversation
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
                      Permanently clear all messages with this contact
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-rose-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
              </button>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setIsDeleteDialogOpen(false);
                  setContactToDelete(null);
                }}
                disabled={isDeletingConversation}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardingMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Forward className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Forward Message</h3>
                  <p className="text-[11px] text-slate-400">Share this message with another contact</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setForwardingMessage(null);
                  setForwardSearch('');
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Message snippet preview */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-xl text-xs text-slate-700 dark:text-slate-300 italic line-clamp-3">
              "{parseReplyContent(forwardingMessage.text).body}"
            </div>

            {/* Search contact */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search contact to forward to..."
                value={forwardSearch}
                onChange={e => setForwardSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            {/* Contact List */}
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 space-y-1 pr-1">
              {contacts
                .filter(c => !forwardSearch || c.name.toLowerCase().includes(forwardSearch.toLowerCase()))
                .map(contact => (
                  <div
                    key={contact.id}
                    className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-sky-500 to-sky-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {contact.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {contact.name}
                        </div>
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">
                          {contact.role} {contact.className ? `• ${contact.className}` : ''}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isForwarding}
                      onClick={() => handleExecuteForward(contact)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      {isForwarding ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <>
                          <span>Send</span>
                          <Forward className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
