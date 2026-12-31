// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * 8 時間使われていない席の引き継ぎ（#5375・EPIC #5374）。
 *
 * Chromebook を忘れた・電池が切れた生徒が、借りた端末で同じ出席番号に入る場面。守る性質:
 *
 * 1. 前の端末が 8 時間以上使われていなければ、先生を待たずに入れる（参加・課題を移る の両方）。
 * 2. 8 時間以内なら、いままでどおり 409。
 * 3. 2 台が続けて引き継ごうとしても、入れるのは先の 1 台だけ。
 * 4. 引き継いでも「返却していない提出の数」は変わらない。
 * 5. 引き継がれた席は、前の端末のセッションでは使えない。
 * 6. 番号の画面に返す takenSeats に、8 時間以上使われていない席を入れない。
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

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-21T08:45:00.000+09:00');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const CSID_OLD = '11111111-1111-4111-8111-111111111111';
const CSID_NEW = '22222222-2222-4222-8222-222222222222';

let tables: Record<string, Row[]>;
const KEYS: Record<string, string[]> = {
  Classrooms: ['classroomId'],
  ClassroomGroups: ['groupId'],
  ClassroomMemberships: ['classroomId', 'memberId'],
  ClassroomSubmissions: ['classroomId', 'submissionId'],
  ClassroomKickRequests: ['classroomId', 'requestId'],
};
const find = (table: string, key: Row) =>
  (tables[table] || []).find(r => (KEYS[table] || Object.keys(key)).every(k => r[k] === key[k]));
const ccf = () => Object.assign(new Error('ccf'), { name: 'ConditionalCheckFailedException' });

/** 席の Put の条件を、実 DynamoDB と同じ意味で評価する（無い属性との比較は偽）。 */
const seatCondition = (expr: string, old: Row | undefined, values: Row) =>
  expr.split(' OR ').some((part) => {
    const p = part.trim();
    if (p === 'attribute_not_exists(memberId)') return !old;
    const m = /^(\w+) (=|<=) (:\w+)$/.exec(p);
    if (!m) throw new Error(`unsupported condition: ${p}`);
    if (!old || old[m[1]] === undefined) return false;
    return m[2] === '=' ? old[m[1]] === values[m[3]] : old[m[1]] <= values[m[3]];
  });

const fakeSend = async (cmd: { constructor: { name: string }; input: Row }) => {
  const { name } = cmd.constructor;
  const { input } = cmd;
  const table = input.TableName as string;
  const values = input.ExpressionAttributeValues || {};
  tables[table] = tables[table] || [];
  if (name === 'GetCommand') return { Item: find(table, input.Key) };
  if (name === 'PutCommand') {
    const old = find(table, input.Item);
    if (input.ConditionExpression && !seatCondition(input.ConditionExpression, old, values)) throw ccf();
    tables[table] = tables[table].filter(r => r !== old).concat({ ...input.Item });
    return input.ReturnValues === 'ALL_OLD' ? { Attributes: old } : {};
  }
  if (name === 'UpdateCommand') {
    const row = find(table, input.Key);
    if (!row) throw ccf();
    if (String(input.ConditionExpression || '').startsWith('sessionToken = :st') && row.sessionToken !== values[':st']) {
      throw ccf();
    }
    if (input.ExpressionAttributeNames?.['#u'] === 'unreturnedCount') row.unreturnedCount += values[':d'];
    if (/movedAt = :now/.test(input.UpdateExpression || '')) row.movedAt = values[':now'];
    if (/kicked = :true/.test(input.UpdateExpression || '')) Object.assign(row, { kicked: true, kickCause: values[':cause'] });
    return { Attributes: row };
  }
  if (name === 'DeleteCommand') {
    const row = find(table, input.Key);
    if (row && values[':sn'] !== undefined && row.seatNumber !== values[':sn']) throw ccf();
    tables[table] = tables[table].filter(r => r !== row);
    return {};
  }
  if (name === 'QueryCommand') {
    const by: Row = { ':jc': 'joinCode', ':st': 'sessionToken', ':gid': 'groupId', ':cid': 'classroomId', ':mid': 'memberId' };
    const conditions = Object.keys(by).filter(k => values[k] !== undefined);
    const rows = conditions.length === 0
      ? [] : tables[table].filter(r => conditions.every(k => r[by[k]] === values[k]));
    return { Items: rows.map(r => ({ ...r })), Count: rows.length };
  }
  return {};
};

const seat = (classroomId: string, n: number, over: Row = {}): Row => ({
  classroomId, memberId: `seat-${String(n).padStart(2, '0')}`, displayName: 'まえ', role: 'student',
  sessionToken: `old-${classroomId}-${n}`, joinedAt: ago(7 * 24 * HOUR), lastActiveAt: ago(7 * 24 * HOUR),
  classSeatId: CSID_OLD, ...over,
});
const submission = (status: string): Row => ({
  classroomId: 'c1', submissionId: 's1', memberId: 'seat-08', status, submittedAt: ago(7 * 24 * HOUR),
});

let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;
let ip = 0;

beforeEach(() => {
  jest.resetModules();
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
  process.env.STAGE = 'stg';
  const classroom = (id: string, joinCode: string): Row => ({
    classroomId: id, groupId: 'g1', status: 'active', teacherSub: 't', assignmentName: id, className: '2年1組',
    joinCode, studentCount: 30, unreturnedCount: 0, createdAt: ago(30 * 24 * HOUR), sortDate: '2026-12-14',
    ttl: Math.floor(NOW / 1000) + 86400,
  });
  tables = {
    ClassroomGroups: [{ groupId: 'g1', teacherSub: 't', name: '2年1組', year: 2026, status: 'active', schemaVersion: 2, topics: [], studentCount: 30 }],
    Classrooms: [classroom('c1', 'abc234'), classroom('c2', 'abc235')],
    ClassroomMemberships: [],
    ClassroomSubmissions: [],
    ClassroomKickRequests: [],
  };
  mockSend.mockReset();
  mockSend.mockImplementation(fakeSend);
  handler = require('../handler').handler;
});
afterEach(() => jest.useRealTimers());

const call = async (path: string, body: Row, opts: { token?: string; id?: string; method?: string; ip?: string; params?: Row; query?: Row } = {}) => {
  ip += 1;
  const res = await handler({
    requestContext: { http: { method: opts.method || 'POST', path, sourceIp: opts.ip || `10.0.9.${ip % 250}` } },
    headers: { origin: 'http://localhost:8601', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    pathParameters: { ...(opts.id ? { classroomId: opts.id } : {}), ...opts.params },
    queryStringParameters: opts.query,
    body: JSON.stringify(body),
  });
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') as Row };
};
const join = () => call('/classrooms/join', { joinCode: 'abc234', seatNumber: 8, nickname: 'いま', classSeatId: CSID_NEW });
const row = () => find('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-08' })!;

describe('POST /classrooms/join の席の引き継ぎ (#5375)', () => {
  test.each([
    ['1 週間前', 7 * 24 * HOUR],
    ['8 時間と 1 分前', 8 * HOUR + 60000],
    ['ちょうど 8 時間前', 8 * HOUR],
  ])('最後に使ったのが%sなら、待たずに入れる', async (_name, ms) => {
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: ago(ms) }));
    const res = await join();
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ displayName: 'いま', sessionToken: res.body.sessionToken, classSeatId: CSID_NEW });
  });

  test.each([
    ['7 時間 59 分前', 8 * HOUR - 60000],
    ['いま', 0],
  ])('最後に使ったのが%sなら 409 で、前の席は変わらない', async (_name, ms) => {
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: ago(ms) }));
    expect((await join()).status).toBe(409);
    expect(row().sessionToken).toBe('old-c1-8');
  });

  test('最後に使った時刻の無い席は、いままでどおり 409', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: undefined }));
    expect((await join()).status).toBe(409);
  });

  test('2 台が続けて引き継ごうとしても、入れるのは先の 1 台だけ', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8));
    const first = await join();
    expect(first.status).toBe(200);
    expect((await join()).status).toBe(409);
    expect(row().sessionToken).toBe(first.body.sessionToken);
  });

  test('引き継いでも、返却していない提出の数は変わらない', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8));
    tables.ClassroomSubmissions.push(submission('submitted'));
    tables.Classrooms[0].unreturnedCount = 1;
    expect((await join()).status).toBe(200);
    expect(tables.Classrooms[0].unreturnedCount).toBe(1);
    expect(tables.ClassroomSubmissions).toHaveLength(1);
  });

  test('先生が退室させた席に入り直すと、いままでどおりまた数える', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8, { kicked: true }));
    tables.ClassroomSubmissions.push(submission('submitted'));
    expect((await join()).status).toBe(200);
    expect(tables.Classrooms[0].unreturnedCount).toBe(1);
  });

  test('引き継がれた前の端末のセッションは使えない', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8));
    await join();
    expect((await call('/classrooms/verify-session', {}, { token: 'old-c1-8' })).status).toBe(401);
  });
});

describe('POST /classrooms/lookup の takenSeats (#5375)', () => {
  test('8 時間以上使われていない席は入れず、使われている席は入れる', async () => {
    tables.ClassroomMemberships.push(
      seat('c1', 7, { lastActiveAt: ago(HOUR) }),
      seat('c1', 8, { lastActiveAt: ago(8 * HOUR) }),
      seat('c1', 9, { lastActiveAt: undefined }),
    );
    const res = await call('/classrooms/lookup', { joinCode: 'abc234' });
    expect(res.status).toBe(200);
    expect(res.body.takenSeats).toEqual([7, 9]);
  });
});

describe('POST /classrooms/{id}/switch の席の引き継ぎ (#5375)', () => {
  const sw = () => call('/classrooms/c2/switch', { toClassroomId: 'c1' }, { token: 'now', id: 'c2' });
  beforeEach(() => {
    tables.ClassroomMemberships.push(seat('c2', 8, { sessionToken: 'now', lastActiveAt: ago(0), classSeatId: CSID_NEW }));
  });

  test('移る先の自分の番号が 8 時間以上使われていなければ、移れる', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: ago(8 * HOUR) }));
    const res = await sw();
    expect(res.status).toBe(200);
    expect(row().sessionToken).toBe(res.body.sessionToken);
  });

  test('8 時間以内に使われていれば 409 seat-taken', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: ago(HOUR) }));
    const res = await sw();
    expect(res.status).toBe(409);
    expect(res.body.reason).toBe('seat-taken');
  });
});

describe('DELETE /classrooms/lookup/kick-request (#5375)', () => {
  const cancel = (body: Row) => call('/classrooms/lookup/kick-request', body, { method: 'DELETE' });
  const ask = async () => {
    const res = await call('/classrooms/lookup/kick-request', { joinCode: 'abc234', seatNumber: 8 });
    expect(res.status).toBe(201);
    return res.body.requestId as string;
  };
  beforeEach(() => {
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: ago(HOUR) }));
  });

  test('待つのをやめると自分の依頼だけが消え、使っている席は変わらない', async () => {
    const mine = await ask();
    const other = await ask();
    expect((await cancel({ joinCode: 'abc234', requestId: mine })).status).toBe(204);
    expect(tables.ClassroomKickRequests.map(r => r.requestId)).toEqual([other]);
    expect(row().sessionToken).toBe('old-c1-8');
  });

  test('もう無い依頼は 204、ほかの課題の参加コードでは消えない', async () => {
    const mine = await ask();
    expect((await cancel({ joinCode: 'abc235', requestId: mine })).status).toBe(204);
    expect(tables.ClassroomKickRequests).toHaveLength(1);
  });

  test('requestId が無い・形が違うときは 400', async () => {
    expect((await cancel({ joinCode: 'abc234' })).status).toBe(400);
    expect((await cancel({ joinCode: 'abc234', requestId: 'x' })).status).toBe(400);
  });
});

describe('同じ IP から 1 クラスが一度に使う (#5375)', () => {
  test('40 人が開いて入り、3 人が 1 分待っても断られない', async () => {
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: ago(HOUR) }));
    const lookup = () => call('/classrooms/lookup', { joinCode: 'abc234' }, { ip: '192.0.2.1' });
    const statuses: (number | undefined)[] = [];
    for (let i = 0; i < 40; i++) {
      statuses.push((await lookup()).status);
      statuses.push((await call('/classrooms/join', { joinCode: 'abc234', seatNumber: 8 }, { ip: '192.0.2.1' })).status);
    }
    for (let i = 0; i < 36; i++) statuses.push((await lookup()).status);
    expect(new Set(statuses)).toEqual(new Set([200, 409]));
  });
});

describe('待っている依頼と席のずれ (#5375)', () => {
  const ask = async (seatNumber = 8) =>
    (await call('/classrooms/lookup/kick-request', { joinCode: 'abc234', seatNumber })).body.requestId as string;
  const approve = (requestId: string) => call(`/classrooms/c1/kick-requests/${requestId}/approve`, {}, {
    token: 'dev', params: { classroomId: 'c1', requestId },
  });
  beforeEach(() => {
    process.env.DEV_BYPASS_TOKEN = 'dev';
    jest.resetModules();
    handler = require('../handler').handler;
    tables.Classrooms.forEach(c => { c.teacherSub = 'dev-test-teacher'; });
    tables.ClassroomGroups[0].teacherSub = 'dev-test-teacher';
    tables.ClassroomMemberships.push(seat('c1', 8, { lastActiveAt: ago(HOUR), joinedAt: ago(HOUR) }));
  });
  afterEach(() => { delete process.env.DEV_BYPASS_TOKEN; });

  test('先生が用意すると、前の端末の席が空く', async () => {
    expect((await approve(await ask())).status).toBe(204);
    expect(row().kicked).toBe(true);
    expect(row().kickCause).toBe('seat-request');
  });

  test('依頼のあとに席に着いた生徒は、残っていた依頼を先生が押しても追い出されない', async () => {
    const old = await ask();
    tables.ClassroomMemberships = [];
    jest.setSystemTime(NOW + 60000);
    expect((await join()).status).toBe(200);
    expect((await approve(old)).status).toBe(204);
    expect(row().kicked).toBeUndefined();
    expect(tables.ClassroomKickRequests).toEqual([]);
  });

  test('2 台が待っていて 1 台が入っても、もう 1 台の依頼は残る（ことわられたことにならない）', async () => {
    const first = await ask();
    const second = await ask();
    await approve(first);
    expect(tables.ClassroomKickRequests.map(r => r.requestId)).toEqual([second]);
  });

  test('クラスの人数を増やしたあとの番号でも待てる', async () => {
    tables.ClassroomGroups[0].studentCount = 40;
    tables.ClassroomMemberships.push(seat('c1', 38, { lastActiveAt: ago(HOUR) }));
    expect(await ask(38)).toEqual(expect.any(String));
  });

  describe('課題を移るときの依頼', () => {
    const opts = (method: string, requestId: string) => ({
      token: 'old-c1-8', id: 'c1', method, params: { requestId }, query: { toClassroomId: 'c2' },
    });
    const path = (requestId: string) => `/classrooms/c1/switch/kick-request/${requestId}`;
    const askMove = async () => (await call('/classrooms/c1/switch/kick-request', { toClassroomId: 'c2' }, {
      token: 'old-c1-8', id: 'c1',
    })).body.requestId as string;
    beforeEach(() => {
      tables.ClassroomMemberships.push(seat('c2', 8, { lastActiveAt: ago(HOUR) }));
    });

    test('やめると自分の依頼が消える。ほかの番号の依頼は消せない', async () => {
      const mine = await askMove();
      tables.ClassroomKickRequests.push({ classroomId: 'c2', requestId: 'other', seatNumber: 3 });
      expect((await call(path(mine), {}, opts('DELETE', mine))).status).toBe(204);
      expect((await call(path('other'), {}, opts('DELETE', 'other'))).status).toBe(204);
      expect(tables.ClassroomKickRequests.map(r => r.requestId)).toEqual(['other']);
    });

    test('待っているあいだに 8 時間を超えたら、席が空いたことになる', async () => {
      const mine = await askMove();
      const free = async () => (await call(path(mine), {}, opts('GET', mine))).body.seatFree;
      expect(await free()).toBe(false);
      find('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-08' })!.lastActiveAt = ago(8 * HOUR);
      expect(await free()).toBe(true);
    });
  });
});
