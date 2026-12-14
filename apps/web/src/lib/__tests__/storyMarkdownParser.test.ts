import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseStoryMarkdown } from '../storyMarkdownParser.ts';

describe('parseStoryMarkdown', () => {
  it('parses title, code, external metadata, description, technical notes, and explicit CA bullets', () => {
    const md = `# N-146-01 - Requisitos contables derivados de plantillas
External-ID: JIRA-4421
External-URL: https://jira.example.com/browse/JIRA-4421

## Descripción
El sistema debe validar los requisitos contables de cada cliente usando plantillas vigentes.

## Criterios de Aceptación
- **CA-01:** Responder si la configuración está completa y qué falta.
- CA-2: Excluir plantillas inactivas en el cálculo.
1. CA-03 - Permitir override por empresa de reembolso.

## Notas Técnicas
Revisar AuditorConfiguracion.service.js antes de modificar hooks.
`;

    const parsed = parseStoryMarkdown(md);
    assert.equal(parsed.code, 'N-146-01');
    assert.equal(parsed.title, 'Requisitos contables derivados de plantillas');
    assert.equal(parsed.external_id, 'JIRA-4421');
    assert.equal(parsed.external_url, 'https://jira.example.com/browse/JIRA-4421');
    assert.match(parsed.description, /validar los requisitos contables/);
    assert.match(parsed.technical_notes, /AuditorConfiguracion\.service\.js/);
    assert.deepEqual(parsed.ca_list, [
      { ca_code: 'CA-01', original_text: 'Responder si la configuración está completa y qué falta.' },
      { ca_code: 'CA-02', original_text: 'Excluir plantillas inactivas en el cálculo.' },
      { ca_code: 'CA-03', original_text: 'Permitir override por empresa de reembolso.' },
    ]);
  });

  it('auto-numbers unnumbered CA bullets and parses ### CA-xx headings', () => {
    const md = `# Mejora en flujo de pagos

## Descripción
Permitir pago parcial.

## Criterios de Aceptación
- Validar monto mayor a cero
- Enviar comprobante por correo
`;
    const parsed = parseStoryMarkdown(md);
    assert.equal(parsed.code, '');
    assert.equal(parsed.title, 'Mejora en flujo de pagos');
    assert.deepEqual(parsed.ca_list, [
      { ca_code: 'CA-01', original_text: 'Validar monto mayor a cero' },
      { ca_code: 'CA-02', original_text: 'Enviar comprobante por correo' },
    ]);

    const headingMd = `# HU-99: Auditoría
### CA-01
Registrar usuario autor en logs.
### CA-02 - Exportación CSV
Incluir zona horaria UTC.`;
    const parsedHeadings = parseStoryMarkdown(headingMd);
    assert.equal(parsedHeadings.code, 'HU-99');
    assert.deepEqual(parsedHeadings.ca_list, [
      { ca_code: 'CA-01', original_text: 'Registrar usuario autor en logs.' },
      { ca_code: 'CA-02', original_text: 'Exportación CSV Incluir zona horaria UTC.' },
    ]);
  });
});
