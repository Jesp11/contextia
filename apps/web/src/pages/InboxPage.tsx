import type { DeploymentEnvironment, RecordReviewStatus } from '@contextia/shared';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { RecordCard } from '../components/RecordCard';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

type StatusTab = RecordReviewStatus | 'all';

const STATUS_TABS: Array<{ key: StatusTab; label: string }> = [
  { key: 'pending_review', label: 'Pendientes de validar' },
  { key: 'changes_requested', label: 'Ajustes solicitados' },
  { key: 'approved', label: 'Aprobadas' },
  { key: 'rejected', label: 'Rechazadas' },
  { key: 'all', label: 'Todas' },
];

export function InboxPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const targetRecordCode = searchParams.get('record');
  const { me, projects } = useAuth();

  const [statusTab, setStatusTab] = useState<StatusTab>('pending_review');
  const [storyCode, setStoryCode] = useState('');
  const [environment, setEnvironment] = useState<DeploymentEnvironment | ''>('');
  const [searchText, setSearchText] = useState('');
  const [onlyReleaseRisk, setOnlyReleaseRisk] = useState(false);

  const activeProject = projects.find((p) => p.slug === slug);
  const effectiveRole = activeProject?.role ?? 'viewer';

  const storiesQuery = useQuery({
    queryKey: ['stories', slug],
    queryFn: () => api.listStories(slug),
    enabled: Boolean(slug),
  });

  const recordsQuery = useQuery({
    queryKey: ['records', slug, statusTab, storyCode, environment, searchText],
    queryFn: () =>
      api.listRecords(slug, {
        ...(statusTab !== 'all' ? { review_status: statusTab } : {}),
        ...(storyCode ? { story_code: storyCode } : {}),
        ...(environment ? { environment } : {}),
        ...(searchText.trim() ? { q: searchText.trim() } : {}),
        limit: 50,
      }),
    enabled: Boolean(slug),
  });

  const records = recordsQuery.data?.records ?? [];

  // If deep-linked record isn't in the current filtered tab, widen to 'all' once
  useEffect(() => {
    if (!targetRecordCode || !recordsQuery.isSuccess) return;
    const found = records.some(
      (r) => r.record_code.toUpperCase() === targetRecordCode.toUpperCase(),
    );
    if (!found && statusTab !== 'all') {
      setStatusTab('all');
      return;
    }
    if (found) {
      const el = document.getElementById(`record-${targetRecordCode.toUpperCase()}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [records, recordsQuery.isSuccess, statusTab, targetRecordCode]);

  const releaseRiskCount = records.filter((r) => r.has_release_risk).length;
  const visibleRecords = onlyReleaseRisk
    ? records.filter((r) => r.has_release_risk)
    : records;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">
          Bandeja de Validación PO / Líder
        </h1>
        <p className="text-sm text-slate-400">
          Revisa desviaciones y decisiones de contexto comparando el CA original contra la implementación real.
        </p>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((tab) => {
          const active = statusTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusTab(tab.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-600 text-white'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filters bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Buscar por resumen, módulo o identificador..."
            className="w-full rounded-lg border border-slate-800 bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filtrar por historia"
          value={storyCode}
          onChange={(e) => setStoryCode(e.target.value)}
          className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="">HU: Todas</option>
          {(storiesQuery.data?.stories ?? []).map((s) => (
            <option key={s.code} value={s.code}>
              {s.code} — {s.title}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por entorno"
          value={environment}
          onChange={(e) => setEnvironment(e.target.value as DeploymentEnvironment | '')}
          className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="">Entorno: Todos</option>
          <option value="dev">DEV</option>
          <option value="qa">QA</option>
          <option value="staging">Staging</option>
          <option value="prod">PROD</option>
        </select>
      </div>

      {/* Release Alert Banner */}
      {releaseRiskCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>
              <strong>ALERTA RELEASE:</strong> {releaseRiskCount}{' '}
              {releaseRiskCount === 1
                ? 'registro sin aprobar ya apunta o vive en QA/Staging/PROD.'
                : 'registros sin aprobar ya apuntan o viven en QA/Staging/PROD.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOnlyReleaseRisk((prev) => !prev)}
            className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 cursor-pointer"
          >
            {onlyReleaseRisk ? 'Mostrar todos' : 'Ver solo riesgo release'}
          </button>
        </div>
      )}

      {/* Results */}
      {recordsQuery.isLoading && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          Cargando registros...
        </div>
      )}

      {recordsQuery.isError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-300">
          Error al cargar la bandeja: {recordsQuery.error.message}
        </div>
      )}

      {recordsQuery.isSuccess && visibleRecords.length === 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <p className="text-sm font-medium text-slate-300">
            No hay registros en esta vista.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Cambia de pestaña o ajusta los filtros de historia, entorno o búsqueda.
          </p>
        </div>
      )}

      <div className="space-y-4">
        {visibleRecords.map((rec) => (
          <RecordCard
            key={rec.id}
            projectSlug={slug}
            record={rec}
            effectiveRole={effectiveRole}
            globalRole={me?.user.globalRole ?? 'member'}
            isHighlighted={
              Boolean(targetRecordCode) &&
              rec.record_code.toUpperCase() === targetRecordCode?.toUpperCase()
            }
          />
        ))}
      </div>
    </div>
  );
}
