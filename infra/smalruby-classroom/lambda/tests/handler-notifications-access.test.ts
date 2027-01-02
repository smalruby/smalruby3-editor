/**
 * 課題を管理できなくなった先生には、その課題のお知らせを見せない（issue #5980・EPIC #5903 の A10・D12）。
 * 課題の詳細は、管理外なら 404 にする（A5。401 だと画面がログイン切れと見て、ログインのし直しになる）。
 *
 * 表ごとに行を持つ小さな DynamoDB のまねで、ルーターから通して確かめる。
 */
export {};

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mockSend }) } };
});

type Row = Record<string, unknown>;

const DEV_TOKEN = 'test-dev-bypass';
const ME = 'dev-test-teacher';
const MY_EMAIL = 'dev-test-teacher@example.com';
const MY_MAILBOX = `co-teacher#${MY_EMAIL}`;
const CLASSROOMS = 'Classrooms';
const GROUPS = 'ClassroomGroups';

const makeEvent = (method: string, path: string, body?: unknown, classroomId?: string) => ({
  requestContext: { http: { method, path, sourceIp: '127.0.0.1' } },
  headers: { authorization: `Bearer ${DEV_TOKEN}`, origin: 'http://localhost:8601' },
  pathParameters: classroomId ? { classroomId } : {},
  body: body === undefined ? undefined : JSON.stringify(body),
});

const notice = (notificationId: string, classroomId: string | null, extra: Row = {}): Row => ({
  teacherSub: MY_MAILBOX,
  notificationId,
  type: 'admin_message',
  title: notificationId,
  body: '本文',
  createdAt: notificationId,
  ...(classroomId ? { link: { kind: 'classroom', classroomId } } : {}),
  ...extra,
});

describe('管理できなくなった課題のお知らせ (issue #5980)', () => {
  let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;
  let inbox: Row[];
  let classrooms: Row[];
  let groups: Row[];
  let batchGets: Array<{ table: string; keys: Row[] }>;
  /** この表の BatchGet の失敗のしかた。 */
  let broken: { table: string; how: 'throws' | 'unprocessed' | 'unprocessed-once' } | null;

  beforeEach(() => {
    jest.resetModules();
    process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
    process.env.STAGE = 'stg';
    inbox = [];
    classrooms = [];
    groups = [];
    batchGets = [];
    broken = null;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const idOf = (table: string) => (table === GROUPS ? 'groupId' : 'classroomId');
    const find = (table: string, key: Row) =>
      (table === GROUPS ? groups : classrooms).find(r => r[idOf(table)] === key[idOf(table)]);
    mockSend.mockReset().mockImplementation(async (command) => {
      const { input } = command;
      switch (command.constructor.name) {
        case 'QueryCommand':
          return {
            Items: inbox
              .filter(r => r.teacherSub === input.ExpressionAttributeValues[':sub'])
              .sort((a, b) => String(b.notificationId).localeCompare(String(a.notificationId)))
              .slice(0, input.Limit),
          };
        case 'GetCommand':
          return { Item: find(input.TableName, input.Key) };
        case 'BatchGetCommand': {
          const [[table, { Keys: keys }]] = Object.entries(input.RequestItems) as [[string, { Keys: Row[] }]];
          const ids = keys.map(k => k[idOf(table)]);
          // 本物の DynamoDB は、同じキーが 2 つあると ValidationException にする。
          if (new Set(ids).size !== ids.length) throw new Error('Provided list of item keys contains duplicates');
          batchGets.push({ table, keys });
          if (broken?.table === table) {
            if (broken.how === 'throws') throw new Error('throttled');
            const left = { Responses: {}, UnprocessedKeys: { [table]: { Keys: keys } } };
            if (broken.how === 'unprocessed-once') broken = null;
            return left;
          }
          return { Responses: { [table]: keys.map(k => find(table, k)).filter(Boolean) } };
        }
        case 'UpdateCommand': {
          const row = inbox.find(r =>
            r.teacherSub === input.Key.teacherSub && r.notificationId === input.Key.notificationId);
          if (!row) throw Object.assign(new Error('missing'), { name: 'ConditionalCheckFailedException' });
          row.readAt = row.readAt || input.ExpressionAttributeValues[':now'];
          return {};
        }
        default:
          throw new Error(`unexpected command: ${command.constructor.name}`);
      }
    });
    handler = require('../handler').handler;
  });

  afterEach(() => jest.restoreAllMocks());

  const list = async () => {
    const res = await handler(makeEvent('GET', '/notifications'));
    expect(res.statusCode).toBe(200);
    return JSON.parse(res.body || '{}');
  };
  const shown = async () => ((await list()).notifications as Row[]).map(n => n.notificationId);

  test('課題の共同の先生から外れたら、一覧にも数にも出ない。戻ると、前の既読のまままた出る', async () => {
    const classroom: Row = { classroomId: 'c1', teacherSub: 'owner', coTeacherEmails: [MY_EMAIL] };
    classrooms = [classroom];
    inbox = [notice('n1', 'c1', { readAt: '2027-01-01T00:00:00.000Z' }), notice('n2', 'c1'), notice('n3', null)];
    expect(await list()).toMatchObject({ unreadCount: 2 });

    classroom.coTeacherEmails = [];
    const out = await list();
    expect(out.notifications.map((n: Row) => n.notificationId)).toEqual(['n3']);
    expect(out.unreadCount).toBe(1);
    // 行は消さない。
    expect(inbox).toHaveLength(3);

    classroom.coTeacherEmails = [MY_EMAIL.toUpperCase()];
    const back = await list();
    expect(back.notifications.map((n: Row) => [n.notificationId, !!n.readAt])).toEqual([
      ['n3', false], ['n2', false], ['n1', true],
    ]);
    expect(back.unreadCount).toBe(2);
  });

  test('クラスの持ち主・共同の先生は出て、クラスから外れたら出ない', async () => {
    classrooms = ['g-mine', 'g-co', 'g-out'].map(groupId => ({ classroomId: `c-${groupId}`, teacherSub: 'owner', groupId }));
    groups = [
      { groupId: 'g-mine', teacherSub: ME },
      { groupId: 'g-co', teacherSub: 'owner', coTeacherEmails: [MY_EMAIL] },
      { groupId: 'g-out', teacherSub: 'owner', coTeacherEmails: ['other@example.com'] },
    ];
    inbox = [notice('n1', 'c-g-mine'), notice('n2', 'c-g-co'), notice('n3', 'c-g-out')];
    expect(await shown()).toEqual(['n2', 'n1']);
  });

  test('アーカイブ・削除済みでも、行が残っていれば、その持ち主と共同の先生で決める', async () => {
    classrooms = [
      { classroomId: 'mine', teacherSub: ME, status: 'archived' },
      { classroomId: 'out', teacherSub: 'owner', status: 'archived' },
      { classroomId: 'in-group', teacherSub: 'owner', groupId: 'g1', status: 'archived' },
    ];
    groups = [{ groupId: 'g1', teacherSub: 'owner', status: 'archived', coTeacherEmails: [MY_EMAIL] }];
    inbox = [notice('n1', 'mine'), notice('n2', 'out'), notice('n3', 'in-group')];
    expect(await shown()).toEqual(['n3', 'n1']);
  });

  test('課題の行か、クラスの行がもう無いときは出す（管理外とは分からない）', async () => {
    classrooms = [{ classroomId: 'c1', teacherSub: 'owner', groupId: 'gone' }];
    inbox = [notice('n1', 'c1'), notice('n2', 'gone')];
    expect(await shown()).toEqual(['n2', 'n1']);
  });

  test('課題に結びつかないお知らせだけなら、課題もクラスも読まない', async () => {
    inbox = [notice('n1', null), notice('n2', null, { link: { kind: 'shared-mine', sharedId: 's1' } })];
    expect(await shown()).toEqual(['n2', 'n1']);
    expect(batchGets).toEqual([]);
  });

  test('同じ課題・同じクラスは 1 回だけ読む。自分の課題のクラスは読まない', async () => {
    classrooms = [
      { classroomId: 'c1', teacherSub: 'owner', groupId: 'g1' },
      { classroomId: 'c2', teacherSub: 'owner', groupId: 'g1' },
      { classroomId: 'c3', teacherSub: ME, groupId: 'g2' },
    ];
    groups = [{ groupId: 'g1', teacherSub: ME }, { groupId: 'g2', teacherSub: 'owner' }];
    inbox = [notice('n1', 'c1'), notice('n2', 'c1'), notice('n3', 'c2'), notice('n4', 'c3')];
    expect(await shown()).toHaveLength(4);
    expect(batchGets.map(({ table, keys }) => [table, keys.length])).toEqual([[CLASSROOMS, 3], [GROUPS, 1]]);
  });

  test('50 件に切ったあとで除く（50 件より減る）', async () => {
    classrooms = [{ classroomId: 'out', teacherSub: 'owner' }];
    inbox = Array.from({ length: 60 }, (_, i) => notice(`n${String(i).padStart(3, '0')}`, i >= 55 ? 'out' : null));
    const data = await list();
    expect(data.notifications).toHaveLength(45);
    expect(data.unreadCount).toBe(45);
  });

  describe('管理しているかを読めなかったとき', () => {
    beforeEach(() => {
      classrooms = [{ classroomId: 'c1', teacherSub: 'owner', groupId: 'g1' }];
      groups = [{ groupId: 'g1', teacherSub: 'owner' }];
      inbox = [notice('n1', 'c1'), notice('n2', null)];
    });

    test.each([
      [CLASSROOMS, 'throws'], [CLASSROOMS, 'unprocessed'], [GROUPS, 'throws'], [GROUPS, 'unprocessed'],
    ] as const)('%s が %s: notifications と unreadCount は null、broadcasts はいつもどおり', async (table, how) => {
      broken = { table, how };
      inbox.push({
        teacherSub: 'broadcast#all', notificationId: 'b1', category: 'news', title: '題', body: '本文',
        startsAt: '2020-01-01T00:00:00.000Z', endsAt: '2999-01-01T00:00:00.000Z', createdAt: '2020-01-01T00:00:00.000Z',
      });
      const data = await list();
      expect(data).toMatchObject({ notifications: null, unreadCount: null });
      expect(data.broadcasts).toHaveLength(1);
    });

    test('一部だけ返ってきたら、残りを読み直す', async () => {
      broken = { table: CLASSROOMS, how: 'unprocessed-once' };
      expect(await shown()).toEqual(['n2']);
    });

    test('すべて既読は、何も既読にせず失敗で返す（画面が送り直せる）', async () => {
      broken = { table: CLASSROOMS, how: 'throws' };
      const res = await handler(makeEvent('POST', '/notifications/mark-read', {}));
      expect(res.statusCode).toBe(500);
      expect(inbox.some(r => r.readAt)).toBe(false);
    });
  });

  test('すべて既読は、除いたあとの並びだけに付ける', async () => {
    classrooms = [{ classroomId: 'out', teacherSub: 'owner' }];
    inbox = [notice('n1', 'out'), notice('n2', null)];
    const res = await handler(makeEvent('POST', '/notifications/mark-read', {}));
    expect(JSON.parse(res.body || '{}')).toEqual({ updated: 1 });
    expect(inbox.map(r => !!r.readAt)).toEqual([false, true]);
  });

  describe('GET /classrooms/{id}', () => {
    const get = () => handler(makeEvent('GET', '/classrooms/c1', undefined, 'c1'));

    test('管理外の課題は、無い課題と同じ 404', async () => {
      const missing = await get();
      classrooms = [{ classroomId: 'c1', teacherSub: 'owner', status: 'active', coTeacherEmails: ['other@example.com'] }];
      const foreign = await get();
      expect(foreign.statusCode).toBe(404);
      expect(foreign).toEqual(missing);
    });

    test('クラスの共同の先生は、いままでどおり読める', async () => {
      classrooms = [{ classroomId: 'c1', teacherSub: 'owner', status: 'active', groupId: 'g1' }];
      groups = [{ groupId: 'g1', teacherSub: 'owner', coTeacherEmails: [MY_EMAIL] }];
      expect((await get()).statusCode).toBe(200);
    });

    test('ログインしていないときは、いままでどおり 401', async () => {
      const event = makeEvent('GET', '/classrooms/c1', undefined, 'c1');
      event.headers.authorization = 'Bearer broken';
      expect((await handler(event)).statusCode).toBe(401);
    });

    test('ほかの口は 401 のまま', async () => {
      classrooms = [{ classroomId: 'c1', teacherSub: 'owner', status: 'active' }];
      expect((await handler(makeEvent('GET', '/classrooms/c1/members', undefined, 'c1'))).statusCode).toBe(401);
    });
  });
});
