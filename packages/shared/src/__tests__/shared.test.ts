import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSecretInText,
  findSecretInUnknown,
  formatFeedbackCode,
  formatRecordCode,
  parseFeedbackCode,
  parseRecordCode,
  recordContextEventSchema,
  resolveReviewFeedbackSchema,
} from '../index.js';

describe('@contextia/shared codes', () => {
  it('formats and parses CTX and FB codes case-insensitively', () => {
    assert.equal(formatRecordCode(12), 'CTX-12');
    assert.equal(formatFeedbackCode(89), 'FB-89');
    assert.equal(parseRecordCode('ctx-12'), 12);
    assert.equal(parseFeedbackCode('FB-89'), 89);
    assert.equal(parseFeedbackCode('fb-7'), 7);
    assert.equal(parseRecordCode('CTX-0'), null);
    assert.equal(parseRecordCode('invalid'), null);
    assert.equal(parseFeedbackCode('CTX-1'), null);
  });
});

describe('@contextia/shared secret hygiene', () => {
  it('detects secret patterns in text and nested objects', () => {
    assert.ok(detectSecretInText('postgresql://admin:supersecret@db:5432/app'));
    assert.ok(detectSecretInText('token = ghp_1234567890abcdefghijklmnop'));
    assert.ok(detectSecretInText('Authorization ctx_live_abcdefghijklmnop1234'));
    assert.ok(detectSecretInText('-----BEGIN RSA PRIVATE KEY-----'));
    assert.ok(
      findSecretInUnknown({
        nested: { key: 'AKIAIOSFODNN7EXAMPLE' },
      }),
    );
    assert.equal(detectSecretInText('Se usa flag es_empresa_reembolso para resolver origen'), null);
  });

  it('rejects secrets in env_conditions and rationale', () => {
    const envLeak = recordContextEventSchema.safeParse({
      project_slug: 'nerp-backend',
      story_code: 'N-146-01',
      ca_code: 'CA-05',
      record_type: 'deviation',
      origin_environment: 'dev',
      module_name: 'contabilidad',
      summary: 'Uso de método de instancia en Cliente',
      expected_behavior: 'Resolver por catálogo',
      actual_behavior: 'Resuelve por instancia de Cliente',
      rationale: 'Compatibilidad con módulos legados',
      env_conditions: {
        dbUrl: 'postgresql://user:secretpass@prod-db:5432/nerp',
      },
    });
    assert.equal(envLeak.success, false);

    const rationaleLeak = recordContextEventSchema.safeParse({
      project_slug: 'nerp-backend',
      story_code: 'N-146-01',
      record_type: 'implementation',
      origin_environment: 'dev',
      module_name: 'auth',
      summary: 'Configuración de cliente OAuth',
      actual_behavior: 'Lee client secret desde env',
      rationale: 'Se probó con sk_live_1234567890abcdef1234',
    });
    assert.equal(rationaleLeak.success, false);
  });

  it('rejects secrets in resolveReviewFeedbackSchema resolution_note', () => {
    const res = resolveReviewFeedbackSchema.safeParse({
      project_slug: 'nerp-backend',
      feedback_code: 'FB-14',
      resolution_note: 'Corregido usando api_key=super_secret_value_123456',
    });
    assert.equal(res.success, false);
  });
});

describe('@contextia/shared recordContextEventSchema rules', () => {
  it('requires expected_behavior for deviation records', () => {
    const missingExpected = recordContextEventSchema.safeParse({
      project_slug: 'nerp-backend',
      story_code: 'N-146-01',
      record_type: 'deviation',
      origin_environment: 'dev',
      module_name: 'contabilidad',
      summary: 'Cambio de comportamiento en CA-05',
      actual_behavior: 'Usa bandera de instancia',
      rationale: 'Evita romper clientes existentes',
    });
    assert.equal(missingExpected.success, false);

    const validDeviation = recordContextEventSchema.safeParse({
      project_slug: 'nerp-backend',
      story_code: 'N-146-01',
      ca_code: 'CA-05',
      record_type: 'deviation',
      origin_environment: 'dev',
      module_name: 'contabilidad',
      summary: 'Cambio de comportamiento en CA-05',
      expected_behavior: 'Resolución estática por catálogo',
      actual_behavior: 'Usa bandera de instancia con fallback',
      rationale: 'Evita romper clientes existentes',
    });
    assert.equal(validDeviation.success, true);
  });
});
