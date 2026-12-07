import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { formatGeminiError, getConfiguredGeminiModels, normalizeMimeType } from '../server/gemini.ts';

describe('gemini server helpers', () => {
  const originalMain = process.env.GEMINI_MODEL;
  const originalTranscribe = process.env.GEMINI_TRANSCRIBE_MODEL;

  afterEach(() => {
    if (originalMain === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalMain;

    if (originalTranscribe === undefined) delete process.env.GEMINI_TRANSCRIBE_MODEL;
    else process.env.GEMINI_TRANSCRIBE_MODEL = originalTranscribe;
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
    assert.deepEqual(getConfiguredGeminiModels(), {
      mainModel: 'gemini-4-hydrogen',
      transcribeModel: 'gemini-3.5-transcribe',
    });

    process.env.GEMINI_MODEL = 'gemini-4-argon';
    process.env.GEMINI_TRANSCRIBE_MODEL = 'gemini-4-hydrogen';
    assert.deepEqual(getConfiguredGeminiModels(), {
      mainModel: 'gemini-4-argon',
      transcribeModel: 'gemini-4-hydrogen',
    });
  });

  it('maps Gemini errors to helpful HTTP statuses', () => {
    const missingKey = formatGeminiError(new Error('Falta la clave GEMINI_API_KEY en el servidor.'));
    assert.equal(missingKey.status, 503);

    const quota = formatGeminiError({ status: 429, message: '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded"}}' });
    assert.equal(quota.status, 429);
    assert.match(quota.message, /cuota/);

    const invalidKey = formatGeminiError(new Error('{"error":{"code":400,"message":"API_KEY_INVALID"}}'));
    assert.equal(invalidKey.status, 400);
    assert.match(invalidKey.message, /inválida/);

    const notFound = formatGeminiError({ status: 404, message: 'Model not found' });
    assert.equal(notFound.status, 404);
  });
});

