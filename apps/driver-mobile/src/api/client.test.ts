import { beforeEach, expect, it, vi } from 'vitest';
import { useSession } from '@/store/session';
import { ApiError, auth, delivery, DELIVERY_API_URL, renewLogin, tracker, TRACKER_API_URL } from './client';

const answer = (status: number, body?: object) => new Response(body ? JSON.stringify(body) : null, { status });
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  useSession.setState({ token: 'tok', phone: '+992900000001' });
});

it('sends steps to delivery-api and what buyers follow to tracker-api, signed in', async () => {
  fetchMock.mockImplementation(async () => answer(200, {}));
  await delivery.step('o/1', 'picked-up');
  await tracker.next('o1');
  await tracker.sendPosition({ lat: 1, lng: 2, accuracy: 3, secondsAgo: 4 });
  expect(fetchMock.mock.calls.map(([url, init]) => [init.method, url, init.body])).toEqual([
    ['POST', `${DELIVERY_API_URL}/driver/orders/o%2F1/picked-up`, '{}'],
    ['PUT', `${TRACKER_API_URL}/driver/next`, '{"orderId":"o1"}'],
    ['POST', `${TRACKER_API_URL}/driver/position`, '{"lat":1,"lng":2,"accuracy":3,"secondsAgo":4}'],
  ]);
  expect(fetchMock.mock.calls[0]![1].headers).toMatchObject({ Authorization: 'Bearer tok' });
});

it('signs in as a driver, without the old login', async () => {
  fetchMock.mockResolvedValue(answer(200, { token: 'new' }));
  await auth.passwordLogin('+992900000001', 'pw');
  const [, init] = fetchMock.mock.calls[0]!;
  expect(JSON.parse(init.body as string)).toMatchObject({ app: 'driver' });
  expect(init.headers).not.toHaveProperty('Authorization');
});

it('forgets an ended login, and keeps it for everything else', async () => {
  fetchMock.mockResolvedValueOnce(answer(500)).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(answer(401, { code: 'WRONG_PASSWORD', message: 'x' }));
  await expect(delivery.orders()).rejects.toMatchObject({ status: 500 });
  await expect(delivery.orders()).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  await expect(delivery.orders()).rejects.toBeInstanceOf(ApiError);
  expect(useSession.getState().token).toBe('tok');
  fetchMock.mockResolvedValueOnce(answer(401, { code: 'UNAUTHORIZED', message: 'x' }));
  await expect(delivery.orders()).rejects.toMatchObject({ status: 401 });
  expect(useSession.getState().token).toBeNull();
});

it('renews a login older than a day', async () => {
  const token = (age: number) => `h.${btoa(JSON.stringify({ iat: Math.floor(Date.now() / 1000) - age }))}.s`;
  useSession.setState({ token: token(3600) });
  await renewLogin();
  expect(fetchMock).not.toHaveBeenCalled();
  useSession.setState({ token: token(90_000) });
  fetchMock.mockResolvedValue(answer(200, { token: 'fresh' }));
  await renewLogin();
  expect(useSession.getState().token).toBe('fresh');
});
