import type {
  CaReviewStatus,
  LifecycleStatus,
  RecordReviewStatus,
  RecordType,
  ReviewAction,
  StoryStatus,
} from '@contextia/shared';
import type { RecordDeployment } from '../lib/api';

const RECORD_TYPE_META: Record<RecordType, { label: string; cls: string }> = {
  deviation: {
    label: 'Desviación',
    cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  architectural_decision: {
    label: 'Decisión Arq.',
    cls: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
  },
  review_finding: {
    label: 'Hallazgo',
    cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  implementation: {
    label: 'Implementación',
    cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
};

const RECORD_REVIEW_META: Record<RecordReviewStatus, { label: string; cls: string }> = {
  pending_review: {
    label: 'Pendiente validar',
    cls: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  },
  approved: {
    label: 'Aprobada',
    cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  changes_requested: {
    label: 'Ajuste solicitado',
    cls: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  },
  rejected: {
    label: 'Rechazada',
    cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
  not_required: {
    label: 'Sin revisión requerida',
    cls: 'border-slate-700 bg-slate-800 text-slate-300',
  },
};

const CA_REVIEW_META: Record<CaReviewStatus, { label: string; cls: string }> = {
  pending: {
    label: 'Pendiente',
    cls: 'border-slate-700 bg-slate-800 text-slate-300',
  },
  implemented_as_spec: {
    label: 'OK - Literal',
    cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  deviated_pending: {
    label: 'Desv. Pendiente',
    cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  deviated_approved: {
    label: 'Desv. Aprobada',
    cls: 'border-teal-500/40 bg-teal-500/15 text-teal-300',
  },
  changes_requested: {
    label: 'Ajuste Pedido',
    cls: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  },
  rejected: {
    label: 'Rechazado',
    cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
};

const STORY_STATUS_META: Record<StoryStatus, { label: string; cls: string }> = {
  open: { label: 'Abierta', cls: 'border-slate-700 bg-slate-800 text-slate-300' },
  in_progress: { label: 'En progreso', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
  in_review: { label: 'En revisión', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  completed: { label: 'Completada', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' },
};

const REVIEW_ACTION_LABELS: Record<ReviewAction, string> = {
  approve: 'Aprobó',
  approve_with_notes: 'Aprobó con notas',
  request_changes: 'Solicitó ajuste',
  reject: 'Rechazó',
  reply: 'Respondió',
};

const LIFECYCLE_LABELS: Record<LifecycleStatus, string> = {
  active: 'Activo',
  superseded: 'Superado',
  reverted: 'Revertido',
};

export function formatReviewActionLabel(action: string): string {
  return REVIEW_ACTION_LABELS[action as ReviewAction] ?? action;
}

export function formatLifecycleLabel(status: LifecycleStatus): string {
  return LIFECYCLE_LABELS[status] ?? status;
}

export function StoryStatusBadge({ status }: { status: StoryStatus }) {
  const meta = STORY_STATUS_META[status] ?? STORY_STATUS_META.open;
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.cls}`}>
      {meta.label}
    </span>
  );
}

export function RecordTypeBadge({ type }: { type: RecordType }) {
  const meta = RECORD_TYPE_META[type];
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${meta.cls}`}>
      {meta.label}
    </span>
  );
}

export function RecordReviewStatusBadge({ status }: { status: RecordReviewStatus }) {
  const meta = RECORD_REVIEW_META[status];
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${meta.cls}`}>
      {meta.label}
    </span>
  );
}

export function CaReviewStatusBadge({ status }: { status: CaReviewStatus }) {
  const meta = CA_REVIEW_META[status];
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${meta.cls}`}>
      {meta.label}
    </span>
  );
}

export function DeploymentEnvBadges({ deployments }: { deployments: RecordDeployment[] }) {
  const activeEnvs = new Set(
    deployments.filter((d) => d.deployment_status === 'active').map((d) => d.environment),
  );
  const envs: Array<{ key: string; label: string }> = [
    { key: 'dev', label: 'DEV' },
    { key: 'qa', label: 'QA' },
    { key: 'prod', label: 'PROD' },
  ];

  return (
    <div className="inline-flex items-center gap-1">
      {envs.map((env) => {
        const isActive =
          activeEnvs.has(env.key) || (env.key === 'qa' && activeEnvs.has('staging'));
        return (
          <span
            key={env.key}
            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide border ${
              isActive
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-500'
            }`}
          >
            {env.label}: {isActive ? 'Activo' : 'Pend.'}
          </span>
        );
      })}
    </div>
  );
}
