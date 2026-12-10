import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, type Profile, type Reminders, type User } from '../lib/api';
import { useToast } from './ToastContext';

interface AuthState {
  user: User | null;
  profile: Profile | null;
  reminders: Reminders | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName?: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (profile: Profile) => void;
  updateReminders: (reminders: Reminders) => void;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

interface MeResponse {
  user: User | null;
  profile: Profile | null;
  reminders?: Reminders | null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [reminders, setReminders] = useState<Reminders | null>(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<MeResponse>('/api/auth/me');
      setUser(data.user);
      setProfile(data.profile);
      setReminders(data.reminders ?? null);
    } catch {
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.post<{ user: User; profile: Profile }>('/api/auth/login', {
        email,
        password,
      });
      setUser(data.user);
      setProfile(data.profile);
      toast.success('Welcome back', `Signed in as ${data.user.email}`);
      void refresh();
    },
    [refresh, toast],
  );

  const register = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const data = await api.post<{ user: User; profile: Profile }>('/api/auth/register', {
        email,
        password,
        displayName,
      });
      setUser(data.user);
      setProfile(data.profile);
      toast.success('Account created', 'Complete your profile to unlock eligibility checks.');
      void refresh();
    },
    [refresh, toast],
  );

  const logout = useCallback(async () => {
    await api.post('/api/auth/logout');
    setUser(null);
    setProfile(null);
    setReminders(null);
    toast.info('Signed out', 'Your session has ended.');
  }, [toast]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      profile,
      reminders,
      loading,
      refresh,
      login,
      register,
      logout,
      updateProfile: setProfile,
      updateReminders: setReminders,
      setUser,
    }),
    [user, profile, reminders, loading, refresh, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
