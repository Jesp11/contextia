import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { BookOpen, Inbox, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';

const ROLE_LABELS: Record<string, string> = {
  po: 'PO',
  tech_lead: 'Tech Lead',
  dev: 'Dev',
  viewer: 'Viewer',
};

export function Layout({ children }: { children: ReactNode }) {
  const { me, projects, logout } = useAuth();
  const { slug } = useParams<{ slug?: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const activeProject =
    projects.find((p) => p.slug === slug) ?? projects[0] ?? null;
  const activeSlug = activeProject?.slug;

  function handleProjectChange(nextSlug: string) {
    if (location.pathname.includes('/stories')) {
      navigate(`/projects/${nextSlug}/stories`);
    } else {
      navigate(`/projects/${nextSlug}/inbox`);
    }
  }

  const isInbox = location.pathname.includes('/inbox');
  const isStories = location.pathname.includes('/stories');
  const isTokens = location.pathname.startsWith('/tokens');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to={activeSlug ? `/projects/${activeSlug}/inbox` : '/'}
              className="flex items-center gap-2 font-semibold text-slate-100 shrink-0"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <span className="tracking-tight">Contextia</span>
            </Link>

            {projects.length > 0 && activeSlug && (
              <select
                aria-label="Proyecto activo"
                value={activeSlug}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none max-w-[200px]"
              >
                {projects.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name} ({p.slug})
                  </option>
                ))}
              </select>
            )}

            <nav className="hidden md:flex items-center gap-1 ml-2">
              {activeSlug && (
                <>
                  <Link
                    to={`/projects/${activeSlug}/inbox`}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      isInbox
                        ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Inbox className="h-4 w-4" />
                    Bandeja PO
                  </Link>
                  <Link
                    to={`/projects/${activeSlug}/stories`}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      isStories
                        ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <BookOpen className="h-4 w-4" />
                    Historias
                  </Link>
                </>
              )}
              <Link
                to="/tokens"
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isTokens
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <KeyRound className="h-4 w-4" />
                Tokens MCP
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {me && (
              <div className="hidden sm:flex items-center gap-2 text-xs">
                <span className="text-slate-300 font-medium">{me.user.name}</span>
                {activeProject && (
                  <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-slate-300 font-medium">
                    {ROLE_LABELS[activeProject.role] ?? activeProject.role}
                  </span>
                )}
                {me.user.globalRole === 'admin' && (
                  <span className="rounded-md border border-violet-500/30 bg-violet-500/15 px-2 py-0.5 text-violet-300 font-medium">
                    Admin
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>

        {/* Mobile navigation */}
        <div className="md:hidden border-t border-slate-800 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {activeSlug && (
            <>
              <Link
                to={`/projects/${activeSlug}/inbox`}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  isInbox ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                }`}
              >
                Bandeja PO
              </Link>
              <Link
                to={`/projects/${activeSlug}/stories`}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  isStories ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                }`}
              >
                Historias
              </Link>
            </>
          )}
          <Link
            to="/tokens"
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              isTokens ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
            }`}
          >
            Tokens MCP
          </Link>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-6">{children}</main>
    </div>
  );
}
