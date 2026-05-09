import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_BACKEND_URL || ''
});

// Auto-inject token on every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('hearts_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auto-handle 401 → clear session → redirect to login
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('hearts_token');
      localStorage.removeItem('hearts_user');
      window.location.href = '/';
    }
    return Promise.reject(err);
  }
);

export default api;
