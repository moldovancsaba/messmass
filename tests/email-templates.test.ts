/** @jest-environment node */
// The two e-mails go out as a camera template with its data: no words or HTML of our own, and a refusal is reported, not thrown.
jest.mock('@/lib/config', () => ({ __esModule: true, default: { cameraBaseUrl: 'https://camera.example.test/' } }));
jest.mock('@/lib/security/integrationSecret', () => ({ secretForCamera: () => 'secret-for-test' }));

import { sendPasswordRegeneratedEmail, testEmailConfig } from '@/lib/emailNotifications';

const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as Response;

describe('e-mails sent through camera', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(answer(200, { success: true, data: { sent: true } }));
    global.fetch = fetchMock as unknown as typeof fetch;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

  it('names the template and gives exactly its data', async () => {
    const password = 'ab'.repeat(16);
    expect(await sendPasswordRegeneratedEmail({ userEmail: 'user@example.test', password })).toBe(true);
    expect(sentBody()).toEqual({ template: 'messmass.password_regenerated', to: 'user@example.test', data: { password } });
    fetchMock.mockClear();
    expect(await testEmailConfig('user@example.test')).toBe(true);
    expect(sentBody()).toEqual({ template: 'messmass.email_selftest', to: 'user@example.test', data: { environment: 'local' } });
  });

  it('answers false when camera refuses or the provider does not send', async () => {
    fetchMock.mockResolvedValueOnce(answer(400, { success: false, error: 'invalid_data' }));
    expect(await testEmailConfig('user@example.test')).toBe(false);
    fetchMock.mockResolvedValueOnce(answer(200, { success: true, data: { sent: false, error: 'provider_rejected' } }));
    expect(await testEmailConfig('user@example.test')).toBe(false);
  });
});
