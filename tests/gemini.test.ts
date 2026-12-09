import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  formatGeminiError,
  getConfiguredGeminiModels,
  normalizeMimeType,
  shouldFallbackGeminiError,
} from '../server/gemini.ts';

describe('gemini server helpers', () => {
  const originalMain = process.env.GEMINI_MODEL;
  const originalTranscribe = process.env.GEMINI_TRANSCRIBE_MODEL;
  const originalFallbacks = process.env.GEMINI_FALLBACK_MODELS;

  afterEach(() => {
    if (originalMain === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalMain;

    if (originalTranscribe === undefined) delete process.env.GEMINI_TRANSCRIBE_MODEL;
    else process.env.GEMINI_TRANSCRIBE_MODEL = originalTranscribe;

    if (originalFallbacks === undefined) delete process.env.GEMINI_FALLBACK_MODELS;
    else process.env.GEMINI_FALLBACK_MODELS = originalFallbacks;
  });

  it('normalizes browser audio mime types cleanly', () => {
    assert.equal(normalizeMimeType('audio/webm;codecs=opus'), 'audio/webm');
    assert.equal(normalizeMimeType('audio/x-m4a'), 'audio/mp4');
    assert.equal(normalizeMimeType('audio/x-wav'), 'audio/wav');
    assert.equal(normalizeMimeType('video/webm;codecs=vp8'), 'audio/webm');
  });

  it('resolves default and overridden Gemini model names from env', () => {
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_TRANSCRIBE_MODEL;
    delete process.env.GEMINI_FALLBACK_MODELS;
    assert.deepEqual(getConfiguredGeminiModels(), {
      mainModel: 'gemini-4-hydrogen',
      transcribeModel: 'gemini-3.5-transcribe',
      fallbackModels: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    });

    process.env.GEMINI_MODEL = 'gemini-4-argon';
    process.env.GEMINI_TRANSCRIBE_MODEL = 'gemini-4-hydrogen';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.5-flash-lite';
    assert.deepEqual(getConfiguredGeminiModels(), {
      mainModel: 'gemini-4-argon',
      transcribeModel: 'gemini-4-hydrogen',
      fallbackModels: ['gemini-3.5-flash-lite'],
    });
  });

  it('detects transient high-demand and timeout errors as fallback-eligible while rejecting invalid key errors', () => {
    assert.equal(
      shouldFallbackGeminiError({
        status: 503,
        message: '503 gemini-4-hydrogen is currently experiencing high demand',
      }),
      true
    );
    assert.equal(
      shouldFallbackGeminiError(Object.assign(new Error('Request timed out'), { name: 'RequestTimeoutError' })),
      true
    );
    assert.equal(shouldFallbackGeminiError({ status: 404, message: 'NOT_FOUND' }), true);
    assert.equal(
      shouldFallbackGeminiError({ status: 400, message: '{"error":{"code":400,"message":"API_KEY_INVALID"}}' }),
      false
    );
    assert.equal(
      shouldFallbackGeminiError({ status: 403, message: '{"error":{"code":403,"status":"PERMISSION_DENIED"}}' }),
      false
    );
  });

  it('maps Gemini errors to helpful HTTP statuses', () => {
    const missingKey = formatGeminiError(new Error('Falta la clave GEMINI_API_KEY en el servidor.'));
    assert.equal(missingKey.status, 503);

    const overloaded = formatGeminiError({
      status: 503,
      message: '503 gemini-4-hydrogen is currently experiencing high demand, spikes in demand are usually temporary.',
    });
    assert.equal(overloaded.status, 503);
    assert.match(overloaded.message, /alta demanda/);

    const timedOut = formatGeminiError(
      Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })
    );
    assert.equal(timedOut.status, 504);
    assert.match(timedOut.message, /tardó demasiado/);

    const quota = formatGeminiError({
      status: 429,
      message: '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded"}}',
    });
    assert.equal(quota.status, 429);
    assert.match(quota.message, /cuota/);

    const invalidKey = formatGeminiError(new Error('{"error":{"code":400,"message":"API_KEY_INVALID"}}'));
    assert.equal(invalidKey.status, 400);
    assert.match(invalidKey.message, /inválida/);

    const notFound = formatGeminiError({ status: 404, message: 'Model not found' });
    assert.equal(notFound.status, 404);
  });
});
