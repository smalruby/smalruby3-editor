/**
 * 全員へのお知らせを、送り直しても 1 件にする（issue #5980・EPIC #5903 の A11・D13・D14）。
 *
 * 書きこみの条件とトランザクションを守る小さな DynamoDB のまねで、ルーターから通して確かめる。
 */
export {};

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mockSend }) } };
});

type Row = Record<string, unknown>;

const DEV_TOKEN = 'test-dev-bypass';
const NOW = '2027-01-10T00:00:00.000Z';
const SEND = '/admin/notifications/broadcasts';
const SEND_ID = '0b5e7c1a-6f0e-4b52-9a51-3f1c2d4e5f60';

const makeEvent = (path: string, body: unknown) => ({
  requestContext: { http: { method: 'POST', path, sourceIp: '127.0.0.1' } },
  headers: { origin: 'https://smalruby.app', authorization: `Bearer ${DEV_TOKEN}` },
  pathParameters: {},
  body: JSON.stringify(body),
});

const valid = {
  category: 'important',
  title: 'メンテナンスのお知らせ',
  message: '1 月 12 日の夜に止まります。',
  startsAt: '2027-01-11T00:00:00.000Z',
  endsAt: '2027-01-13T00:00:00.000Z',
  link: { kind: 'guide', path: '/guide/first-screen/' },
};

const canceled = (codes: string[]) => Object.assign(new Error('canceled'), {
  name: 'TransactionCanceledException', CancellationReasons: codes.map(Code => ({ Code })),
});

describe('送信の番号 (issue #5980)', () => {
  let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;
  let rows: Row[];
  /** 次のトランザクションの前に 1 つずつ使う、書きこみの失敗。 */
  let failures: Error[];
  let logSpy: jest.SpyInstance;

  const same = (a: Row, b: Row) => a.teacherSub === b.teacherSub && a.notificationId === b.notificationId;
  const broadcasts = () => rows.filter(r => r.teacherSub === 'broadcast#all');
  const sendAudits = () => logSpy.mock.calls
    .map(args => JSON.parse(String(args[0])))
    .filter(line => line.action === 'notification.sendBroadcast');

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers({ now: new Date(NOW), advanceTimers: true });
    process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
    process.env.STAGE = 'stg';
    process.env.NOTIFICATION_TTL_DAYS = '180';
    rows = [];
    failures = [];
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockSend.mockReset().mockImplementation(async (command) => {
      const { input } = command;
      switch (command.constructor.name) {
        case 'GetCommand':
          return { Item: { email: 'x', sub: 'dev-admin' } };
        case 'PutCommand':
          rows.push(input.Item);
          return {};
        case 'TransactWriteCommand': {
          const failure = failures.shift();
          if (failure) throw failure;
          const puts = (input.TransactItems as Array<{ Put: { Item: Row; ConditionExpression?: string } }>).map(i => i.Put);
          const codes = puts.map(put =>
            (put.ConditionExpression?.includes('attribute_not_exists') && rows.some(r => same(r, put.Item))
              ? 'ConditionalCheckFailed' : 'None'));
          if (codes.some(code => code !== 'None')) throw canceled(codes);
          rows.push(...puts.map(put => put.Item));
          return {};
        }
        case 'QueryCommand': {
          expect(input.ConsistentRead).toBe(true);
          const values = input.ExpressionAttributeValues as Row;
          // この Lambda が読めるのは、全員へのお知らせのパーティションだけ（IAM）。
          expect(values[':partition']).toBe('broadcast#all');
          // 1 件ずつのページにして、絞りこみで空のページがあっても読み進めることを確かめる。
          const at = Number((input.ExclusiveStartKey as Row | undefined)?.at || 0);
          const all = broadcasts();
          return {
            Items: all.slice(at, at + 1).filter(r => r.sendId === values[':sendId']),
            ...(at + 1 < all.length ? { LastEvaluatedKey: { at: at + 1 } } : {}),
          };
        }
        case 'UpdateCommand': {
          const row = rows.find(r => same(r, input.Key));
          if (!row) return {};
          Object.assign(row, { canceledAt: NOW, canceledBy: 'dev-admin@example.com' });
          return { Attributes: row };
        }
        default:
          throw new Error(`unexpected command: ${command.constructor.name}`);
      }
    });
    handler = require('../handler').handler;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const send = async (override: Row = {}) => {
    const res = await handler(makeEvent(SEND, { ...valid, sendId: SEND_ID, ...override }));
    return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
  };

  test('初めての番号は 201 で 1 件作り、番号の行もお知らせと同じときに消える', async () => {
    const { status, body } = await send();
    expect(status).toBe(201);
    expect(broadcasts()).toHaveLength(1);
    expect(body.notificationId).toBe(broadcasts()[0].notificationId);
    const claim = rows.find(r => r.teacherSub !== 'broadcast#all');
    expect(claim).toMatchObject({ teacherSub: `broadcast-send#${SEND_ID}`, ttl: broadcasts()[0].ttl });
    // 番号は運営の画面が作ったもので、返事には要らない。
    expect(body).not.toHaveProperty('sendId');
  });

  test('同じ番号・同じ中身の送り直しは、前に作った 1 件を 200 で返す', async () => {
    rows.push({ teacherSub: 'broadcast#all', notificationId: 'older', sendId: 'another-send-id' });
    const first = await send();
    const again = await send({ title: ` ${valid.title} ` });
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(broadcasts()).toHaveLength(2);
    // 送ったのは 1 回。
    expect(sendAudits()).toHaveLength(1);
  });

  test('同時に 2 回届いても 1 件', async () => {
    const results = await Promise.all([send(), send()]);
    expect(results.map(r => r.status).sort()).toEqual([200, 201]);
    expect(new Set(results.map(r => r.body.notificationId)).size).toBe(1);
    expect(broadcasts()).toHaveLength(1);
  });

  test('もう 1 つの送信とぶつかって取りやめになったら、やり直す', async () => {
    failures = [canceled(['TransactionConflict', 'None'])];
    expect((await send()).status).toBe(201);
    expect(failures).toHaveLength(0);
    expect(broadcasts()).toHaveLength(1);
  });

  test('ほかの理由の失敗は 500 で、送り直すと送れる', async () => {
    failures = [canceled(['ProvisionedThroughputExceeded', 'None'])];
    expect((await send()).status).toBe(500);
    expect(rows).toHaveLength(0);
    expect((await send({ message: '直した本文' })).status).toBe(201);
  });

  test.each([
    ['種類', { category: 'news' }],
    ['題', { title: '別の題' }],
    ['本文', { message: '別の本文' }],
    ['始まり', { startsAt: '2027-01-11T01:00:00.000Z' }],
    ['終わり', { endsAt: '2027-01-14T00:00:00.000Z' }],
    ['行き先', { link: { kind: 'guide', path: '/guide/other/' } }],
    ['行き先を外した', { link: null }],
  ])('同じ番号で%sが違えば 409 で止め、前に送った 1 件を添える', async (_name, override) => {
    const first = await send();
    const { status, body } = await send(override);
    expect(status).toBe(409);
    expect(body).toMatchObject({ reason: 'broadcastAlreadySent', broadcast: first.body });
    expect(broadcasts()).toHaveLength(1);
  });

  test.each([['同じ中身', {}], ['違う中身', { title: '別の題' }]])(
    '取り消したものの送り直し（%s）は、もう取り消してあると返し、もう 1 件作らない',
    async (_name, override) => {
      const { body: first } = await send();
      await handler(makeEvent(`${SEND}/cancel`, { notificationId: first.notificationId }));
      const { status, body } = await send(override);
      expect(status).toBe(409);
      expect(body).toMatchObject({
        reason: 'broadcastCanceled', broadcast: { notificationId: first.notificationId, state: 'canceled' },
      });
      expect(broadcasts()).toHaveLength(1);
    },
  );

  test('番号が違えば、同じ中身でも別のお知らせ', async () => {
    await send();
    expect((await send({ sendId: 'another-send-id' })).status).toBe(201);
    expect(broadcasts()).toHaveLength(2);
  });

  test('番号の無い送信は、いままでどおり 1 行だけ書く', async () => {
    expect((await send({ sendId: undefined })).status).toBe(201);
    expect((await send({ sendId: undefined })).status).toBe(201);
    expect(rows).toHaveLength(2);
    expect(rows.every(r => r.teacherSub === 'broadcast#all' && !('sendId' in r))).toBe(true);
  });

  test.each([null, '', 1, 'short', 'x'.repeat(65), 'has space in it', 'broadcast#all'])(
    '400: 番号として読めない %j（黙って番号なしにしない）', async (sendId) => {
      expect((await send({ sendId })).status).toBe(400);
      expect(rows).toHaveLength(0);
    },
  );

  test('題は 40 字まで', async () => {
    expect((await send({ title: 'あ'.repeat(41) })).status).toBe(400);
    expect(rows).toHaveLength(0);
    expect((await send({ title: 'あ'.repeat(40) })).status).toBe(201);
  });
});
