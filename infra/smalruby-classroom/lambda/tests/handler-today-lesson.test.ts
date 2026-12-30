// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * 課題ごとの「授業をしたか」と［今日の授業にする］（#3812）。どれも後方互換な追加。
 * 設計の正は docs/classroom/architecture.md の「今日の授業にする」。
 *
 * - GET /classrooms/{id}/class-assignments の各課題の taught
 * - GET /classrooms の各課題の taught
 * - POST /classrooms/{id}/today-lesson
 */

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return {
    ...actual,
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
  };
});

type Row = Record<string, any>;

// 偽の時刻（数日先）でも切れないよう、TTL は十分先にする。
const FUTURE = () => Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
const TEACHER = 'dev-test-teacher';

let tables: Record<string, Row[]>;
/** 参加の行を数える問い合わせの記録（Select / Limit を確かめる）。 */
let countQueries: Row[];

const keyOf: Record<string, string[]> = {
  Classrooms: ['classroomId'],
  ClassroomGroups: ['groupId'],
  ClassroomMemberships: ['classroomId', 'memberId'],
};

const sameKey = (table: string, row: Row, key: Row) =>
  (keyOf[table] || Object.keys(key)).every(k => row[k] === key[k]);

const findRow = (table: string, key: Row) => (tables[table] || []).find(r => sameKey(table, r, key));

const fakeSend = (cmd: { constructor: { name: string }; input: Row }) => {
  const name = cmd.constructor.name;
  const input = cmd.input;
  const table = input.TableName as string;
  tables[table] = tables[table] || [];
  if (name === 'GetCommand') {
    return Promise.resolve({ Item: findRow(table, input.Key) });
  }
  if (name === 'UpdateCommand') {
    const old = findRow(table, input.Key);
    const row = old || { ...input.Key };
    if (!old) tables[table].push(row);
    const names = input.ExpressionAttributeNames || {};
    const values = input.ExpressionAttributeValues || {};
    // 「自分が書いた授業日のままなら」の条件だけをまねる
    if (/#sd = :written/.test(input.ConditionExpression || '') && row.sortDate !== values[':written']) {
      return Promise.reject(Object.assign(new Error('condition'), { name: 'ConditionalCheckFailedException' }));
    }
    const set = /SET (.+?)(?: REMOVE|$)/.exec(input.UpdateExpression || '');
    if (set) {
      for (const assign of set[1].split(',')) {
        const [lhs, rhs] = assign.split('=').map((s: string) => s.trim());
        if (rhs.startsWith(':')) row[names[lhs] || lhs] = values[rhs];
      }
    }
    const remove = /REMOVE (.+)$/.exec(input.UpdateExpression || '');
    if (remove) {
      for (const attr of remove[1].split(',')) delete row[names[attr.trim()] || attr.trim()];
    }
    return Promise.resolve({ Attributes: { ...row } });
  }
  if (name === 'QueryCommand') {
    const values = input.ExpressionAttributeValues || {};
    let items = tables[table];
    if (input.IndexName === 'groupId-index') items = items.filter(r => r.groupId === values[':gid']);
    else if (input.IndexName === 'teacherSub-index') items = items.filter(r => r.teacherSub === values[':ts']);
    else if (input.IndexName === 'sessionToken-index') items = items.filter(r => r.sessionToken === values[':st']);
    else if (input.IndexName === 'classroomId-memberId-index') {
      items = items.filter(r => r.classroomId === values[':cid'] && r.memberId === values[':mid']);
    } else if (values[':cid'] !== undefined) items = items.filter(r => r.classroomId === values[':cid']);
    else items = [];
    if (input.Select === 'COUNT') {
      countQueries.push(input);
      // DynamoDB と同じく、Limit は絞り込みの前に読む件数に効く。
      const start = input.ExclusiveStartKey ? (input.ExclusiveStartKey as Row).i : 0;
      const page = input.Limit ? items.slice(start, start + input.Limit) : items.slice(start);
      const next = start + page.length;
      let matched = page;
      if (input.FilterExpression) {
        expect(input.FilterExpression).toBe('attribute_not_exists(kicked) OR kicked <> :true');
        matched = page.filter(r => r.kicked !== true);
      }
      return Promise.resolve({
        Count: matched.length,
        ...(next < items.length ? { LastEvaluatedKey: { i: next } } : {}),
      });
    }
    return Promise.resolve({ Items: items.map(r => ({ ...r })) });
  }
  return Promise.resolve({});
};

const group = (over: Row = {}): Row => ({
  groupId: 'g1', teacherSub: TEACHER, name: '2年1組', year: 2026, status: 'active',
  schemaVersion: 2, topics: ['A'], studentCount: 30, ttl: FUTURE(), ...over,
});

const classroom = (id: string, over: Row = {}): Row => ({
  classroomId: id, groupId: 'g1', status: 'active', teacherSub: TEACHER,
  assignmentName: `課題 ${id}`, className: '2年1組', joinCode: `j${id}xxxx`.slice(0, 6),
  studentCount: 30, createdAt: '2026-10-01T00:00:00.000Z', sortDate: '2026-10-01T15:00:00.000Z',
  topic: 'A', ttl: FUTURE(), ...over,
});

const member = (classroomId: string, seat: number, over: Row = {}): Row => ({
  classroomId, memberId: `seat-${String(seat).padStart(2, '0')}`, displayName: 'たろう', role: 'student',
  sessionToken: `tok-${classroomId}-${seat}`, joinedAt: '2026-12-10T00:00:00.000Z',
  lastActiveAt: new Date().toISOString(), ttl: FUTURE(), ...over,
});

let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;

beforeEach(() => {
  jest.resetModules();
  process.env.STAGE = 'stg';
  process.env.DEV_BYPASS_TOKEN = 'dummy-bypass';
  countQueries = [];
  tables = {
    ClassroomGroups: [group(), group({ groupId: 'g2', teacherSub: 'someone-else', name: '3年2組' })],
    Classrooms: [
      // c1: 参加 1 人。c2: 0 人。c3: 外された人だけ。c4: 外された人のあとに参加した人。
      classroom('c1'),
      classroom('c2', { sortDate: '2026-10-08T15:00:00.000Z' }),
      classroom('c3', { sortDate: '2026-10-15T15:00:00.000Z' }),
      classroom('c4', { sortDate: '2026-10-22T15:00:00.000Z' }),
      classroom('other', { groupId: 'g2', teacherSub: 'someone-else' }),
      classroom('solo', { groupId: undefined }),
    ],
    ClassroomMemberships: [
      member('c1', 5),
      member('c3', 2, { kicked: true }),
      member('c4', 1, { kicked: true }),
      member('c4', 2),
    ],
    ClassroomSubmissions: [],
  };
  mockSend.mockReset();
  mockSend.mockImplementation(fakeSend);
  handler = require('../handler').handler;
});

afterEach(() => {
  jest.useRealTimers();
});

const call = async (method: string, path: string, opts: { token?: string; body?: Row; pathParameters?: Row } = {}) => {
  const res = await handler({
    requestContext: { http: { method, path, sourceIp: `10.0.3.${Math.floor(Math.random() * 250)}` } },
    headers: { origin: 'http://localhost:8601', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    pathParameters: opts.pathParameters || {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};

const taughtOf = (rows: Row[]) =>
  Object.fromEntries(rows.map(r => [r.classroomId, r.taught]));

describe('taught（授業をしたか）', () => {
  test('生徒の class-assignments: 参加 1 人は true、0 人・外された人だけは false', async () => {
    const res = await call('GET', '/classrooms/c1/class-assignments', {
      token: 'tok-c1-5', pathParameters: { classroomId: 'c1' },
    });
    expect(res.status).toBe(200);
    expect(taughtOf(res.body.assignments)).toEqual({ c1: true, c2: false, c3: false, c4: true });
  });

  test('先生の GET /classrooms: 各課題に taught（クラスに属さない課題も）', async () => {
    const res = await call('GET', '/classrooms', { token: 'dummy-bypass' });
    expect(res.status).toBe(200);
    expect(taughtOf(res.body.classrooms)).toEqual({ c1: true, c2: false, c3: false, c4: true, solo: false });
  });

  test('件数を数えるだけの問い合わせ（Select: COUNT・Limit: 1 から）にする', async () => {
    await call('GET', '/classrooms', { token: 'dummy-bypass' });
    expect(countQueries.length).toBeGreaterThan(0);
    for (const q of countQueries) {
      expect(q.TableName).toBe('ClassroomMemberships');
      expect(q.Select).toBe('COUNT');
    }
    // 最初の 1 回は Limit: 1。外された行が先にあった c4 だけ続きを読む。
    const firstPages = countQueries.filter(q => !q.ExclusiveStartKey);
    expect(firstPages.every(q => q.Limit === 1)).toBe(true);
    expect(countQueries.filter(q => q.ExclusiveStartKey).map(q => q.ExpressionAttributeValues[':cid']))
      .toEqual(['c4']);
  });

  test('数えるのに失敗しても一覧は返す（taught: false・fail-open）', async () => {
    mockSend.mockImplementation((cmd: { constructor: { name: string }; input: Row }) => {
      if (cmd.constructor.name === 'QueryCommand' && cmd.input.Select === 'COUNT') {
        return Promise.reject(new Error('throttled'));
      }
      return fakeSend(cmd);
    });
    const res = await call('GET', '/classrooms', { token: 'dummy-bypass' });
    expect(res.status).toBe(200);
    expect(res.body.classrooms.every((c: Row) => c.taught === false)).toBe(true);
  });
});

describe('POST /classrooms/{id}/today-lesson', () => {
  const makeToday = (id: string, token = 'dummy-bypass') => call('POST', `/classrooms/${id}/today-lesson`, {
    token, pathParameters: { classroomId: id },
  });

  test('📌 と授業日（日本時間の今日）を一度に変え、変える前の授業日を返す', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-15T00:00:00.000Z'), doNotFake: ['nextTick', 'setImmediate'] });
    const res = await makeToday('c2');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      classroomId: 'c2',
      groupId: 'g1',
      todayAssignmentId: 'c2',
      sortDate: '2026-12-14T15:00:00.000Z',
      lessonDateUndecided: false,
      previousSortDate: '2026-10-08T15:00:00.000Z',
      previousLessonDateUndecided: false,
    });
    expect(findRow('ClassroomGroups', { groupId: 'g1' })!.todayAssignmentId).toBe('c2');
    expect(findRow('Classrooms', { classroomId: 'c2' })!.sortDate).toBe('2026-12-14T15:00:00.000Z');
  });

  test('日本時間の日付の境目: UTC 15:00 を過ぎたら次の日', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-15T15:00:00.000Z'), doNotFake: ['nextTick', 'setImmediate'] });
    const res = await makeToday('c1');
    expect(res.body.sortDate).toBe('2026-12-15T15:00:00.000Z');
  });

  test('授業日が未定の課題は、未定を外して今日にする（前の値は未定と返す）', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-15T00:00:00.000Z'), doNotFake: ['nextTick', 'setImmediate'] });
    Object.assign(findRow('Classrooms', { classroomId: 'c3' })!, { lessonDateUndecided: true });
    const res = await makeToday('c3');
    expect(res.status).toBe(200);
    expect(res.body.previousLessonDateUndecided).toBe(true);
    expect(res.body.lessonDateUndecided).toBe(false);
    expect(findRow('Classrooms', { classroomId: 'c3' })!.lessonDateUndecided).toBeUndefined();
  });

  test('ほかのクラスの先生は 401（このサービスの認可の失敗）で、何も変えない', async () => {
    const res = await makeToday('other');
    expect(res.status).toBe(401);
    expect(findRow('ClassroomGroups', { groupId: 'g2' })!.todayAssignmentId).toBeUndefined();
    expect(findRow('Classrooms', { classroomId: 'other' })!.sortDate).toBe('2026-10-01T15:00:00.000Z');
  });

  test('クラスの共同管理者は使える', async () => {
    Object.assign(findRow('ClassroomGroups', { groupId: 'g2' })!, { coTeacherEmails: ['dev-test-teacher@example.com'] });
    expect((await makeToday('other')).status).toBe(200);
    expect(findRow('ClassroomGroups', { groupId: 'g2' })!.todayAssignmentId).toBe('other');
  });

  test('課題は管理できてもクラスを管理できない先生は 401（📌 の口と同じ）で、何も変えない', async () => {
    // 課題の持ち主だが、クラス（g2）の所有者でも共同管理者でもない（共同管理者から外れたなど）。
    Object.assign(findRow('Classrooms', { classroomId: 'other' })!, { teacherSub: TEACHER });
    // 課題だけの共同管理者（古い記録）。
    tables.Classrooms.push(classroom('legacy', {
      groupId: 'g2', teacherSub: 'someone-else', coTeacherEmails: ['dev-test-teacher@example.com'],
    }));
    expect((await makeToday('other')).status).toBe(401);
    expect((await makeToday('legacy')).status).toBe(401);
    expect(findRow('ClassroomGroups', { groupId: 'g2' })!.todayAssignmentId).toBeUndefined();
    expect(findRow('Classrooms', { classroomId: 'other' })!.sortDate).toBe('2026-10-01T15:00:00.000Z');
    expect(findRow('Classrooms', { classroomId: 'legacy' })!.sortDate).toBe('2026-10-01T15:00:00.000Z');
  });

  test('クラスに属さない課題は、持ち主には 400・ほかの先生には 401', async () => {
    tables.Classrooms.push(classroom('solo2', { groupId: undefined, teacherSub: 'someone-else' }));
    expect((await makeToday('solo2')).status).toBe(401);
  });

  test('クラスに属さない課題は 400、アーカイブ・無い課題は 404、ログインなしは 401', async () => {
    expect((await makeToday('solo')).status).toBe(400);
    Object.assign(findRow('Classrooms', { classroomId: 'c1' })!, { status: 'archived' });
    expect((await makeToday('c1')).status).toBe(404);
    expect((await makeToday('nope')).status).toBe(404);
    expect((await call('POST', '/classrooms/c2/today-lesson', { pathParameters: { classroomId: 'c2' } })).status)
      .toBe(401);
  });

  describe('同じ日に決め直す', () => {
    const at = (iso: string) => jest.useFakeTimers({ now: new Date(iso), doNotFake: ['nextTick', 'setImmediate'] });
    const row = (id: string) => findRow('Classrooms', { classroomId: id })!;

    test('まちがえた課題の授業日を、決める前に戻す（未定だったものは未定に）', async () => {
      at('2026-12-15T00:00:00.000Z');
      Object.assign(row('c2'), { lessonDateUndecided: true });
      await makeToday('c2');
      const res = await makeToday('c1');
      expect(res.body.restored).toEqual({ classroomId: 'c2', sortDate: '2026-10-08T15:00:00.000Z', lessonDateUndecided: true });
      expect(row('c2')).toMatchObject({ sortDate: '2026-10-08T15:00:00.000Z', lessonDateUndecided: true });
      expect(row('c1').sortDate).toBe('2026-12-14T15:00:00.000Z');
    });

    test('同じ課題を 2 回決めてから決め直しても、はじめの授業日に戻る', async () => {
      at('2026-12-15T00:00:00.000Z');
      await makeToday('c2');
      await makeToday('c2');
      await makeToday('c1');
      expect(row('c2').sortDate).toBe('2026-10-08T15:00:00.000Z');
    });

    test('生徒が参加していたら戻さない', async () => {
      at('2026-12-15T00:00:00.000Z');
      await makeToday('c1');
      expect((await makeToday('c2')).body.restored).toBeUndefined();
      expect(row('c1').sortDate).toBe('2026-12-14T15:00:00.000Z');
    });

    test('別の日に次を決めたときは戻さない', async () => {
      at('2026-12-15T00:00:00.000Z');
      await makeToday('c2');
      at('2026-12-22T00:00:00.000Z');
      await makeToday('c3');
      expect(row('c2').sortDate).toBe('2026-12-14T15:00:00.000Z');
    });

    test('決めたあとに先生が授業日を変えていたら戻さない', async () => {
      at('2026-12-15T00:00:00.000Z');
      await makeToday('c2');
      row('c2').sortDate = '2026-12-20T15:00:00.000Z';
      await makeToday('c1');
      expect(row('c2').sortDate).toBe('2026-12-20T15:00:00.000Z');
    });

    test('参加した生徒を数えられなければ戻さない', async () => {
      at('2026-12-15T00:00:00.000Z');
      await makeToday('c2');
      mockSend.mockImplementation((cmd: { constructor: { name: string }; input: Row }) =>
        (cmd.input.Select === 'COUNT' ? Promise.reject(new Error('throttled')) : fakeSend(cmd)));
      expect((await makeToday('c1')).status).toBe(200);
      expect(row('c2').sortDate).toBe('2026-12-14T15:00:00.000Z');
    });
  });
});
