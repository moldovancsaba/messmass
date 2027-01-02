import { NextRequest } from 'next/server';
import config from '@/lib/config';
import { assertCameraSecret, pushSsoSessionToCamera } from '@/lib/cameraClient';
import { requireFanmassIntegrationAuth } from '@/lib/fanmassIntegration';
import { secretForCamera, secretsMatch } from '@/lib/security/integrationSecret';

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({}) }));
jest.mock('@/lib/config', () => ({ __esModule: true, default: {} }));

const request = (headers: Record<string, string>) => new NextRequest('https://www.messmass.com/api/x', { headers });
const set = (values: Partial<typeof config>) => {
  for (const key of Object.keys(config)) delete (config as Record<string, unknown>)[key];
  Object.assign(config, values);
};

describe('secretsMatch', () => {
  it('fails closed when either value is absent', () => {
    expect(secretsMatch(null, 'configured')).toBe(false);
    expect(secretsMatch('provided', undefined)).toBe(false);
    expect(secretsMatch('', '')).toBe(false);
  });

  it('accepts only the exact value', () => {
    expect(secretsMatch('shared-secret', 'shared-secret')).toBe(true);
    expect(secretsMatch('shared-secret-x', 'shared-secret')).toBe(false);
  });
});

describe('calls from camera', () => {
  it('works with the one shared secret of today, in either header', () => {
    set({ cameraProvisionToken: 'shared' });
    for (const capability of ['stats', 'partners'] as const) {
      expect(assertCameraSecret(request({ 'x-camera-secret': 'shared' }), capability)).toBeNull();
      expect(assertCameraSecret(request({ authorization: 'Bearer shared' }), capability)).toBeNull();
      expect(assertCameraSecret(request({ 'x-camera-secret': 'wrong' }), capability)?.status).toBe(401);
      expect(assertCameraSecret(request({}), capability)?.status).toBe(401);
    }
  });

  it('a purpose with its own secret accepts that one and the shared one, not the secret of another purpose', () => {
    set({ cameraProvisionToken: 'shared', fromCameraSecrets: { stats: 'for-stats', partners: 'for-partners' } });
    expect(assertCameraSecret(request({ 'x-camera-secret': 'for-stats' }), 'stats')).toBeNull();
    expect(assertCameraSecret(request({ 'x-camera-secret': 'shared' }), 'stats')).toBeNull();
    expect(assertCameraSecret(request({ 'x-camera-secret': 'for-stats' }), 'partners')?.status).toBe(401);
  });

  it('the shared secret can be refused, and nothing configured answers 503', () => {
    set({ cameraProvisionToken: 'shared', cameraSharedSecretRefused: true, fromCameraSecrets: { stats: 'for-stats' } });
    expect(assertCameraSecret(request({ 'x-camera-secret': 'shared' }), 'stats')?.status).toBe(401);
    expect(assertCameraSecret(request({ 'x-camera-secret': 'for-stats' }), 'stats')).toBeNull();
    expect(assertCameraSecret(request({ 'x-camera-secret': 'shared' }), 'partners')?.status).toBe(503);
    set({});
    expect(assertCameraSecret(request({ 'x-camera-secret': '' }), 'stats')?.status).toBe(503);
  });
});

describe('calls from fanmass', () => {
  it('accepts its token in either header and never the secret of camera', () => {
    set({ fanmassIntegrationToken: 'fanmass', cameraProvisionToken: 'shared' });
    expect(requireFanmassIntegrationAuth(request({ 'x-api-key': 'fanmass' }))).toBeNull();
    expect(requireFanmassIntegrationAuth(request({ authorization: 'Bearer fanmass' }))).toBeNull();
    expect(requireFanmassIntegrationAuth(request({ 'x-api-key': 'shared' }))?.status).toBe(401);
  });
});

describe('calls to camera', () => {
  it('uses the secret of the purpose when there is one, else the shared one', () => {
    set({ cameraProvisionToken: 'shared', toCameraSecrets: { email: 'for-email' } });
    expect(secretForCamera('email')).toBe('for-email');
    expect(secretForCamera('provision')).toBe('shared');
  });

  it('hands over the access token with one secret header and never the refresh token', async () => {
    set({ cameraProvisionToken: 'shared', cameraBaseUrl: 'https://camera.example.test' });
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 403 }));
    const tokens = { access_token: 'access', refresh_token: 'refresh', expires_in: 60 };
    expect(await pushSsoSessionToCamera(tokens)).toBeNull();
    const init = fetchMock.mock.calls[0][1]!;
    expect(init.headers).toEqual({ 'content-type': 'application/json', 'x-messmass-secret': 'shared' });
    expect(JSON.parse(String(init.body))).toEqual({ accessToken: 'access', expiresIn: 60 });
    fetchMock.mockRestore();
  });
});
