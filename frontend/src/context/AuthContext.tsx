import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { User, Company } from '../types';
import { api } from '../api/client';

interface AuthContextType {
  user: User | null;
  companies: Company[];
  selectedCompany: Company | null;
  setSelectedCompany: (company: Company | null) => void;
  login: (token: string, user: User) => void;
  logout: () => void;
  refreshCompanies: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(() => {
    const saved = localStorage.getItem('selectedCompany');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(true);

  const fetchCompanies = useCallback(async () => {
    try {
      const res = await api.get<Company[]>('/companies');
      setCompanies(res.data);

      if (res.data.length > 0) {
        setSelectedCompany((prev) => {
          if (prev && res.data.some((c) => c.id === prev.id)) {
            return prev;
          }
          localStorage.setItem('selectedCompany', JSON.stringify(res.data[0]));
          return res.data[0];
        });
      } else {
        setSelectedCompany(null);
        localStorage.removeItem('selectedCompany');
      }
    } catch (err) {
      console.error('Lỗi khi tải danh sách hội sở:', err);
    }
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    localStorage.removeItem('selectedCompany');
    setUser(null);
    setCompanies([]);
    setSelectedCompany(null);
  }, []);

  useEffect(() => {
    const init = async () => {
      const token = localStorage.getItem('token');
      const refreshToken = localStorage.getItem('refreshToken');
      if ((token && token !== 'undefined' && token !== 'null') || (refreshToken && refreshToken !== 'undefined' && refreshToken !== 'null')) {
        try {
          const res = await api.get('/auth/me');
          setUser(res.data);
          localStorage.setItem('user', JSON.stringify(res.data));
          await fetchCompanies();
        } catch (err: any) {
          if (err.response?.status === 401) {
            logout();
          } else {
            const savedUser = localStorage.getItem('user');
            if (savedUser) {
              try {
                setUser(JSON.parse(savedUser));
                fetchCompanies().catch(() => {});
              } catch {}
            }
          }
        }
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        setUser(null);
      }
      setLoading(false);
    };
    init();
  }, [fetchCompanies, logout]);

  const login = useCallback((token: string, newUser: User) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(newUser));
    localStorage.removeItem('selectedCompany');
    setSelectedCompany(null);
    setUser(newUser);
    fetchCompanies();
  }, [fetchCompanies]);

  const handleSetSelectedCompany = useCallback((c: Company | null) => {
    setSelectedCompany(c);
    if (c) {
      localStorage.setItem('selectedCompany', JSON.stringify(c));
    } else {
      localStorage.removeItem('selectedCompany');
    }
  }, []);

  const contextValue = useMemo<AuthContextType>(
    () => ({
      user,
      companies,
      selectedCompany,
      setSelectedCompany: handleSetSelectedCompany,
      login,
      logout,
      refreshCompanies: fetchCompanies,
      loading,
    }),
    [user, companies, selectedCompany, handleSetSelectedCompany, login, logout, fetchCompanies, loading]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
