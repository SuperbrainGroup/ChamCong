import axios from 'axios';
import { getLocalDeviceMac } from '../utils/deviceMac';
import type {
  PunchState,
  PunchItem,
  UserRequestItem,
  LeaveBalanceSummary,
  PublishedTimesheetData,
  TimesheetDayItem,
  TimesheetPeriodItem,
  BranchLocationItem,
  BranchNetworkItem,
  HrDashboardSummary,
  AppNotification,
  EmployeeDevice,
  WorkSchedule,
  CompanyShiftConfig
} from '../types';

const envApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');
export const API_BASE = `${envApiUrl}/api`;

export const api = axios.create({
  baseURL: API_BASE,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Gửi ngữ cảnh hội sở đang chọn (nếu có) để phân biệt khi nhân sự có quyền đa hội sở
    const savedCompanyRaw = localStorage.getItem('selectedCompany');
    if (savedCompanyRaw && config.headers && !config.headers['X-Company-Id']) {
      try {
        const parsedCompany = JSON.parse(savedCompanyRaw);
        if (parsedCompany?.id) {
          config.headers['X-Company-Id'] = String(parsedCompany.id);
        }
      } catch {
        // Bỏ qua nếu dữ liệu localStorage không hợp lệ
      }
    }

    // Inject Device Secret từ kho lưu trữ thiết bị
    const deviceSecret = localStorage.getItem('device_secret');
    if (deviceSecret && config.headers) {
      config.headers['X-Device-Secret'] = deviceSecret;
    }

    // Inject Device MAC cục bộ của chính máy tính hiện tại
    const deviceMac = getLocalDeviceMac();
    if (deviceMac && config.headers) {
      config.headers['X-Device-Mac'] = deviceMac;
    }

    // Sinh X-Request-Id (GUID) cho các lệnh ghi để chống bấm trùng
    const method = config.method?.toUpperCase();
    if ((method === 'POST' || method === 'PUT' || method === 'DELETE') && config.headers && !config.headers['X-Request-Id']) {
      try {
        config.headers['X-Request-Id'] = crypto.randomUUID();
      } catch {
        // Fallback cho trình duyệt cũ
        config.headers['X-Request-Id'] = 'req-' + Math.random().toString(36).substring(2) + Date.now().toString(36);
      }
    }

    if (config.data instanceof FormData) {
      if (config.headers) {
        delete config.headers['Content-Type'];
      }
    } else {
      if (config.headers && !config.headers['Content-Type']) {
        config.headers['Content-Type'] = 'application/json';
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let isReloadingForAuth = false;
let failedQueue: Array<{
  resolve: (value?: any) => void;
  reject: (reason?: any) => void;
}> = [];

const clearSessionAndReloadOnce = () => {
  const hadSession = Boolean(
    localStorage.getItem('token') ||
    localStorage.getItem('refreshToken') ||
    localStorage.getItem('user')
  );
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
  if (hadSession && !isReloadingForAuth) {
    isReloadingForAuth = true;
    window.location.reload();
  }
};

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const errorData = error.response?.data;
    console.warn(`[API Response] ${originalRequest?.method?.toUpperCase()} ${originalRequest?.url} (${error.response?.status})`, errorData);

    const isAuthEndpoint = originalRequest?.url?.includes('/auth/login') || originalRequest?.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && !originalRequest?._retry && !isAuthEndpoint) {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        if (isRefreshing) {
          return new Promise((resolve, reject) => {
            failedQueue.push({ resolve, reject });
          })
            .then((token) => {
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${token}`;
              }
              return api(originalRequest);
            })
            .catch((err) => Promise.reject(err));
        }

        originalRequest._retry = true;
        isRefreshing = true;

        try {
          const res = await axios.post(`${API_BASE}/auth/refresh`, { refreshToken });
          const newAccessToken = res.data.accessToken || res.data.token;
          const newRefreshToken = res.data.refreshToken;

          localStorage.setItem('token', newAccessToken);
          if (newRefreshToken) {
            localStorage.setItem('refreshToken', newRefreshToken);
          }

          api.defaults.headers.common.Authorization = `Bearer ${newAccessToken}`;
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          }

          processQueue(null, newAccessToken);
          return api(originalRequest);
        } catch (refreshErr) {
          processQueue(refreshErr, null);
          clearSessionAndReloadOnce();
          return Promise.reject(refreshErr);
        } finally {
          isRefreshing = false;
        }
      } else {
        clearSessionAndReloadOnce();
      }
    }

    return Promise.reject(error);
  }
);

// --- 1. CHẤM CÔNG DI ĐỘNG (ATTENDANCE API) ---
export const attendanceApi = {
  getState: async (): Promise<PunchState> => {
    const res = await api.get('/v1/attendance/state');
    return res.data;
  },

  punch: async (payload: {
    clientRequestId?: string;
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    gpsError?: string;
    channel: 'MOBILE_PWA' | 'PC_WEB';
    macAddress?: string;
    punchType?: 'AUTO' | 'CHECK_IN' | 'CHECK_OUT';
  }) => {
    const res = await api.post('/v1/attendance/punch', payload);
    return res.data;
  },

  getHistory: async (from?: string, to?: string) => {
    const res = await api.get('/v1/attendance/history', { params: { from, to } });
    return res.data;
  },

  getIssues: async (periodId?: number) => {
    const res = await api.get('/v1/attendance/issues', { params: { periodId } });
    return res.data;
  },

  // Dành cho HCNS
  getHrPunches: async (params?: {
    date?: string;
    fromDate?: string;
    toDate?: string;
    branch?: string;
    status?: string;
    reviewState?: string;
    employeeCode?: string;
    onlyValid?: boolean;
    onlyInvalid?: boolean;
    limit?: number;
  }) => {
    const res = await api.get('/v1/hr/punches', { params });
    return res.data;
  },

  reviewPunches: async (ids: number[], action: 'ACCEPT' | 'REJECT', note?: string) => {
    const res = await api.post('/v1/hr/punches/review', { ids, action, note });
    return res.data;
  },

  deletePunches: async (ids: number[]) => {
    const res = await api.delete('/v1/hr/punches', { data: { ids } });
    return res.data;
  },

  deletePunch: async (id: number) => {
    const res = await api.delete(`/v1/hr/punches/${id}`);
    return res.data;
  },

  deletePunchesByRange: async (params: { fromDate: string; toDate: string; branch?: string; companyId?: number }) => {
    const res = await api.delete('/v1/hr/punches/by-range', { params });
    return res.data;
  }
};

// --- 2. QUẢN LÝ THIẾT BỊ (DEVICES API) ---
export const devicesApi = {
  register: async (payload: {
    deviceType: 'MOBILE' | 'PC';
    deviceName?: string;
    operatingSystem?: string;
    browserInfo?: string;
    fingerprintHash?: string;
  }) => {
    const res = await api.post('/v1/devices/register', payload);
    return res.data;
  },

  getMyDevices: async (): Promise<{ mobile: EmployeeDevice | null; pc: EmployeeDevice | null; mobileDevices?: EmployeeDevice[] }> => {
    const res = await api.get('/v1/devices/mine');
    return res.data;
  },

  registerMacAddress: async (payload: { macAddress: string; deviceName?: string }) => {
    const res = await api.post('/v1/devices/register-mac', payload);
    return res.data;
  },

  // Dành cho HCNS
  getHrDevices: async (status?: string, branch?: string): Promise<EmployeeDevice[]> => {
    const res = await api.get('/v1/hr/devices', { params: { status, branch } });
    return res.data;
  },

  decideDevice: async (id: number, action: 'APPROVE' | 'REJECT', note?: string) => {
    const res = await api.post(`/v1/hr/devices/${id}/decision`, { action, note });
    return res.data;
  },

  revokeDevice: async (id: number, note?: string) => {
    const res = await api.post(`/v1/hr/devices/${id}/revoke`, { note });
    return res.data;
  },

  updateDeviceMac: async (id: number, macAddress: string) => {
    const res = await api.put(`/v1/hr/devices/${id}/mac`, { macAddress });
    return res.data;
  },

  deleteDeviceMac: async (id: number) => {
    const res = await api.delete(`/v1/hr/devices/${id}/mac`);
    return res.data;
  },

  deleteDevice: async (id: number) => {
    const res = await api.delete(`/v1/hr/devices/${id}`);
    return res.data;
  }
};

// --- 3. ĐƠN TỪ & NGHỈ PHÉP (REQUESTS API) ---
export const requestsApi = {
  submit: async (formData: FormData) => {
    const res = await api.post('/v1/requests', formData);
    return res.data;
  },

  getMyRequests: async (status?: string): Promise<UserRequestItem[]> => {
    const res = await api.get('/v1/requests/mine', { params: { status } });
    return res.data;
  },

  getById: async (id: number) => {
    const res = await api.get(`/v1/requests/${id}`);
    return res.data;
  },

  cancel: async (id: number) => {
    const res = await api.post(`/v1/requests/${id}/cancel`);
    return res.data;
  },

  update: async (id: number, formData: FormData) => {
    const res = await api.put(`/v1/requests/${id}`, formData);
    return res.data;
  },

  deleteAttachment: async (id: number) => {
    const res = await api.delete(`/v1/attachments/${id}`);
    return res.data;
  },

  // Dành cho HCNS
  getHrRequests: async (status?: string, branch?: string, type?: string): Promise<UserRequestItem[]> => {
    const res = await api.get('/v1/hr/requests', { params: { status, branch, type } });
    return res.data;
  },

  decideRequest: async (id: number, action: 'APPROVE' | 'REJECT', note?: string) => {
    const res = await api.post(`/v1/hr/requests/${id}/decision`, { action, note });
    return res.data;
  },

  batchDecideRequests: async (requestIds: number[], action: 'APPROVE' | 'REJECT', note?: string) => {
    const res = await api.post('/v1/hr/requests/batch-decision', { requestIds, action, note });
    return res.data;
  },

  deleteHrRequest: async (id: number) => {
    const res = await api.delete(`/v1/hr/requests/${id}`);
    return res.data;
  },

  batchDeleteHrRequests: async (requestIds: number[]) => {
    const res = await api.post('/v1/hr/requests/batch-delete', { requestIds });
    return res.data;
  },

  getAttachmentUrl: (id: number, download = false) => {
    const token = localStorage.getItem('token') || '';
    const params = new URLSearchParams();
    if (token) params.set('token', token);
    if (download) params.set('download', 'true');
    const qs = params.toString();
    return `${API_BASE}/v1/attachments/${id}${qs ? `?${qs}` : ''}`;
  }
};

// --- 4. HỒ SƠ & QUỸ PHÉP (PROFILE API) ---
export const profileApi = {
  getMe: async () => {
    const res = await api.get('/v1/profile/me');
    return res.data;
  },

  getLeaveBalance: async (): Promise<LeaveBalanceSummary> => {
    const res = await api.get('/v1/profile/leave/balance');
    return res.data;
  }
};

// --- 5. BẢNG CÔNG & KHIẾU NẠI (TIMESHEET API) ---
export const timesheetApi = {
  getMyTimesheet: async (periodId: number = 0): Promise<PublishedTimesheetData> => {
    const res = await api.get('/v1/timesheet/mine', { params: { periodId } });
    return res.data;
  },

  getMyPeriods: async (): Promise<TimesheetPeriodItem[]> => {
    const res = await api.get('/v1/timesheet/periods');
    return res.data;
  },

  submitDispute: async (publicationId: number, content: string, workDate?: string) => {
    const res = await api.post('/v1/timesheet/disputes', { publicationId, content, workDate });
    return res.data;
  },

  // Dành cho HCNS
  publish: async (periodId: number, branchCode: string, note?: string) => {
    const res = await api.post('/v1/hr/timesheet/publish', { periodId, branchCode, note });
    return res.data;
  },

  retract: async (publicationId: number, note?: string) => {
    const res = await api.post('/v1/hr/timesheet/retract', { publicationId, note });
    return res.data;
  },

  getDisputes: async (publicationId?: number, status?: string) => {
    const res = await api.get('/v1/hr/timesheet/disputes', { params: { publicationId, status } });
    return res.data;
  },

  resolveDispute: async (id: number, action: 'ACCEPT' | 'REJECT', response: string) => {
    const res = await api.post(`/v1/hr/timesheet/disputes/${id}/resolve`, { action, response });
    return res.data;
  },

  getEmployeeTimesheet: async (params?: { employeeId?: number; employeeCode?: string; periodId?: number; companyId?: number }): Promise<PublishedTimesheetData> => {
    const res = await api.get('/v1/hr/timesheet/employee', { params });
    return res.data;
  }
};

// --- 6. CẤU HÌNH VỊ TRÍ & MẠNG HỘI SỞ (BRANCH SETTINGS API) ---
export const branchSettingsApi = {
  getLocations: async (branchCode: string): Promise<BranchLocationItem[]> => {
    const res = await api.get(`/v1/hr/branches/${branchCode}/locations`);
    return res.data;
  },

  addLocation: async (branchCode: string, payload: { locationName: string; latitude: number; longitude: number; radiusMeters?: number }) => {
    const res = await api.post(`/v1/hr/branches/${branchCode}/locations`, payload);
    return res.data;
  },

  deleteLocation: async (branchCode: string, id: number) => {
    const res = await api.delete(`/v1/hr/branches/${branchCode}/locations/${id}`);
    return res.data;
  },

  getNetworks: async (branchCode: string): Promise<BranchNetworkItem[]> => {
    const res = await api.get(`/v1/hr/branches/${branchCode}/networks`);
    return res.data;
  },

  addNetwork: async (branchCode: string, payload: { cidr: string; description?: string; validFrom?: string; validTo?: string }) => {
    const res = await api.post(`/v1/hr/branches/${branchCode}/networks`, payload);
    return res.data;
  },

  useMyIp: async (branchCode: string, clientPublicIp?: string) => {
    const res = await api.post(`/v1/hr/branches/${branchCode}/networks/use-my-ip`, { clientPublicIp });
    return res.data;
  },

  deleteNetwork: async (branchCode: string, id: number) => {
    const res = await api.delete(`/v1/hr/branches/${branchCode}/networks/${id}`);
    return res.data;
  }
};

// --- 7. HCNS DASHBOARD & CẢNH BÁO ---
export const hrDashboardApi = {
  getSummary: async (branch?: string): Promise<HrDashboardSummary> => {
    const res = await api.get('/v1/hr/dashboard/summary', { params: { branch } });
    return res.data;
  },

  getAlerts: async () => {
    const res = await api.get('/v1/hr/dashboard/alerts');
    return res.data;
  },

  ackAlert: async (id: number) => {
    const res = await api.post(`/v1/hr/dashboard/alerts/${id}/ack`);
    return res.data;
  }
};

// --- 8. THÔNG BÁO (NOTIFICATIONS API) ---
export const notificationsApi = {
  getMyNotifications: async (companyId?: number): Promise<{ unreadCount: number; notifications: AppNotification[] }> => {
    const res = await api.get('/v1/notifications', { params: companyId ? { companyId } : undefined });
    return res.data;
  },

  markAsRead: async (id: number) => {
    const res = await api.post(`/v1/notifications/${id}/read`);
    return res.data;
  },

  markAllAsRead: async () => {
    const res = await api.post('/v1/notifications/read-all');
    return res.data;
  }
};

// --- 9. CẤU HÌNH NỀN TẢNG (PLATFORM SETTINGS API) ---
export interface PlatformSettings {
  siteTitle: string;
  siteSubtitle: string;
  logoUrl: string;
  faviconUrl: string;
  copyrightText: string;
  brandColor: string;
  sidebarColor?: string;
}

export const platformApi = {
  getSettings: async (): Promise<PlatformSettings> => {
    const res = await api.get('/platform/settings');
    return res.data;
  },

  updateSettings: async (payload: PlatformSettings): Promise<PlatformSettings> => {
    const res = await api.put('/platform/settings', payload);
    return res.data;
  },

  uploadLogo: async (file: File): Promise<{ logoUrl: string; message: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/platform/logo', formData);
    return res.data;
  },

  uploadFavicon: async (file: File): Promise<{ faviconUrl: string; message: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/platform/favicon', formData);
    return res.data;
  }
};

// --- 10. CA LÀM VIỆC HỘI SỞ (SHIFT HOURS API) ---
export interface ShiftHoursData {
  shiftStart: string;
  shiftEnd: string;
  lunchStart: string;
  lunchMinutes: number;
  checkoutPrepareMinutes: number;
  checkoutStartTime: string;
  standardHoursRange: string;
  companyName: string;
  gracePeriodMinutes: number;
  graceMaxTimesMonth: number;
}

export const shiftHoursApi = {
  get: async (companyId: number): Promise<ShiftHoursData> => {
    const res = await api.get(`/companies/${companyId}/shift-hours`);
    return res.data;
  },
  save: async (companyId: number, data: {
    shiftStart: string;
    shiftEnd: string;
    lunchStart?: string;
    lunchMinutes?: number;
    checkoutPrepareMinutes?: number;
    gracePeriodMinutes?: number;
    graceMaxTimesMonth?: number;
  }): Promise<{ message: string }> => {
    const res = await api.post(`/companies/${companyId}/shift-hours`, data);
    return res.data;
  }
};

// --- 11. ĐĂNG KÝ LỊCH LÀM VIỆC (WORK SCHEDULES API) ---
export const schedulesApi = {
  getMySchedules: async (from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const res = await api.get<{
      employee: any;
      companyShift?: CompanyShiftConfig;
      schedules: WorkSchedule[];
      companyCalendar?: {
        id: number;
        date: string;
        dayType: number;
        halfSession?: string;
        companyOffCode?: string;
        note?: string;
      }[];
    }>(`/schedules/my?${params}`);
    return res.data;
  },
  register: async (
    datesOrPayload: string[] | { dates: string[]; shiftCode?: string; startTime?: string; endTime?: string; note?: string },
    shiftCode = 'FULL',
    note?: string
  ) => {
    const payload = Array.isArray(datesOrPayload)
      ? { dates: datesOrPayload, shiftCode, note }
      : {
          dates: datesOrPayload.dates,
          shiftCode: datesOrPayload.shiftCode || 'FULL',
          startTime: datesOrPayload.startTime,
          endTime: datesOrPayload.endTime,
          note: datesOrPayload.note
        };
    const res = await api.post<{ message: string }>('/schedules/register', payload);
    return res.data;
  },
  cancel: async (id: number) => {
    const res = await api.delete<{ message: string }>(`/schedules/${id}`);
    return res.data;
  },
  getEligibleEmployees: async (companyId: number) => {
    const res = await api.get<import('../types').EligibleScheduleEmployee[]>(`/schedules/company/${companyId}/eligible-employees`);
    return res.data;
  },
  getCompanySchedules: async (
    companyId: number,
    from?: string,
    to?: string,
    employeeCode?: string,
    employeeType?: string
  ) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (employeeCode) params.set('employeeCode', employeeCode);
    if (employeeType && employeeType !== 'ALL') params.set('employeeType', employeeType);
    const res = await api.get<WorkSchedule[]>(`/schedules/company/${companyId}?${params}`);
    return res.data;
  },
  hrBatchRegister: async (
    companyId: number,
    employeeCode: string,
    dates: string[],
    shiftCode = 'FULL',
    note?: string,
    startTime?: string,
    endTime?: string
  ) => {
    const res = await api.post<{ message: string }>(`/schedules/company/${companyId}/batch`, {
      employeeCode,
      dates,
      shiftCode,
      startTime,
      endTime,
      note
    });
    return res.data;
  }
};

export const trainingApi = {
  uploadFile: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post<{ url: string; fileName: string; fileType: string; size: number }>(
      '/training/upload',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return res.data;
  },
  getDocuments: async (companyId?: number) => {
    const res = await api.get<import('../types').TrainingDocument[]>(
      `/training/documents${companyId ? `?companyId=${companyId}` : ''}`
    );
    return res.data;
  },
  createDocument: async (payload: any) => {
    const res = await api.post<{ id: number; message: string }>('/training/documents', payload);
    return res.data;
  },
  updateDocument: async (id: number, payload: any) => {
    const res = await api.put<{ id: number; message: string }>(`/training/documents/${id}`, payload);
    return res.data;
  },
  deleteDocument: async (id: number) => {
    const res = await api.delete<{ message: string }>(`/training/documents/${id}`);
    return res.data;
  },
  getQuestions: async (companyId?: number, documentId?: number) => {
    const params = new URLSearchParams();
    if (companyId) params.set('companyId', String(companyId));
    if (documentId) params.set('documentId', String(documentId));
    const q = params.toString();
    const res = await api.get<import('../types').TrainingQuestion[]>(`/training/questions${q ? `?${q}` : ''}`);
    return res.data;
  },
  createQuestion: async (payload: any) => {
    const res = await api.post<{ id: number; message: string }>('/training/questions', payload);
    return res.data;
  },
  updateQuestion: async (id: number, payload: any) => {
    const res = await api.put<{ id: number; message: string }>(`/training/questions/${id}`, payload);
    return res.data;
  },
  deleteQuestion: async (id: number) => {
    const res = await api.delete<{ message: string }>(`/training/questions/${id}`);
    return res.data;
  },
  getReports: async (companyId?: number, departmentId?: number, positionId?: number) => {
    const params = new URLSearchParams();
    if (companyId) params.set('companyId', String(companyId));
    if (departmentId) params.set('departmentId', String(departmentId));
    if (positionId) params.set('positionId', String(positionId));
    const q = params.toString();
    const res = await api.get<{
      companyId: number;
      lockedDepartmentId?: number | null;
      employees: import('../types').TrainingReportRow[];
    }>(`/training/reports${q ? `?${q}` : ''}`);
    return res.data;
  }
};

export const essTrainingApi = {
  getDocuments: async () => {
    const res = await api.get<import('../types').EssTrainingDocument[]>('/ess/training/documents');
    return res.data;
  },
  markViewed: async (documentId: number) => {
    const res = await api.post<{ documentId: number; isViewed: boolean }>(`/ess/training/documents/${documentId}/view`, {});
    return res.data;
  },
  getQuiz: async () => {
    const res = await api.get<{
      totalQuestions: number;
      questions: import('../types').EssQuizQuestion[];
      lastResult: import('../types').EssQuizLastResult | null;
    }>('/ess/training/quiz');
    return res.data;
  },
  submitQuiz: async (answers: { questionId: number; selectedOptionKey: string }[]) => {
    const res = await api.post<import('../types').EssQuizSubmitResponse>('/ess/training/quiz/submit', { answers });
    return res.data;
  }
};

export const recurringServicesApi = {
  getAll: async (params?: {
    companyId?: number;
    category?: string;
    entryType?: string;
    billingCycle?: string;
    status?: string;
    search?: string;
    month?: number;
    year?: number;
  }) => {
    const res = await api.get<{
      canViewAll: boolean;
      summary: {
        totalCount: number;
        activeCount: number;
        overdueCount: number;
        dueSoonCount: number;
        monthExpenseTotal: number;
        monthIncomeTotal: number;
      };
      items: import('../types').RecurringServiceItem[];
    }>('/recurring-services', { params });
    return res.data;
  },
  getCalendar: async (params: { companyId?: number; month: number; year: number }) => {
    const res = await api.get<{
      month: number;
      year: number;
      totalMonthExpense: number;
      totalMonthIncome: number;
      eventCount: number;
      events: import('../types').RecurringServiceCalendarEvent[];
      overdueCarryOver: Array<{
        serviceId: number;
        dueDate: string;
        serviceCode: string;
        name: string;
        entryType: string;
        category: string;
        providerName?: string | null;
        amount: number;
        daysOverdue: number;
        ownerName?: string | null;
      }>;
    }>('/recurring-services/calendar', { params });
    return res.data;
  },
  getAssignableEmployees: async (companyId?: number) => {
    const res = await api.get<{
      companyId: number;
      currentEmployeeId?: number | null;
      canViewAll: boolean;
      departmentManagerIds: number[];
      employees: Array<{
        id: number;
        employeeCode: string;
        fullName: string;
        departmentId?: number | null;
        departmentName?: string | null;
        positionTitle?: string | null;
        isDepartmentManager: boolean;
      }>;
    }>('/recurring-services/assignable-employees', { params: companyId ? { companyId } : undefined });
    return res.data;
  },
  getById: async (id: number) => {
    const res = await api.get<{
      service: import('../types').RecurringServiceItem;
      paymentLogs: import('../types').RecurringServicePaymentLog[];
    }>(`/recurring-services/${id}`);
    return res.data;
  },
  create: async (payload: any) => {
    const res = await api.post<{ id: number; serviceCode: string; message: string }>('/recurring-services', payload);
    return res.data;
  },
  update: async (id: number, payload: any) => {
    const res = await api.put<{ message: string }>(`/recurring-services/${id}`, payload);
    return res.data;
  },
  remove: async (id: number) => {
    const res = await api.delete<{ message: string }>(`/recurring-services/${id}`);
    return res.data;
  },
  markPaid: async (id: number, payload: { paidDate?: string; amount?: number; formSubmissionId?: number; note?: string; advanceCycle?: boolean }) => {
    const res = await api.post<{ message: string; nextDueDate: string; status: string }>(`/recurring-services/${id}/mark-paid`, payload);
    return res.data;
  },
  linkForm: async (id: number, payload: { formSubmissionId: number; amount?: number; note?: string }) => {
    const res = await api.post<{ message: string }>(`/recurring-services/${id}/link-form`, payload);
    return res.data;
  }
};

export const directorAssistantApi = {
  getContext: async (companyId?: number) => {
    const res = await api.get<any>('/assistant/context', {
      params: companyId ? { companyId } : undefined
    });
    return res.data;
  },
  testAiKey: async (apiKey: string) => {
    const res = await api.post<{
      success: boolean;
      provider?: string;
      providerLabel?: string;
      model?: string;
      latencyMs?: number;
      message: string;
      testedModels?: string[];
    }>('/assistant/ai/test-key', {}, {
      headers: { 'X-AI-Api-Key': apiKey }
    });
    return res.data;
  },
  chatWithAi: async (
    apiKey: string,
    payload: {
      companyId?: number;
      message: string;
      provider?: string;
      model?: string;
      history?: Array<{ role: string; content: string }>;
    }
  ) => {
    const res = await api.post<{
      reply: string;
      provider?: string;
      providerLabel?: string;
      model?: string;
    }>('/assistant/ai/chat', payload, {
      headers: { 'X-AI-Api-Key': apiKey }
    });
    return res.data;
  }
};

