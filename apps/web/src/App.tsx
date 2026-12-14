import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, RequireAuth, useAuth } from './lib/auth';
import { InboxPage } from './pages/InboxPage';
import { LoginPage } from './pages/LoginPage';
import { TokensPage } from './pages/TokensPage';

function HomeRedirect() {
  const { projects, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="py-12 text-center text-sm text-slate-400">Cargando proyectos...</div>
    );
  }
  const first = projects[0];
  if (first) {
    return <Navigate to={`/projects/${first.slug}/inbox`} replace />;
  }
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-center">
      <h2 className="text-lg font-semibold text-slate-100">Sin proyectos asignados</h2>
      <p className="mt-2 text-sm text-slate-400">
        Pide a un administrador o PO que te agregue a un proyecto, o gestiona tus{' '}
        <Link to="/tokens" className="text-sky-400 hover:underline">
          Tokens MCP
        </Link>
        .
      </p>
    </div>
  );
}

function PlaceholderView({ title }: { title: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-sm text-slate-300">
      {title}
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <Layout>
                <HomeRedirect />
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/projects/:slug/inbox"
          element={
            <RequireAuth>
              <Layout>
                <InboxPage />
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/projects/:slug/stories"
          element={
            <RequireAuth>
              <Layout>
                <PlaceholderView title="Historias (Bloque 4)" />
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/projects/:slug/stories/:code"
          element={
            <RequireAuth>
              <Layout>
                <PlaceholderView title="Detalle de HU (Bloque 4)" />
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/tokens"
          element={
            <RequireAuth>
              <Layout>
                <TokensPage />
              </Layout>
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
