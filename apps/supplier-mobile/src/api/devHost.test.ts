import { hostFromUri, onHost, parseOnHost } from '@stroybazaar/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('hostFromUri', () => {
  it('takes the computer address Expo Go loaded the app from', () => {
    expect(hostFromUri('192.168.1.65:8082')).toBe('192.168.1.65');
    expect(hostFromUri('192.168.1.65:8081/some/path')).toBe('192.168.1.65');
    expect(hostFromUri('exp://192.168.1.65:8081')).toBe('192.168.1.65');
  });

  it('is null for localhost and in a built app, which has no Metro address', () => {
    expect(hostFromUri('localhost:8081')).toBeNull();
    expect(hostFromUri('127.0.0.1:8081')).toBeNull();
    expect(hostFromUri(undefined)).toBeNull();
    expect(hostFromUri('')).toBeNull();
  });
});

describe('onHost', () => {
  it('moves only localhost URLs, keeping port and path', () => {
    expect(onHost('http://localhost:4003/v1/a?b=1', '192.168.1.65')).toBe('http://192.168.1.65:4003/v1/a?b=1');
    expect(onHost('http://127.0.0.1:4000/v1', '192.168.1.65')).toBe('http://192.168.1.65:4000/v1');
    expect(onHost('https://api.example.com/v1', '192.168.1.65')).toBe('https://api.example.com/v1');
    expect(onHost('http://localhost.example.com/v1', '192.168.1.65')).toBe('http://localhost.example.com/v1');
    expect(onHost('see http://localhost:4000', '192.168.1.65')).toBe('see http://localhost:4000');
  });

  it('changes nothing without a host (web on the laptop)', () => {
    expect(onHost('http://localhost:4000/v1', null)).toBe('http://localhost:4000/v1');
  });
});

it('parseOnHost moves image links nested in a response', () => {
  const json = JSON.stringify([{ price: 5, image: null, media: { url: 'http://localhost:4003/media/1' } }]);
  expect(parseOnHost(json, '192.168.1.65')).toEqual([{ price: 5, image: null, media: { url: 'http://192.168.1.65:4003/media/1' } }]);
});

describe('API client on a phone', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock('@/api/host');
    vi.resetModules();
  });

  it('calls the computer and returns image links the phone can open', async () => {
    vi.resetModules();
    vi.doMock('@/api/host', () => ({ devHost: '192.168.1.65' }));
    const fetch = vi.fn(async () => new Response(JSON.stringify({ url: 'http://localhost:4003/media/1' })));
    vi.stubGlobal('fetch', fetch);
    const client = await import('./client');
    expect(client.AUTH_API_URL).toBe('http://192.168.1.65:4004/v1');
    expect(client.MEDIA_API_URL).toBe('http://192.168.1.65:4003/v1');
    await expect(client.supplier.get('/x')).resolves.toEqual({ url: 'http://192.168.1.65:4003/media/1' });
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe('http://192.168.1.65:4002/v1/x');
  });
});
