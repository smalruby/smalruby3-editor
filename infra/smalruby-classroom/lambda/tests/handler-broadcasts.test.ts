// このファイルをモジュールにするための宣言（#1144。handler-notifications.test.ts と同じ）。
export {};

/**
 * 全員へのお知らせ（EPIC #3859・issue #5143）。
 *
 * GET /notifications の `broadcasts` と POST /notifications/broadcasts/mark を、
 * パーティションごとに行を持つ小さな DynamoDB のまねで、ルーターから通して確かめる。
 */

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return {
    ...actual,
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
  };
});

const DEV_TOKEN = 'test-dev-bypass';
const ME = 'dev-test-teacher';
const ALL = 'broadcast#all';
const MY_MARKS = `broadcast-read#${ME}`;
const NOW = new Date('2027-01-10T03:00:00.000Z');
const TTL = 1_810_000_000;

type Row = Record<string, unknown>;

const makeEvent = (method: string, path: string, body?: unknown, token: string | null = DEV_TOKEN) => ({
  requestContext: { http: { method, path, sourceIp: '127.0.0.1' } },
  headers: {
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    origin: 'http://localhost:8601',
  },
  pathParameters: {},
  queryStringParameters: undefined,
  body: body === undefined ? undefined : JSON.stringify(body),
});

const broadcast = (id: string, extra: Row = {}): Row => ({
  teacherSub: ALL,
  notificationId: id,
  category: 'important',
  title: 'メンテナンスのお知らせ',
  body: '本文',
  startsAt: '2027-01-01T00:00:00.000Z',
  endsAt: '2027-01-31T00:00:00.000Z',
  createdBy: 'admin@example.com',
  createdAt: '2026-12-31T00:00:00.000Z',
  ttl: TTL,
  ...extra,
});

describe('全員へのお知らせ (issue #5143)', () => {
  let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;
  let rows: Row[];
  let updates: Array<{ Key: Row; UpdateExpression: string; ExpressionAttributeValues: Row }>;
  let failPartition: string | null;

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
    process.env.STAGE = 'stg';
    rows = [];
    updates = [];
    failPartition = null;
    mockSend.mockReset();
    mockSend.mockImplementation(async (command) => {
      const { input } = command;
      if (command.constructor.name === 'QueryCommand') {
        const pk = input.ExpressionAttributeValues[':sub'];
        if (pk === failPartition) throw new Error('throttled');
        const items = rows
          .filter(r => r.teacherSub === pk)
          .sort((a, b) => String(a.notificationId).localeCompare(String(b.notificationId)));
        if (input.ScanIndexForward === false) items.reverse();
        return { Items: items };
      }
      if (command.constructor.name === 'UpdateCommand') {
        updates.push(input);
        return {};
      }
      throw new Error(`unexpected command: ${command.constructor.name}`);
    });
    handler = require('../handler').handler;
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const list = async () => {
    const res = await handler(makeEvent('GET', '/notifications'));
    expect(res.statusCode).toBe(200);
    return JSON.parse(res.body || '{}');
  };
  const mark = (body: unknown, token: string | null = DEV_TOKEN) =>
    handler(makeEvent('POST', '/notifications/broadcasts/mark', body, token));

  describe('GET /notifications の broadcasts', () => {
    test('期間の中のものを新しい順に、先生に見せる項目だけで返す', async () => {
      const link = { kind: 'guide', path: '/guide/x/' };
      rows = [broadcast('b1'), broadcast('b2', { category: 'news', link })];
      const data = await list();
      expect(data.broadcasts).toEqual([
        {
          notificationId: 'b2',
          category: 'news',
          title: 'メンテナンスのお知らせ',
          body: '本文',
          link,
          startsAt: '2027-01-01T00:00:00.000Z',
          endsAt: '2027-01-31T00:00:00.000Z',
          readAt: null,
          dismissedAt: null,
          createdAt: '2026-12-31T00:00:00.000Z',
        },
        expect.objectContaining({ notificationId: 'b1', category: 'important', link: null }),
      ]);
    });

    test('期間の前・後、取り消したもの、期間の読めないものは返さない（始まりは含み、終わりは含まない）', async () => {
      const now = NOW.toISOString();
      rows = [
        broadcast('before', { startsAt: '2027-01-10T03:00:00.001Z' }),
        broadcast('starts-now', { startsAt: now }),
        broadcast('ends-now', { endsAt: now }),
        broadcast('after', { endsAt: '2027-01-09T00:00:00.000Z' }),
        broadcast('canceled', { canceledAt: '2027-01-05T00:00:00.000Z' }),
        broadcast('no-end', { endsAt: undefined }),
        broadcast('broken-start', { startsAt: 'someday' }),
      ];
      const data = await list();
      expect(data.broadcasts.map((b: Row) => b.notificationId)).toEqual(['starts-now']);
    });

    test('知らない category は news として返す', async () => {
      rows = [broadcast('b1', { category: 'event' })];
      const data = await list();
      expect(data.broadcasts[0].category).toBe('news');
    });

    test('自分の印だけを重ね、別の先生の印は混ざらない', async () => {
      rows = [
        broadcast('b1'),
        broadcast('b2'),
        { teacherSub: MY_MARKS, notificationId: 'b1', readAt: 'R1', dismissedAt: 'D1' },
        { teacherSub: 'broadcast-read#other', notificationId: 'b2', readAt: 'R2', dismissedAt: 'D2' },
      ];
      const data = await list();
      expect(data.broadcasts).toEqual([
        expect.objectContaining({ notificationId: 'b2', readAt: null, dismissedAt: null }),
        expect.objectContaining({ notificationId: 'b1', readAt: 'R1', dismissedAt: 'D1' }),
      ]);
    });

    test('古い画面が読む notifications と unreadCount は変わらない', async () => {
      const mine = {
        teacherSub: ME, notificationId: 'n1', type: 'admin_message', title: 't', body: 'b', createdAt: 'c',
      };
      rows = [mine];
      const before = await list();
      rows = [mine, broadcast('b1'), { teacherSub: MY_MARKS, notificationId: 'b1', readAt: 'R1' }];
      const after = await list();
      expect(after.notifications).toEqual(before.notifications);
      expect(after.notifications).toEqual([{
        notificationId: 'n1', type: 'admin_message', title: 't', body: 'b', link: null, readAt: null, createdAt: 'c',
      }]);
      expect(after.unreadCount).toBe(1);
    });

    test.each([ALL, MY_MARKS])('%s を読めなくても受信箱は返し、broadcasts は「無い」と見分けられる null にする', async (partition) => {
      const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
      rows = [{ teacherSub: ME, notificationId: 'n1', title: 't', createdAt: 'c' }, broadcast('b1')];
      failPartition = partition;
      const data = await list();
      expect(data.unreadCount).toBe(1);
      expect(data.broadcasts).toBeNull();
      expect(errorLog).toHaveBeenCalled();
    });
  });

  describe('POST /notifications/broadcasts/mark', () => {
    test('401 without a token', async () => {
      const res = await mark({ notificationIds: ['b1'], read: true }, null);
      expect(res.statusCode).toBe(401);
      expect(mockSend).not.toHaveBeenCalled();
    });

    test('読んだ印を、自分の印のパーティションにだけ、お知らせと同じ ttl で書く', async () => {
      rows = [broadcast('b1')];
      const res = await mark({ notificationIds: ['b1'], read: true });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body || '{}')).toEqual({ updated: 1 });
      expect(updates).toHaveLength(1);
      expect(updates[0].Key).toEqual({ teacherSub: MY_MARKS, notificationId: 'b1' });
      expect(updates[0].UpdateExpression).toContain('readAt = if_not_exists(readAt, :now)');
      expect(updates[0].UpdateExpression).not.toContain('dismissedAt');
      expect(updates[0].ExpressionAttributeValues).toEqual({ ':now': NOW.toISOString(), ':ttl': TTL });
    });

    test('お知らせに ttl が無ければ、印の ttl は endsAt にする', async () => {
      const endsAt = '2027-01-31T00:00:00.000Z';
      rows = [broadcast('b1', { ttl: undefined, endsAt })];
      await mark({ notificationIds: ['b1'], read: true });
      expect(updates[0].ExpressionAttributeValues[':ttl']).toBe(Date.parse(endsAt) / 1000);
    });

    test('閉じた印は読んだ印と別で、一度に両方も書ける', async () => {
      rows = [broadcast('b1')];
      await mark({ notificationIds: ['b1'], dismissed: true });
      await mark({ notificationIds: ['b1'], read: true, dismissed: true });
      expect(updates[0].UpdateExpression).toContain('dismissedAt = if_not_exists(dismissedAt, :now)');
      expect(updates[0].UpdateExpression).not.toContain('readAt');
      expect(updates[1].UpdateExpression).toContain('readAt = ');
      expect(updates[1].UpdateExpression).toContain('dismissedAt = ');
    });

    test('実在しない id・いま出ていないお知らせ・受信箱の id の印は作らない', async () => {
      rows = [
        broadcast('b1'),
        broadcast('ended', { endsAt: '2027-01-02T00:00:00.000Z' }),
        { teacherSub: ME, notificationId: 'n1' },
      ];
      const res = await mark({ notificationIds: ['ghost', 'ended', 'n1', 'b1', 'b1'], read: true });
      expect(JSON.parse(res.body || '{}')).toEqual({ updated: 1 });
      expect(updates.map(u => u.Key.notificationId)).toEqual(['b1']);
    });

    test('400 on a malformed body', async () => {
      const bads: unknown[] = [
        ['b1'],
        {},
        { read: true },
        { notificationIds: [], read: true },
        { notificationIds: 'b1', read: true },
        { notificationIds: [1], read: true },
        { notificationIds: ['x'.repeat(201)], read: true },
        { notificationIds: Array.from({ length: 51 }, (_, i) => `b${i}`), read: true },
        { notificationIds: ['b1'] },
        { notificationIds: ['b1'], read: false },
        { notificationIds: ['b1'], read: 'yes' },
        { notificationIds: ['b1'], read: true, dismissed: false },
      ];
      for (const bad of bads) {
        expect((await mark(bad)).statusCode).toBe(400);
      }
      expect(mockSend).not.toHaveBeenCalled();
    });
  });
});
