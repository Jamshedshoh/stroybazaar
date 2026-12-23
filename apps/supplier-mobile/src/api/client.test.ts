import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '@/store/session';
import { useLocale } from '@/store/locale';
import { ApiError, AUTH_API_URL, auth, media, MEDIA_API_URL, supplier, SUPPLIER_API_URL } from './client';

const respond = (status: number, body: unknown) =>
  vi.fn(async () => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

describe('API client', () => {
  beforeEach(() => {
    useSession.setState({ token: 'tok', phone: '+992900000001', supplierId: 's1' });
    useLocale.setState({ locale: 'tj' });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the login, the supplier and the language', async () => {
    const fetch = respond(200, { ok: true });
    vi.stubGlobal('fetch', fetch);
    await supplier.get('/orders?status=placed');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${SUPPLIER_API_URL}/orders?status=placed`);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Supplier-Id': 's1', 'Accept-Language': 'tj' });
  });

  it('sends JSON bodies', async () => {
    const fetch = respond(200, {});
    vi.stubGlobal('fetch', fetch);
    await supplier.patch('/orders/A1', { status: 'confirmed' });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe('{"status":"confirmed"}');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('401 clears session', async () => {
    vi.stubGlobal('fetch', respond(401, { code: 'UNAUTHORIZED', message: 'Log in again.' }));
    await expect(supplier.get('/me')).rejects.toMatchObject({ status: 401 });
    expect(useSession.getState().token).toBeNull();
    expect(useSession.getState().supplierId).toBeNull();
  });

  it('error message from API body', async () => {
    vi.stubGlobal('fetch', respond(409, { code: 'NOT_VERIFIED', message: 'Your supplier account is not verified yet.' }));
    const error = await supplier.post('/rfqs/r1/quotes', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'NOT_VERIFIED', message: 'Your supplier account is not verified yet.' });
    expect(useSession.getState().token).toBe('tok');
  });

  it('says which server it could not reach', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Network request failed'); }));
    await expect(media.get('/library')).rejects.toThrow('http://localhost:4003');
  });

  it('logs in to the supplier app, without a stale login', async () => {
    const fetch = respond(200, { token: 't2' });
    vi.stubGlobal('fetch', fetch);
    await auth.verifyOtp('+992900000001', '123456');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:4004/v1/auth/otp/verify');
    expect(AUTH_API_URL).toBe('http://localhost:4004/v1');
    expect(JSON.parse(String(init.body))).toEqual({ phone: '+992900000001', code: '123456', app: 'supplier' });
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('signs in by email: password first, then the emailed code, without a stale login', async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300 });
    vi.stubGlobal('fetch', fetch);
    await auth.requestEmailCode(' Ali@Example.com ', 'Cement-yard-2026');
    await auth.verifyEmailCode('ali@example.com', '123456');
    const [[requestUrl, request], [verifyUrl, verify]] = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(requestUrl).toBe('http://localhost:4004/v1/auth/email/request');
    expect(JSON.parse(String(request.body))).toEqual({ email: 'ali@example.com', password: 'Cement-yard-2026' });
    expect(request.headers).not.toHaveProperty('Authorization');
    expect(verifyUrl).toBe('http://localhost:4004/v1/auth/email/verify');
    expect(JSON.parse(String(verify.body))).toEqual({ email: 'ali@example.com', code: '123456', app: 'supplier' });
  });

  it('adds an email to the signed-in account', async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300 });
    vi.stubGlobal('fetch', fetch);
    await auth.requestEmailLink('ali@example.com');
    await auth.confirmEmailLink('ali@example.com', '123456', 'Cement-yard-2026');
    const [[requestUrl, request], [confirmUrl, confirm]] = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(requestUrl).toBe('http://localhost:4004/v1/auth/email/link/request');
    expect(request.headers).toMatchObject({ Authorization: 'Bearer tok' });
    expect(confirmUrl).toBe('http://localhost:4004/v1/auth/email/link/confirm');
    expect(JSON.parse(String(confirm.body))).toEqual({ email: 'ali@example.com', code: '123456', password: 'Cement-yard-2026' });
  });

  it('uploads an image as multipart, as the supplier', async () => {
    const fetch = respond(201, { id: 'm1' });
    vi.stubGlobal('fetch', fetch);
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    await media.upload(blob, 'photo.jpg', '  Cement bags ');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${MEDIA_API_URL}/uploads`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Supplier-Id': 's1' });
    // The browser or phone sets the multipart boundary itself.
    expect(init.headers).not.toHaveProperty('Content-Type');
    const form = init.body as FormData;
    expect((form.get('file') as File).name).toBe('photo.jpg');
    expect(form.get('caption')).toBe('Cement bags');
  });
});
