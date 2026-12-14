import React, { createContext, useContext, useEffect, useState } from 'react';
import { authApi } from '../services/api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [admin, setAdmin] = useState(() => {
    const saved = localStorage.getItem('numberhub_admin');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem('numberhub_token') || null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const verifyAuth = async () => {
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const res = await authApi.me();
        if (res.data?.success) {
          setAdmin(res.data.admin);
          localStorage.setItem('numberhub_admin', JSON.stringify(res.data.admin));
        }
      } catch (err) {
        logout();
      } finally {
        setLoading(false);
      }
    };

    verifyAuth();
  }, [token]);

  const login = async (email, password) => {
    const res = await authApi.login(email, password);
    if (res.data?.success) {
      const newToken = res.data.token;
      const adminData = res.data.admin;

      localStorage.setItem('numberhub_token', newToken);
      localStorage.setItem('numberhub_admin', JSON.stringify(adminData));
      setToken(newToken);
      setAdmin(adminData);
      return { success: true };
    }
    return { success: false, message: res.data?.message || 'Login failed' };
  };

  const logout = () => {
    localStorage.removeItem('numberhub_token');
    localStorage.removeItem('numberhub_admin');
    setToken(null);
    setAdmin(null);
  };

  return (
    <AuthContext.Provider
      value={{
        admin,
        token,
        isAuthenticated: Boolean(token && admin),
        loading,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
