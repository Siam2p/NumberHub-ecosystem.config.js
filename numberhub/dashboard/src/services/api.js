import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach JWT token if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('numberhub_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor: handle 401 unauthorized
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // If unauthorized, clear auth state
      if (!window.location.pathname.includes('/login')) {
        localStorage.removeItem('numberhub_token');
        localStorage.removeItem('numberhub_admin');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  login: (email, password) => api.post('/auth/login', { email, password }),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  updateCredentials: (data) => api.patch('/auth/credentials', data),
};

export const adminApi = {
  getDashboard: () => api.get('/admin/dashboard'),
  syncNumbers: (countryCode) => api.post('/admin/numbers/sync', { countryCode }),
  getAuditLogs: (params) => api.get('/admin/audit-logs', { params }),
  getSettings: () => api.get('/admin/settings'),
};

export const userApi = {
  getUsers: (params) => api.get('/admin/users', { params }),
  getUserById: (id) => api.get(`/users/${id}`),
  blockUser: (id, isBlocked, reason) => api.patch(`/users/${id}/block`, { isBlocked, reason }),
  updateBalance: (id, balance) => api.patch(`/users/${id}/balance`, { balance }),
  updateRole: (id, role) => api.patch(`/users/${id}/role`, { role }),
  updateApproval: (id, approvalStatus) => api.patch(`/users/${id}/approval`, { approvalStatus }),
};

export const countryApi = {
  getCountries: () => api.get('/countries'),
  createCountry: (data) => api.post('/countries', data),
  updateCountry: (id, data) => api.patch(`/countries/${id}`, data),
};

export const numberApi = {
  getNumbers: (params) => api.get('/admin/numbers', { params }),
  getAvailable: (countryCode) => api.get('/numbers/available', { params: { countryCode } }),
  createNumber: (data) => api.post('/numbers', data),
  deleteNumber: (id) => api.delete(`/numbers/${id}`),
  bulkDeleteNumbers: (payload) => api.post('/numbers/bulk-delete', payload),
  bulkUploadNumbers: (rawText) => api.post('/numbers/bulk-upload', { rawText }),
  getWhatsAppStatus: () => api.get('/numbers/whatsapp/status'),
  connectWhatsApp: () => api.post('/numbers/whatsapp/connect'),
  requestWhatsAppPairingCode: (phoneNumber) => api.post('/numbers/whatsapp/pairing-code', { phoneNumber }),
  disconnectWhatsApp: () => api.post('/numbers/whatsapp/disconnect'),
  checkWhatsAppNumbers: (limit = 200) => api.post('/numbers/whatsapp/check', { limit }),
};

export const assignmentApi = {
  getAssignments: (params) => api.get('/admin/assignments', { params }),
  createAssignment: (data) => api.post('/assignments', data),
  releaseAssignment: (id, reason) => api.post(`/assignments/${id}/release`, { reason }),
};

export const messageApi = {
  getMessages: (params) => api.get('/admin/messages', { params }),
  getMessageById: (id) => api.get(`/messages/${id}`),
};

export default api;
