import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { staffTexts } from '@stroybazaar/shared';
import { useSession } from '@/store/session';
import { useLocale } from '@/store/locale';
import { agent, ApiError, delivery, DELIVERY_API_URL, AUTH_API_URL, auth, media, MEDIA_API_URL, PAYMENT_API_URL, payments, staff, staffErrorMessage, supplier, SUPPLIER_API_URL, tokenAge, TRACKER_API_URL, tracking } from './client';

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

  it('reads payments and passes from payment-api, for the supplier', async () => {
    const fetch = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    await payments.list();
    await payments.premium();
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(PAYMENT_API_URL).toBe('http://localhost:4010/v1');
    expect(calls.map(([url]) => url)).toEqual([`${PAYMENT_API_URL}/supplier/payments`, `${PAYMENT_API_URL}/supplier/premium`]);
    expect(calls[0]![1].headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Supplier-Id': 's1' });
  });

  it('turns tracking on and gives the time on tracker-api, for the supplier', async () => {
    const fetch = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(await tracking.of('o1')).toBeNull();
    await tracking.set('o1', true);
    await tracking.setArrival('o1', null);
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => [init.method, url, init.body])).toEqual([
      ['GET', `${TRACKER_API_URL}/supplier/tracking?orderIds=o1`, undefined],
      ['PUT', `${TRACKER_API_URL}/supplier/orders/o1/tracking`, '{"on":true}'],
      ['PUT', `${TRACKER_API_URL}/supplier/orders/o1/arrival`, '{"at":null}'],
    ]);
    expect(calls[1]![1].headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Supplier-Id': 's1' });
  });

  it('sends a delivery price as a number, to delivery-api for the supplier', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    await delivery.setPrice('o1', 99.5);
    await delivery.cancelOrder('o1', 'No driver');
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => [init.method, url, init.body])).toEqual([
      ['PUT', `${DELIVERY_API_URL}/supplier/orders/o1/delivery-price`, '{"price":99.5}'],
      ['POST', `${DELIVERY_API_URL}/supplier/orders/o1/cancel`, '{"reason":"No driver"}'],
    ]);
    expect(calls[0]![1].headers).toMatchObject({ 'X-Supplier-Id': 's1' });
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

  it('password login posts phone, password and app supplier, without a stale login', async () => {
    const fetch = respond(200, { token: 't2' });
    vi.stubGlobal('fetch', fetch);
    await auth.passwordLogin('+992900000001', 'Cement-yard-2026');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:4004/v1/auth/password/login');
    expect(AUTH_API_URL).toBe('http://localhost:4004/v1');
    expect(JSON.parse(String(init.body))).toEqual({ phone: '+992900000001', password: 'Cement-yard-2026', app: 'supplier' });
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('passwordLogin passes a codeRequired answer through', async () => {
    const answer = { codeRequired: true, challengeToken: 'c-1', expiresIn: 300, to: '+992*****0001' };
    vi.stubGlobal('fetch', respond(200, answer));
    expect(await auth.passwordLogin('+992900000001', 'Cement-yard-2026')).toEqual(answer);
  });

  it('verifyLoginCode posts challengeToken and code to /auth/password/login/verify', async () => {
    const fetch = respond(200, { token: 't3' });
    vi.stubGlobal('fetch', fetch);
    expect(await auth.verifyLoginCode('c-1', '123456')).toEqual({ token: 't3' });
    await auth.resendLoginCode('c-1');
    const calls = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, JSON.parse(String(init.body))]);
    expect(calls).toEqual([
      ['http://localhost:4004/v1/auth/password/login/verify', { challengeToken: 'c-1', code: '123456' }],
      ['http://localhost:4004/v1/auth/password/login/resend', { challengeToken: 'c-1' }],
    ]);
  });

  it('resendLoginCode can ask for an SMS', async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: '+992*****0101', channel: 'sms' });
    vi.stubGlobal('fetch', fetch);
    expect(await auth.resendLoginCode('c-1', 'sms')).toMatchObject({ to: '+992*****0101', channel: 'sms' });
    const [url, init] = (fetch.mock.calls as unknown as [string, RequestInit][])[0]!;
    expect([url, JSON.parse(String(init.body))]).toEqual(['http://localhost:4004/v1/auth/password/login/resend', { challengeToken: 'c-1', channel: 'sms' }]);
  });

  it('resendLoginCode can ask for Telegram', async () => {
    const fetch = respond(200, { sent: true, expiresIn: 300, to: '+992*****0101', channel: 'telegram' });
    vi.stubGlobal('fetch', fetch);
    expect(await auth.resendLoginCode('c-1', 'telegram')).toMatchObject({ to: '+992*****0101', channel: 'telegram' });
    const [url, init] = (fetch.mock.calls as unknown as [string, RequestInit][])[0]!;
    expect([url, JSON.parse(String(init.body))]).toEqual(['http://localhost:4004/v1/auth/password/login/resend', { challengeToken: 'c-1', channel: 'telegram' }]);
  });

  it("telegramLink sends the app's language and returns the link", async () => {
    const fetch = respond(200, { url: 'https://t.me/sb_bot?start=abc', expiresIn: 600 });
    vi.stubGlobal('fetch', fetch);
    expect(await auth.telegramLink('tj')).toEqual({ url: 'https://t.me/sb_bot?start=abc', expiresIn: 600 });
    const [url, init] = (fetch.mock.calls as unknown as [string, RequestInit][])[0]!;
    expect([url, init.method, JSON.parse(String(init.body)), (init.headers as Record<string, string>).Authorization]).toEqual([
      `${AUTH_API_URL}/auth/telegram/link`,
      'POST',
      { language: 'tj' },
      'Bearer tok',
    ]);
  });

  it('sends changes of the staff for the chosen supplier, and says refusals in the person\'s language', async () => {
    const fetch = respond(200, {});
    vi.stubGlobal('fetch', fetch);
    await staff.add({ name: 'Ali', phone: '+992900000077' });
    await staff.setMaster('u 1', true);
    await staff.remove('u 1');
    expect((fetch.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [init.method, url.replace(SUPPLIER_API_URL, ''), init.body && JSON.parse(String(init.body))])).toEqual([
      ['POST', '/staff', { name: 'Ali', phone: '+992900000077' }],
      ['PATCH', '/staff/u%201', { isMaster: true }],
      ['DELETE', '/staff/u%201', undefined],
    ]);
    expect(staffErrorMessage(new ApiError(409, 'LAST_MASTER', 'x'), 'ru')).toBe(staffTexts.ru['staff.error.LAST_MASTER']);
    expect(staffErrorMessage(new ApiError(0, 'NETWORK', 'Offline'), 'ru')).toBe('Offline');
  });

  it('countries asks auth-api without a login', async () => {
    const fetch = respond(200, { countries: ['tj', 'uz'] });
    vi.stubGlobal('fetch', fetch);
    expect(await auth.countries()).toEqual(['tj', 'uz']);
    const [url, init] = (fetch.mock.calls as unknown as [string, RequestInit][])[0]!;
    const headers = init.headers as Record<string, string>;
    expect([url, init.method ?? 'GET', headers.Authorization, headers['X-Supplier-Id']]).toEqual([
      `${AUTH_API_URL}/auth/countries`,
      'GET',
      undefined,
      undefined,
    ]);
  });

  it("a refusal keeps the server's details", async () => {
    vi.stubGlobal('fetch', respond(403, { code: 'COUNTRY_NOT_ALLOWED', message: 'No.', details: { country: 'uz' } }));
    const error = await auth.passwordLogin('+998901234567', 'secret-pass').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: 'COUNTRY_NOT_ALLOWED', details: { country: 'uz' } });
  });

  it('telegramStatus and telegramDisconnect go with the login', async () => {
    const status = { available: true, connected: false, name: null, connectedAt: null };
    const fetch = respond(200, status);
    vi.stubGlobal('fetch', fetch);
    expect(await auth.telegramStatus()).toEqual(status);
    expect(await auth.telegramDisconnect()).toEqual(status);
    const calls = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [
      url.replace(AUTH_API_URL, ''),
      init.method ?? 'GET',
      (init.headers as Record<string, string>).Authorization,
    ]);
    expect(calls).toEqual([
      ['/auth/telegram', 'GET', 'Bearer tok'],
      ['/auth/telegram/disconnect', 'POST', 'Bearer tok'],
    ]);
  });

  it('setup and reset calls hit the right paths', async () => {
    const fetch = respond(200, { setupToken: 'st' });
    vi.stubGlobal('fetch', fetch);
    await auth.requestSetupCode('+992900000001');
    await auth.verifySetupCode('+992900000001', '123456');
    await auth.setPassword('st', 'Cement-yard-2026');
    await auth.requestReset('+992900000001');
    await auth.confirmReset('+992900000001', '123456', 'Cement-yard-2026');
    const calls = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [
      url.replace(AUTH_API_URL, ''),
      JSON.parse(String(init.body)),
      (init.headers as Record<string, string>).Authorization,
    ]);
    expect(calls).toEqual([
      ['/auth/otp/request', { phone: '+992900000001', app: 'supplier' }, undefined],
      ['/auth/otp/verify', { phone: '+992900000001', code: '123456', app: 'supplier' }, undefined],
      ['/auth/password/setup', { setupToken: 'st', password: 'Cement-yard-2026' }, undefined],
      ['/auth/password/reset/request', { phone: '+992900000001', app: 'supplier' }, undefined],
      ['/auth/password/reset/confirm', { phone: '+992900000001', code: '123456', password: 'Cement-yard-2026', app: 'supplier' }, undefined],
    ]);
  });

  it('changes the password, renews and logs out with the login', async () => {
    const fetch = respond(200, { token: 't3' });
    vi.stubGlobal('fetch', fetch);
    await auth.changePassword('Old-password-1', 'New-password-2');
    await auth.refresh();
    await auth.logout();
    const calls = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [
      url.replace(AUTH_API_URL, ''),
      (init.headers as Record<string, string>).Authorization,
    ]);
    expect(calls).toEqual([
      ['/auth/password/change', 'Bearer tok'],
      ['/auth/refresh', 'Bearer tok'],
      ['/auth/logout', 'Bearer tok'],
    ]);
  });

  it('a wrong current password keeps the login', async () => {
    vi.stubGlobal('fetch', respond(401, { code: 'INVALID_CREDENTIALS', message: 'The current password is incorrect.' }));
    await expect(auth.changePassword('Wrong-password-1', 'New-password-2')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(useSession.getState().token).toBe('tok');
  });

  it('tokenAge reads iat', () => {
    const iat = Math.floor(Date.now() / 1000) - 2 * 86400;
    const token = ['e30', btoa(JSON.stringify({ sub: 'u', iat })).replace(/=+$/, ''), 'sig'].join('.');
    expect(tokenAge(token)).toBeGreaterThanOrEqual(172799);
    expect(tokenAge(token)).toBeLessThanOrEqual(172801);
    expect(tokenAge('not-a-jwt')).toBe(0);
  });

  it('has no email sign-in: sign-in is by phone only', () => {
    expect(Object.keys(auth).filter((name) => /email/i.test(name))).toEqual([]);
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

describe('the assistant', () => {
  beforeEach(() => useSession.setState({ token: 'tok', phone: '+992900000001', supplierId: 's1' }));
  afterEach(() => vi.unstubAllGlobals());

  it('approves a card with the changes made to it, or none', async () => {
    const fetch = respond(200, {});
    vi.stubGlobal('fetch', fetch);
    await agent.approve('c1');
    await agent.approve('c1', { price: 72 } as never);
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => [url, init.body])).toEqual([
      ['http://localhost:4007/v1/cards/c1/approve', '{}'],
      ['http://localhost:4007/v1/cards/c1/approve', '{"draft":{"price":72}}'],
    ]);
    expect(calls[0]![1].headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Supplier-Id': 's1' });
  });

  it("a chat photo's address comes with the login it needs", () => {
    expect(agent.photo('f1')).toEqual({ uri: 'http://localhost:4007/v1/files/f1', headers: { Authorization: 'Bearer tok', 'X-Supplier-Id': 's1' } });
  });

  it('tells no chat yet from a failure', async () => {
    vi.stubGlobal('fetch', respond(200, null));
    expect(await agent.latest()).toBeNull();
  });
});
