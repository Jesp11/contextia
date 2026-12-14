import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Plus, Trash2, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { api, ApiClientError } from '../lib/api';
import { type ParsedCaDraft, parseStoryMarkdown } from '../lib/storyMarkdownParser';

interface ImportStoryModalProps {
  projectSlug: string;
  onClose: () => void;
  onImported: (storyCode: string) => void;
}

const SAMPLE_MD = `# N-146-01 - Requisitos contables derivados de plantillas
External-ID: JIRA-4421
External-URL: https://jira.example.com/browse/JIRA-4421

## Descripción
Validar los requisitos contables del cliente a partir de plantillas activas.

## Criterios de Aceptación
- **CA-01:** Responder si la configuración está completa y qué elementos faltan.
- **CA-02:** Derivar requisitos únicamente de plantillas vigentes (estatus activo).

## Notas Técnicas
Revisar AuditorConfiguracion.service antes de modificar hooks.`;

const inputCls =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25';

export function ImportStoryModal({
  projectSlug,
  onClose,
  onImported,
}: ImportStoryModalProps) {
  const queryClient = useQueryClient();

  const [rawMarkdown, setRawMarkdown] = useState('');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [technicalNotes, setTechnicalNotes] = useState('');
  const [externalId, setExternalId] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [caList, setCaList] = useState<ParsedCaDraft[]>([{ ca_code: 'CA-01', original_text: '' }]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const ingestMutation = useMutation({
    mutationFn: () =>
      api.ingestStorySpec(projectSlug, {
        code: code.trim(),
        title: title.trim(),
        description: description.trim(),
        ca_list: caList.map((c) => ({
          ca_code: c.ca_code.trim(),
          original_text: c.original_text.trim(),
        })),
        ...(technicalNotes.trim() ? { technical_notes: technicalNotes.trim() } : {}),
        ...(externalId.trim() ? { external_id: externalId.trim() } : {}),
        ...(externalUrl.trim() ? { external_url: externalUrl.trim() } : {}),
      }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['stories', projectSlug] });
      await queryClient.invalidateQueries({ queryKey: ['story', projectSlug, res.story_code] });
      onImported(res.story_code);
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : 'No se pudo importar la historia');
    },
  });

  function applyMarkdown(md: string) {
    const parsed = parseStoryMarkdown(md);
    if (parsed.code) setCode(parsed.code);
    if (parsed.title) setTitle(parsed.title);
    if (parsed.description) setDescription(parsed.description);
    if (parsed.technical_notes) setTechnicalNotes(parsed.technical_notes);
    if (parsed.external_id) setExternalId(parsed.external_id);
    if (parsed.external_url) setExternalUrl(parsed.external_url);
    if (parsed.ca_list.length > 0) setCaList(parsed.ca_list);
  }

  function addCaRow() {
    const nextNum = caList.length + 1;
    setCaList((prev) => [
      ...prev,
      { ca_code: `CA-${String(nextNum).padStart(2, '0')}`, original_text: '' },
    ]);
  }

  function updateCaRow(index: number, field: keyof ParsedCaDraft, value: string) {
    setCaList((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    );
  }

  function removeCaRow(index: number) {
    setCaList((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const validCas = caList.filter((c) => c.ca_code.trim() && c.original_text.trim());
    if (validCas.length === 0) {
      setError('Agrega al menos un Criterio de Aceptación válido.');
      return;
    }
    ingestMutation.mutate();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-story-title"
        className="flex flex-col w-full max-w-4xl max-h-[85vh] overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
      >
        {/* Fixed Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-6 py-4 shrink-0">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-sky-400" />
            <h2 id="import-story-title" className="text-base font-semibold text-slate-100">
              Importar Historia de Usuario (Markdown)
            </h2>
          </div>
          <button
            type="button"
            aria-label="Cerrar modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-h-0">
          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Paste Markdown */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="raw-md"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-400"
                >
                  1. Pega el Markdown de la HU
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRawMarkdown(SAMPLE_MD);
                      applyMarkdown(SAMPLE_MD);
                    }}
                    className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer"
                  >
                    Cargar ejemplo
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMarkdown(rawMarkdown)}
                    className="rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                  >
                    Parsear Markdown
                  </button>
                </div>
              </div>
              <textarea
                id="raw-md"
                rows={5}
                value={rawMarkdown}
                onChange={(e) => setRawMarkdown(e.target.value)}
                placeholder="# N-146-01 - Título de la historia&#10;## Descripción&#10;...&#10;## Criterios de Aceptación&#10;- **CA-01:** ..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
              />
            </div>

            {/* Editable Preview */}
            <div className="space-y-4 border-t border-slate-800 pt-5">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                2. Vista previa editable antes de guardar
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Código HU *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="N-146-01"
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">Título *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Título descriptivo de la historia"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    External ID (opcional)
                  </label>
                  <input
                    type="text"
                    value={externalId}
                    onChange={(e) => setExternalId(e.target.value)}
                    placeholder="JIRA-4421"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    URL Ticket Externo (opcional)
                  </label>
                  <input
                    type="url"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://jira.example.com/browse/JIRA-4421"
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Descripción *
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notas Técnicas (opcional)
                </label>
                <textarea
                  rows={2}
                  value={technicalNotes}
                  onChange={(e) => setTechnicalNotes(e.target.value)}
                  className={inputCls}
                />
              </div>

              {/* CA list */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">
                    Criterios de Aceptación ({caList.length})
                  </span>
                  <button
                    type="button"
                    onClick={addCaRow}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar CA
                  </button>
                </div>

                <div className="space-y-2">
                  {caList.map((ca, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <input
                        type="text"
                        required
                        value={ca.ca_code}
                        onChange={(e) => updateCaRow(idx, 'ca_code', e.target.value)}
                        className="w-24 shrink-0 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
                      />
                      <input
                        type="text"
                        required
                        value={ca.original_text}
                        onChange={(e) => updateCaRow(idx, 'original_text', e.target.value)}
                        placeholder="Redacción del criterio de aceptación..."
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
                      />
                      {caList.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Eliminar ${ca.ca_code}`}
                          onClick={() => removeCaRow(idx)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {error}
                </div>
              )}
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-800 bg-slate-900 px-6 py-4 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={ingestMutation.isPending}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
            >
              {ingestMutation.isPending ? 'Guardando HU...' : 'Guardar Historia'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
