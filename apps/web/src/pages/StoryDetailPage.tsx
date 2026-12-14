import type { DeploymentEnvironment } from '@contextia/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, ChevronRight, ExternalLink, FileCode2, GitPullRequest } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CaReviewStatusBadge,
  DeploymentEnvBadges,
  RecordReviewStatusBadge,
  RecordTypeBadge,
} from '../components/StatusBadges';
import { api } from '../lib/api';

export function StoryDetailPage() {
  const { slug = '', code = '' } = useParams<{ slug: string; code: string }>();
  const [environment, setEnvironment] = useState<DeploymentEnvironment | ''>('');
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [expandedCas, setExpandedCas] = useState<Record<string, boolean>>({});

  const storyQuery = useQuery({
    queryKey: ['story', slug, code, environment, includeSuperseded],
    queryFn: () =>
      api.getStoryContext(slug, code, {
        ...(environment ? { environment } : {}),
        ...(includeSuperseded ? { include_superseded: true } : {}),
      }),
    enabled: Boolean(slug && code),
  });

  function toggleCa(caCode: string) {
    setExpandedCas((prev) => ({ ...prev, [caCode]: !prev[caCode] }));
  }

  if (storyQuery.isLoading) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
        Cargando detalle de historia...
      </div>
    );
  }

  if (storyQuery.isError) {
    return (
      <div className="space-y-3">
        <Link
          to={`/projects/${slug}/stories`}
          className="inline-flex items-center gap-1.5 text-sm text-sky-400 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a historias
        </Link>
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-300">
          {storyQuery.error.message}
        </div>
      </div>
    );
  }

  const data = storyQuery.data!;
  const { story, ca_items: caItems, records } = data;

  // Health counters
  const okCount = caItems.filter(
    (c) => c.review_status === 'implemented_as_spec' || c.review_status === 'deviated_approved',
  ).length;
  const pendingReviewCount = caItems.filter((c) => c.review_status === 'deviated_pending').length;
  const issueCount = caItems.filter(
    (c) => c.review_status === 'changes_requested' || c.review_status === 'rejected',
  ).length;
  const unstartedCount = caItems.filter((c) => c.review_status === 'pending').length;

  // Deployment matrix across active records
  const envCounts = { dev: 0, qa: 0, prod: 0 };
  for (const rec of records) {
    const activeEnvs = new Set(
      rec.deployments.filter((d) => d.deployment_status === 'active').map((d) => d.environment),
    );
    if (activeEnvs.has('dev')) envCounts.dev += 1;
    if (activeEnvs.has('qa') || activeEnvs.has('staging')) envCounts.qa += 1;
    if (activeEnvs.has('prod')) envCounts.prod += 1;
  }

  const generalRecords = records.filter((r) => !r.ca_code);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/projects/${slug}/stories`}
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-sky-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a historias
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filtrar vigencia por entorno"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as DeploymentEnvironment | '')}
            className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="">Entorno: Todos</option>
            <option value="dev">DEV</option>
            <option value="qa">QA</option>
            <option value="staging">Staging</option>
            <option value="prod">PROD</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSuperseded}
              onChange={(e) => setIncludeSuperseded(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950"
            />
            Incluir superados
          </label>
        </div>
      </div>

      {/* Header card */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-sky-400">{story.code}</span>
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                {story.status}
              </span>
              {story.external_url && (
                <a
                  href={story.external_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline"
                >
                  {story.external_id ?? 'Ver ticket externo'}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <h1 className="mt-1 text-xl font-semibold text-slate-100">{story.title}</h1>
          </div>

          {/* CA health pills */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-emerald-300">
              {okCount} Cumplidos / Aprobados
            </span>
            <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-amber-300">
              {pendingReviewCount} Pend. Validar
            </span>
            <span className="rounded-md border border-orange-500/30 bg-orange-500/15 px-2.5 py-1 text-orange-300">
              {issueCount} Ajustes / Rechazos
            </span>
            <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-300">
              {unstartedCount} Pendientes
            </span>
          </div>
        </div>

        <p className="text-sm text-slate-300 whitespace-pre-wrap">{story.description}</p>

        {story.technical_notes && (
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
            <span className="font-semibold text-slate-400 uppercase tracking-wide block mb-1">
              Notas técnicas
            </span>
            <p className="whitespace-pre-wrap">{story.technical_notes}</p>
          </div>
        )}

        {/* Deployment Matrix */}
        <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-800 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
            <div className="text-slate-400 font-medium">DEV</div>
            <div className="mt-0.5 text-sm font-semibold text-slate-100">
              {envCounts.dev} registros activos
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
            <div className="text-slate-400 font-medium">QA / Staging</div>
            <div className="mt-0.5 text-sm font-semibold text-slate-100">
              {envCounts.qa} registros activos
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
            <div className="text-slate-400 font-medium">PROD</div>
            <div className="mt-0.5 text-sm font-semibold text-slate-100">
              {envCounts.prod} registros activos
            </div>
          </div>
        </div>
      </section>

      {/* CA Accordion */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
          Criterios de Aceptación ({caItems.length})
        </h2>

        <div className="space-y-2">
          {caItems.map((ca) => {
            const linked = records.filter((r) => r.ca_code === ca.ca_code);
            const isOpen = expandedCas[ca.ca_code] ?? linked.length > 0;

            return (
              <div
                key={ca.ca_code}
                className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleCa(ca.ca_code)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-800/40 cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                    <CaReviewStatusBadge status={ca.review_status} />
                    <span className="font-mono text-xs font-semibold text-sky-300">
                      {ca.ca_code}
                    </span>
                    <span className="text-sm text-slate-200">{ca.original_text}</span>
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">
                    {linked.length} {linked.length === 1 ? 'registro' : 'registros'}
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-800 bg-slate-950/50 px-4 py-3 space-y-2.5">
                    {linked.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Sin implementaciones o desviaciones registradas para este CA
                        {environment ? ` en ${environment.toUpperCase()}` : ''}.
                      </p>
                    ) : (
                      linked.map((rec) => (
                        <div
                          key={rec.record_code}
                          className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-sky-300">
                                {rec.record_code}
                              </span>
                              <RecordTypeBadge type={rec.record_type} />
                              <RecordReviewStatusBadge status={rec.review_status} />
                              {rec.lifecycle_status !== 'active' && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                                  {rec.lifecycle_status}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <DeploymentEnvBadges deployments={rec.deployments} />
                              <Link
                                to={`/projects/${slug}/inbox?record=${encodeURIComponent(rec.record_code)}`}
                                className="text-xs font-medium text-sky-400 hover:underline"
                              >
                                Ver en Bandeja →
                              </Link>
                            </div>
                          </div>

                          <p className="text-sm font-medium text-slate-100">{rec.summary}</p>
                          <p className="text-xs text-slate-300">{rec.actual_behavior}</p>
                          <p className="text-xs text-slate-400">Motivo: {rec.rationale}</p>

                          {(rec.pull_requests.length > 0 || rec.evidences.length > 0) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {rec.pull_requests.map((pr) => (
                                <a
                                  key={`${pr.pr_number}-${pr.pr_url}`}
                                  href={pr.pr_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-300"
                                >
                                  <GitPullRequest className="h-3 w-3" />
                                  PR #{pr.pr_number}
                                </a>
                              ))}
                              {rec.evidences.map((ev, idx) => (
                                <span
                                  key={`${ev.reference_value}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-slate-400"
                                >
                                  <FileCode2 className="h-3 w-3" />
                                  {ev.reference_value}
                                  {ev.line_range ? `:${ev.line_range}` : ''}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* General Story-level Records */}
      {generalRecords.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
            Decisiones y Registros Generales de la HU ({generalRecords.length})
          </h2>
          <div className="space-y-2">
            {generalRecords.map((rec) => (
              <div
                key={rec.record_code}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-sky-300">
                      {rec.record_code}
                    </span>
                    <RecordTypeBadge type={rec.record_type} />
                    <RecordReviewStatusBadge status={rec.review_status} />
                  </div>
                  <Link
                    to={`/projects/${slug}/inbox?record=${encodeURIComponent(rec.record_code)}`}
                    className="text-xs font-medium text-sky-400 hover:underline"
                  >
                    Ver en Bandeja →
                  </Link>
                </div>
                <p className="text-sm font-medium text-slate-100">{rec.summary}</p>
                <p className="text-xs text-slate-300">{rec.actual_behavior}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
