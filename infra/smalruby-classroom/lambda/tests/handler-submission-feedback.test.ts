import { applyUpdate, conditionFailed, meetsCondition } from './helpers/dynamo-expression';

/**
 * 返却の「もう一度」の印・出し直す前のコメント・返却と出し直しが重なったときの守り（issue #5513）。
 *
 * 1. 返却に任意の `resubmitRequested` を付けられる。付けない返却は false と同じ。
 * 2. 出し直すと、前の返却のコメントを新しい提出の `previousTeacherComment` に残す（`teacherComment` には写さない）。
 *    確定の API（confirm）と、確定を使わない古い画面の両方で同じ。
 * 3. 出し直しで消えた行を返却しても、行を作り直さず 409（`submissionReplaced`）にする。
 */

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mockSend }) } };
});
jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(async () => 'https://signed.example/x'),
}));
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  return { ...actual, S3Client: jest.fn(() => ({ send: jest.fn(async () => ({})) })) };
});

type Row = Record<string, any>;

const DEV_TOKEN = 'dummy-bypass';
const STUDENT = 'tok-1';
const FUTURE = () => Math.floor(Date.now() / 1000) + 3600;
const KEYS: Record<string, string[]> = {
  Classrooms: ['classroomId'],
  ClassroomMemberships: ['classroomId', 'memberId'],
  ClassroomSubmissions: ['classroomId', 'submissionId'],
};

let tables: Record<string, Row[]>;
/** GSI がまだ古い行を返している提出（submissionId → GSI に見える行）。 */
let staleGsi: Map<string, Row>;
/** 書きこみの直前に 1 回だけ割りこむ（ほかの要求が先に書いた、を再現する）。 */
let interrupt: ((name: string, input: Row) => boolean) | null;
let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;

const fakeSend = async (cmd: { constructor: { name: string }; input: Row }): Promise<Row> => {
  const { name } = cmd.constructor;
  const { input } = cmd;
  const table = input.TableName as string;
  const values = input.ExpressionAttributeValues || {};
  tables[table] = tables[table] || [];
  if (interrupt && interrupt(name, input)) interrupt = null;
  const find = (key: Row) => tables[table].find(r => (KEYS[table] || Object.keys(key)).every(k => r[k] === key[k]));

  if (name === 'GetCommand') {
    const row = find(input.Key);
    return { Item: row && { ...row } };
  }
  if (name === 'QueryCommand') {
    const by: Row = { ':st': 'sessionToken', ':cid': 'classroomId', ':mid': 'memberId' };
    let rows = tables[table].filter(r => Object.keys(by).every(k => values[k] === undefined || r[by[k]] === values[k]));
    if (input.IndexName === 'classroomId-memberId-index') rows = rows.map(r => staleGsi.get(r.submissionId) || r);
    const contains = /^contains\((\w+), (:\w+)\)$/.exec(input.FilterExpression || '');
    if (contains) rows = rows.filter(r => (r[contains[1]] || []).includes(values[contains[2]]));
    return { Items: rows.map(r => ({ ...r })), Count: rows.length };
  }
  if (name === 'PutCommand') {
    tables[table] = tables[table].filter(r => r !== find(input.Item)).concat({ ...input.Item });
    return {};
  }
  if (name === 'DeleteCommand') {
    const row = find(input.Key);
    if (!meetsCondition(input, row)) throw conditionFailed();
    tables[table] = tables[table].filter(r => r !== row);
    return input.ReturnValues === 'ALL_OLD' && row ? { Attributes: row } : {};
  }
  if (name === 'UpdateCommand' && table === 'Classrooms') {
    const row = find(input.Key)!;
    if (row.unreturnedCount + values[':d'] < 0) throw conditionFailed();
    row.unreturnedCount += values[':d'];
    return {};
  }
  if (name === 'UpdateCommand' && table === 'ClassroomSubmissions') {
    const row = find(input.Key);
    if (!meetsCondition(input, row)) throw conditionFailed();
    // 実 DynamoDB と同じく、条件の無い Update は行が無ければ作る。
    const next = applyUpdate(input, row || { ...input.Key });
    tables[table] = tables[table].filter(r => r !== row).concat(next);
    if (input.ReturnValues === 'ALL_NEW') return { Attributes: next };
    return input.ReturnValues === 'UPDATED_OLD' && row ? { Attributes: { status: row.status } } : {};
  }
  return {};
};

const seat = (n: number): Row => ({
  classroomId: 'c1', memberId: `seat-0${n}`, role: 'student', sessionToken: `tok-${n}`,
  joinedAt: '2026-12-10T00:00:00.000Z', lastActiveAt: new Date().toISOString(), ttl: FUTURE(),
});

beforeEach(() => {
  jest.resetModules();
  process.env.STAGE = 'stg';
  process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
  tables = {
    Classrooms: [{
      classroomId: 'c1', status: 'active', teacherSub: 'dev-test-teacher', assignmentName: '第1回',
      joinCode: 'abcdef', studentCount: 30, unreturnedCount: 0, peerView: 'always', ttl: FUTURE(),
    }],
    ClassroomMemberships: [seat(1), seat(2)],
    ClassroomSubmissions: [],
  };
  staleGsi = new Map();
  interrupt = null;
  mockSend.mockReset();
  mockSend.mockImplementation(fakeSend);
  handler = require('../handler').handler;
});

const call = async (method: string, path: string, token: string, body?: Row) => {
  const parts = path.split('/');
  const res = await handler({
    requestContext: { http: { method, path, sourceIp: '10.0.9.1' } },
    headers: { origin: 'http://localhost:8601', authorization: `Bearer ${token}` },
    pathParameters: { classroomId: parts[2], submissionId: parts[4] },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};

const rowOf = (id: string) => tables.ClassroomSubmissions.find(r => r.submissionId === id);
const count = () => tables.Classrooms[0].unreturnedCount;
const patch = (id: string, body: Row) => call('PATCH', `/classrooms/c1/submissions/${id}`, DEV_TOKEN, body);
const giveBack = async (id: string, body: Row = {}) => {
  const res = await patch(id, { status: 'returned', ...body });
  expect(res.status).toBe(200);
};
/** 時計が進まないうちに次の提出を作ると、どちらが新しいか決まらないので 1 ms あける。 */
const tick = () => new Promise(resolve => { setTimeout(resolve, 2); });

const createLegacy = async (token = STUDENT) => {
  await tick();
  const res = await call('POST', '/classrooms/c1/submissions', token, { projectName: 'p' });
  expect(res.status).toBe(201);
  return res.body.submissionId as string;
};
const createPending = async (token = STUDENT) => {
  await tick();
  const res = await call('POST', '/classrooms/c1/submissions', token, { projectName: 'p', confirm: true });
  expect(res.status).toBe(201);
  return res.body.submissionId as string;
};
const complete = async (id: string, token = STUDENT) => {
  await tick();
  return call('POST', `/classrooms/c1/submissions/${id}/complete`, token);
};
const createConfirmed = async (token = STUDENT) => {
  const id = await createPending(token);
  expect((await complete(id, token)).status).toBe(200);
  return id;
};
const listed = async () => {
  const res = await call('GET', '/classrooms/c1/submissions', DEV_TOKEN);
  expect(res.status).toBe(200);
  return res.body.submissions as Row[];
};

describe('返却の「もう一度」の印 resubmitRequested (issue #5513)', () => {
  test('印を付けて返却すると、先生の一覧とセッションの確かめに出る', async () => {
    const id = await createConfirmed();
    const res = await patch(id, { status: 'returned', teacherComment: '直そう', resubmitRequested: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ submissionId: id, status: 'returned', resubmitRequested: true });
    expect((await listed())[0]).toMatchObject({ resubmitRequested: true, previousTeacherComment: null });
    const verify = await call('POST', '/classrooms/verify-session', STUDENT);
    expect(verify.body.submission).toMatchObject({
      status: 'returned', teacherComment: '直そう', resubmitRequested: true, previousTeacherComment: null,
    });
  });

  test('印を送らない返却（いまの画面）と、前からある返却は false', async () => {
    const id = await createConfirmed();
    await giveBack(id, { teacherComment: 'よい' });
    expect((await listed())[0].resubmitRequested).toBe(false);
    delete rowOf(id)!.resubmitRequested;
    expect((await listed())[0].resubmitRequested).toBe(false);
  });

  test('返却したあとも印とコメントを変えられる。コメントだけの更新は印を変えず、印なしの返却のやり直しは false に戻す', async () => {
    const id = await createConfirmed();
    await giveBack(id);
    expect((await patch(id, { resubmitRequested: true })).status).toBe(200);
    expect((await patch(id, { teacherComment: '書き直した' })).status).toBe(200);
    expect((await listed())[0]).toMatchObject({ resubmitRequested: true, teacherComment: '書き直した' });
    await giveBack(id);
    expect((await listed())[0].resubmitRequested).toBe(false);
    expect(count()).toBe(0);
  });

  test('返却していない提出に印だけは付けられない（400）。真偽値でなければ 400', async () => {
    const id = await createConfirmed();
    expect((await patch(id, { resubmitRequested: true })).status).toBe(400);
    expect((await patch(id, { resubmitRequested: true, teacherComment: 'x' })).status).toBe(400);
    expect((await patch(id, { status: 'returned', resubmitRequested: 'yes' })).status).toBe(400);
    expect(rowOf(id)).not.toHaveProperty('resubmitRequested');
    expect(rowOf(id)!.status).toBe('submitted');
  });
});

describe.each([
  ['確定の API', createConfirmed],
  ['確定を使わない古い画面', createLegacy],
])('出し直しても前のコメントを残す — %s (issue #5328)', (_name, submit) => {
  test('返却済みのコメントは previousTeacherComment に写し、teacherComment と印は付かない', async () => {
    const first = await submit();
    await giveBack(first, { teacherComment: '音を足そう', resubmitRequested: true });
    const second = await submit();
    expect(rowOf(first)).toBeUndefined();
    expect(rowOf(second)).toMatchObject({ status: 'submitted', previousTeacherComment: '音を足そう' });
    expect(rowOf(second)).not.toHaveProperty('teacherComment');
    expect(rowOf(second)).not.toHaveProperty('resubmitRequested');
    expect(await listed()).toEqual([expect.objectContaining({
      submissionId: second, status: 'submitted', teacherComment: null,
      previousTeacherComment: '音を足そう', resubmitRequested: false,
    })]);
    const verify = await call('POST', '/classrooms/verify-session', STUDENT);
    expect(verify.body.submission).toMatchObject({
      status: 'submitted', teacherComment: null, previousTeacherComment: '音を足そう', resubmitRequested: false,
    });
    expect(count()).toBe(1);
  });

  test('コメントなしの返却・未返却の出し直しは、その行が持っていた前のコメントを引き継ぐ', async () => {
    const first = await submit();
    await giveBack(first, { teacherComment: '1 回目' });
    const second = await submit();
    const third = await submit(); // 2 回目は未返却のまま
    expect(rowOf(second)).toBeUndefined();
    expect(rowOf(third)!.previousTeacherComment).toBe('1 回目');
    await giveBack(third, { teacherComment: '' });
    const fourth = await submit(); // 3 回目はコメントなしで返却
    expect(rowOf(fourth)!.previousTeacherComment).toBe('1 回目');
    await giveBack(fourth, { teacherComment: '4 回目' });
    const fifth = await submit();
    expect(rowOf(fifth)!.previousTeacherComment).toBe('4 回目');
  });

  test('返却していない提出に書いてあったコメントは写さない。はじめての提出には付かない', async () => {
    const first = await submit();
    expect(rowOf(first)).not.toHaveProperty('previousTeacherComment');
    expect((await patch(first, { teacherComment: '書きかけ' })).status).toBe(200);
    const second = await submit();
    expect(rowOf(second)).not.toHaveProperty('previousTeacherComment');
  });

  test('GSI が返却の前の行を返しても、消す瞬間の内容のコメントを写す', async () => {
    const first = await submit();
    staleGsi.set(first, { ...rowOf(first)! });
    await giveBack(first, { teacherComment: '返したばかり' });
    const second = await submit();
    expect(rowOf(first)).toBeUndefined();
    expect(rowOf(second)!.previousTeacherComment).toBe('返したばかり');
    expect(count()).toBe(1);
  });

  test('前の行を消す直前の返却・見せない設定も、新しい提出に写す', async () => {
    const first = await submit();
    interrupt = (name, input) => {
      if (name !== 'DeleteCommand' || input.Key.submissionId !== first) return false;
      Object.assign(rowOf(first)!, { status: 'returned', teacherComment: '間に合った', hiddenFromPeers: true });
      tables.Classrooms[0].unreturnedCount -= 1;
      return true;
    };
    const second = await submit();
    expect(interrupt).toBeNull();
    expect(rowOf(first)).toBeUndefined();
    expect(rowOf(second)).toMatchObject({ previousTeacherComment: '間に合った', hiddenFromPeers: true });
    expect(count()).toBe(1);
  });

  test('前の行を消すときには、新しい行にもうコメントがある（途中で失敗しても両方からは消えない）', async () => {
    const first = await submit();
    staleGsi.set(first, { ...rowOf(first)! });
    await giveBack(first, { teacherComment: '消さないで' });
    const seen: unknown[] = [];
    mockSend.mockImplementation(async (cmd) => {
      const before = cmd.constructor.name === 'DeleteCommand' && rowOf(first);
      const result = await fakeSend(cmd);
      if (before && !rowOf(first)) {
        seen.push(tables.ClassroomSubmissions.map(r => r.previousTeacherComment));
      }
      return result;
    });
    await submit();
    expect(seen).toEqual([['消さないで']]);
  });

  test('ほかの席の提出のコメントは写さない', async () => {
    const other = await submit('tok-2');
    await giveBack(other, { teacherComment: '席 2 へ' });
    const mine = await submit();
    expect(rowOf(mine)).not.toHaveProperty('previousTeacherComment');
    expect(rowOf(other)).toBeDefined();
  });
});

describe('送っている途中の返却 (issue #5513)', () => {
  test('作成のあと確定までに返却したコメントは、「前のコメント」になる', async () => {
    const first = await createConfirmed();
    const second = await createPending();
    await giveBack(first, { teacherComment: '途中で返した' });
    expect((await complete(second)).status).toBe(200);
    expect(rowOf(second)!.previousTeacherComment).toBe('途中で返した');
    expect(count()).toBe(1);
  });

  test('ほかの生徒の一覧に、前のコメントと印は出ない', async () => {
    const first = await createConfirmed();
    await giveBack(first, { teacherComment: '見せない文', resubmitRequested: true });
    await createConfirmed();
    const res = await call('GET', '/classrooms/c1/peer-submissions', 'tok-2');
    expect(res.status).toBe(200);
    expect(res.body.submissions).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toContain('見せない文');
    expect(JSON.stringify(res.body)).not.toContain('resubmitRequested');
  });
});

describe('返却と出し直しが重なったとき (issue #5513)', () => {
  test('読んだあとに出し直しで行が消えたら、行を作り直さず 409 submissionReplaced。数もずれない', async () => {
    const first = await createConfirmed();
    interrupt = (name, input) => {
      if (name !== 'UpdateCommand' || input.TableName !== 'ClassroomSubmissions') return false;
      tables.ClassroomSubmissions = [{ ...rowOf(first)!, submissionId: 'next' }];
      return true;
    };
    const res = await patch(first, { status: 'returned', teacherComment: '届かない' });
    expect(res.status).toBe(409);
    // 公開中の画面が訳せる文のまま返す（知らない文は、英語のまま先生に見える）
    expect(res.body).toEqual({ error: 'Submission not found', reason: 'submissionReplaced' });
    expect(rowOf(first)).toBeUndefined();
    expect(tables.ClassroomSubmissions).toHaveLength(1);
    expect(count()).toBe(1);
  });

  test.each([['確定の API', createConfirmed], ['古い画面', createLegacy]])(
    'もう出し直しで置きかわっていた提出の返却も、同じ理由の 409（何回前のものでも）— %s', async (_name, submit) => {
      const first = await submit();
      const second = await submit();
      const third = await submit();
      for (const id of [first, second]) {
        const res = await patch(id, { status: 'returned', teacherComment: '古い画面から' });
        expect(res.status).toBe(409);
        expect(res.body.reason).toBe('submissionReplaced');
      }
      expect(tables.ClassroomSubmissions.map(r => r.submissionId)).toEqual([third]);
      expect(rowOf(third)!.status).toBe('submitted');
      expect(count()).toBe(1);
    });

  test('はじめから無い提出は、いままでどおり 400', async () => {
    await createConfirmed();
    const res = await patch('nope', { status: 'returned' });
    expect(res.status).toBe(400);
    expect(res.body).not.toHaveProperty('reason');
  });

  test('置きかえた提出の id は、応答に出さない', async () => {
    const first = await createConfirmed();
    await createConfirmed();
    const verify = await call('POST', '/classrooms/verify-session', STUDENT);
    expect(JSON.stringify([await listed(), verify.body])).not.toContain(first);
  });
});
