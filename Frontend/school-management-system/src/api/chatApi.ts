import { apiClient } from './client';

export interface ChatContact {
  id: string;
  name: string;
  role: 'admin' | 'teacher' | 'student' | 'parent';
  staffCategory?: 'Teaching Staff' | 'Non-Teaching Staff' | string;
  department?: string;
  avatar?: string;
  email?: string;
  phone?: string;
  className?: string;
  section?: string;
  subject?: string;
  designation?: string;
  admissionNo?: string;
  studentId?: string;
  rollNo?: string;
  employeeId?: string;
  empId?: string;
  isOnline: boolean;
  lastMessage?: string;
  lastMessageTime?: string;
  lastMessageAt?: string;
  lastActivityAt?: string;
  unreadCount: number;
  aliases?: string[];
}

export interface ChatMessage {
  id: number;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderClass?: string;
  receiverId: string;
  receiverName: string;
  receiverRole: string;
  receiverClass?: string;
  text: string;
  timestamp: string;
  createdAt: string;
  isRead: boolean;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  callType?: 'video' | 'audio' | 'meeting' | string;
  callMeetingUrl?: string;
  isOutgoing: boolean;
  isPinned?: boolean;
  isStarred?: boolean;
  reactions?: string[];
}

export interface SendMessagePayload {
  receiverId: string;
  receiverName?: string;
  receiverRole?: string;
  messageText: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  callType?: string;
  callMeetingUrl?: string;
}

export interface UnreadChatMessageSummary {
  messageId: number;
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  timestamp: string;
  createdAt: string;
  unreadCount: number;
}

export interface InitiateCallPayload {
  receiverId: string;
  receiverName?: string;
  receiverRole?: string;
  callType: 'video' | 'audio';
  offerSdp?: string;
}

export interface IncomingCallInfo {
  callId: string;
  callerId: string;
  callerName: string;
  callerRole: string;
  callType: 'video' | 'audio';
  status: string;
  offerSdp?: string;
  createdAt: string;
}

export interface CallStatusResponse {
  success: boolean;
  callId: string;
  status: 'ringing' | 'accepted' | 'declined' | 'ended';
  callType?: 'video' | 'audio';
  offerSdp?: string;
  answerSdp?: string;
  iceCandidates: string[];
  totalIceCount: number;
}

/**
 * Fetch contacts available for chat.
 * Enforces business rule: Students only see peers from their own class & all teachers.
 * Teachers, admins, and staff can view all contacts and filter students/parents by class.
 */
export const fetchChatContactsApi = async (classFilter?: string, staffCategory?: string): Promise<{
  success: boolean;
  currentUser?: {
    id: string;
    name: string;
    role: string;
    className?: string;
    section?: string;
  };
  classes?: string[];
  data: ChatContact[];
}> => {
  const params = new URLSearchParams();
  if (classFilter && classFilter !== 'all') params.append('classFilter', classFilter);
  if (staffCategory && staffCategory !== 'all') params.append('staffCategory', staffCategory);
  const query = params.toString() ? `?${params.toString()}` : '';
  return apiClient(`/api/chat/contacts${query}`, { method: 'GET' });
};

/**
 * Fetch messages between authenticated user and a specific contact.
 */
export const fetchChatMessagesApi = async (contactId: string): Promise<{
  success: boolean;
  contactId: string;
  isContactOnline?: boolean;
  data: ChatMessage[];
}> => {
  return apiClient(`/api/chat/messages?contactId=${encodeURIComponent(contactId)}`, {
    method: 'GET'
  });
};

/**
 * Send presence heartbeat to backend.
 */
export const sendChatHeartbeatApi = async (): Promise<{ success: boolean }> => {
  return apiClient('/api/chat/heartbeat', { method: 'POST' });
};

/**
 * Send a direct message to a contact.
 */
export const sendChatMessageApi = async (payload: SendMessagePayload): Promise<{
  success: boolean;
  message: string;
  data: ChatMessage;
}> => {
  return apiClient('/api/chat/messages', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

/**
 * Initiate an instant direct in-app video/audio call (WebRTC signaling).
 */
export const fetchCallIceServersApi = async (): Promise<{
  success: boolean;
  iceServers: RTCIceServer[];
}> => {
  return apiClient('/api/chat/call/ice-servers', { method: 'GET' });
};

export const initiateDirectCallApi = async (payload: InitiateCallPayload): Promise<{
  success: boolean;
  callId: string;
  callType: 'video' | 'audio';
  status: string;
  message: string;
  chatMessage?: ChatMessage | null;
}> => {
  return apiClient('/api/chat/call/start', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

export const pollIncomingCallApi = async (): Promise<{
  success: boolean;
  incomingCall: IncomingCallInfo | null;
}> => {
  return apiClient('/api/chat/call/incoming', { method: 'GET' });
};

export const getCallStatusApi = async (callId: string, afterIceIndex = 0): Promise<CallStatusResponse> => {
  return apiClient(`/api/chat/call/${encodeURIComponent(callId)}?afterIceIndex=${afterIceIndex}`, {
    method: 'GET'
  });
};

export const sendCallSignalApi = async (
  callId: string,
  payload: {
    type: 'offer' | 'answer' | 'ice' | 'accept' | 'decline' | 'end';
    sdp?: string;
    candidate?: string;
    durationSeconds?: number;
  }
): Promise<{ success: boolean; callId: string; status: string }> => {
  return apiClient(`/api/chat/call/${encodeURIComponent(callId)}/signal`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

/**
 * Get total unread direct messages count for the active user.
 */
export const fetchChatUnreadCountApi = async (): Promise<{
  success: boolean;
  unreadCount: number;
  recentMessages?: UnreadChatMessageSummary[];
}> => {
  return apiClient('/api/chat/unread-count', { method: 'GET' });
};

/**
 * Mark all incoming direct chat messages as read for the active user.
 * Falls back to fetching per-sender threads if /mark-all-read is unavailable.
 */
export const markAllChatMessagesReadApi = async (senderIds: string[] = []): Promise<{
  success: boolean;
  markedCount?: number;
}> => {
  try {
    return await apiClient('/api/chat/mark-all-read', { method: 'POST' });
  } catch (err) {
    if (senderIds.length > 0) {
      await Promise.allSettled(senderIds.map((id) => fetchChatMessagesApi(id)));
      return { success: true };
    }
    throw err;
  }
};

/**
 * Delete / clear all messages in a conversation with a contact.
 */
export const deleteConversationApi = async (contactId: string): Promise<{
  success: boolean;
  contactId: string;
  deletedCount: number;
  message: string;
}> => {
  return apiClient(`/api/chat/conversation?contactId=${encodeURIComponent(contactId)}`, {
    method: 'DELETE'
  });
};

/**
 * Delete specific messages by their IDs.
 */
export const deleteSpecificMessagesApi = async (messageIds: number[]): Promise<{
  success: boolean;
  deletedCount: number;
  message: string;
}> => {
  return apiClient('/api/chat/messages', {
    method: 'DELETE',
    body: JSON.stringify({ messageIds })
  });
};

export const togglePinChatMessageApi = async (messageId: number): Promise<{
  success: boolean;
  messageId: number;
  isPinned: boolean;
}> => {
  return apiClient(`/api/chat/messages/${messageId}/pin`, { method: 'POST' });
};

export const toggleStarChatMessageApi = async (messageId: number): Promise<{
  success: boolean;
  messageId: number;
  isStarred: boolean;
}> => {
  return apiClient(`/api/chat/messages/${messageId}/star`, { method: 'POST' });
};

export const toggleReactChatMessageApi = async (messageId: number, emoji: string): Promise<{
  success: boolean;
  messageId: number;
  reactions: string[];
}> => {
  return apiClient(`/api/chat/messages/${messageId}/react`, {
    method: 'POST',
    body: JSON.stringify({ emoji })
  });
};

// In-memory pending chat target for cross-component navigation (no localStorage/sessionStorage)
let pendingChatTarget: { id: string; name: string } | null = null;

export const setPendingChatTarget = (id: string, name = ''): void => {
  const cleanId = String(id || '').trim();
  const cleanName = String(name || '').trim();
  pendingChatTarget = cleanId || cleanName ? { id: cleanId, name: cleanName } : null;
};

export const peekPendingChatTarget = (): { id: string; name: string } | null => pendingChatTarget;

export const clearPendingChatTarget = (): void => {
  pendingChatTarget = null;
};

export const sortContactsByRecency = (contacts: ChatContact[]): ChatContact[] => {
  return [...contacts].sort((a, b) => {
    const unreadA = a.unreadCount > 0 ? 1 : 0;
    const unreadB = b.unreadCount > 0 ? 1 : 0;
    if (unreadA !== unreadB) return unreadB - unreadA;

    const rawTsA = a.lastActivityAt || a.lastMessageAt;
    const rawTsB = b.lastActivityAt || b.lastMessageAt;
    const tsA = rawTsA ? Date.parse(rawTsA) : 0;
    const tsB = rawTsB ? Date.parse(rawTsB) : 0;
    const validA = Number.isFinite(tsA) ? tsA : 0;
    const validB = Number.isFinite(tsB) ? tsB : 0;
    if (validA !== validB) return validB - validA;

    const onlineA = a.isOnline ? 1 : 0;
    const onlineB = b.isOnline ? 1 : 0;
    if (onlineA !== onlineB) return onlineB - onlineA;

    return 0;
  });
};
