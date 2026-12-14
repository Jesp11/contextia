export interface RenderedEmail {
  subject: string;
  textBody: string;
  htmlBody: string;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes HTML meta-characters in untrusted dynamic text to prevent XSS in email clients. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

function wrapHtmlLayout(params: {
  badgeLabel: string;
  badgeColor: string;
  title: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
}): string {
  const safeBadge = escapeHtml(params.badgeLabel);
  const safeTitle = escapeHtml(params.title);
  const safeCtaLabel = escapeHtml(params.ctaLabel);
  const safeCtaUrl = escapeHtml(params.ctaUrl);

  return `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;">
      <tr>
        <td style="padding:18px 24px;background:#0f172a;color:#f8fafc;">
          <span style="display:inline-block;padding:3px 8px;border-radius:4px;background:${params.badgeColor};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">${safeBadge}</span>
          <h1 style="margin:10px 0 0;font-size:18px;line-height:1.35;color:#f8fafc;">${safeTitle}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:20px 24px;font-size:14px;line-height:1.55;color:#1e293b;">
          ${params.bodyHtml}
          <div style="margin-top:22px;">
            <a href="${safeCtaUrl}" style="display:inline-block;padding:10px 18px;background:#0284c7;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">${safeCtaLabel}</a>
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:12px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
          Contextia · Centro de Contexto y Validación de Desviaciones
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderDeviationPendingEmail(params: {
  appBaseUrl: string;
  projectSlug: string;
  recordCode: string;
  storyCode: string;
  caCode: string | null;
  summary: string;
  expectedBehavior: string | null;
  actualBehavior: string;
  rationale?: string;
}): RenderedEmail {
  const deepLink = `${params.appBaseUrl}/projects/${encodeURIComponent(params.projectSlug)}/inbox?record=${encodeURIComponent(params.recordCode)}`;
  const caSuffix = params.caCode ? ` (${params.caCode})` : '';

  const subject = `[Contextia] Validación pendiente ${params.recordCode} — ${params.storyCode}${caSuffix}`;
  const textBody = [
    `Proyecto: ${params.projectSlug}`,
    `Historia: ${params.storyCode}${caSuffix}`,
    `Resumen: ${params.summary}`,
    params.expectedBehavior ? `CA Original: ${params.expectedBehavior}` : null,
    `Implementación Real: ${params.actualBehavior}`,
    params.rationale ? `Motivo técnico: ${params.rationale}` : null,
    `Revisar y dictaminar (${params.recordCode}): ${deepLink}`,
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px;">
      <strong>Proyecto:</strong> ${escapeHtml(params.projectSlug)} &nbsp;|&nbsp;
      <strong>Historia:</strong> ${escapeHtml(params.storyCode)}${escapeHtml(caSuffix)}
    </p>
    <p style="margin:0 0 14px;">${escapeHtml(params.summary)}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="10" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:6px;">
      <tr>
        <td width="50%" valign="top" style="background:#f8fafc;border-right:1px solid #e2e8f0;">
          <div style="font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;margin-bottom:6px;">CA Original</div>
          <div style="font-size:13px;color:#334155;">${escapeHtml(params.expectedBehavior ?? 'No especificado')}</div>
        </td>
        <td width="50%" valign="top" style="background:#ffffff;">
          <div style="font-size:11px;font-weight:700;color:#0369a1;text-transform:uppercase;margin-bottom:6px;">Implementación Real</div>
          <div style="font-size:13px;color:#0f172a;">${escapeHtml(params.actualBehavior)}</div>
        </td>
      </tr>
    </table>
    ${
      params.rationale
        ? `<p style="margin:14px 0 0;font-size:13px;color:#475569;"><strong>Motivo técnico:</strong> ${escapeHtml(params.rationale)}</p>`
        : ''
    }`;

  return {
    subject,
    textBody,
    htmlBody: wrapHtmlLayout({
      badgeLabel: 'Desviación pendiente',
      badgeColor: '#d97706',
      title: `${params.recordCode} — ${params.storyCode}${caSuffix}`,
      bodyHtml,
      ctaLabel: `Revisar y dictaminar (${params.recordCode})`,
      ctaUrl: deepLink,
    }),
  };
}

export function renderReleaseAlertEmail(params: {
  appBaseUrl: string;
  projectSlug: string;
  recordCode: string;
  storyCode: string;
  targetEnvironment: string;
  prNumber?: number | null;
  summary: string;
}): RenderedEmail {
  const deepLink = `${params.appBaseUrl}/projects/${encodeURIComponent(params.projectSlug)}/inbox?record=${encodeURIComponent(params.recordCode)}`;
  const prText = params.prNumber ? `PR #${params.prNumber}` : 'Rama protegida';
  const subject = `[Contextia] ALERTA RELEASE (${params.targetEnvironment.toUpperCase()}): ${params.recordCode} sin dictamen`;

  const textBody = [
    `ALERTA DE RELEASE — ${params.projectSlug}`,
    `Entorno destino: ${params.targetEnvironment} (${prText})`,
    `Registro: ${params.recordCode} | Historia: ${params.storyCode}`,
    `Resumen: ${params.summary}`,
    `Validar antes de release: ${deepLink}`,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px;color:#991b1b;font-weight:600;">
      Una desviación sin dictamen aprobado avanza hacia <strong>${escapeHtml(params.targetEnvironment.toUpperCase())}</strong> (${escapeHtml(prText)}).
    </p>
    <p style="margin:0 0 8px;"><strong>Proyecto:</strong> ${escapeHtml(params.projectSlug)} &nbsp;|&nbsp; <strong>Historia:</strong> ${escapeHtml(params.storyCode)}</p>
    <p style="margin:0;">${escapeHtml(params.summary)}</p>`;

  return {
    subject,
    textBody,
    htmlBody: wrapHtmlLayout({
      badgeLabel: `Alerta Release · ${params.targetEnvironment}`,
      badgeColor: '#dc2626',
      title: `${params.recordCode} pendiente antes de ${params.targetEnvironment.toUpperCase()}`,
      bodyHtml,
      ctaLabel: 'Validar antes de release',
      ctaUrl: deepLink,
    }),
  };
}

export function renderChangesRequestedEmail(params: {
  appBaseUrl: string;
  projectSlug: string;
  storyCode: string;
  feedbackCode: string;
  recordCode: string;
  action: 'request_changes' | 'reject';
  comment: string;
}): RenderedEmail {
  const deepLink = `${params.appBaseUrl}/projects/${encodeURIComponent(params.projectSlug)}/stories/${encodeURIComponent(params.storyCode)}`;
  const isReject = params.action === 'reject';
  const label = isReject ? 'Rechazo' : 'Ajuste solicitado';
  const subject = `[Contextia] ${label} ${params.feedbackCode} (${params.recordCode})`;

  const textBody = [
    `Proyecto: ${params.projectSlug} | Historia: ${params.storyCode}`,
    `Registro: ${params.recordCode} | Feedback: ${params.feedbackCode}`,
    `Observación: ${params.comment}`,
    `Ejecuta list_pending_feedback en tu agente MCP para aplicar el ajuste.`,
    `Ver historia: ${deepLink}`,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px;">
      <strong>Proyecto:</strong> ${escapeHtml(params.projectSlug)} &nbsp;|&nbsp;
      <strong>Historia:</strong> ${escapeHtml(params.storyCode)} &nbsp;|&nbsp;
      <strong>Registro:</strong> ${escapeHtml(params.recordCode)}
    </p>
    <div style="padding:12px 14px;background:#fef2f2;border-left:4px solid ${isReject ? '#dc2626' : '#ea580c'};border-radius:4px;margin-bottom:14px;">
      <div style="font-size:11px;font-weight:700;color:#991b1b;text-transform:uppercase;margin-bottom:4px;">Observación (${escapeHtml(params.feedbackCode)})</div>
      <div style="color:#1e293b;">${escapeHtml(params.comment)}</div>
    </div>
    <p style="margin:0;font-size:13px;color:#475569;">
      En tu próxima sesión con el agente IA, ejecuta <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;">list_pending_feedback</code> para recuperar esta instrucción y resolver <strong>${escapeHtml(params.feedbackCode)}</strong>.
    </p>`;

  return {
    subject,
    textBody,
    htmlBody: wrapHtmlLayout({
      badgeLabel: label,
      badgeColor: isReject ? '#dc2626' : '#ea580c',
      title: `${params.feedbackCode} en ${params.recordCode} (${params.storyCode})`,
      bodyHtml,
      ctaLabel: `Ver historia ${params.storyCode}`,
      ctaUrl: deepLink,
    }),
  };
}

export function renderFeedbackResolvedEmail(params: {
  appBaseUrl: string;
  projectSlug: string;
  feedbackCode: string;
  recordCode: string;
  resolutionNote: string;
  resolutionRecordCode?: string;
}): RenderedEmail {
  const deepLink = `${params.appBaseUrl}/projects/${encodeURIComponent(params.projectSlug)}/inbox?record=${encodeURIComponent(params.recordCode)}`;
  const subject = `[Contextia] Ajuste resuelto ${params.feedbackCode} (${params.recordCode})`;

  const textBody = [
    `Proyecto: ${params.projectSlug}`,
    `Feedback: ${params.feedbackCode} -> Registro: ${params.recordCode}`,
    params.resolutionRecordCode ? `Nuevo registro: ${params.resolutionRecordCode}` : null,
    `Nota de resolución: ${params.resolutionNote}`,
    `Verificar ajuste: ${deepLink}`,
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px;">
      <strong>Proyecto:</strong> ${escapeHtml(params.projectSlug)} &nbsp;|&nbsp;
      <strong>Feedback:</strong> ${escapeHtml(params.feedbackCode)} &nbsp;|&nbsp;
      <strong>Registro:</strong> ${escapeHtml(params.recordCode)}
    </p>
    ${
      params.resolutionRecordCode
        ? `<p style="margin:0 0 12px;"><strong>Nuevo registro vinculado:</strong> ${escapeHtml(params.resolutionRecordCode)}</p>`
        : ''
    }
    <div style="padding:12px 14px;background:#f0fdf4;border-left:4px solid #16a34a;border-radius:4px;">
      <div style="font-size:11px;font-weight:700;color:#166534;text-transform:uppercase;margin-bottom:4px;">Nota de resolución</div>
      <div style="color:#1e293b;">${escapeHtml(params.resolutionNote)}</div>
    </div>`;

  return {
    subject,
    textBody,
    htmlBody: wrapHtmlLayout({
      badgeLabel: 'Ajuste resuelto',
      badgeColor: '#16a34a',
      title: `${params.feedbackCode} listo para verificación (${params.recordCode})`,
      bodyHtml,
      ctaLabel: 'Verificar ajuste',
      ctaUrl: deepLink,
    }),
  };
}
