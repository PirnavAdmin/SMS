import { apiClient } from './client';

export interface CanteenOutletDto {
  outletId: number;
  code: string;
  name: string;
  location?: string;
  openTime: string;
  closeTime: string;
  fssaiLicenseNo?: string;
  fssaiValidTill?: string;
  contactNumber?: string;
  status: string;
  isOrderAcceptanceEnabled: boolean;
  workingDays: string[];
  assignedStaff: string[];
  branchName?: string;
  createdAt?: string;
}

export interface CanteenCategoryDto {
  categoryId: number;
  name: string;
  description?: string;
  displayOrder: number;
  status: string;
  branchName?: string;
}

export interface CanteenMenuItemDto {
  menuItemId: number;
  outletId: number;
  outletName?: string;
  categoryId: number;
  categoryName?: string;
  code: string;
  name: string;
  description?: string;
  foodType: 'Veg' | 'Non-Veg' | 'Egg' | string;
  price: number;
  dailyCapacity: number;
  remainingCapacity: number;
  availability: string;
  status: string;
  publicationStatus: string;
  servingSize?: string;
  calories?: string;
  imageUrl?: string;
  allergens?: string[];
  workingDays?: string[];
  startTime?: string;
  endTime?: string;
  historicalOrderCount: number;
  branchName?: string;
}

export interface CanteenOrderItemDto {
  orderItemId: number;
  menuItemId: number;
  itemName: string;
  categoryId?: number;
  categoryName?: string;
  variantName?: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
}

export interface CanteenOrderTimelineDto {
  status: string;
  note?: string;
  operatorName?: string;
  timestamp: string;
}

export interface CanteenOrderDto {
  orderId: number;
  id: number;
  orderCode: string;
  token: string;
  outletId: number;
  outletName: string;
  orderType: string;
  customerName: string;
  customerRole: string;
  referenceNo?: string;
  department?: string;
  customerPhone?: string;
  customerEmail?: string;
  subtotal: number;
  taxAmount: number;
  packagingFee: number;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  cancellationReason?: string;
  notes?: string;
  prepStartedAt?: string;
  prepCompletedAt?: string;
  prepDurationSeconds?: number;
  prepDurationFormatted?: string;
  verifiedAt?: string;
  verifiedBy?: string;
  orderDate: string;
  branchName?: string;
  items: CanteenOrderItemDto[];
  timeline: CanteenOrderTimelineDto[];
}

export interface CanteenInventoryItemDto {
  itemId: number;
  id: number;
  outletId?: number;
  outletName?: string;
  storeType: string;
  itemCode: string;
  ingredientName: string;
  category: string;
  availableQuantity: number;
  unit: string;
  reorderLevel: number;
  costPerUnit: number;
  batchNumber?: string;
  expiryDate?: string;
  supplierName?: string;
  status: string;
  branchName?: string;
  updatedAt?: string;
}

export interface CanteenStockMovementDto {
  movementId: number;
  itemId: number;
  outletId?: number;
  itemCode?: string;
  ingredientName: string;
  unit: string;
  movementType: 'Stock In' | 'Stock Out' | 'Wastage' | 'Adjustment' | string;
  quantity: number;
  balanceAfter: number;
  batchNumber?: string;
  expiryDate?: string;
  reference?: string;
  reason: string;
  performedBy: string;
  dateTime: string;
}

export interface CanteenStockRequestDto {
  requestId: number;
  id: number;
  requestCode: string;
  outletId: number;
  outletName: string;
  itemId?: number;
  itemCode?: string;
  itemName: string;
  category: string;
  requestedQuantity: number;
  issuedQuantity?: number;
  unit: string;
  urgency: string;
  status: string;
  notes?: string;
  adminNotes?: string;
  rejectionReason?: string;
  requiredByDate?: string;
  requestedBy: string;
  dispatchedBy?: string;
  receivedBy?: string;
  createdAt: string;
  dispatchedAt?: string;
  receivedAt?: string;
}

export interface CanteenFeedbackDto {
  feedbackId: number;
  outletId?: number;
  orderCode?: string;
  customerName: string;
  customerRole: string;
  rating: number;
  category: string;
  subject: string;
  message: string;
  status: string;
  resolutionNote?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
}

export interface CanteenSettingsDto {
  settingId?: number;
  outletId?: number;
  gstPercentage: number;
  packagingFee: number;
  autoExpireUnpaidMinutes: number;
  pickupHoldMinutes: number;
  cancellationPolicy: string;
  upiVpa?: string;
  merchantName?: string;
  allowUpi: boolean;
  allowCards: boolean;
  allowWallet: boolean;
  allowCash: boolean;
  branchName?: string;
}

export interface CanteenLookupsDto {
  outlets: CanteenOutletDto[];
  categories: CanteenCategoryDto[];
  students: Array<{
    studentId: number;
    studentName: string;
    admissionNumber: string;
    rollNumber: string;
    className: string;
    sectionName: string;
    phone?: string;
    email?: string;
    branchName?: string;
  }>;
  staff: Array<{
    staffId: number;
    employeeId?: string;
    fullName: string;
    designation?: string;
    department?: string;
    phone?: string;
    email?: string;
    branchName?: string;
  }>;
  branches: string[];
  canManage: boolean;
}

export interface CanteenCapabilitiesDto {
  canView: boolean;
  canManage: boolean;
  isReadOnly: boolean;
  role: string;
  userName: string;
}

export interface CanteenDashboardDto {
  canManage: boolean;
  isReadOnly: boolean;
  kpis: {
    newOrdersCount: number;
    acceptedOrdersCount: number;
    preparingOrdersCount: number;
    readyOrdersCount: number;
    collectedTodayCount: number;
    cancelledTodayCount: number;
    todayRevenue: number;
    totalRevenue: number;
    activeOutletsCount: number;
    publishedMenuItemsCount: number;
    lowStockCount: number;
    pendingRequisitionsCount: number;
  };
  activeOrders: CanteenOrderDto[];
  inventoryAlerts: Array<{
    itemId: number;
    itemCode: string;
    ingredientName: string;
    availableQuantity: number;
    unit: string;
    reorderLevel: number;
    expiryDate?: string;
    daysToExpiry?: number;
    statusLabel: string;
    severity: 'danger' | 'warning';
  }>;
  recentStockRequests: CanteenStockRequestDto[];
  topSellingItems: Array<{
    menuItemId: number;
    itemName: string;
    quantitySold: number;
    revenue: number;
  }>;
  outletSales: Array<{
    outletId: number;
    name: string;
    code: string;
    ordersCount: number;
    revenue: number;
    status: string;
  }>;
}

const buildQuery = (params: Record<string, any>) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
};

const postJson = <T>(url: string, data?: any) =>
  apiClient<T>(url, { method: 'POST', body: data !== undefined ? JSON.stringify(data) : undefined });

const putJson = <T>(url: string, data: any) =>
  apiClient<T>(url, { method: 'PUT', body: JSON.stringify(data) });

const patchJson = <T>(url: string, data?: any) =>
  apiClient<T>(url, { method: 'PATCH', body: data !== undefined ? JSON.stringify(data) : undefined });

const deleteReq = <T>(url: string) =>
  apiClient<T>(url, { method: 'DELETE' });

export const fetchCanteenCapabilitiesApi = () =>
  apiClient<CanteenCapabilitiesDto>('/api/canteen/capabilities');

export const fetchCanteenLookupsApi = (branch?: string) =>
  apiClient<CanteenLookupsDto>(`/api/canteen/lookups${buildQuery({ branch })}`);

export const fetchCanteenDashboardApi = (params: { outletId?: number | string; branch?: string } = {}) =>
  apiClient<CanteenDashboardDto>(`/api/canteen/dashboard${buildQuery(params)}`);

// Outlets
export const fetchCanteenOutletsApi = (branch?: string) =>
  apiClient<CanteenOutletDto[]>(`/api/canteen/outlets${buildQuery({ branch })}`);
export const createCanteenOutletApi = (data: any) =>
  postJson<CanteenOutletDto>('/api/canteen/outlets', data);
export const updateCanteenOutletApi = (id: number, data: any) =>
  putJson<CanteenOutletDto>(`/api/canteen/outlets/${id}`, data);
export const toggleCanteenOutletStatusApi = (id: number, data: { status?: string; isOrderAcceptanceEnabled?: boolean }) =>
  patchJson<CanteenOutletDto>(`/api/canteen/outlets/${id}/status`, data);
export const deleteCanteenOutletApi = (id: number) =>
  deleteReq<{ success: boolean }>(`/api/canteen/outlets/${id}`);

// Categories
export const fetchCanteenCategoriesApi = (branch?: string) =>
  apiClient<CanteenCategoryDto[]>(`/api/canteen/categories${buildQuery({ branch })}`);
export const createCanteenCategoryApi = (data: any) =>
  postJson<CanteenCategoryDto>('/api/canteen/categories', data);
export const updateCanteenCategoryApi = (id: number, data: any) =>
  putJson<CanteenCategoryDto>(`/api/canteen/categories/${id}`, data);
export const toggleCanteenCategoryStatusApi = (id: number, status?: string) =>
  patchJson<CanteenCategoryDto>(`/api/canteen/categories/${id}/status`, { status });
export const deleteCanteenCategoryApi = (id: number) =>
  deleteReq<{ success: boolean }>(`/api/canteen/categories/${id}`);

// Menu
export const fetchCanteenMenuApi = (params: Record<string, any> = {}) =>
  apiClient<CanteenMenuItemDto[]>(`/api/canteen/menu${buildQuery(params)}`);
export const createCanteenMenuItemApi = (data: any) =>
  postJson<CanteenMenuItemDto>('/api/canteen/menu', data);
export const updateCanteenMenuItemApi = (id: number, data: any) =>
  putJson<CanteenMenuItemDto>(`/api/canteen/menu/${id}`, data);
export const toggleCanteenMenuStatusApi = (id: number) =>
  patchJson<{ menuItemId: number; status: string }>(`/api/canteen/menu/${id}/status`, {});
export const toggleCanteenMenuPublishApi = (id: number) =>
  patchJson<{ menuItemId: number; publicationStatus: string }>(`/api/canteen/menu/${id}/publish`, {});
export const resetCanteenMenuCapacityApi = (outletId?: number) =>
  postJson<{ resetCount: number }>(`/api/canteen/menu/reset-capacity${buildQuery({ outletId })}`, {});
export const deleteCanteenMenuItemApi = (id: number) =>
  deleteReq<{ success: boolean }>(`/api/canteen/menu/${id}`);

// Orders, KDS & Pickup
export const fetchCanteenOrdersApi = (params: Record<string, any> = {}) =>
  apiClient<CanteenOrderDto[]>(`/api/canteen/orders${buildQuery(params)}`);
export const fetchCanteenKdsOrdersApi = (params: Record<string, any> = {}) =>
  apiClient<CanteenOrderDto[]>(`/api/canteen/orders/kds${buildQuery(params)}`);
export const verifyCanteenPickupApi = (params: { token?: string; orderId?: number; branch?: string }) =>
  apiClient<CanteenOrderDto>(`/api/canteen/orders/verify-pickup${buildQuery(params)}`);
export const createCanteenOrderApi = (data: any) =>
  postJson<CanteenOrderDto>('/api/canteen/orders', data);
export const updateCanteenOrderStatusApi = (
  id: number,
  data: { status: string; note?: string; reason?: string; operator?: string }
) => patchJson<CanteenOrderDto>(`/api/canteen/orders/${id}/status`, data);
export const refundCanteenOrderApi = (id: number, note?: string) =>
  postJson<CanteenOrderDto>(`/api/canteen/orders/${id}/refund`, { status: 'Refunded', note });

// Inventory & Expiry
export const fetchCanteenInventoryApi = (params: Record<string, any> = {}) =>
  apiClient<CanteenInventoryItemDto[]>(`/api/canteen/inventory/items${buildQuery(params)}`);
export const createCanteenInventoryItemApi = (data: any) =>
  postJson<CanteenInventoryItemDto>('/api/canteen/inventory/items', data);
export const updateCanteenInventoryItemApi = (id: number, data: any) =>
  putJson<CanteenInventoryItemDto>(`/api/canteen/inventory/items/${id}`, data);
export const deleteCanteenInventoryItemApi = (id: number) =>
  deleteReq<{ success: boolean }>(`/api/canteen/inventory/items/${id}`);
export const recordCanteenStockMovementApi = (data: {
  ingredientId: number;
  movementType: 'Stock In' | 'Stock Out' | 'Wastage' | 'Adjustment';
  quantity: number;
  batchNumber?: string;
  expiryDate?: string;
  reference?: string;
  reason: string;
  performedBy?: string;
}) => postJson<CanteenStockMovementDto>('/api/canteen/inventory/movements', data);
export const fetchCanteenLedgerApi = (params: Record<string, any> = {}) =>
  apiClient<CanteenStockMovementDto[]>(`/api/canteen/inventory/ledger${buildQuery(params)}`);
export const fetchCanteenBatchesApi = (params: { outletId?: number | string; maxDays?: number; branch?: string } = {}) =>
  apiClient<any[]>(`/api/canteen/inventory/batches${buildQuery(params)}`);

// Stock Requests
export const fetchCanteenStockRequestsApi = (params: Record<string, any> = {}) =>
  apiClient<CanteenStockRequestDto[]>(`/api/canteen/inventory/stock-requests${buildQuery(params)}`);
export const createCanteenStockRequestApi = (data: any) =>
  postJson<CanteenStockRequestDto>('/api/canteen/inventory/stock-requests', data);
export const updateCanteenStockRequestApi = (id: number, data: any) =>
  putJson<CanteenStockRequestDto>(`/api/canteen/inventory/stock-requests/${id}`, data);
export const deleteCanteenStockRequestApi = (id: number) =>
  deleteReq<{ success: boolean }>(`/api/canteen/inventory/stock-requests/${id}`);
export const dispatchCanteenStockRequestApi = (id: number, data: { issuedQuantity?: number; adminNotes?: string }) =>
  patchJson<CanteenStockRequestDto>(`/api/canteen/inventory/stock-requests/${id}/dispatch`, data);
export const receiveCanteenStockRequestApi = (id: number, data: { receivedQuantity?: number; remarks?: string }) =>
  patchJson<CanteenStockRequestDto>(`/api/canteen/inventory/stock-requests/${id}/received`, data);
export const rejectCanteenStockRequestApi = (id: number, reason: string) =>
  patchJson<CanteenStockRequestDto>(`/api/canteen/inventory/stock-requests/${id}/reject`, { reason });

// Feedback, Reports & Settings
export const fetchCanteenFeedbackApi = (params: Record<string, any> = {}) =>
  apiClient<CanteenFeedbackDto[]>(`/api/canteen/feedback${buildQuery(params)}`);
export const createCanteenFeedbackApi = (data: any) =>
  postJson<CanteenFeedbackDto>('/api/canteen/feedback', data);
export const resolveCanteenFeedbackApi = (id: number, resolutionNote: string, status = 'Resolved') =>
  postJson<CanteenFeedbackDto>(`/api/canteen/feedback/${id}/resolve`, { status, resolutionNote });

export const fetchCanteenSalesReportApi = (params: { outletId?: number | string; fromDate?: string; toDate?: string; branch?: string } = {}) =>
  apiClient<any>(`/api/canteen/reports/sales${buildQuery(params)}`);

export const fetchCanteenSettingsApi = (params: { outletId?: number | string; branch?: string } = {}) =>
  apiClient<CanteenSettingsDto>(`/api/canteen/settings${buildQuery(params)}`);
export const updateCanteenSettingsApi = (data: CanteenSettingsDto) =>
  putJson<CanteenSettingsDto>('/api/canteen/settings', data);
