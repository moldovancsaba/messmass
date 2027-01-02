// tests/logger-no-email.test.ts
// WHAT: No e-mail address reaches a log line, in any field, message or error; the user id stays.

import { error as logError } from '@/lib/logger';

it.each(['production', 'test'])('leaves e-mail addresses out of the log (%s)', (env) => {
  const previous = process.env.NODE_ENV;
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = env;
    logError(
      'Denied for anna.kiss+x@example.com',
      { ssoUserId: 'user-1', email: 'anna@example.com', changedBy: 'anna@example.com', list: ['a@b.example'], emailSent: true },
      new Error('no account for <anna@example.com>'),
    );
    const line = JSON.stringify(spy.mock.calls);
    expect(line).not.toMatch(/@(example\.com|b\.example)/);
    expect(line).toContain('user-1');
    expect(line).toContain('Denied for [EMAIL]');
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = previous;
    spy.mockRestore();
  }
});
