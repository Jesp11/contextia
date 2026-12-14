import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  renderChangesRequestedEmail,
  renderDeviationPendingEmail,
  renderFeedbackResolvedEmail,
  renderReleaseAlertEmail,
} from '../notifications/templates.js';

describe('email templates', () => {
  const base = 'http://localhost:8080';

  it('escapes HTML meta-characters to prevent XSS', () => {
    const escaped = escapeHtml(`<script>alert("xss")</script> & 'test'`);
    assert.equal(escaped, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;');
  });

  it('renders deviation_pending with side-by-side HTML and Fase 2 inbox deep link', () => {
    const email = renderDeviationPendingEmail({
      appBaseUrl: base,
      projectSlug: 'demo-project',
      recordCode: 'CTX-12',
      storyCode: 'N-146-01',
      caCode: 'CA-05',
      summary: 'Uso de <script> en summary',
      expectedBehavior: 'Catálogo estático',
      actualBehavior: 'Instancia dinámica',
      rationale: 'Compatibilidad',
    });

    assert.ok(email.subject.includes('CTX-12'));
    assert.ok(email.htmlBody.includes('http://localhost:8080/projects/demo-project/inbox?record=CTX-12'));
    assert.ok(!email.htmlBody.includes('<script>'));
    assert.ok(email.htmlBody.includes('&lt;script&gt;'));
  });

  it('renders release_alert, changes_requested, and feedback_resolved templates with expected deep links', () => {
    const release = renderReleaseAlertEmail({
      appBaseUrl: base,
      projectSlug: 'demo-project',
      recordCode: 'CTX-9',
      storyCode: 'N-146-01',
      targetEnvironment: 'prod',
      prNumber: 342,
      summary: 'Pendiente validar',
    });
    assert.ok(release.htmlBody.includes('/projects/demo-project/inbox?record=CTX-9'));

    const changes = renderChangesRequestedEmail({
      appBaseUrl: base,
      projectSlug: 'demo-project',
      storyCode: 'N-146-01',
      feedbackCode: 'FB-89',
      recordCode: 'CTX-12',
      action: 'request_changes',
      comment: 'Mostrar conteo en modal',
    });
    assert.ok(changes.htmlBody.includes('/projects/demo-project/stories/N-146-01'));
    assert.ok(changes.htmlBody.includes('list_pending_feedback'));

    const resolved = renderFeedbackResolvedEmail({
      appBaseUrl: base,
      projectSlug: 'demo-project',
      feedbackCode: 'FB-89',
      recordCode: 'CTX-12',
      resolutionNote: 'Ajustado en modal',
      resolutionRecordCode: 'CTX-15',
    });
    assert.ok(resolved.htmlBody.includes('/projects/demo-project/inbox?record=CTX-12'));
    assert.ok(resolved.htmlBody.includes('CTX-15'));
  });
});
