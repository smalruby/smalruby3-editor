import { applyUpdate, meetsCondition } from './helpers/dynamo-expression';

/**
 * 作品のアップロードが済んでから提出を確定する（issue #2854）。
 *
 * 新しい GUI は `confirm: true` で提出を作り、作品を S3 に上げてから
 * `POST /classrooms/{id}/submissions/{submissionId}/complete` で確定する。守る性質:
 *
 * 1. `confirm` 付きの提出は、確定するまで `uploading` で、前の提出も消えない。
 * 2. 確定は S3 に project.sb3 があるときだけ。無ければ 409 で、記録は `uploading` のまま。
 * 3. 確定すると `submitted` になり、前の提出（記録とファイル）を消し、未返却の数を今と同じ規則で動かす。
 * 4. `uploading` の記録は、先生の一覧・メンバー一覧・ほかの生徒の一覧・続きから・セッションの確認に出ない。
 * 5. 確定されずに残った `uploading` は、次の提出の作成でファイルごと消す。
 * 6. `confirm` を送らない古い GUI の提出は、今と同じ動き。
 * 7. 確定できるのは自分の提出だけ。
 */

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return {
    ...actual,
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
  };
});
jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(async () => 'https://signed.example/x'),
}));
/** S3 にあるオブジェクトのキー（presigned URL での PUT は、テストが手で足す）。 */
const mockObjects = new Set<string>();
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  const send = jest.fn(async (cmd: { constructor: { name: string }; input: Record<string, any> }) => {
    const name = cmd.constructor.name;
    if (name === 'HeadObjectCommand') {
      if (mockObjects.has(cmd.input.Key)) return { ContentLength: 100 };
      throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
    }
    if (name === 'DeleteObjectCommand') {
      mockObjects.delete(cmd.input.Key);
      return {};
    }
    return {};
  });
  return { ...actual, S3Client: jest.fn(() => ({ send })) };
});

const DEV_TOKEN = 'test-dev-bypass';
type Row = Record<string, any>;

const conditionFailed = () => Object.assign(new Error('The conditional request failed'), {
  name: 'ConditionalCheckFailedException',
});

/**
 * 課題・メンバー・提出の表を手元で持つ。ReturnValues（ALL_OLD / UPDATED_OLD）と
 * 条件付き書き込みは実 DynamoDB と同じ意味で返す。
 */
const useTables = (
  classroomOverrides: Row = {},
  opts: { failCounter?: boolean; beforeSubmissionUpdate?: (subs: Map<string, Row>) => void } = {},
) => {
  const classrooms = new Map<string, Row>();
  const members = new Map<string, Row>();
  const subs = new Map<string, Row>();
  /** GSI がまだ古い行を返している提出（submissionId → GSI に見える行）。 */
  const staleGsi = new Map<string, Row>();
  const keyOf = (k: Row) => `${k.classroomId}|${k.memberId}`;

  mockSend.mockImplementation((cmd: { constructor: { name: string }; input: Record<string, any> }) => {
    const name = cmd.constructor.name;
    const input = cmd.input;
    const values = input.ExpressionAttributeValues || {};

    if (input.TableName === 'Classrooms') {
      if (name === 'PutCommand') {
        classrooms.set(input.Item.classroomId, { ...input.Item, ...classroomOverrides });
        return Promise.resolve({});
      }
      if (name === 'GetCommand') return Promise.resolve({ Item: classrooms.get(input.Key.classroomId) });
      if (name === 'QueryCommand') {
        const rows = [...classrooms.values()];
        if (input.IndexName === 'joinCode-index') return Promise.resolve({ Items: rows.filter(r => r.joinCode === values[':jc']) });
        if (input.IndexName === 'teacherSub-index') return Promise.resolve({ Items: rows.filter(r => r.teacherSub === values[':ts']) });
        return Promise.resolve({ Items: [] });
      }
      if (name === 'UpdateCommand' && input.ExpressionAttributeNames?.['#u'] === 'unreturnedCount') {
        if (opts.failCounter) return Promise.reject(new Error('ProvisionedThroughputExceededException'));
        const row = classrooms.get(input.Key.classroomId);
        if (!row || typeof row.unreturnedCount !== 'number') return Promise.reject(conditionFailed());
        if (values[':abs'] !== undefined && row.unreturnedCount < values[':abs']) return Promise.reject(conditionFailed());
        row.unreturnedCount += values[':d'];
        return Promise.resolve({});
      }
      return Promise.resolve({});
    }

    if (input.TableName === 'ClassroomMemberships') {
      if (name === 'PutCommand') {
        const existing = members.get(keyOf(input.Item));
        if (input.ConditionExpression && existing && existing.kicked !== true) return Promise.reject(conditionFailed());
        members.set(keyOf(input.Item), { ...input.Item });
        return Promise.resolve({});
      }
      if (name === 'UpdateCommand' && String(input.UpdateExpression).includes('kicked = :true')) {
        const existing = members.get(keyOf(input.Key));
        if (!existing) return Promise.reject(conditionFailed());
        const old = { ...existing };
        Object.assign(existing, { kicked: true, ttl: values[':ttl'] });
        return Promise.resolve({ Attributes: input.ReturnValues === 'ALL_OLD' ? old : { ...existing } });
      }
      if (name === 'DeleteCommand') {
        const old = members.get(keyOf(input.Key));
        members.delete(keyOf(input.Key));
        return Promise.resolve(input.ReturnValues === 'ALL_OLD' && old ? { Attributes: old } : {});
      }
      if (name === 'GetCommand') return Promise.resolve({ Item: members.get(keyOf(input.Key)) });
      if (name === 'QueryCommand') {
        if (input.IndexName === 'sessionToken-index') {
          return Promise.resolve({ Items: [...members.values()].filter(m => m.sessionToken === values[':st']).slice(0, 1) });
        }
        return Promise.resolve({ Items: [...members.values()].filter(m => m.classroomId === values[':cid']) });
      }
      return Promise.resolve({});
    }

    if (input.TableName === 'ClassroomSubmissions') {
      if (name === 'PutCommand') {
        subs.set(input.Item.submissionId, { ...input.Item });
        return Promise.resolve({});
      }
      if (name === 'DeleteCommand') {
        const old = subs.get(input.Key.submissionId);
        if (!meetsCondition(input, old)) return Promise.reject(conditionFailed());
        subs.delete(input.Key.submissionId);
        return Promise.resolve(input.ReturnValues === 'ALL_OLD' && old ? { Attributes: old } : {});
      }
      if (name === 'GetCommand') return Promise.resolve({ Item: subs.get(input.Key.submissionId) });
      if (name === 'UpdateCommand') {
        opts.beforeSubmissionUpdate?.(subs);
        const existing = subs.get(input.Key.submissionId);
        if (!meetsCondition(input, existing)) return Promise.reject(conditionFailed());
        // 実 DynamoDB と同じく、条件の無い Update は行が無ければ作る。
        // そのとき UPDATED_OLD は Attributes を返さない。
        const row = applyUpdate(input, existing || { ...input.Key });
        subs.set(input.Key.submissionId, row);
        if (input.ReturnValues === 'ALL_NEW') return Promise.resolve({ Attributes: { ...row } });
        return Promise.resolve(input.ReturnValues === 'UPDATED_OLD' && existing
          ? { Attributes: { status: existing.status } } : {});
      }
      if (name === 'QueryCommand') {
        let rows = [...subs.values()].map(s => staleGsi.get(s.submissionId) || s)
          .filter(s => s.classroomId === values[':cid']);
        if (values[':mid'] !== undefined) rows = rows.filter(s => s.memberId === values[':mid']);
        // GSI の同じキーの並びは決まっていないので、Limit を付けた読み取りが
        // 前の提出を取りこぼすことを再現する（新しい行を先に返す）。
        rows = rows.reverse();
        if (typeof input.Limit === 'number') rows = rows.slice(0, input.Limit);
        return Promise.resolve({ Items: rows });
      }
      return Promise.resolve({});
    }

    if (name === 'QueryCommand') return Promise.resolve({ Items: [] });
    return Promise.resolve({});
  });
  return { classrooms, members, subs, staleGsi };
};

let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;

beforeEach(() => {
  jest.resetModules();
  process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
  process.env.STAGE = 'stg';
  mockSend.mockReset();
  handler = require('../handler').handler;
});

let ipCounter = 0;
const call = async (
  method: string, path: string,
  opts: { body?: Row; token?: string; pathParameters?: Row } = {},
) => {
  ipCounter += 1;
  const res = await handler({
    requestContext: { http: { method, path, sourceIp: `10.0.3.${ipCounter % 250}` } },
    headers: {
      origin: 'http://localhost:8601',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    pathParameters: opts.pathParameters || {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};

const createClassroom = async () => {
  const res = await call('POST', '/classrooms', {
    token: DEV_TOKEN,
    body: { className: '2年1組', assignmentName: '第1回', studentCount: 30 },
  });
  expect(res.status).toBe(201);
  return res.body as Row;
};

const join = async (joinCode: string, seatNumber: number) => {
  const res = await call('POST', '/classrooms/join', { body: { joinCode, seatNumber, nickname: `n${seatNumber}` } });
  expect(res.status).toBe(200);
  return res.body.sessionToken as string;
};



const create = async (classroomId: string, token: string, body: Row = { projectName: 'p', confirm: true }) => {
  const res = await call('POST', `/classrooms/${classroomId}/submissions`, {
    token, pathParameters: { classroomId }, body,
  });
  expect(res.status).toBe(201);
  return res.body as Row;
};

/** presigned URL での作品のアップロードを済ませたことにする。 */
const upload = (classroomId: string, submissionId: string) => {
  mockObjects.add(`${classroomId}/${submissionId}/project.sb3`);
  mockObjects.add(`${classroomId}/${submissionId}/thumbnail.png`);
};

const complete = (classroomId: string, submissionId: string, token: string) =>
  call('POST', `/classrooms/${classroomId}/submissions/${submissionId}/complete`, {
    token, pathParameters: { classroomId, submissionId },
  });

/** 確定まで済ませた提出（新しい GUI の流れ）。 */
const submitConfirmed = async (classroomId: string, token: string) => {
  const created = await create(classroomId, token);
  upload(classroomId, created.submissionId);
  const res = await complete(classroomId, created.submissionId, token);
  expect(res.status).toBe(200);
  return created.submissionId as string;
};

const giveBack = async (classroomId: string, submissionId: string) => {
  const res = await call('PATCH', `/classrooms/${classroomId}/submissions/${submissionId}`, {
    token: DEV_TOKEN, pathParameters: { classroomId, submissionId }, body: { status: 'returned' },
  });
  expect(res.status).toBe(200);
};

const teacherList = async (classroomId: string) => {
  const res = await call('GET', `/classrooms/${classroomId}/submissions`, {
    token: DEV_TOKEN, pathParameters: { classroomId },
  });
  expect(res.status).toBe(200);
  return res.body.submissions as Row[];
};

beforeEach(() => {
  mockObjects.clear();
});

describe('confirm 付きの提出の作成 (issue #2854)', () => {
  test('uploading で書き、前の提出の記録もファイルも消さず、未返却の数も動かさない', async () => {
    const { classrooms, subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);

    const second = await create(c.classroomId, s1);
    expect(subs.get(second.submissionId)!.status).toBe('uploading');
    expect(subs.get(first)!.status).toBe('submitted');
    expect(mockObjects.has(`${c.classroomId}/${first}/project.sb3`)).toBe(true);
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);
    expect(second).toMatchObject({ uploadUrl: expect.any(String), thumbnailUploadUrl: expect.any(String) });
  });

  test('はじめての提出も、確定するまで未返却の数を動かさない', async () => {
    const { classrooms } = useTables();
    const c = await createClassroom();
    await create(c.classroomId, await join(c.joinCode, 1));
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(0);
  });

  test('確定されずに残った uploading は、次の提出の作成でファイルごと消す', async () => {
    const { subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    const stale = await create(c.classroomId, s1);
    mockObjects.add(`${c.classroomId}/${stale.submissionId}/thumbnail.png`);

    const next = await create(c.classroomId, s1);
    expect(subs.has(stale.submissionId)).toBe(false);
    expect(mockObjects.has(`${c.classroomId}/${stale.submissionId}/thumbnail.png`)).toBe(false);
    expect(subs.get(first)!.status).toBe('submitted');
    expect(subs.get(next.submissionId)!.status).toBe('uploading');
  });

  test('先生が「ほかの生徒に見せない」にした設定は、確定した提出に引き継ぐ', async () => {
    const { subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    subs.get(first)!.hiddenFromPeers = true;
    const second = await submitConfirmed(c.classroomId, s1);
    expect(subs.get(second)!.hiddenFromPeers).toBe(true);
  });

  test('作成のあと確定までに先生が「見せない」にしても、確定した提出に引き継ぐ', async () => {
    const { subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    const second = await create(c.classroomId, s1);
    subs.get(first)!.hiddenFromPeers = true;
    upload(c.classroomId, second.submissionId);
    const res = await complete(c.classroomId, second.submissionId, s1);
    expect(res.status).toBe(200);
    expect(subs.has(first)).toBe(false);
    expect(subs.get(second.submissionId)!.hiddenFromPeers).toBe(true);
  });

  test('GSI の読み取りが古く uploading に見えても、確定済みになった提出は作成で消さない', async () => {
    const { subs, staleGsi } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    // 確定の直後で、GSI にはまだ uploading のまま見えている。
    staleGsi.set(first, { ...subs.get(first)!, status: 'uploading' });

    await create(c.classroomId, s1);
    expect(subs.get(first)!.status).toBe('submitted');
    expect(mockObjects.has(`${c.classroomId}/${first}/project.sb3`)).toBe(true);
  });
});

describe('POST /classrooms/{id}/submissions/{submissionId}/complete (issue #2854)', () => {
  test('S3 に作品があれば submitted にし、前の提出の記録とファイルを消す', async () => {
    const { classrooms, subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);

    const second = await create(c.classroomId, s1);
    upload(c.classroomId, second.submissionId);
    const res = await complete(c.classroomId, second.submissionId, s1);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ submissionId: second.submissionId, status: 'submitted' });
    expect(subs.get(second.submissionId)!.status).toBe('submitted');
    expect(subs.get(second.submissionId)!.submittedAt).toBe(res.body.submittedAt);
    expect(subs.has(first)).toBe(false);
    expect(mockObjects.has(`${c.classroomId}/${first}/project.sb3`)).toBe(false);
    // 未返却の前の提出を置きかえたので、数は 1 のまま
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);
  });

  test('はじめての提出の確定で、未返却の数が +1。返却済みへの出し直しの確定でも +1', async () => {
    const { classrooms } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);

    await giveBack(c.classroomId, first);
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(0);
    await submitConfirmed(c.classroomId, s1);
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);
  });

  test('S3 に作品が無ければ 409。記録は uploading のままで、前の提出も残る', async () => {
    const { classrooms, subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);

    const second = await create(c.classroomId, s1);
    const res = await complete(c.classroomId, second.submissionId, s1);
    expect(res.status).toBe(409);
    expect(subs.get(second.submissionId)!.status).toBe('uploading');
    expect(subs.get(first)!.status).toBe('submitted');
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);
  });

  test('もう一度確定しても 200 で、数は 2 回動かさない', async () => {
    const { classrooms } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const created = await create(c.classroomId, s1);
    upload(c.classroomId, created.submissionId);
    expect((await complete(c.classroomId, created.submissionId, s1)).status).toBe(200);
    const again = await complete(c.classroomId, created.submissionId, s1);
    expect(again.status).toBe(200);
    expect(again.body.status).toBe('submitted');
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);
  });

  test('ほかの生徒の提出は確定できない（404）', async () => {
    const { subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const s2 = await join(c.joinCode, 2);
    const created = await create(c.classroomId, s1);
    upload(c.classroomId, created.submissionId);
    const res = await complete(c.classroomId, created.submissionId, s2);
    expect(res.status).toBe(404);
    expect(subs.get(created.submissionId)!.status).toBe('uploading');
  });

  test('無い提出は 404。ほかの課題のセッションは 401', async () => {
    useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    expect((await complete(c.classroomId, 'nope', s1)).status).toBe(404);
    const other = await createClassroom();
    const created = await create(c.classroomId, s1);
    upload(c.classroomId, created.submissionId);
    expect((await complete(other.classroomId, created.submissionId, s1)).status).toBe(401);
  });

  test('課題の保存期限（TTL）が切れたあとは確定できない（404・#3876）', async () => {
    const { classrooms, subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const created = await create(c.classroomId, s1);
    upload(c.classroomId, created.submissionId);
    classrooms.get(c.classroomId)!.ttl = Math.floor(Date.now() / 1000) - 10;
    const res = await complete(c.classroomId, created.submissionId, s1);
    expect(res.status).toBe(404);
    expect(res.body.error).toContain('no longer active');
    expect(subs.get(created.submissionId)!.status).toBe('uploading');
  });
});

describe('uploading の記録は読み取りに出さない (issue #2854)', () => {
  test('先生の一覧には前の提出だけが出る', async () => {
    useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    await create(c.classroomId, s1);
    await create(c.classroomId, await join(c.joinCode, 2));

    const listedSubs = await teacherList(c.classroomId);
    expect(listedSubs.map(s => s.submissionId)).toEqual([first]);
  });

  test('先生のメンバー一覧は前の提出の状態を出し、uploading だけの席は未提出', async () => {
    useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    await giveBack(c.classroomId, first);
    await create(c.classroomId, s1);
    await create(c.classroomId, await join(c.joinCode, 2));

    const res = await call('GET', `/classrooms/${c.classroomId}/members`, {
      token: DEV_TOKEN, pathParameters: { classroomId: c.classroomId },
    });
    expect(res.status).toBe(200);
    const bySeat = new Map((res.body.members as Row[]).map(m => [m.memberId, m]));
    expect(bySeat.get('seat-01')).toMatchObject({ hasSubmission: true, submissionStatus: 'returned' });
    expect(bySeat.get('seat-02')).toMatchObject({ hasSubmission: false, submissionStatus: null });
  });

  test('ほかの生徒の一覧に出ず、uploading だけでは「提出した」にならない', async () => {
    const { classrooms } = useTables();
    const c = await createClassroom();
    classrooms.get(c.classroomId)!.peerView = 'afterSubmit';
    const s1 = await join(c.joinCode, 1);
    const s2 = await join(c.joinCode, 2);
    await submitConfirmed(c.classroomId, s1);
    await create(c.classroomId, s1);
    await create(c.classroomId, s2);

    const peer = (token: string) => call('GET', `/classrooms/${c.classroomId}/peer-submissions`, {
      token, pathParameters: { classroomId: c.classroomId },
    });
    // 席 2 は uploading だけなので、まだ提出していない
    expect((await peer(s2)).status).toBe(403);
    await submitConfirmed(c.classroomId, s2);
    const res = await peer(s2);
    expect(res.status).toBe(200);
    expect((res.body.submissions as Row[]).map(s => s.seatNumber)).toEqual([1]);
  });

  test('続きから・セッションの確認は前の提出を返す', async () => {
    const { subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    const pending = await create(c.classroomId, s1);
    expect(subs.get(pending.submissionId)!.status).toBe('uploading');

    const cont = await call('GET', `/classrooms/${c.classroomId}/continuable-submissions`, {
      token: s1, pathParameters: { classroomId: c.classroomId },
    });
    expect(cont.status).toBe(200);
    expect(cont.body.current).toMatchObject({ submittedAt: subs.get(first)!.submittedAt });

    const verify = await call('POST', '/classrooms/verify-session', { token: s1 });
    expect(verify.status).toBe(200);
    expect(verify.body.submission).toMatchObject({ status: 'submitted', submittedAt: subs.get(first)!.submittedAt });
  });

  test('uploading だけの席は、続きから・セッションの確認で提出なし', async () => {
    useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    await create(c.classroomId, s1);
    const cont = await call('GET', `/classrooms/${c.classroomId}/continuable-submissions`, {
      token: s1, pathParameters: { classroomId: c.classroomId },
    });
    expect(cont.body.current).toBeNull();
    const verify = await call('POST', '/classrooms/verify-session', { token: s1 });
    expect(verify.body.submission).toBeNull();
  });

  test('先生は uploading の記録を更新できない（400）', async () => {
    useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const pending = await create(c.classroomId, s1);
    const res = await call('PATCH', `/classrooms/${c.classroomId}/submissions/${pending.submissionId}`, {
      token: DEV_TOKEN, pathParameters: { classroomId: c.classroomId, submissionId: pending.submissionId },
      body: { status: 'returned' },
    });
    expect(res.status).toBe(400);
  });
});

describe('confirm を送らない古い GUI の提出 (issue #2854)', () => {
  test('作った時点で submitted になり、前の提出を消して数を今と同じ規則で動かす', async () => {
    const { classrooms, subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await create(c.classroomId, s1, { projectName: 'p' });
    mockObjects.add(`${c.classroomId}/${first.submissionId}/project.sb3`);
    expect(subs.get(first.submissionId)!.status).toBe('submitted');
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);

    const second = await create(c.classroomId, s1, { projectName: 'p' });
    expect(subs.has(first.submissionId)).toBe(false);
    expect(mockObjects.has(`${c.classroomId}/${first.submissionId}/project.sb3`)).toBe(false);
    expect(subs.get(second.submissionId)!.status).toBe('submitted');
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);
  });

  test('同じ席に uploading が残っていても、前の確定した提出を消して数を合わせる', async () => {
    const { classrooms, subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const first = await submitConfirmed(c.classroomId, s1);
    const pending = await create(c.classroomId, s1);

    const legacy = await create(c.classroomId, s1, { projectName: 'p' });
    expect(subs.has(first)).toBe(false);
    expect(subs.has(pending.submissionId)).toBe(false);
    expect(subs.get(legacy.submissionId)!.status).toBe('submitted');
    expect(classrooms.get(c.classroomId)!.unreturnedCount).toBe(1);
  });
});

describe('席と提出の行の期限を、課題の期限にそろえる (issue #3280)', () => {
  test('参加した席の行と提出の行の ttl は、課題の ttl を超えない', async () => {
    const classroomTtl = Math.floor(Date.now() / 1000) + 10 * 24 * 60 * 60;
    const { members, subs } = useTables({ ttl: classroomTtl });
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    expect(members.get(`${c.classroomId}|seat-01`)!.ttl).toBe(classroomTtl);

    const created = await create(c.classroomId, s1);
    expect(subs.get(created.submissionId)!.ttl).toBe(classroomTtl);
  });
});

describe('「名前を自分で書いた」印 projectNameWritten (issue #5720)', () => {
  test.each([true, false])('%s を提出の行に残し、確定のあとも先生の一覧に返す', async projectNameWritten => {
    const { subs } = useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    const created = await create(c.classroomId, s1, { projectName: 'p', projectNameWritten, confirm: true });
    expect(subs.get(created.submissionId)!.projectNameWritten).toBe(projectNameWritten);

    upload(c.classroomId, created.submissionId);
    expect((await complete(c.classroomId, created.submissionId, s1)).status).toBe(200);
    expect(subs.get(created.submissionId)!.projectNameWritten).toBe(projectNameWritten);
    expect((await teacherList(c.classroomId))[0]).toMatchObject({ projectName: 'p', projectNameWritten });
  });

  test('先生が返却しても残る', async () => {
    useTables();
    const c = await createClassroom();
    const created = await create(c.classroomId, await join(c.joinCode, 1), { projectName: 'p', projectNameWritten: true });
    await giveBack(c.classroomId, created.submissionId);
    expect((await teacherList(c.classroomId))[0]).toMatchObject({ status: 'returned', projectNameWritten: true });
  });

  test('送らない古い画面の提出には書かず、先生の一覧は null', async () => {
    const { subs } = useTables();
    const c = await createClassroom();
    const created = await create(c.classroomId, await join(c.joinCode, 1), { projectName: 'p' });
    expect(subs.get(created.submissionId)).not.toHaveProperty('projectNameWritten');
    expect((await teacherList(c.classroomId))[0].projectNameWritten).toBeNull();
  });

  test.each(['true', 1, null])('真偽値でない %p は 400 で、行を作らない', async projectNameWritten => {
    const { subs } = useTables();
    const c = await createClassroom();
    const res = await call('POST', `/classrooms/${c.classroomId}/submissions`, {
      token: await join(c.joinCode, 1),
      pathParameters: { classroomId: c.classroomId },
      body: { projectName: 'p', projectNameWritten },
    });
    expect(res.status).toBe(400);
    expect(subs.size).toBe(0);
  });

  test.each([
    ['書かない提出に替わる', { projectNameWritten: false }, false],
    ['印を送らない提出に替わる（前の印は引きつがない）', {}, null],
  ])('出し直すと、%s', async (_name, second, expected) => {
    useTables();
    const c = await createClassroom();
    const s1 = await join(c.joinCode, 1);
    for (const mark of [{ projectNameWritten: true }, second]) {
      const created = await create(c.classroomId, s1, { projectName: 'p', confirm: true, ...mark });
      upload(c.classroomId, created.submissionId);
      expect((await complete(c.classroomId, created.submissionId, s1)).status).toBe(200);
    }
    const list = await teacherList(c.classroomId);
    expect(list).toHaveLength(1);
    expect(list[0].projectNameWritten).toBe(expected);
  });
});
