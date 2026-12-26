/**
 * 共同の先生に届いた個別のお知らせ（issue #5144）。
 *
 * 共同の先生はメールでしか登録されていないので、admin は co-teacher#<メール> に書く。
 * この API は、自分の sub の受信箱と、自分のメールの受信箱を合わせて 1 つに見せる。
 */
export {};

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mockSend }) } };
});

type Row = Record<string, unknown>;

const DEV_TOKEN = 'test-dev-bypass';
const SUB = 'dev-test-teacher';
const MINE = 'co-teacher#dev-test-teacher@example.com';

const makeEvent = (method: string, path: string, body?: unknown) => ({
  requestContext: { http: { method, path, sourceIp: '127.0.0.1' } },
  headers: { authorization: `Bearer ${DEV_TOKEN}`, origin: 'http://localhost:8601' },
  pathParameters: {},
  body: body === undefined ? undefined : JSON.stringify(body),
});

const row = (teacherSub: string, notificationId: string, extra: Row = {}): Row => ({
  teacherSub, notificationId, type: 'admin_message', title: notificationId, body: '本文', createdAt: notificationId, ...extra,
});

describe('共同の先生に届いたお知らせ (issue #5144)', () => {
  let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;
  let rows: Row[];

  beforeEach(() => {
    jest.resetModules();
    process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
    process.env.STAGE = 'stg';
    rows = [];
    mockSend.mockReset().mockImplementation(async (command) => {
      const { input } = command;
      if (command.constructor.name === 'QueryCommand') {
        const items = rows
          .filter(item => item.teacherSub === input.ExpressionAttributeValues[':sub'])
          .sort((a, b) => String(b.notificationId).localeCompare(String(a.notificationId)));
        return { Items: items.slice(0, input.Limit) };
      }
      const target = rows.find(item =>
        item.teacherSub === input.Key.teacherSub && item.notificationId === input.Key.notificationId);
      if (!target) throw Object.assign(new Error('missing'), { name: 'ConditionalCheckFailedException' });
      target.readAt = target.readAt || input.ExpressionAttributeValues[':now'];
      return {};
    });
    handler = require('../handler').handler;
  });

  const list = async () => JSON.parse((await handler(makeEvent('GET', '/notifications'))).body || '{}');
  const markRead = async (body: Row) =>
    JSON.parse((await handler(makeEvent('POST', '/notifications/mark-read', body))).body || '{}');
  const ids = (data: { notifications: Row[] }) => data.notifications.map(n => n.notificationId);

  test('自分のメールに届いた分を、受信箱と合わせて新しい順に返す', async () => {
    rows = [row(SUB, 'n1'), row(MINE, 'n2'), row(SUB, 'n3'), row('co-teacher#other@example.com', 'n4')];
    const data = await list();
    expect(ids(data)).toEqual(['n3', 'n2', 'n1']);
    expect(data.unreadCount).toBe(3);
    expect(JSON.stringify(data)).not.toContain('co-teacher#');
  });

  test('sub とメールの両方に届いた同じお知らせは 1 件だけ', async () => {
    rows = [row(SUB, 'n1'), row(MINE, 'n1')];
    const data = await list();
    expect(ids(data)).toEqual(['n1']);
    expect(data.unreadCount).toBe(1);
  });

  test('合わせても 50 件まで', async () => {
    const id = (n: number) => `n${String(n).padStart(3, '0')}`;
    rows = Array.from({ length: 80 }, (_, i) => row(i % 2 ? SUB : MINE, id(i)));
    const data = await list();
    expect(data.notifications).toHaveLength(50);
    expect(ids(data)[0]).toBe('n079');
    expect(ids(data)[49]).toBe('n030');
  });

  test('id を指定した既読は、届いた所の両方に付き、1 件と数える', async () => {
    rows = [row(SUB, 'n1'), row(MINE, 'n1'), row(MINE, 'n2'), row('co-teacher#other@example.com', 'n2')];
    expect(await markRead({ notificationIds: ['n1', 'n2', 'gone'] })).toEqual({ updated: 2 });
    expect(rows.map(item => !!item.readAt)).toEqual([true, true, true, false]);
    expect((await list()).unreadCount).toBe(0);
    // 無い id の行を作らない。
    expect(rows).toHaveLength(4);
  });

  test('すべて既読は、メールに届いた分も既読にする', async () => {
    rows = [row(SUB, 'n1'), row(MINE, 'n2'), row(MINE, 'n3', { readAt: '2027-01-01T00:00:00.000Z' })];
    expect(await markRead({})).toEqual({ updated: 2 });
    expect((await list()).unreadCount).toBe(0);
  });
});
