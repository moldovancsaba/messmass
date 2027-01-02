// Two saves that start together in a fresh browser ask for one token, so neither is refused.
import { ensureCsrfToken } from '@/lib/apiClient';

it('requests that start together share one token; a later one asks again', async () => {
  Object.defineProperty(document, 'cookie', { value: '', writable: true, configurable: true });
  let n = 0;
  global.fetch = jest.fn(async () => ({ json: async () => ({ csrfToken: `token-${++n}` }) })) as unknown as typeof fetch;
  expect(await Promise.all([ensureCsrfToken(), ensureCsrfToken()])).toEqual(['token-1', 'token-1']);
  expect(await ensureCsrfToken()).toBe('token-2');
  global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(await ensureCsrfToken()).toBeNull();
});
