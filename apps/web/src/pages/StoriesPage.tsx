import { useQuery } from '@tanstack/react-query';
import { BookOpen, ExternalLink, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ImportStoryModal } from '../components/ImportStoryModal';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

const STORY_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  open: { label: 'Abierta', cls: 'border-slate-700 bg-slate-800 text-slate-300' },
  in_progress: { label: 'En progreso', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
  in_review: { label: 'En revisión', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  completed: { label: 'Completada', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' },
};

export function StoriesPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { me, projects } = useAuth();
  const [showImport, setShowImport] = useState(false);

  const activeProject = projects.find((p) => p.slug === slug);
  const canWrite = me?.user.globalRole === 'admin' || activeProject?.role !== 'viewer';

  const storiesQuery = useQuery({
    queryKey: ['stories', slug],
    queryFn: () => api.listStories(slug),
    enabled: Boolean(slug),
  });

  const stories = storiesQuery.data?.stories ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Historias de Usuario (HUs)</h1>
          <p className="text-sm text-slate-400">
            Trazabilidad de criterios de aceptación, desviaciones aprobadas y avance por entorno.
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-sky-500 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Importar HU (Markdown)
          </button>
        )}
      </div>

      {storiesQuery.isLoading && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          Cargando historias...
        </div>
      )}

      {storiesQuery.isError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-300">
          Error al cargar historias: {storiesQuery.error.message}
        </div>
      )}

      {storiesQuery.isSuccess && stories.length === 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center space-y-2">
          <BookOpen className="h-8 w-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No hay historias registradas aún.</p>
          <p className="text-xs text-slate-500">
            Importa una HU desde Markdown o regístrala con la herramienta MCP <code>ingest_story_spec</code>.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        {stories.map((story) => {
          const statusMeta = STORY_STATUS_LABELS[story.status] ?? STORY_STATUS_LABELS.open!;
          const total = story.caCounts.total ?? 0;
          const okCount =
            (story.caCounts.implemented_as_spec ?? 0) + (story.caCounts.deviated_approved ?? 0);
          const pendingReview = story.caCounts.deviated_pending ?? 0;
          const changes =
            (story.caCounts.changes_requested ?? 0) + (story.caCounts.rejected ?? 0);

          return (
            <div
              key={story.id}
              className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 hover:border-slate-700 transition-colors"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/projects/${slug}/stories/${encodeURIComponent(story.code)}`}
                      className="font-mono text-sm font-semibold text-sky-400 hover:underline"
                    >
                      {story.code}
                    </Link>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusMeta.cls}`}
                    >
                      {statusMeta.label}
                    </span>
                    {story.externalUrl && (
                      <a
                        href={story.externalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-sky-300"
                      >
                        {story.externalId ?? 'Ticket externo'}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <Link
                    to={`/projects/${slug}/stories/${encodeURIComponent(story.code)}`}
                    className="block text-base font-medium text-slate-100 hover:text-sky-300"
                  >
                    {story.title}
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-slate-950 border border-slate-800 px-2.5 py-1 text-slate-300">
                    {total} CAs
                  </span>
                  {okCount > 0 && (
                    <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-emerald-300">
                      {okCount} cumplidos
                    </span>
                  )}
                  {pendingReview > 0 && (
                    <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-amber-300">
                      {pendingReview} pend. validar
                    </span>
                  )}
                  {changes > 0 && (
                    <span className="rounded-md bg-orange-500/15 border border-orange-500/30 px-2.5 py-1 text-orange-300">
                      {changes} ajustes/rechazos
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {showImport && (
        <ImportStoryModal
          projectSlug={slug}
          onClose={() => setShowImport(false)}
          onImported={(storyCode) => {
            setShowImport(false);
            navigate(`/projects/${slug}/stories/${encodeURIComponent(storyCode)}`);
          }}
        />
      )}
    </div>
  );
}
