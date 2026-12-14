import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { api, ApiClientError } from '../lib/api';
import { useAuth } from '../lib/auth';

export function TokensPage() {
  const { me, refreshAuth } = useAuth();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [scopeRead, setScopeRead] = useState(true);
  const [scopeWrite, setScopeWrite] = useState(true);
  const [expiresDays, setExpiresDays] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [createdPlainToken, setCreatedPlainToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'token' | 'snippet' | null>(null);

  const tokensQuery = useQuery({
    queryKey: ['tokens'],
    queryFn: () => api.listTokens(),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const scopes: Array<'mcp:read' | 'mcp:write'> = [];
      if (scopeRead) scopes.push('mcp:read');
      if (scopeWrite) scopes.push('mcp:write');
      const parsedDays = expiresDays.trim() ? Number.parseInt(expiresDays.trim(), 10) : undefined;
      return api.createToken({
        name: name.trim(),
        scopes,
        ...(parsedDays && Number.isFinite(parsedDays) ? { expires_in_days: parsedDays } : {}),
      });
    },
    onSuccess: async (res) => {
      setName('');
      setExpiresDays('');
      setFormError(null);
      setCreatedPlainToken(res.plain_token);
      await queryClient.invalidateQueries({ queryKey: ['tokens'] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'Error al crear el token');
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.revokeToken(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['tokens'] });
    },
  });

  const prefsMutation = useMutation({
    mutationFn: (prefs: { email_on_deviation?: boolean; email_on_release_alert?: boolean }) =>
      api.updateNotificationPrefs(prefs),
    onSuccess: async () => {
      await refreshAuth();
    },
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!scopeRead && !scopeWrite) {
      setFormError('Selecciona al menos un scope (mcp:read o mcp:write).');
      return;
    }
    createMutation.mutate();
  }

  async function copyText(text: string, kind: 'token' | 'snippet') {
    await navigator.clipboard.writeText(text);
    setCopiedKey(kind);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  const mcpSnippet = createdPlainToken
    ? JSON.stringify(
        {
          mcpServers: {
            contextia: {
              url: `${window.location.origin}/mcp`,
              headers: {
                Authorization: `Bearer ${createdPlainToken}`,
              },
            },
          },
        },
        null,
        2,
      )
    : '';

  const prefs = me?.user.notificationPrefs ?? {
    email_on_deviation: true,
    email_on_release_alert: true,
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">
          Tokens Personales MCP y Notificaciones
        </h1>
        <p className="text-sm text-slate-400">
          Genera credenciales personales para conectar tu IDE o agente CLI al servidor MCP de Contextia.
        </p>
      </div>

      {/* One-time reveal banner */}
      {createdPlainToken && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-emerald-300">
                Token creado — cópialo ahora (no volverá a mostrarse)
              </h2>
              <p className="text-xs text-emerald-200/80">
                Guárdalo en la configuración MCP de tu editor (Cursor, Claude Code, Gemini CLI, etc.).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreatedPlainToken(null)}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Ocultar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-slate-950 p-3">
            <code className="flex-1 break-all font-mono text-xs text-emerald-300">
              {createdPlainToken}
            </code>
            <button
              type="button"
              onClick={() => void copyText(createdPlainToken, 'token')}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              {copiedKey === 'token' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'token' ? 'Copiado' : 'Copiar token'}
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-slate-300">Snippet MCP Streamable HTTP:</span>
              <button
                type="button"
                onClick={() => void copyText(mcpSnippet, 'snippet')}
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                {copiedKey === 'snippet' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'snippet' ? 'Snippet copiado' : 'Copiar JSON'}
              </button>
            </div>
            <pre className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300 overflow-x-auto">
              {mcpSnippet}
            </pre>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Create Token Form */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center gap-2 mb-4">
            <KeyRound className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">Nuevo token MCP</h2>
          </div>

          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label htmlFor="token-name" className="block text-xs font-medium text-slate-300 mb-1">
                Nombre del dispositivo / IDE
              </label>
              <input
                id="token-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="MacBook Cursor"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">Permisos (scopes)</span>
              <div className="flex items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopeRead}
                    onChange={(e) => setScopeRead(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <code>mcp:read</code>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopeWrite}
                    onChange={(e) => setScopeWrite(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <code>mcp:write</code>
                </label>
              </div>
            </div>

            <div>
              <label htmlFor="token-exp" className="block text-xs font-medium text-slate-300 mb-1">
                Expiración en días (opcional)
              </label>
              <input
                id="token-exp"
                type="number"
                min={1}
                max={365}
                value={expiresDays}
                onChange={(e) => setExpiresDays(e.target.value)}
                placeholder="Sin expiración"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {formError && <p className="text-xs text-rose-400">{formError}</p>}

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {createMutation.isPending ? 'Generando...' : 'Generar token'}
            </button>
          </form>
        </section>

        {/* Token List */}
        <section className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-100 mb-4">Tokens registrados</h2>

          {tokensQuery.isLoading && (
            <p className="text-sm text-slate-400">Cargando tokens...</p>
          )}

          {tokensQuery.isSuccess && tokensQuery.data.tokens.length === 0 && (
            <p className="text-sm text-slate-400">Aún no has creado ningún token personal MCP.</p>
          )}

          {tokensQuery.isSuccess && tokensQuery.data.tokens.length > 0 && (
            <div className="divide-y divide-slate-800">
              {tokensQuery.data.tokens.map((tok) => {
                const isRevoked = Boolean(tok.revokedAt);
                return (
                  <div
                    key={tok.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-100">{tok.name}</span>
                        <code className="rounded bg-slate-950 px-1.5 py-0.5 text-xs text-slate-300 border border-slate-800">
                          {tok.tokenPrefix}…
                        </code>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            isRevoked
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {isRevoked ? 'Revocado' : 'Activo'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400">
                        Scopes: {tok.scopes.join(', ')} ·{' '}
                        {tok.lastUsedAt
                          ? `Último uso: ${new Date(tok.lastUsedAt).toLocaleString()}`
                          : 'Sin uso registrado'}
                      </div>
                    </div>

                    {!isRevoked && (
                      <button
                        type="button"
                        disabled={revokeMutation.isPending}
                        onClick={() => revokeMutation.mutate(tok.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revocar
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Email Notification Preferences */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Bell className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Preferencias de notificación por correo
          </h2>
        </div>

        <div className="space-y-3 text-sm">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.email_on_deviation}
              disabled={prefsMutation.isPending}
              onChange={(e) =>
                prefsMutation.mutate({ email_on_deviation: e.target.checked })
              }
              className="mt-0.5 rounded border-slate-700 bg-slate-950"
            />
            <div>
              <div className="font-medium text-slate-200">
                Nuevas desviaciones pendientes de validación
              </div>
              <div className="text-xs text-slate-400">
                Envía correo con comparativa CA vs. Realidad y enlace directo cuando eres PO o Tech Lead.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.email_on_release_alert}
              disabled={prefsMutation.isPending}
              onChange={(e) =>
                prefsMutation.mutate({ email_on_release_alert: e.target.checked })
              }
              className="mt-0.5 rounded border-slate-700 bg-slate-950"
            />
            <div>
              <div className="font-medium text-slate-200">Alertas prioritarias de release</div>
              <div className="text-xs text-slate-400">
                Notifica cuando una desviación sin aprobar avanza hacia ramas o entornos QA/Staging/PROD.
              </div>
            </div>
          </label>
        </div>
      </section>
    </div>
  );
}
