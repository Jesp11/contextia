import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
} from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  api,
  ApiClientError,
  type MeResponse,
  type ProjectListItem,
  setUnauthorizedHandler,
} from './api';

interface AuthContextValue {
  me: MeResponse | null;
  projects: ProjectListItem[];
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      queryClient.setQueryData(['auth', 'me'], null);
      if (location.pathname !== '/login') {
        navigate('/login', {
          replace: true,
          state: { from: `${location.pathname}${location.search}` },
        });
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [location.pathname, location.search, navigate, queryClient]);

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        return await api.getMe();
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 30_000,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', 'list'],
    queryFn: async () => {
      const res = await api.listProjects();
      return res.projects;
    },
    enabled: Boolean(meQuery.data),
    staleTime: 30_000,
  });

  const login = useCallback(
    async (email: string, password: string) => {
      await api.login(email, password);
      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    await api.logout();
    queryClient.clear();
    navigate('/login', { replace: true });
  }, [navigate, queryClient]);

  const refreshAuth = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    await queryClient.invalidateQueries({ queryKey: ['projects'] });
  }, [queryClient]);

  const projects = useMemo<ProjectListItem[]>(() => {
    if (projectsQuery.data) return projectsQuery.data;
    return (meQuery.data?.projects ?? []).map((p) => ({
      id: p.projectId,
      slug: p.slug,
      name: p.name,
      githubRepo: null,
      branchEnvMap: { develop: 'dev', staging: 'qa', main: 'prod' },
      role: p.role,
      createdAt: '',
    }));
  }, [meQuery.data?.projects, projectsQuery.data]);

  const value = useMemo<AuthContextValue>(
    () => ({
      me: meQuery.data ?? null,
      projects,
      isLoading: meQuery.isLoading,
      login,
      logout,
      refreshAuth,
    }),
    [login, logout, meQuery.data, meQuery.isLoading, projects, refreshAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return ctx;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { me, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Verificando sesión...
      </div>
    );
  }

  if (!me) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <>{children}</>;
}
