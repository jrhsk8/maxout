/** Checks client error telemetry. */

// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { NewClientError } from '@trainer/data';

import { installErrorTelemetry } from './telemetry.js';
import { createFakeDataAccess } from './test/fake-data-access.js';

function fakeDb(fail = false) {
  const reports: NewClientError[] = [];
  const db = createFakeDataAccess({
    async insertClientError(report: NewClientError) {
      if (fail) throw new Error('offline');
      reports.push(report);
    },
  });
  return { db, reports };
}

function fireError(message: string, stack?: string) {
  const error = new Error(message);
  if (stack !== undefined) error.stack = stack;
  window.dispatchEvent(new ErrorEvent('error', { message, error }));
}

function fireRejection(reason: unknown) {
  const event = new Event('unhandledrejection');
  (event as unknown as { reason: unknown }).reason = reason;
  window.dispatchEvent(event);
}

let uninstall: (() => void) | null = null;

describe('installErrorTelemetry', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    uninstall?.();
    uninstall = null;
  });

  it('reports window errors and unhandled rejections with capped fields', async () => {
    const { db, reports } = fakeDb();
    uninstall = installErrorTelemetry(db, 'u1');

    fireError('x'.repeat(600), 's'.repeat(6000));
    fireRejection(new Error('promise died'));
    await Promise.resolve();

    expect(reports).toHaveLength(2);
    expect(reports[0].userId).toBe('u1');
    expect(reports[0].message).toHaveLength(500);
    expect(reports[0].stack).toHaveLength(5000);
    expect(reports[0].context).toBe(window.location.pathname);
    expect(reports[1].message).toBe('unhandledrejection: promise died');
  });

  it('reports identity-free (null userId) before a session exists', async () => {
    const { db, reports } = fakeDb();
    uninstall = installErrorTelemetry(db, null);

    fireError('boot crash before auth');
    await Promise.resolve();

    expect(reports).toHaveLength(1);
    expect(reports[0].userId).toBeNull();
    expect(reports[0].message).toBe('boot crash before auth');
  });

  it('dedupes repeats and caps a crash loop at 10 reports per page load', async () => {
    const { db, reports } = fakeDb();
    uninstall = installErrorTelemetry(db, 'u1');

    for (let i = 0; i < 5; i++) fireError('same render crash');
    for (let i = 0; i < 20; i++) fireError(`distinct crash ${i}`);
    await Promise.resolve();

    const messages = reports.map((r) => r.message);
    expect(messages.filter((m) => m === 'same render crash')).toHaveLength(1);
    expect(reports).toHaveLength(10);
  });

  it('swallows report failures and stops reporting once uninstalled', async () => {
    const failing = fakeDb(true);
    uninstall = installErrorTelemetry(failing.db, 'u1');
    expect(() => fireError('boom')).not.toThrow();

    uninstall();
    uninstall = null;
    const { db, reports } = fakeDb();
    const stop = installErrorTelemetry(db, 'u1');
    stop();
    // The test runner treats this as a crash unless something is listening.
    const swallow = () => {};
    window.addEventListener('error', swallow);
    fireError('after uninstall');
    window.removeEventListener('error', swallow);
    await Promise.resolve();
    expect(reports).toHaveLength(0);
  });
});
