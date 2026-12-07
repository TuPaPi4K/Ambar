import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDateEs, formatHoursCompact, formatStopwatch, formatTimer } from '../src/lib/format.ts';

describe('format helpers', () => {
  it('formats Spanish dates', () => {
    assert.equal(formatDateEs('2026-04-09'), '09 Abr 2026');
  });

  it('formats audio timer MM:SS', () => {
    assert.equal(formatTimer(0), '00:00');
    assert.equal(formatTimer(65), '01:05');
  });

  it('formats stopwatch HH:MM:SS', () => {
    assert.equal(formatStopwatch(3661), '01:01:01');
  });

  it('formats compact hours with 1 or 2 decimals as needed', () => {
    assert.equal(formatHoursCompact(6), '6.0');
    assert.equal(formatHoursCompact(6.5), '6.5');
    assert.equal(formatHoursCompact(6.25), '6.25');
  });
});

