import type { GlobalRole, ProjectRole, ReviewAction } from '@contextia/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCode2,
  GitPullRequest,
  MessageSquare,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiClientError, type EnrichedRecord } from '../lib/api';
import {
  DeploymentEnvBadges,
  formatReviewActionLabel,
  RecordReviewStatusBadge,
  RecordTypeBadge,
} from './StatusBadges';

interface RecordCardProps {
  projectSlug: string;
  record: EnrichedRecord;
  effectiveRole: ProjectRole;
  globalRole: GlobalRole;
  isHighlighted?: boolean;
  defaultExpanded?: boolean;
  expandSignal?: { expanded: boolean; seq: number } | null;
  hideStoryLink?: boolean;
}

export function RecordCard({
  projectSlug,
  record,
  effectiveRole,
  globalRole,
  isHighlighted = false,
  defaultExpanded = true,
  expandSignal = null,
  hideStoryLink = false,
}: RecordCardProps) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(isHighlighted || defaultExpanded);
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isHighlighted) {
      setExpanded(true);
    }
  }, [isHighlighted]);

  useEffect(() => {
    if (expandSignal) {
      setExpanded(expandSignal.expanded);
    }
  }, [expandSignal]);

  const canDecide =
    globalRole === 'admin' || effectiveRole === 'po' || effectiveRole === 'tech_lead';
  const canReply = effectiveRole === 'dev';

  const mutation = useMutation({
    mutationFn: (payload: { action: ReviewAction; comment: string }) =>
      api.createReviewAction(projectSlug, record.record_code, payload),
    onSuccess: async () => {
      setComment('');
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: ['records', projectSlug] });
      await queryClient.invalidateQueries({ queryKey: ['story', projectSlug, record.story_code] });
      await queryClient.invalidateQueries({ queryKey: ['stories', projectSlug] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'No se pudo enviar el dictamen');
    },
  });

  function handleAction(action: ReviewAction) {
    const trimmed = comment.trim();
    if ((action === 'request_changes' || action === 'reject' || action === 'reply') && !trimmed) {
      setFormError('Escribe un comentario para explicar el ajuste, rechazo o respuesta.');
      return;
    }

    if (action === 'approve') {
      const resolvedAction: ReviewAction = trimmed ? 'approve_with_notes' : 'approve';
      mutation.mutate({
        action: resolvedAction,
        comment: trimmed || 'Aprobado',
      });
      return;
    }

    mutation.mutate({ action, comment: trimmed });
  }

  const originalText =
    record.ca_original_text ?? record.expected_behavior ?? 'Sin texto original registrado en CA.';

  return (
    <article
      id={`record-${record.record_code}`}
      className={`rounded-xl border bg-slate-900/80 transition-all ${
        isHighlighted
          ? 'border-sky-400 ring-2 ring-sky-400/30 shadow-lg shadow-sky-950/50'
          : record.has_release_risk
            ? 'border-rose-500/40'
            : 'border-slate-800'
      }`}
    >
      {/* Clickable Compact Header */}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className={`w-full flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-800/35 transition-colors cursor-pointer ${
          expanded ? 'border-b border-slate-800 rounded-t-xl' : 'rounded-xl'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          )}
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold text-sky-300 border border-slate-700">
            {record.record_code}
          </span>
          <RecordTypeBadge type={record.record_type} />
          <RecordReviewStatusBadge status={record.review_status} />
          {record.has_release_risk && (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-xs font-semibold text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Riesgo Release
            </span>
          )}
          {!hideStoryLink ? (
            <span className="text-xs text-slate-400">
              HU:{' '}
              <Link
                to={`/projects/${projectSlug}/stories/${encodeURIComponent(record.story_code)}`}
                onClick={(e) => e.stopPropagation()}
                className="font-medium text-sky-400 hover:underline"
              >
                {record.story_code}
              </Link>
              {record.ca_code ? ` · ${record.ca_code}` : ''}
            </span>
          ) : (
            record.ca_code && (
              <span className="font-mono text-xs font-medium text-slate-300">
                {record.ca_code}
              </span>
            )
          )}
          {!expanded && (
            <span className="text-xs text-slate-300 truncate max-w-md">{record.summary}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <DeploymentEnvBadges deployments={record.deployments} />
          <span className="text-xs text-slate-400">
            {record.author_name ?? 'Sistema'}
            {record.agent_identifier ? ` (${record.agent_identifier})` : ''}
          </span>
        </div>
      </button>

      {expanded && (
        <>
          {/* Summary */}
          <div className="px-5 pt-4 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">{record.summary}</h3>
              <span className="rounded bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-400">
                Módulo: {record.module_name}
              </span>
            </div>
          </div>

          {/* Side by side comparison */}
          <div className="mx-5 grid grid-cols-1 md:grid-cols-2 overflow-hidden rounded-lg border border-slate-800">
            <div className="bg-slate-950/70 p-4 md:border-r border-b md:border-b-0 border-slate-800">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                CA Original (Lo que pedía la HU)
              </div>
              <p className="text-sm leading-relaxed text-slate-300 whitespace-pre-wrap">
                {originalText}
              </p>
            </div>
            <div className="bg-slate-900/40 p-4">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                Implementación Real (Lo que se construyó)
              </div>
              <p className="text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                {record.actual_behavior}
              </p>
            </div>
          </div>

          {/* Rationale + Evidences + PRs */}
          <div className="px-5 py-3.5 space-y-2.5 text-xs">
            <div className="text-slate-300">
              <span className="font-semibold text-slate-400 uppercase tracking-wide mr-1.5">
                Motivo técnico:
              </span>
              {record.rationale}
            </div>

            {record.env_conditions && Object.keys(record.env_conditions).length > 0 && (
              <div className="text-slate-400">
                <span className="font-semibold uppercase tracking-wide mr-1.5">Condiciones:</span>
                <code className="rounded bg-slate-950 px-1.5 py-0.5 text-[11px] text-slate-300">
                  {JSON.stringify(record.env_conditions)}
                </code>
              </div>
            )}

            {(record.evidences.length > 0 || record.pull_requests.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {record.pull_requests.map((pr) => (
                  <a
                    key={`${pr.pr_number}-${pr.pr_url}`}
                    href={pr.pr_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-xs text-sky-300 hover:bg-sky-500/20"
                  >
                    <GitPullRequest className="h-3.5 w-3.5" />
                    PR #{pr.pr_number}
                    {pr.base_branch ? ` → ${pr.base_branch}` : ''}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
                {record.evidences.map((ev, idx) => (
                  <span
                    key={`${ev.evidence_type}-${ev.reference_value}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-slate-300"
                  >
                    <FileCode2 className="h-3 w-3 text-slate-500" />
                    {ev.reference_value}
                    {ev.line_range ? `:${ev.line_range}` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Review Comments Thread */}
          {record.review_comments.length > 0 && (
            <div className="border-t border-slate-800 bg-slate-950/40 px-5 py-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                <MessageSquare className="h-3.5 w-3.5" />
                Historial de dictámenes ({record.review_comments.length})
              </div>
              <div className="space-y-1.5">
                {record.review_comments.map((c) => (
                  <div
                    key={c.feedback_code}
                    className="rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-300">
                          {c.feedback_code}
                        </span>
                        <span className="text-slate-400">
                          {c.author_name ?? 'Revisor'} ({c.author_role}) ·{' '}
                          <strong className="text-slate-200">{formatReviewActionLabel(c.action)}</strong>
                        </span>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          c.is_resolved
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-orange-500/15 text-orange-300'
                        }`}
                      >
                        {c.is_resolved ? 'Resuelto' : 'Pendiente agente'}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-200">{c.comment}</p>
                    {c.resolution_note && (
                      <p className="mt-1 text-emerald-300/90">
                        Resolución: {c.resolution_note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Area (RBAC) */}
          {(canDecide || canReply) && (
            <div className="border-t border-slate-800 px-5 py-3.5 bg-slate-900/90 rounded-b-xl">
              <label
                htmlFor={`comment-${record.record_code}`}
                className="block text-xs font-medium text-slate-400 mb-1.5"
              >
                {canDecide
                  ? 'Comentario PO / Líder (obligatorio al solicitar ajuste o rechazar):'
                  : 'Respuesta o aclaración para el revisor:'}
              </label>
              <textarea
                id={`comment-${record.record_code}`}
                rows={2}
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={
                  canDecide
                    ? 'Escribe observaciones, condiciones de aprobación o ajustes requeridos para el agente...'
                    : 'Agrega contexto o responde a la observación...'
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
              />

              {formError && <p className="mt-1.5 text-xs text-rose-400">{formError}</p>}

              <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                {canDecide ? (
                  <>
                    <button
                      type="button"
                      disabled={mutation.isPending}
                      onClick={() => handleAction('reject')}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      Rechazar
                    </button>
                    <button
                      type="button"
                      disabled={mutation.isPending}
                      onClick={() => handleAction('request_changes')}
                      className="rounded-lg border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-semibold text-orange-200 hover:bg-orange-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      Solicitar Ajuste
                    </button>
                    <button
                      type="button"
                      disabled={mutation.isPending}
                      onClick={() => handleAction('approve')}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                    >
                      {mutation.isPending ? 'Guardando...' : 'Aprobar Cambio'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={mutation.isPending}
                    onClick={() => handleAction('reply')}
                    className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
                  >
                    {mutation.isPending ? 'Enviando...' : 'Responder'}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
