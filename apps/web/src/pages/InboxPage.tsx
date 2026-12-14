import type { DeploymentEnvironment, RecordReviewStatus } from '@contextia/shared';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Layers,
  List,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { RecordCard } from '../components/RecordCard';
import { api, type EnrichedRecord } from '../lib/api';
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
  const [groupByStory, setGroupByStory] = useState(true);
  const [collapsedStories, setCollapsedStories] = useState<Record<string, boolean>>({});
  const [expandSignal, setExpandSignal] = useState<{ expanded: boolean; seq: number } | null>(
    null,
  );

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
  const stories = storiesQuery.data?.stories ?? [];
  const storyByCode = useMemo(
    () => new Map(stories.map((s) => [s.code, s])),
    [stories],
  );

  // If deep-linked record isn't in the current filtered tab, widen to 'all' once
  useEffect(() => {
    if (!targetRecordCode || !recordsQuery.isSuccess) return;
    const targetRec = records.find(
      (r) => r.record_code.toUpperCase() === targetRecordCode.toUpperCase(),
    );
    if (!targetRec && statusTab !== 'all') {
      setStatusTab('all');
      return;
    }
    if (targetRec) {
      setCollapsedStories((prev) => ({ ...prev, [targetRec.story_code]: false }));
      setTimeout(() => {
        const el = document.getElementById(`record-${targetRecordCode.toUpperCase()}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
    }
  }, [records, recordsQuery.isSuccess, statusTab, targetRecordCode]);

  const releaseRiskCount = records.filter((r) => r.has_release_risk).length;
  const visibleRecords = onlyReleaseRisk
    ? records.filter((r) => r.has_release_risk)
    : records;

  const countsByStory = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of records) {
      map.set(r.story_code, (map.get(r.story_code) ?? 0) + 1);
    }
    return map;
  }, [records]);

  const groupedStories = useMemo(() => {
    const groups = new Map<string, EnrichedRecord[]>();
    for (const rec of visibleRecords) {
      const list = groups.get(rec.story_code) ?? [];
      list.push(rec);
      groups.set(rec.story_code, list);
    }
    return Array.from(groups.entries()).map(([code, items]) => ({
      storyCode: code,
      story: storyByCode.get(code),
      items,
      hasReleaseRisk: items.some((i) => i.has_release_risk),
    }));
  }, [storyByCode, visibleRecords]);

  function triggerExpandAll(expanded: boolean) {
    setCollapsedStories({});
    setExpandSignal((prev) => ({ expanded, seq: (prev?.seq ?? 0) + 1 }));
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Bandeja de Validación PO / Líder
          </h1>
          <p className="text-sm text-slate-400">
            Revisa desviaciones y decisiones de contexto comparando el CA original contra la implementación real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGroupByStory((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              groupByStory
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {groupByStory ? <Layers className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
            {groupByStory ? 'Agrupado por HU' : 'Lista plana'}
          </button>

          {visibleRecords.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => triggerExpandAll(true)}
                className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Expandir todo
              </button>
              <button
                type="button"
                onClick={() => triggerExpandAll(false)}
                className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Colapsar todo
              </button>
            </>
          )}
        </div>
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
          <option value="">HU: Todas ({records.length})</option>
          {stories.map((s) => {
            const count = countsByStory.get(s.code) ?? 0;
            return (
              <option key={s.code} value={s.code}>
                {s.code} — {s.title} {count > 0 ? `(${count})` : ''}
              </option>
            );
          })}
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
          <p className="text-sm font-medium text-slate-300">No hay registros en esta vista.</p>
          <p className="mt-1 text-xs text-slate-500">
            Cambia de pestaña o ajusta los filtros de historia, entorno o búsqueda.
          </p>
        </div>
      )}

      {groupByStory ? (
        <div className="space-y-5">
          {groupedStories.map((group) => {
            const isGroupCollapsed = collapsedStories[group.storyCode] ?? false;
            const hasTarget = Boolean(
              targetRecordCode &&
                group.items.some(
                  (r) => r.record_code.toUpperCase() === targetRecordCode.toUpperCase(),
                ),
            );

            return (
              <section
                key={group.storyCode}
                className="rounded-2xl border border-slate-800 bg-slate-900/40 overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 px-4 py-3 border-b border-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedStories((prev) => ({
                        ...prev,
                        [group.storyCode]: !isGroupCollapsed,
                      }))
                    }
                    className="flex items-center gap-2 text-left cursor-pointer min-w-0"
                  >
                    {isGroupCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-semibold text-sky-400 shrink-0">
                      {group.storyCode}
                    </span>
                    <span className="text-sm font-medium text-slate-100 truncate">
                      {group.story?.title ?? 'Historia de Usuario'}
                    </span>
                    <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-200 shrink-0">
                      {group.items.length} {group.items.length === 1 ? 'ítem' : 'ítems'}
                    </span>
                    {group.hasReleaseRisk && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300 shrink-0">
                        <AlertTriangle className="h-3 w-3" />
                        Release
                      </span>
                    )}
                  </button>

                  <Link
                    to={`/projects/${slug}/stories/${encodeURIComponent(group.storyCode)}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:underline shrink-0"
                  >
                    Ver detalle HU
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>

                {!isGroupCollapsed && (
                  <div className="p-3 space-y-3">
                    {group.items.map((rec, idx) => {
                      const isHighlighted = Boolean(
                        targetRecordCode &&
                          rec.record_code.toUpperCase() === targetRecordCode.toUpperCase(),
                      );
                      const defaultExpanded = hasTarget ? isHighlighted : idx === 0;

                      return (
                        <RecordCard
                          key={rec.id}
                          projectSlug={slug}
                          record={rec}
                          effectiveRole={effectiveRole}
                          globalRole={me?.user.globalRole ?? 'member'}
                          isHighlighted={isHighlighted}
                          defaultExpanded={defaultExpanded}
                          expandSignal={expandSignal}
                          hideStoryLink
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleRecords.map((rec) => {
            const isHighlighted = Boolean(
              targetRecordCode &&
                rec.record_code.toUpperCase() === targetRecordCode.toUpperCase(),
            );
            return (
              <RecordCard
                key={rec.id}
                projectSlug={slug}
                record={rec}
                effectiveRole={effectiveRole}
                globalRole={me?.user.globalRole ?? 'member'}
                isHighlighted={isHighlighted}
                defaultExpanded
                expandSignal={expandSignal}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
