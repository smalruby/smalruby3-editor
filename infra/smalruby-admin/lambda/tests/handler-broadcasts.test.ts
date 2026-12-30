/**
 * 全員へのお知らせを送る・一覧で見る・取り消す API と、個別のお知らせを
 * 共同の先生にも届けることのテスト（EPIC #3859・issue #5144）。
 */
export {};

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mockSend }) } };
});

const mockVerifyIdToken = jest.fn();
jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn(() => ({ verifyIdToken: mockVerifyIdToken })),
}));

type Row = Record<string, unknown>;
interface Command {
  constructor: { name: string };
  input: Row & { TableName?: string; Item?: Row; Key?: Row };
}

const DEV_TOKEN = 'test-dev-bypass';
const NOW = '2027-01-10T00:00:00.000Z';
const SEND = '/admin/notifications/broadcasts';
const CANCEL = '/admin/notifications/broadcasts/cancel';

const makeEvent = (method: string, path: string, body?: unknown, pathParameters = {}, token = DEV_TOKEN) => ({
  requestContext: { http: { method, path, sourceIp: '127.0.0.1' } },
  headers: { origin: 'https://smalruby.app', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  pathParameters,
  body: body === undefined ? undefined : JSON.stringify(body),
});

const valid = {
  category: 'important',
  title: 'メンテナンスのお知らせ',
  message: '1 月 12 日の夜に止まります。',
  startsAt: '2027-01-11T00:00:00.000Z',
  endsAt: '2027-01-13T00:00:00.000Z',
};

const broadcast = (id: string, extra: Row = {}): Row => ({
  teacherSub: 'broadcast#all',
  notificationId: id,
  category: 'news',
  title: id,
  body: '本文',
  startsAt: '2027-01-01T00:00:00.000Z',
  endsAt: '2027-02-01T00:00:00.000Z',
  createdBy: 'admin@example.com',
  createdAt: '2027-01-01T00:00:00.000Z',
  ttl: 1,
  ...extra,
});

describe('全員へのお知らせと共同の先生 (issue #5144)', () => {
  let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;
  let puts: Row[];
  let commands: Command[];
  let logSpy: jest.SpyInstance;
  let classroom: Row | undefined;
  let group: Row | undefined;
  let broadcastPages: Row[][];
  let isAdmin: boolean;

  const audits = () => logSpy.mock.calls.map(args => JSON.parse(String(args[0]))).filter(line => line.audit);

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers({ now: new Date(NOW) });
    process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
    process.env.STAGE = 'stg';
    process.env.NOTIFICATION_TTL_DAYS = '180';
    puts = [];
    commands = [];
    classroom = undefined;
    group = undefined;
    broadcastPages = [[]];
    isAdmin = true;
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    mockSend.mockReset().mockImplementation(async (command: Command) => {
      commands.push(command);
      const { TableName: table, Item, Key } = command.input;
      switch (command.constructor.name) {
        case 'GetCommand':
          if (table === 'SmalrubyAdmins') return isAdmin ? { Item: { email: 'x', sub: 'dev-admin' } } : {};
          if (table === 'ClassroomGroups') return { Item: group };
          return { Item: classroom };
        case 'PutCommand':
          puts.push(Item as Row);
          return {};
        case 'QueryCommand': {
          const page = Number((command.input.ExclusiveStartKey as Row | undefined)?.page || 0);
          return {
            Items: broadcastPages[page],
            ...(page + 1 < broadcastPages.length ? { LastEvaluatedKey: { page: page + 1 } } : {}),
          };
        }
        case 'UpdateCommand': {
          if (table !== 'ClassroomNotifications') return {};
          const row = broadcastPages.flat().find(item => item.notificationId === Key?.notificationId);
          if (!row) throw Object.assign(new Error('missing'), { name: 'ConditionalCheckFailedException' });
          return { Attributes: { ...row, canceledAt: row.canceledAt || NOW, canceledBy: 'dev-admin@example.com' } };
        }
        default:
          return {};
      }
    });
    handler = require('../handler').handler;
  });

  afterEach(() => {
    logSpy.mockRestore();
    jest.useRealTimers();
  });

  describe('送る', () => {
    test('全員へのパーティションに、#5143 で決めた形で 1 行だけ書く', async () => {
      const res = await handler(makeEvent('POST', SEND, {
        ...valid, link: { kind: 'guide', path: '/guide/first-screen/', extra: 'x' },
      }));
      expect(res.statusCode).toBe(201);
      expect(puts).toEqual([{
        teacherSub: 'broadcast#all',
        notificationId: expect.stringMatching(/^2027-01-10T00:00:00\.000Z#[0-9a-f-]{36}$/),
        category: 'important',
        title: valid.title,
        body: valid.message,
        startsAt: valid.startsAt,
        endsAt: valid.endsAt,
        link: { kind: 'guide', path: '/guide/first-screen/' },
        createdBy: 'dev-admin@example.com',
        createdAt: NOW,
        // 期間の途中で行が消えないよう、終わりの日から数える。
        ttl: Date.parse(valid.endsAt) / 1000 + 180 * 24 * 60 * 60,
      }]);
      const sent = JSON.parse(res.body as string);
      expect(sent).toMatchObject({ notificationId: puts[0].notificationId, state: 'scheduled' });
      expect(audits()).toEqual([expect.objectContaining({
        action: 'notification.sendBroadcast',
        adminEmail: 'dev-admin@example.com',
        notificationId: puts[0].notificationId,
        category: 'important',
      })]);
    });

    test.each([
      ['知らない種類', { category: 'urgent' }],
      ['種類が無い', { category: undefined }],
      ['題が無い', { title: '  ' }],
      ['題が長い', { title: 'x'.repeat(101) }],
      ['本文が無い', { message: '' }],
      ['本文が長い', { message: 'x'.repeat(1001) }],
      ['始まりが無い', { startsAt: undefined }],
      ['終わりが無い', { endsAt: undefined }],
      ['UTC の ISO8601 でない', { endsAt: '2027-01-13' }],
      ['無い日付', { endsAt: '2027-02-30T00:00:00.000Z' }],
      ['始まりと終わりが同じ', { endsAt: valid.startsAt }],
      ['終わりが始まりより前', { startsAt: '2027-01-14T00:00:00.000Z' }],
      ['もう終わっている', { startsAt: '2027-01-01T00:00:00.000Z', endsAt: NOW }],
      ['知らない行き先', { link: { kind: 'url', url: 'https://example.com/' } }],
      ['行き先が文字列', { link: '/guide/first-screen/' }],
      ['1 人の先生の課題への行き先', { link: { kind: 'classroom', classroomId: 'c1' } }],
    ])('400: %s（何も書かない）', async (_name, override) => {
      const res = await handler(makeEvent('POST', SEND, { ...valid, ...override }));
      expect(res.statusCode).toBe(400);
      expect(puts).toHaveLength(0);
    });

    test.each([
      'https://example.com/guide/a/',
      '//example.com/guide/a/',
      '/guide/',
      '/guide/../admin/',
      '/guide/%2e%2e/admin/',
      '/guide//example.com/',
      '/guide/a/?next=https://example.com',
      '/guide/a/\n',
      '/lessons/a/',
      undefined,
    ])('400: 使い方のページの下でないパス %j', async (path) => {
      const res = await handler(makeEvent('POST', SEND, { ...valid, link: { kind: 'guide', path } }));
      expect(res.statusCode).toBe(400);
      expect(puts).toHaveLength(0);
    });

    test('401: トークンが無い / 403: 管理者でない', async () => {
      expect((await handler(makeEvent('POST', SEND, valid, {}, ''))).statusCode).toBe(401);
      isAdmin = false;
      for (const [method, path] of [['POST', SEND], ['GET', SEND], ['POST', CANCEL]]) {
        expect((await handler(makeEvent(method, path, valid))).statusCode).toBe(403);
      }
      expect(puts).toHaveLength(0);
    });
  });

  describe('一覧', () => {
    test('全部のページを新しい順に読み、いまの様子を付ける（ttl は出さない）', async () => {
      broadcastPages = [
        [
          broadcast('scheduled', { startsAt: '2027-01-20T00:00:00.000Z' }),
          broadcast('active', { startsAt: NOW }),
        ],
        [
          broadcast('ended', { endsAt: NOW }),
          broadcast('canceled', { canceledAt: NOW, canceledBy: 'admin@example.com' }),
        ],
      ];
      const res = await handler(makeEvent('GET', SEND));
      expect(res.statusCode).toBe(200);
      const { broadcasts } = JSON.parse(res.body as string);
      expect(broadcasts.map((b: Row) => [b.notificationId, b.state])).toEqual([
        ['scheduled', 'scheduled'], ['active', 'active'], ['ended', 'ended'], ['canceled', 'canceled'],
      ]);
      expect(broadcasts[3]).toEqual({
        notificationId: 'canceled',
        category: 'news',
        title: 'canceled',
        body: '本文',
        link: null,
        startsAt: '2027-01-01T00:00:00.000Z',
        endsAt: '2027-02-01T00:00:00.000Z',
        createdBy: 'admin@example.com',
        createdAt: '2027-01-01T00:00:00.000Z',
        canceledAt: NOW,
        canceledBy: 'admin@example.com',
        state: 'canceled',
      });
      const query = commands.find(c => c.constructor.name === 'QueryCommand');
      expect(query?.input).toMatchObject({
        ExpressionAttributeValues: { ':partition': 'broadcast#all' }, ScanIndexForward: false,
      });
    });
  });

  describe('取り消す', () => {
    test('行を消さずに canceledAt を書き、だれが行ったかを監査のログに残す', async () => {
      broadcastPages = [[broadcast('b1')]];
      const res = await handler(makeEvent('POST', CANCEL, { notificationId: 'b1' }));
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body as string)).toMatchObject({ notificationId: 'b1', state: 'canceled' });
      const update = commands.find(c => c.constructor.name === 'UpdateCommand');
      expect(update?.input).toMatchObject({
        Key: { teacherSub: 'broadcast#all', notificationId: 'b1' },
        ConditionExpression: 'attribute_exists(notificationId)',
      });
      // 2 回目の取り消しで、最初の日時と行った人を書きかえない。
      expect(update?.input.UpdateExpression).toContain('if_not_exists(canceledAt');
      expect(update?.input.UpdateExpression).toContain('if_not_exists(canceledBy');
      expect(commands.some(c => c.constructor.name === 'DeleteCommand')).toBe(false);
      expect(audits()).toEqual([expect.objectContaining({
        action: 'notification.cancelBroadcast', adminEmail: 'dev-admin@example.com', notificationId: 'b1',
      })]);
    });

    test('無い id は 404、id が無い・長いは 400', async () => {
      expect((await handler(makeEvent('POST', CANCEL, { notificationId: 'gone' }))).statusCode).toBe(404);
      for (const notificationId of [undefined, '', 1, 'x'.repeat(201)]) {
        expect((await handler(makeEvent('POST', CANCEL, { notificationId }))).statusCode).toBe(400);
      }
      expect(audits()).toHaveLength(0);
    });
  });

  describe('個別のお知らせを共同の先生にも届ける', () => {
    const recipients = () => puts.map(item => item.teacherSub).sort();
    const send = () => handler(makeEvent('POST', '/admin/notifications', {
      classroomId: 'c1', title: '題', message: '本文',
    }));

    test('課題とクラスの共同の先生・クラスの持ち主に、同じ id で 1 回ずつ書く', async () => {
      classroom = {
        classroomId: 'c1', teacherSub: 'owner', groupId: 'g1', coTeacherEmails: ['A@example.com', 'b@example.com'],
      };
      group = { groupId: 'g1', teacherSub: 'group-owner', coTeacherEmails: ['a@example.com ', 'c@example.com'] };
      const res = await send();
      expect(res.statusCode).toBe(201);
      expect(recipients()).toEqual([
        'co-teacher#a@example.com', 'co-teacher#b@example.com', 'co-teacher#c@example.com', 'group-owner', 'owner',
      ]);
      expect(new Set(puts.map(item => item.notificationId)).size).toBe(1);
      expect(puts[0].notificationId).toBe(JSON.parse(res.body as string).notificationId);
      // 宛先のメールは、応答にも監査のログにも出さない（人数だけ）。
      expect(res.body).not.toContain('@example.com');
      expect(JSON.stringify(audits())).not.toContain('a@example.com');
      expect(audits()[0]).toMatchObject({ action: 'notification.send', recipientCount: 5 });
    });

    test('課題とクラスの持ち主が同じなら 1 回だけ', async () => {
      classroom = { classroomId: 'c1', teacherSub: 'owner', groupId: 'g1' };
      group = { groupId: 'g1', teacherSub: 'owner' };
      await send();
      expect(recipients()).toEqual(['owner']);
    });

    test('クラスに入っていない課題は、課題の共同の先生まで', async () => {
      classroom = { classroomId: 'c1', teacherSub: 'owner', coTeacherEmails: ['a@example.com', 1, ' '] };
      await send();
      expect(recipients()).toEqual(['co-teacher#a@example.com', 'owner']);
    });

    test('共有のすすめも共同の先生に届く', async () => {
      classroom = {
        classroomId: 'c1', teacherSub: 'owner', status: 'active', coTeacherEmails: ['a@example.com'],
        assignment: { pages: [{ text: 'x' }] },
      };
      const res = await handler(makeEvent(
        'POST', '/admin/classrooms/c1/recommend-sharing', undefined, { classroomId: 'c1' },
      ));
      expect(res.statusCode).toBe(200);
      expect(recipients()).toEqual(['co-teacher#a@example.com', 'owner']);
    });

    test('「あなたの課題が推薦されました」は投稿者本人だけ', async () => {
      classroom = {
        sharedId: 's1', authorSub: 'author', status: 'published', visibility: 'limited', title: '題',
        coTeacherEmails: ['a@example.com'],
      };
      const res = await handler(makeEvent(
        'POST', '/admin/shared-assignments/s1/recommend', undefined, { sharedId: 's1' },
      ));
      expect(res.statusCode).toBe(200);
      expect(recipients()).toEqual(['author']);
    });
  });
});
