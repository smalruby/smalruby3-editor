// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * クラスの課題を選ぶ（EPIC #2704・#2987）の API。どれも後方互換な追加。
 * 設計の正は docs/classroom/architecture.md の「クラスの課題を選ぶ」。
 *
 * - PATCH /classroom-groups/{groupId} の todayAssignmentId
 * - GET /classrooms/{id}/class-assignments
 * - POST /classrooms/join の classSeatId
 * - POST /classrooms/{id}/switch
 * - POST /classrooms/{id}/switch/kick-request と GET .../{requestId}
 * - GET /classroom-groups/{groupId}/presence
 * - POST /classrooms/verify-session の todayAssignmentId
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

const FUTURE = () => Math.floor(Date.now() / 1000) + 3600;
const CSID = '11111111-1111-4111-8111-111111111111';
const OTHER_CSID = '22222222-2222-4222-8222-222222222222';
const TEACHER = 'dev-test-teacher';

// --- メモリ上の表 ---
let tables: Record<string, Row[]>;

const keyOf: Record<string, string[]> = {
  Classrooms: ['classroomId'],
  ClassroomGroups: ['groupId'],
  ClassroomMemberships: ['classroomId', 'memberId'],
  ClassroomSubmissions: ['classroomId', 'submissionId'],
  ClassroomKickRequests: ['classroomId', 'requestId'],
};

const sameKey = (table: string, row: Row, key: Row) =>
  (keyOf[table] || Object.keys(key)).every(k => row[k] === key[k]);

const findRow = (table: string, key: Row) => (tables[table] || []).find(r => sameKey(table, r, key));

/** 条件式のうち、このファイルで使う形だけを評価する。 */
const conditionHolds = (expr: string | undefined, old: Row | undefined, values: Row = {}): boolean => {
  if (!expr) return true;
  // 自分の行への書き込み（トークンが合い、kick されていない）。AND の後ろの OR ごと 1 つの条件として読む。
  if (expr.startsWith('sessionToken = :st')) {
    return !!old && old.sessionToken === values[':st'] && old.kicked !== true;
  }
  return expr.split(' OR ').some((part) => {
    const p = part.trim();
    if (p === 'attribute_not_exists(memberId)') return !old;
    const m = /^(\w+) = (:\w+)$/.exec(p);
    if (m) return !!old && old[m[1]] === values[m[2]];
    if (p === 'lastActiveAt <= :staleBefore') return !!old && !!old.lastActiveAt && old.lastActiveAt <= values[':staleBefore'];
    if (p === 'attribute_exists(groupId)') return !!old;
    throw new Error(`unsupported condition: ${p}`);
  });
};

const ccf = () => Object.assign(new Error('ccf'), { name: 'ConditionalCheckFailedException' });

const fakeSend = (cmd: { constructor: { name: string }; input: Row }) => {
  const name = cmd.constructor.name;
  const input = cmd.input;
  const table = input.TableName as string;
  tables[table] = tables[table] || [];
  if (name === 'GetCommand') {
    return Promise.resolve({ Item: findRow(table, input.Key) });
  }
  if (name === 'PutCommand') {
    const old = findRow(table, input.Item);
    if (!conditionHolds(input.ConditionExpression, old, input.ExpressionAttributeValues)) {
      return Promise.reject(ccf());
    }
    tables[table] = tables[table].filter(r => r !== old);
    tables[table].push({ ...input.Item });
    return Promise.resolve(input.ReturnValues === 'ALL_OLD' ? { Attributes: old } : {});
  }
  if (name === 'UpdateCommand') {
    const old = findRow(table, input.Key);
    if (!conditionHolds(input.ConditionExpression, old, input.ExpressionAttributeValues)) {
      return Promise.reject(ccf());
    }
    const row = old || { ...input.Key };
    if (!old) tables[table].push(row);
    const names = input.ExpressionAttributeNames || {};
    const values = input.ExpressionAttributeValues || {};
    const set = /SET (.+?)(?: REMOVE|$)/.exec(input.UpdateExpression || '');
    if (set) {
      for (const assign of set[1].split(',')) {
        const [lhs, rhs] = assign.split('=').map((s: string) => s.trim());
        if (rhs.startsWith(':')) row[names[lhs] || lhs] = values[rhs];
      }
    }
    return Promise.resolve({ Attributes: row });
  }
  if (name === 'QueryCommand') {
    const values = input.ExpressionAttributeValues || {};
    let items = tables[table];
    if (input.IndexName === 'groupId-index') items = items.filter(r => r.groupId === values[':gid']);
    else if (input.IndexName === 'joinCode-index') items = items.filter(r => r.joinCode === values[':jc']);
    else if (input.IndexName === 'teacherSub-index') items = items.filter(r => r.teacherSub === values[':ts']);
    else if (input.IndexName === 'sessionToken-index') items = items.filter(r => r.sessionToken === values[':st']);
    else if (input.IndexName === 'classroomId-memberId-index') {
      items = items.filter(r => r.classroomId === values[':cid'] && r.memberId === values[':mid']);
    } else if (values[':cid'] !== undefined) items = items.filter(r => r.classroomId === values[':cid']);
    else items = [];
    // 授業をしたか（#3812）を数える問い合わせ。外された行は数えない。
    if (input.Select === 'COUNT') return Promise.resolve({ Count: items.filter(r => r.kicked !== true).length });
    return Promise.resolve({ Items: items.map(r => ({ ...r })) });
  }
  return Promise.resolve({});
};

const group = (over: Row = {}): Row => ({
  groupId: 'g1', teacherSub: TEACHER, name: '2年1組', year: 2026, status: 'active',
  schemaVersion: 2, topics: ['A', 'B'], studentCount: 30, ttl: FUTURE(), ...over,
});

const classroom = (id: string, over: Row = {}): Row => ({
  classroomId: id, groupId: 'g1', status: 'active', teacherSub: TEACHER,
  assignmentName: `課題 ${id}`, className: '2年1組', joinCode: `j${id}xxxx`.slice(0, 6),
  studentCount: 30, createdAt: '2026-10-01T00:00:00.000Z', sortDate: '2026-10-01', ttl: FUTURE(), ...over,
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
  tables = {
    ClassroomGroups: [group()],
    Classrooms: [
      classroom('c1', { topic: 'A', sortDate: '2026-10-01', joinCode: 'abc234' }),
      classroom('c2', { topic: 'A', sortDate: '2026-10-08', joinCode: 'abc235' }),
      classroom('c3', { topic: 'B', sortDate: '2026-11-01', joinCode: 'abc236' }),
      classroom('c4', { topic: null, sortDate: '2026-12-01', joinCode: 'abc237', status: 'archived' }),
      classroom('other', { groupId: 'g2', joinCode: 'bcd234' }),
      classroom('solo', { groupId: undefined, joinCode: 'cde234' }),
    ],
    ClassroomMemberships: [member('c1', 5, { classSeatId: CSID })],
    ClassroomSubmissions: [],
    ClassroomKickRequests: [],
  };
  mockSend.mockReset();
  mockSend.mockImplementation(fakeSend);
  handler = require('../handler').handler;
});

const call = async (method: string, path: string, opts: { token?: string; body?: Row; pathParameters?: Row; query?: Row } = {}) => {
  const res = await handler({
    requestContext: { http: { method, path, sourceIp: `10.0.2.${Math.floor(Math.random() * 250)}` } },
    headers: { origin: 'http://localhost:8601', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    pathParameters: opts.pathParameters || {},
    queryStringParameters: opts.query,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};

const STUDENT = 'tok-c1-5';

describe('PATCH /classroom-groups/{groupId} の todayAssignmentId', () => {
  const patch = (body: Row) => call('PATCH', '/classroom-groups/g1', {
    token: 'dummy-bypass', body, pathParameters: { groupId: 'g1' },
  });

  test('クラスのアクティブな課題を決められ、null で外せる', async () => {
    const res = await patch({ todayAssignmentId: 'c2' });
    expect(res.status).toBe(200);
    expect(res.body.todayAssignmentId).toBe('c2');
    expect(findRow('ClassroomGroups', { groupId: 'g1' })!.todayAssignmentId).toBe('c2');

    const cleared = await patch({ todayAssignmentId: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.todayAssignmentId).toBeNull();
  });

  test('別のクラス・アーカイブ・無い課題・文字列でない値は 400', async () => {
    expect((await patch({ todayAssignmentId: 'other' })).status).toBe(400);
    expect((await patch({ todayAssignmentId: 'c4' })).status).toBe(400);
    expect((await patch({ todayAssignmentId: 'nope' })).status).toBe(400);
    expect((await patch({ todayAssignmentId: 3 })).status).toBe(400);
    tables.Classrooms.find(c => c.classroomId === 'c2')!.ttl = Math.floor(Date.now() / 1000) - 10;
    expect((await patch({ todayAssignmentId: 'c2' })).status).toBe(400);
  });

  test('GET /classroom-groups の各要素に todayAssignmentId（無ければ null）', async () => {
    const before = await call('GET', '/classroom-groups', { token: 'dummy-bypass' });
    expect(before.body.groups[0]).toHaveProperty('todayAssignmentId', null);
    await patch({ todayAssignmentId: 'c1' });
    const after = await call('GET', '/classroom-groups', { token: 'dummy-bypass' });
    expect(after.body.groups[0].todayAssignmentId).toBe('c1');
  });
});

describe('GET /classrooms/{id}/class-assignments', () => {
  const list = (id = 'c1', token = STUDENT) =>
    call('GET', `/classrooms/${id}/class-assignments`, { token, pathParameters: { classroomId: id } });

  test('同じクラスのアクティブな課題を並べ、自分の状態を付ける（参加コードは返さない）', async () => {
    tables.ClassroomSubmissions.push(
      { classroomId: 'c2', submissionId: 's1', memberId: 'seat-05', status: 'returned', submittedAt: '2026-10-09' },
    );
    tables.ClassroomGroups[0].todayAssignmentId = 'c3';
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.groupId).toBe('g1');
    expect(res.body.className).toBe('2年1組');
    expect(res.body.topics).toEqual(['A', 'B']);
    expect(res.body.todayAssignmentId).toBe('c3');
    expect(res.body.assignments).toEqual([
      { classroomId: 'c1', name: '課題 c1', topic: 'A', sortDate: '2026-10-01', lessonDateUndecided: false, status: 'inProgress', taught: true, standardSource: null },
      { classroomId: 'c2', name: '課題 c2', topic: 'A', sortDate: '2026-10-08', lessonDateUndecided: false, status: 'returned', taught: false, standardSource: null },
      { classroomId: 'c3', name: '課題 c3', topic: 'B', sortDate: '2026-11-01', lessonDateUndecided: false, status: 'todo', taught: false, standardSource: null },
    ]);
    expect(JSON.stringify(res.body)).not.toContain('abc23');
  });

  test('各行に標準課題の id と版（standardSource）を付け、無ければ null（#3882）', async () => {
    findRow('Classrooms', { classroomId: 'c2' })!.standardSource = { id: 'g2-03', version: '1.2.0' };
    const res = await list();
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.assignments.map((a: Row) => [a.classroomId, a.standardSource]));
    expect(byId).toEqual({ c1: null, c2: { id: 'g2-03', version: '1.2.0' }, c3: null });
  });

  test('クラスの年度（classYear）を返す。年度の無いクラスは null（#3914）', async () => {
    expect((await list()).body.classYear).toBe(2026);
    delete tables.ClassroomGroups[0].year;
    expect((await list()).body.classYear).toBeNull();
  });

  test('クラスの年度が変わると一覧の classYear も変わる（#3914）', async () => {
    tables.ClassroomGroups[0].year = 2027;
    expect((await list()).body.classYear).toBe(2027);
  });

  test('授業日が未定の課題は lessonDateUndecided: true で、トピックのいちばん下に並ぶ（#3481）', async () => {
    tables.Classrooms.find(c => c.classroomId === 'c1')!.lessonDateUndecided = true;
    const res = await list();
    expect(res.body.assignments.map((a: Row) => [a.classroomId, a.lessonDateUndecided])).toEqual([
      ['c2', false], ['c1', true], ['c3', false],
    ]);
  });

  test('TTL が切れてまだ消えていない課題は出さず、今日の課題にもしない', async () => {
    tables.Classrooms.find(c => c.classroomId === 'c3')!.ttl = Math.floor(Date.now() / 1000) - 10;
    tables.ClassroomGroups[0].todayAssignmentId = 'c3';
    const res = await list();
    expect(res.body.assignments.map((a: Row) => a.classroomId)).toEqual(['c1', 'c2']);
    expect(res.body.todayAssignmentId).toBeNull();
  });

  test('ほかの生徒が同じ番号で座っている課題は todo', async () => {
    tables.ClassroomMemberships.push(member('c3', 5, { classSeatId: OTHER_CSID }));
    const res = await list();
    expect(res.body.assignments.find((a: Row) => a.classroomId === 'c3').status).toBe('todo');
  });

  test('todayAssignmentId が無効（アーカイブ）なら null', async () => {
    tables.ClassroomGroups[0].todayAssignmentId = 'c4';
    expect((await list()).body.todayAssignmentId).toBeNull();
  });

  test('パスとセッションの課題が違えば 401', async () => {
    expect((await list('c2')).status).toBe(401);
  });

  test('クラスに属さない課題は空の一覧', async () => {
    tables.ClassroomMemberships.push(member('solo', 2));
    const res = await list('solo', 'tok-solo-2');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ groupId: null, classYear: null, assignments: [] });
  });

  test('課題が非 active なら 404', async () => {
    tables.Classrooms.find(c => c.classroomId === 'c1')!.status = 'archived';
    expect((await list()).status).toBe(404);
  });
});

describe('POST /classrooms/join の classSeatId', () => {
  const join = (body: Row) => call('POST', '/classrooms/join', { body });

  test('クラスの課題では新しい classSeatId を作って返し、行に書く', async () => {
    const res = await join({ joinCode: 'abc235', seatNumber: 7 });
    expect(res.status).toBe(200);
    expect(res.body.classSeatId).toMatch(/^[0-9a-f-]{36}$/);
    expect(findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-07' })!.classSeatId)
      .toBe(res.body.classSeatId);
  });

  test('形の正しい classSeatId を送れば、それを使う', async () => {
    const res = await join({ joinCode: 'abc235', seatNumber: 7, classSeatId: OTHER_CSID });
    expect(res.body.classSeatId).toBe(OTHER_CSID);
  });

  test('形がちがえば無視して新しく作る', async () => {
    const res = await join({ joinCode: 'abc235', seatNumber: 7, classSeatId: 'bad' });
    expect(res.status).toBe(200);
    expect(res.body.classSeatId).not.toBe('bad');
    expect(res.body.classSeatId).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('クラスに属さない課題では作らず null', async () => {
    const res = await join({ joinCode: 'cde234', seatNumber: 3, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(res.body.classSeatId).toBeNull();
    expect(findRow('ClassroomMemberships', { classroomId: 'solo', memberId: 'seat-03' })!.classSeatId)
      .toBeUndefined();
  });

  test('classSeatId があっても使用中の席は取れない（409）', async () => {
    tables.ClassroomMemberships.push(member('c2', 7, { classSeatId: CSID }));
    expect((await join({ joinCode: 'abc235', seatNumber: 7, classSeatId: CSID })).status).toBe(409);
  });
});

describe('参加の応答の startedBefore（#3844）', () => {
  const join = (body: Row) => call('POST', '/classrooms/join', { body });
  const submission = (over: Row = {}): Row => ({
    classroomId: 'c2', submissionId: 's1', memberId: 'seat-07', status: 'submitted',
    submittedAt: '2026-10-08T01:00:00.000Z', ttl: FUTURE(), ...over,
  });

  test('初めての参加は false', async () => {
    const res = await join({ joinCode: 'abc235', seatNumber: 7, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(res.body.startedBefore).toBe(false);
  });

  test('同じ classSeatId の参加の行（kick の tombstone）があった席に入り直すと true', async () => {
    tables.ClassroomMemberships.push(member('c2', 7, { classSeatId: CSID, kicked: true }));
    const res = await join({ joinCode: 'abc235', seatNumber: 7, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(res.body.startedBefore).toBe(true);
  });

  test('別の classSeatId の tombstone の席に入っても false', async () => {
    tables.ClassroomMemberships.push(member('c2', 7, { classSeatId: OTHER_CSID, kicked: true }));
    const res = await join({ joinCode: 'abc235', seatNumber: 7, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(res.body.startedBefore).toBe(false);
  });

  test('提出だけがある席（席を立って行が消えた）に入り直すと true', async () => {
    tables.ClassroomSubmissions.push(submission());
    const res = await join({ joinCode: 'abc235', seatNumber: 7 });
    expect(res.status).toBe(200);
    expect(res.body.startedBefore).toBe(true);
  });

  test('返却済みの提出も true', async () => {
    tables.ClassroomSubmissions.push(submission({ status: 'returned' }));
    expect((await join({ joinCode: 'abc235', seatNumber: 7 })).body.startedBefore).toBe(true);
  });

  test('アップロード中の提出・TTL が切れた提出・ほかの席の提出は数えない', async () => {
    tables.ClassroomSubmissions.push(
      submission({ submissionId: 's1', status: 'uploading' }),
      submission({ submissionId: 's2', ttl: Math.floor(Date.now() / 1000) - 10 }),
      submission({ submissionId: 's3', memberId: 'seat-08' }),
    );
    expect((await join({ joinCode: 'abc235', seatNumber: 7 })).body.startedBefore).toBe(false);
  });

  test('クラスに属さない課題でも、提出があれば true', async () => {
    tables.ClassroomSubmissions.push(submission({ classroomId: 'solo', memberId: 'seat-03' }));
    const res = await join({ joinCode: 'cde234', seatNumber: 3 });
    expect(res.status).toBe(200);
    expect(res.body.startedBefore).toBe(true);
  });

  test('提出を読めなくても参加は成功し、false', async () => {
    tables.ClassroomSubmissions.push(submission());
    mockSend.mockImplementation((cmd: { constructor: { name: string }; input: Row }) => {
      if (cmd.input.TableName === 'ClassroomSubmissions' && cmd.constructor.name === 'QueryCommand'
        && cmd.input.ProjectionExpression === undefined) {
        return Promise.reject(new Error('ProvisionedThroughputExceededException'));
      }
      return fakeSend(cmd);
    });
    const res = await join({ joinCode: 'abc235', seatNumber: 7 });
    expect(res.status).toBe(200);
    expect(res.body.startedBefore).toBe(false);
  });

  test('移る API も startedBefore を返す（戻ってきたときは true、初めては false）', async () => {
    const first = await call('POST', '/classrooms/c1/switch', {
      token: STUDENT, body: { toClassroomId: 'c3' }, pathParameters: { classroomId: 'c1' },
    });
    expect(first.status).toBe(200);
    expect(first.body.startedBefore).toBe(false);

    tables.ClassroomMemberships.push(member('c2', 5, { classSeatId: CSID, sessionToken: 'old' }));
    const back = await call('POST', '/classrooms/c1/switch', {
      token: STUDENT, body: { toClassroomId: 'c2' }, pathParameters: { classroomId: 'c1' },
    });
    expect(back.status).toBe(200);
    expect(back.body.startedBefore).toBe(true);
  });
});

describe('POST /classrooms/{id}/switch', () => {
  const sw = (toClassroomId: unknown, token = STUDENT) => call('POST', '/classrooms/c1/switch', {
    token, body: { toClassroomId }, pathParameters: { classroomId: 'c1' },
  });

  test('同じ席番号・ニックネームで移り、新しい sessionToken を返す。移る前の行は変えない', async () => {
    const res = await sw('c2');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ classroomId: 'c2', seatNumber: 5, memberId: 'seat-05', classSeatId: CSID });
    expect(res.body.sessionToken).toEqual(expect.any(String));
    expect(res.body.sessionToken).not.toBe(STUDENT);
    const row = findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-05' })!;
    expect(row).toMatchObject({ displayName: 'たろう', classSeatId: CSID, sessionToken: res.body.sessionToken });
    expect(findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!.sessionToken).toBe(STUDENT);
  });

  test('同じ classSeatId の行は使い直す（戻ってきたとき）', async () => {
    tables.ClassroomMemberships.push(member('c2', 5, { classSeatId: CSID, sessionToken: 'old', joinedAt: '2026-10-08T00:00:00.000Z' }));
    const res = await sw('c2');
    expect(res.status).toBe(200);
    const row = findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-05' })!;
    expect(row.sessionToken).toBe(res.body.sessionToken);
    expect(row.joinedAt).toBe('2026-10-08T00:00:00.000Z');
  });

  test('kick の tombstone の席には入れる', async () => {
    tables.ClassroomMemberships.push(member('c2', 5, { kicked: true }));
    expect((await sw('c2')).status).toBe(200);
  });

  test('ほかの生徒が座っていれば 409 seat-taken', async () => {
    tables.ClassroomMemberships.push(member('c2', 5, { classSeatId: OTHER_CSID }));
    const res = await sw('c2');
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ reason: 'seat-taken', seatNumber: 5 });
  });

  test('classSeatId の無い行（移ってきた生徒でない）も 409', async () => {
    tables.ClassroomMemberships.push(member('c2', 5));
    expect((await sw('c2')).status).toBe(409);
  });

  test('別のクラス・アーカイブ・無い課題は 404、toClassroomId が無ければ 400', async () => {
    expect((await sw('other')).status).toBe(404);
    expect((await sw('c4')).status).toBe(404);
    expect((await sw('nope')).status).toBe(404);
    expect((await sw(undefined)).status).toBe(400);
  });

  test('席番号が移る先の座席数を超えれば 400', async () => {
    tables.ClassroomMemberships.push(member('c1', 40, { classSeatId: CSID }));
    tables.Classrooms.find(c => c.classroomId === 'c1')!.studentCount = 40;
    expect((await sw('c2', 'tok-c1-40')).status).toBe(400);
  });

  test('パスとセッションの課題が違えば 401', async () => {
    tables.ClassroomMemberships.push(member('c3', 9, { classSeatId: CSID }));
    expect((await sw('c2', 'tok-c3-9')).status).toBe(401);
  });

  test('GSI の遅れで読んだ行がもう別の生徒のものなら 401（その生徒の印で移らない）', async () => {
    // 席を立ったあと、同じ席に別の生徒（印 OTHER_CSID）が座った。GSI にはまだ前のトークンが残る。
    tables.ClassroomMemberships = [
      member('c1', 5, { classSeatId: OTHER_CSID, sessionToken: 'tok-new', displayName: 'はなこ' }),
      member('c1', 5, { classSeatId: CSID, sessionToken: 'tok-stale' }),
    ];
    expect((await sw('c2', 'tok-stale')).status).toBe(401);
    expect(findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-05' })).toBeUndefined();
  });

  test('TTL が切れてまだ消えていない課題へは移れない（404）', async () => {
    tables.Classrooms.find(c => c.classroomId === 'c2')!.ttl = Math.floor(Date.now() / 1000) - 10;
    expect((await sw('c2')).status).toBe(404);
  });

  test('移ったら、前の課題の自分の行に movedAt を書く（移った先の行には書かない）', async () => {
    const res = await sw('c2');
    expect(res.status).toBe(200);
    const prev = findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!;
    expect(prev.movedAt).toEqual(expect.any(String));
    expect(prev.sessionToken).toBe(STUDENT);
    expect(findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-05' })!.movedAt).toBeUndefined();
  });

  test('movedAt はトークンが合い kick されていない行にだけ、条件付きで書く', async () => {
    await sw('c2');
    const update = mockSend.mock.calls.map(([cmd]) => cmd)
      .find(cmd => cmd.constructor.name === 'UpdateCommand' && /movedAt/.test(cmd.input.UpdateExpression));
    expect(update.input).toMatchObject({
      Key: { classroomId: 'c1', memberId: 'seat-05' },
      ConditionExpression: 'sessionToken = :st AND (attribute_not_exists(kicked) OR kicked <> :true)',
    });
    expect(update.input.ExpressionAttributeValues).toMatchObject({ ':st': STUDENT, ':true': true });
  });

  test('movedAt の書き込みが条件で断られても、移動は 200（前の行は変えない）', async () => {
    mockSend.mockImplementation((cmd: { constructor: { name: string }; input: Row }) => {
      if (cmd.constructor.name === 'UpdateCommand' && /movedAt/.test(cmd.input.UpdateExpression)) {
        // そのあいだに同じ席へ別の生徒が座った
        const row = findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!;
        row.sessionToken = 'tok-someone-else';
      }
      return fakeSend(cmd);
    });
    const res = await sw('c2');
    expect(res.status).toBe(200);
    expect(res.body.classroomId).toBe('c2');
    expect(findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!.movedAt).toBeUndefined();
  });

  test('movedAt の書き込みが失敗しても、移動は 200（fail-open）', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSend.mockImplementation((cmd: { constructor: { name: string }; input: Row }) => {
      if (cmd.constructor.name === 'UpdateCommand' && /movedAt/.test(cmd.input.UpdateExpression)) {
        return Promise.reject(Object.assign(new Error('throttled'), { name: 'ProvisionedThroughputExceededException' }));
      }
      return fakeSend(cmd);
    });
    const res = await sw('c2');
    expect(res.status).toBe(200);
    expect(res.body.sessionToken).toEqual(expect.any(String));
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  test('前の課題へ戻ると、戻った先の行の movedAt は消える', async () => {
    const there = await sw('c2');
    expect(there.status).toBe(200);
    const back = await call('POST', '/classrooms/c2/switch', {
      token: there.body.sessionToken, body: { toClassroomId: 'c1' }, pathParameters: { classroomId: 'c2' },
    });
    expect(back.status).toBe(200);
    expect(findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!.movedAt).toBeUndefined();
    expect(findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-05' })!.movedAt).toEqual(expect.any(String));
  });

  test('いまの課題へ「移る」と、いまの行に movedAt を書かない（トークンが新しくなり条件で断られる）', async () => {
    const res = await sw('c1');
    expect(res.status).toBe(200);
    const row = findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!;
    expect(row.sessionToken).toBe(res.body.sessionToken);
    expect(row.movedAt).toBeUndefined();
  });

  test('前の課題の画面が verify-session を呼んでも movedAt は消えない', async () => {
    await sw('c2');
    const verify = await call('POST', '/classrooms/verify-session', { token: STUDENT });
    expect(verify.status).toBe(200);
    expect(findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!.movedAt).toEqual(expect.any(String));
  });

  test('classSeatId の無い自分の行（デプロイ前の参加）なら作って両方に書く', async () => {
    tables.ClassroomMemberships.push(member('c3', 9));
    const res = await call('POST', '/classrooms/c3/switch', {
      token: 'tok-c3-9', body: { toClassroomId: 'c2' }, pathParameters: { classroomId: 'c3' },
    });
    expect(res.status).toBe(200);
    expect(res.body.classSeatId).toMatch(/^[0-9a-f-]{36}$/);
    expect(findRow('ClassroomMemberships', { classroomId: 'c3', memberId: 'seat-09' })!.classSeatId)
      .toBe(res.body.classSeatId);
  });
});

describe('移る先への退室依頼', () => {
  const create = (body: Row) => call('POST', '/classrooms/c1/switch/kick-request', {
    token: STUDENT, body, pathParameters: { classroomId: 'c1' },
  });
  const poll = (requestId: string, toClassroomId = 'c2') =>
    call('GET', `/classrooms/c1/switch/kick-request/${requestId}`, {
      token: STUDENT, pathParameters: { classroomId: 'c1', requestId }, query: { toClassroomId },
    });

  test('移る先の同じ席番号に依頼を作り、見張りで状態が分かる', async () => {
    tables.ClassroomMemberships.push(member('c2', 5, { classSeatId: OTHER_CSID }));
    const res = await create({ toClassroomId: 'c2', reason: 'まちがえた' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ classroomId: 'c2', seatNumber: 5 });
    const req = findRow('ClassroomKickRequests', { classroomId: 'c2', requestId: res.body.requestId })!;
    expect(req).toMatchObject({ seatNumber: 5, reason: 'まちがえた' });

    expect((await poll(res.body.requestId)).body).toEqual({ seatFree: false, requestActive: true });

    // 先生が承認した（席が空いて、依頼が消えた）
    tables.ClassroomMemberships = tables.ClassroomMemberships.filter(r => r.classroomId !== 'c2');
    tables.ClassroomKickRequests = [];
    expect((await poll(res.body.requestId)).body).toEqual({ seatFree: true, requestActive: false });
  });

  test('移る先の席が空いていれば依頼は 404', async () => {
    expect((await create({ toClassroomId: 'c2' })).status).toBe(404);
  });

  test('別のクラスの課題は 404', async () => {
    tables.ClassroomMemberships.push(member('other', 5));
    expect((await create({ toClassroomId: 'other' })).status).toBe(404);
    expect((await poll('r1', 'other')).status).toBe(404);
  });
});

describe('GET /classroom-groups/{groupId}/presence', () => {
  const presence = (token = 'dummy-bypass') => call('GET', '/classroom-groups/g1/presence', {
    token, pathParameters: { groupId: 'g1' },
  });

  test('席番号ごとに、1 時間以内でいちばん新しい課題を返す（ニックネームは返さない）', async () => {
    const now = Date.now();
    tables.ClassroomMemberships = [
      member('c1', 5, { lastActiveAt: new Date(now - 30 * 60 * 1000).toISOString() }),
      member('c2', 5, { lastActiveAt: new Date(now - 5 * 60 * 1000).toISOString() }),
      member('c3', 2, { lastActiveAt: new Date(now - 2 * 60 * 60 * 1000).toISOString() }),
      member('other', 1, { lastActiveAt: new Date(now).toISOString() }),
    ];
    const res = await presence();
    expect(res.status).toBe(200);
    expect(res.body.seats).toEqual([
      { seatNumber: 5, classroomId: 'c2', lastActiveAt: tables.ClassroomMemberships[1].lastActiveAt },
    ]);
    expect(JSON.stringify(res.body)).not.toContain('たろう');
  });

  test('移ったあと、前の課題の画面が verify-session を呼んでも、移った先を返す', async () => {
    const moved = await call('POST', '/classrooms/c1/switch', {
      token: STUDENT, body: { toClassroomId: 'c2' }, pathParameters: { classroomId: 'c1' },
    });
    expect(moved.status).toBe(200);
    await new Promise(resolve => setTimeout(resolve, 5));
    expect((await call('POST', '/classrooms/verify-session', { token: STUDENT })).status).toBe(200);
    const res = await presence();
    expect(res.status).toBe(200);
    expect(res.body.seats).toEqual([expect.objectContaining({ seatNumber: 5, classroomId: 'c2' })]);
  });

  test('管理できないクラスは見られない', async () => {
    tables.ClassroomGroups[0].teacherSub = 'someone-else';
    const res = await presence();
    expect([401, 404]).toContain(res.status);
  });
});

describe('POST /classrooms/verify-session の todayAssignmentId', () => {
  const verify = () => call('POST', '/classrooms/verify-session', { token: STUDENT });

  test('クラスの今日の課題を返し、無効なら null', async () => {
    expect((await verify()).body.todayAssignmentId).toBeNull();
    tables.ClassroomGroups[0].todayAssignmentId = 'c3';
    const res = await verify();
    expect(res.status).toBe(200);
    expect(res.body.todayAssignmentId).toBe('c3');
    tables.ClassroomGroups[0].todayAssignmentId = 'c4';
    expect((await verify()).body.todayAssignmentId).toBeNull();
    tables.ClassroomGroups[0].todayAssignmentId = 'other';
    expect((await verify()).body.todayAssignmentId).toBeNull();
  });
});

describe('POST /classrooms/verify-session の joinCode（#3882）', () => {
  const verify = () => call('POST', '/classrooms/verify-session', { token: STUDENT });

  test('いまの課題の参加コードを返し、作り直したら新しい値を返す', async () => {
    const res = await verify();
    expect(res.status).toBe(200);
    expect(res.body.joinCode).toBe('abc234');
    findRow('Classrooms', { classroomId: 'c1' })!.joinCode = 'xyz789';
    expect((await verify()).body.joinCode).toBe('xyz789');
  });

  test('参加コードの無い課題は null', async () => {
    delete findRow('Classrooms', { classroomId: 'c1' })!.joinCode;
    const res = await verify();
    expect(res.status).toBe(200);
    expect(res.body.joinCode).toBeNull();
  });
});

describe('期限の切れた課題のセッションから（#3876）', () => {
  const PAST = () => Math.floor(Date.now() / 1000) - 10;
  // 席の行の TTL は課題の TTL を上限にする（#3280）ので、課題と一緒に切れる。DynamoDB が消すまでのあいだを再現する。
  const expireC1 = () => {
    tables.Classrooms.find(c => c.classroomId === 'c1')!.ttl = PAST();
    tables.ClassroomMemberships.filter(m => m.classroomId === 'c1').forEach(m => { m.ttl = PAST(); });
  };
  const list = () =>
    call('GET', '/classrooms/c1/class-assignments', { token: STUDENT, pathParameters: { classroomId: 'c1' } });
  const sw = (toClassroomId: unknown) => call('POST', '/classrooms/c1/switch', {
    token: STUDENT, body: { toClassroomId }, pathParameters: { classroomId: 'c1' },
  });

  test('一覧は 200 で、期限内の課題だけを返し、currentExpired: true を付ける', async () => {
    expireC1();
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.groupId).toBe('g1');
    expect(res.body.currentExpired).toBe(true);
    expect(res.body.assignments.map((a: Row) => a.classroomId)).toEqual(['c2', 'c3']);
  });

  test('期限内の課題のセッションでは currentExpired: false', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.currentExpired).toBe(false);
  });

  test('クラスに属さない課題は、期限が切れても空の一覧（currentExpired: true）', async () => {
    tables.Classrooms.find(c => c.classroomId === 'solo')!.ttl = PAST();
    tables.ClassroomMemberships.push(member('solo', 2));
    const res = await call('GET', '/classrooms/solo/class-assignments', {
      token: 'tok-solo-2', pathParameters: { classroomId: 'solo' },
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ groupId: null, assignments: [], currentExpired: true });
  });

  test('アーカイブした課題のセッションは今までどおり 404', async () => {
    tables.Classrooms.find(c => c.classroomId === 'c1')!.status = 'archived';
    tables.Classrooms.find(c => c.classroomId === 'c1')!.ttl = PAST();
    expect((await list()).status).toBe(404);
  });

  test('自分の提出のふりかえり（my-class-submissions）も、残りの回を返す（#5513）', async () => {
    expireC1();
    const res = await call('GET', '/classrooms/c1/my-class-submissions', {
      token: STUDENT, pathParameters: { classroomId: 'c1' },
    });
    expect(res.status).toBe(200);
    expect(res.body.currentExpired).toBe(true);
    expect(res.body.assignments.map((a: Row) => a.classroomId)).toEqual(['c2', 'c3']);
  });

  test('同じクラスの期限内の課題へ移れる', async () => {
    expireC1();
    const res = await sw('c2');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ classroomId: 'c2', seatNumber: 5, classSeatId: CSID });
  });

  test('別のクラス・アーカイブ・期限切れの課題へは移れない（404）', async () => {
    expireC1();
    tables.Classrooms.find(c => c.classroomId === 'c3')!.ttl = PAST();
    expect((await sw('other')).status).toBe(404);
    expect((await sw('c4')).status).toBe(404);
    expect((await sw('c3')).status).toBe(404);
  });

  test('期限切れの課題への提出は断る（404）', async () => {
    expireC1();
    const res = await call('POST', '/classrooms/c1/submissions', {
      token: STUDENT, pathParameters: { classroomId: 'c1' }, body: { projectName: 'p' },
    });
    expect(res.status).toBe(404);
    expect(res.body.error).toContain('no longer active');
    expect(tables.ClassroomSubmissions).toEqual([]);
  });
});

describe('GET /classrooms/{id}/members の movedAt（#4030）', () => {
  const members = () => call('GET', '/classrooms/c1/members', {
    token: 'dummy-bypass', pathParameters: { classroomId: 'c1' },
  });

  test('移った行は movedAt を、そうでない行は null を返す', async () => {
    tables.ClassroomMemberships.push(member('c1', 6, { movedAt: '2026-12-10T09:00:00.000Z' }));
    const res = await members();
    expect(res.status).toBe(200);
    const bySeat = Object.fromEntries(res.body.members.map((m: Row) => [m.memberId, m.movedAt]));
    expect(bySeat).toEqual({ 'seat-05': null, 'seat-06': '2026-12-10T09:00:00.000Z' });
  });
});

describe('参加し直すと movedAt は消える（#4030）', () => {
  test('前の課題の行が kick された席に参加し直すと、新しい行に movedAt は無い', async () => {
    tables.ClassroomMemberships = [member('c1', 5, { classSeatId: CSID, movedAt: '2026-12-10T09:00:00.000Z', kicked: true })];
    const res = await call('POST', '/classrooms/join', { body: { joinCode: 'abc234', seatNumber: 5, displayName: 'じろう' } });
    expect(res.status).toBe(200);
    const row = findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!;
    expect(row.kicked).toBeUndefined();
    expect(row.movedAt).toBeUndefined();
  });
});

describe('参加コードで同じクラスの別の課題に入ると、前の課題の行に movedAt を書く（#4044）', () => {
  const join = (body: Row) => call('POST', '/classrooms/join', { body });
  const moveRows = () => mockSend.mock.calls.map(c => c[0])
    .filter(cmd => cmd.constructor.name === 'UpdateCommand' && /movedAt/.test(cmd.input.UpdateExpression));

  test('同じ classSeatId の前の課題の行に movedAt を書き、トークンは残す（入った先の行には書かない）', async () => {
    const res = await join({ joinCode: 'abc235', seatNumber: 5, classSeatId: CSID });
    expect(res.status).toBe(200);
    const prev = findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!;
    expect(prev.movedAt).toEqual(expect.any(String));
    expect(prev.sessionToken).toBe(STUDENT);
    expect(findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-05' })!.movedAt).toBeUndefined();
  });

  test('席番号が違っても、同じ classSeatId の行に書く', async () => {
    const res = await join({ joinCode: 'abc235', seatNumber: 9, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!.movedAt)
      .toEqual(expect.any(String));
  });

  test('movedAt はトークンが合い kick されていない行にだけ、条件付きで書く', async () => {
    await join({ joinCode: 'abc235', seatNumber: 5, classSeatId: CSID });
    const updates = moveRows();
    expect(updates).toHaveLength(1);
    expect(updates[0].input.Key).toEqual({ classroomId: 'c1', memberId: 'seat-05' });
    expect(updates[0].input.ConditionExpression).toContain('sessionToken = :st');
    expect(updates[0].input.ExpressionAttributeValues[':st']).toBe(STUDENT);
  });

  test('別の classSeatId・kick された行・印の済んだ行・別のクラスの行には書かない', async () => {
    tables.ClassroomMemberships = [
      member('c1', 5, { classSeatId: OTHER_CSID }),
      member('c3', 6, { classSeatId: CSID, kicked: true }),
      member('c3', 7, { classSeatId: CSID, movedAt: '2026-12-10T09:00:00.000Z' }),
      member('other', 5, { classSeatId: CSID }),
    ];
    const res = await join({ joinCode: 'abc235', seatNumber: 5, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(moveRows()).toHaveLength(0);
    expect(findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!.movedAt).toBeUndefined();
    expect(findRow('ClassroomMemberships', { classroomId: 'other', memberId: 'seat-05' })!.movedAt).toBeUndefined();
  });

  test('生きていない課題（アーカイブ・TTL 切れ）の行には書かない', async () => {
    tables.Classrooms.push(classroom('c5', { joinCode: 'abc238', ttl: Math.floor(Date.now() / 1000) - 60 }));
    tables.ClassroomMemberships = [
      member('c4', 5, { classSeatId: CSID }),
      member('c5', 5, { classSeatId: CSID }),
    ];
    const res = await join({ joinCode: 'abc235', seatNumber: 5, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(moveRows()).toHaveLength(0);
  });

  test('classSeatId を送らない（新しく作った）参加では、前の行を探さない', async () => {
    const res = await join({ joinCode: 'abc235', seatNumber: 5 });
    expect(res.status).toBe(200);
    const memberQueries = mockSend.mock.calls.map(c => c[0]).filter(cmd => cmd.constructor.name === 'QueryCommand'
      && cmd.input.TableName === 'ClassroomMemberships' && !cmd.input.IndexName);
    expect(memberQueries).toHaveLength(0);
    expect(findRow('ClassroomMemberships', { classroomId: 'c1', memberId: 'seat-05' })!.movedAt).toBeUndefined();
  });

  test('前の行を探す読み込みが失敗しても、参加は 200（fail-open）', async () => {
    mockSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === 'QueryCommand' && cmd.input.TableName === 'ClassroomMemberships'
        && !cmd.input.IndexName) {
        return Promise.reject(new Error('throttled'));
      }
      return fakeSend(cmd);
    });
    const res = await join({ joinCode: 'abc235', seatNumber: 5, classSeatId: CSID });
    expect(res.status).toBe(200);
    expect(findRow('ClassroomMemberships', { classroomId: 'c2', memberId: 'seat-05' })).toBeDefined();
  });

  test('movedAt の書き込みが失敗しても、参加は 200（fail-open）', async () => {
    mockSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === 'UpdateCommand' && /movedAt/.test(cmd.input.UpdateExpression)) {
        return Promise.reject(new Error('throttled'));
      }
      return fakeSend(cmd);
    });
    const res = await join({ joinCode: 'abc235', seatNumber: 5, classSeatId: CSID });
    expect(res.status).toBe(200);
  });

  test('入ったあと、前の課題の画面が verify-session を呼んでも、presence は入った先を返す', async () => {
    expect((await join({ joinCode: 'abc235', seatNumber: 5, classSeatId: CSID })).status).toBe(200);
    await new Promise(resolve => setTimeout(resolve, 5));
    expect((await call('POST', '/classrooms/verify-session', { token: STUDENT })).status).toBe(200);
    const res = await call('GET', '/classroom-groups/g1/presence', {
      token: 'dummy-bypass', pathParameters: { groupId: 'g1' },
    });
    expect(res.status).toBe(200);
    expect(res.body.seats).toEqual([expect.objectContaining({ seatNumber: 5, classroomId: 'c2' })]);
  });
});
