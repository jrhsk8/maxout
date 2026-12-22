/**
 * Checks pool port allocation independently of child processes so an occupied default port cannot
 * silently split one pool across unrelated bases.
 */
import { describe, expect, it } from 'vitest';

import { stackRabbitPoolUrls } from './stackrabbit-process.js';

describe('stackRabbitPoolUrls', () => {
  it('spreads every worker from the configured StackRabbit base port', () => {
    expect(stackRabbitPoolUrls(3, 'http://127.0.0.1:3017')).toEqual([
      'http://127.0.0.1:3017',
      'http://127.0.0.1:3018',
      'http://127.0.0.1:3019',
    ]);
  });
});
