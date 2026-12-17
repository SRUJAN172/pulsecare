import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from './api.js';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const homeFor = (role) => `/${role || 'login'}`;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!localStorage.getItem('pc_token')) { setReady(true); return; }
    api.get('/auth/me').then((r) => setUser(r.data.user)).catch(() => localStorage.removeItem('pc_token')).finally(() => setReady(true));
  }, []);

  const accept = useCallback((data) => {
    localStorage.setItem('pc_token', data.token);
    setUser(data.user);
    navigate(homeFor(data.user.role));
  }, [navigate]);

  const login = useCallback(async (email, password) => accept((await api.post('/auth/login', { email, password })).data), [accept]);
  const register = useCallback(async (body) => accept((await api.post('/auth/register', body)).data), [accept]);
  const logout = useCallback(() => { localStorage.removeItem('pc_token'); setUser(null); navigate('/login'); }, [navigate]);

  return <AuthCtx.Provider value={{ user, ready, login, register, logout }}>{children}</AuthCtx.Provider>;
}
