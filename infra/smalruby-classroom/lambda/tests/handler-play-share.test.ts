// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * 作品をスマホで見せる API（#5778・EPIC #5707 の A8・A9）。
 *
 * 偽の DynamoDB と S3 の上で、出す → 確定 → 開く → はじめる を通し、
 * 条件が 1 つでも外れたら、どれも同じ「開けません」になることを確かめる。
 */

const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const actual = jest.requireActual('@aws-sdk/lib-dynamodb');
  return { ...actual, DynamoDBDocumentClient: { from: () => ({ send: mockSend }) } };
});
const mockS3Send = jest.fn();
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  return { ...actual, S3Client: jest.fn(() => ({ send: mockS3Send })) };
});
const mockSign = jest.fn();
jest.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: mockSign }));

type Row = Record<string, any>;
type Res = { statusCode?: number; body?: string };

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
// テストごとに 1 日ずつ進める（handler を読みなおさずに、回数の制限の窓を新しくする）。
let NOW = Date.parse('2026-12-30T10:00:00.000+09:00');
const CSID = '11111111-1111-4111-8111-111111111111';
const CSID_OTHER = '22222222-2222-4222-8222-222222222222';
const TEACHER = 'dev-bypass-for-test';
const SHARES = 'ClassroomPlayShares';

const KEYS: Record<string, string[]> = {
  Classrooms: ['classroomId'],
  ClassroomGroups: ['groupId'],
  ClassroomMemberships: ['classroomId', 'memberId'],
  ClassroomSubmissions: ['classroomId', 'submissionId'],
  ClassroomKickRequests: ['classroomId', 'requestId'],
  [SHARES]: ['shareKey'],
};
let tables: Record<string, Row[]>;
let objects: Record<string, { size: number; etag: string }>;

const find = (table: string, key: Row) => tables[table].find(r => KEYS[table].every(k => r[k] === key[k]));
const nameOf = (token: string, input: Row) => (token.startsWith('#') ? input.ExpressionAttributeNames[token] : token);

/** handler が使う形の条件だけを、実 DynamoDB と同じ意味で評価する（知らない形は投げる）。 */
const meets = (expr: string | undefined, row: Row | undefined, input: Row): boolean => {
  if (!expr) return true;
  const text = expr.replace(/\(attribute_not_exists\(kicked\) OR kicked <> :true\)/g, 'notKicked');
  return text.split(' OR ').some(or => or.split(' AND ').every((raw) => {
    const part = raw.trim();
    if (part === 'notKicked') return row?.kicked !== true;
    const fn = /^(attribute_exists|attribute_not_exists)\(([#\w]+)\)$/.exec(part);
    if (fn) return (row?.[nameOf(fn[2], input)] !== undefined) === (fn[1] === 'attribute_exists');
    const m = /^([#\w]+) (=|<=|<) (:\w+)$/.exec(part);
    if (!m) throw new Error(`unsupported condition: ${part}`);
    const left = row?.[nameOf(m[1], input)];
    const right = input.ExpressionAttributeValues[m[3]];
    if (left === undefined) return false;
    if (m[2] === '=') return left === right;
    return m[2] === '<' ? left < right : left <= right;
  }));
};

const fakeSend = async (cmd: { constructor: { name: string }; input: Row }) => {
  const { name } = cmd.constructor;
  const { input } = cmd;
  const table = input.TableName as string;
  const guard = (row: Row | undefined) => {
    if (!meets(input.ConditionExpression, row, input)) {
      throw Object.assign(new Error('ccf'), { name: 'ConditionalCheckFailedException' });
    }
  };
  if (name === 'GetCommand') {
    const row = find(table, input.Key);
    return { Item: row && { ...row } };
  }
  if (name === 'PutCommand') {
    const old = find(table, input.Item);
    guard(old);
    tables[table] = tables[table].filter(r => r !== old).concat({ ...input.Item });
    return input.ReturnValues === 'ALL_OLD' ? { Attributes: old } : {};
  }
  if (name === 'UpdateCommand') {
    const row = find(table, input.Key);
    guard(row);
    const next: Row = { ...(row || input.Key) };
    for (const part of String(input.UpdateExpression).replace(/^SET /, '').split(', ')) {
      const m = /^([#\w]+) = (:\w+)$/.exec(part.trim());
      if (m) next[nameOf(m[1], input)] = input.ExpressionAttributeValues[m[2]];
    }
    tables[table] = tables[table].filter(r => r !== row).concat(next);
    return { Attributes: input.ReturnValues === 'ALL_OLD' ? row : next };
  }
  if (name === 'DeleteCommand') {
    const row = find(table, input.Key);
    guard(row);
    tables[table] = tables[table].filter(r => r !== row);
    return input.ReturnValues === 'ALL_OLD' ? { Attributes: row } : {};
  }
  if (name === 'QueryCommand') {
    const by: Row = { ':jc': 'joinCode', ':st': 'sessionToken', ':gid': 'groupId', ':cid': 'classroomId', ':mid': 'memberId' };
    const values = input.ExpressionAttributeValues || {};
    const used = Object.keys(by).filter(k => values[k] !== undefined);
    const rows = used.length ? tables[table].filter(r => used.every(k => r[by[k]] === values[k])) : [];
    return { Items: rows.map(r => ({ ...r })), Count: rows.length };
  }
  return {};
};
const fakeS3 = async (cmd: { constructor: { name: string }; input: Row }) => {
  const key = cmd.input.Key as string;
  if (cmd.constructor.name === 'HeadObjectCommand') {
    const object = objects[key];
    if (!object) throw Object.assign(new Error('nf'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
    return { ContentLength: object.size, ETag: object.etag };
  }
  if (cmd.constructor.name === 'DeleteObjectCommand') delete objects[key];
  return {};
};

let handler: (event: unknown) => Promise<Res>;
let ip = 0;

const call = async (method: string, path: string, token?: string, body?: unknown, sourceIp = `10.0.0.${ip}`) => {
  const parts = path.split('/');
  const res = await handler({
    headers: token ? { authorization: `Bearer ${token}` } : {},
    requestContext: { http: { method, path, sourceIp } },
    pathParameters: { classroomId: parts[2], groupId: parts[2], memberId: parts[4], shareId: parts[4] },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null, raw: res.body || '' };
};

/** handler を読みこむ（環境変数は読みこみのときに決まる。遅いので、値を変えるテストだけ読みなおす）。 */
const load = (env: Record<string, string> = {}) => {
  jest.resetModules();
  Object.assign(process.env, { STAGE: 'stg', DEV_BYPASS_TOKEN: TEACHER, PLAY_SHARE_MINUTES: '' }, env);
  handler = require('../handler').handler;
};

beforeAll(() => load());
beforeEach(() => {
  ip += 1;
  NOW += 24 * HOUR;
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const classroom = (id: string, joinCode: string): Row => ({
    classroomId: id, groupId: 'g1', status: 'active', teacherSub: 'someone', assignmentName: id,
    className: 'ひみつの2年1組', joinCode, studentCount: 30, unreturnedCount: 0,
    createdAt: new Date(NOW - 24 * HOUR).toISOString(), ttl: Math.floor(NOW / 1000) + 10 * 86400,
  });
  tables = {
    ClassroomGroups: [{
      groupId: 'g1', teacherSub: 'dev-test-teacher', name: 'ひみつの2年1組', year: 2026, status: 'active',
      schemaVersion: 2, topics: [], studentCount: 30, playShare: { enabled: true },
    }],
    Classrooms: [classroom('c1', 'abc234'), classroom('c2', 'abc235')],
    ClassroomMemberships: [],
    ClassroomSubmissions: [],
    ClassroomKickRequests: [],
    [SHARES]: [],
  };
  objects = {};
  mockSend.mockReset().mockImplementation(fakeSend);
  mockS3Send.mockReset().mockImplementation(fakeS3);
  mockSign.mockReset().mockImplementation(async (_c, cmd, opts) =>
    `https://s3.example/${cmd.input.Key}?op=${cmd.constructor.name}&exp=${opts.expiresIn}`);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const join = async (joinCode = 'abc234', seatNumber = 7, classSeatId = CSID) =>
  (await call('POST', '/classrooms/join', undefined, { joinCode, seatNumber, classSeatId })).body.sessionToken as string;

/** 作品を置いたことにする。 */
const upload = (uploadUrl: string, etag = '"e1"', size = 1000) => {
  objects[new URL(uploadUrl).pathname.slice(1)] = { size, etag };
};
const create = (token: string, classroomId = 'c1', body: Row = {}) =>
  call('POST', `/classrooms/${classroomId}/play-share`, token, { projectName: 'ねこのゲーム', size: 1000, ...body });
const complete = (token: string, shareId: string, classroomId = 'c1') =>
  call('POST', `/classrooms/${classroomId}/play-share/${shareId}/complete`, token);
const issue = async (token: string, classroomId = 'c1', body: Row = {}) => {
  const created = await create(token, classroomId, body);
  expect(created.status).toBe(201);
  upload(created.body.uploadUrl);
  const done = await complete(token, created.body.shareId, classroomId);
  expect(done.status).toBe(200);
  return done.body as { shareId: string; code: string; projectName: string; expiresAt: string; meshDomain: string };
};

const expectOpen = async (share: { shareId: string; code: string }) => {
  for (const [path, body] of [
    ['/play/open', { id: share.shareId }], ['/play/code/open', { code: share.code }],
    ['/play/start', { id: share.shareId }], ['/play/code/start', { code: share.code }],
  ] as const) {
    expect([path, (await call('POST', path, undefined, body)).status]).toEqual([path, 200]);
  }
};
const CLOSED = { error: 'This project cannot be opened now', reason: 'unavailable' };
const expectClosed = async (share: { shareId: string; code: string }) => {
  for (const [path, body] of [
    ['/play/open', { id: share.shareId }], ['/play/code/open', { code: share.code }],
    ['/play/start', { id: share.shareId }], ['/play/code/start', { code: share.code }],
  ] as const) {
    const res = await call('POST', path, undefined, body);
    expect([path, res.status, res.body]).toEqual([path, 404, CLOSED]);
  }
};
const leave = (token: string, classroomId: string) => call('DELETE', `/classrooms/${classroomId}/members/me`, token);
const kick = (classroomId: string) => call('DELETE', `/classrooms/${classroomId}/members/seat-07`, TEACHER);
const switchTo = async (token: string, from: string, to: string) => {
  const res = await call('POST', `/classrooms/${from}/switch`, token, { toClassroomId: to });
  expect(res.status).toBe(200);
  return res.body.sessionToken as string;
};

describe('出して、開く', () => {
  test('生徒が出したものを、QR の値でも合言葉でも開ける。期限は確定から 1 時間', async () => {
    const share = await issue(await join());
    expect(share.code).toMatch(/^[a-hj-np-z2-9]{8}$/);
    expect(share.expiresAt).toBe(new Date(NOW + HOUR).toISOString());
    await expectOpen(share);
    const opened = await call('POST', '/play/open', undefined, { id: share.shareId });
    expect(opened.body).toEqual({ projectName: 'ねこのゲーム', expiresAt: share.expiresAt });
    const started = await call('POST', '/play/start', undefined, { id: share.shareId });
    expect(Object.keys(started.body).sort()).toEqual(['expiresAt', 'meshDomain', 'projectName', 'projectUrl']);
    expect(started.body.projectUrl).toContain('op=GetObjectCommand&exp=120');
  });

  test('合言葉は、大文字・空白が入っても開ける。まちがいは同じ「開けません」', async () => {
    const { code } = await issue(await join());
    const typed = ` ${code.slice(0, 4).toUpperCase()} ${code.slice(4)} `;
    expect((await call('POST', '/play/code/open', undefined, { code: typed })).status).toBe(200);
    const wrong = code[0] === 'a' ? `b${code.slice(1)}` : `a${code.slice(1)}`;
    for (const body of [{ code: wrong }, { code: 'x' }, {}, { code: 5 }]) {
      const res = await call('POST', '/play/code/open', undefined, body);
      expect([res.status, res.body]).toEqual([404, CLOSED]);
    }
  });

  test('QR の口に合言葉を、合言葉の口に QR の値を渡しても開けない', async () => {
    const share = await issue(await join());
    expect((await call('POST', '/play/open', undefined, { id: share.code })).status).toBe(404);
    expect((await call('POST', '/play/code/open', undefined, { code: share.shareId })).status).toBe(404);
  });

  test('返事のどこにも、参加コード・クラス名・出席番号・席の印・セッションが無い', async () => {
    const token = await join();
    const share = await issue(token);
    for (const path of ['/play/open', '/play/start']) {
      const res = await call('POST', path, undefined, { id: share.shareId });
      // ドメインは乱数なので、短い値（c1 など）が偶然入ることがある。別のテストで確かめる。
      const raw = res.raw.replace(share.meshDomain, '');
      for (const secret of ['abc234', 'ひみつ', 'seat', CSID, token, 'c1', 'g1']) expect(raw).not.toContain(secret);
    }
  });

  test('作品は play/<ランダム>/project.sb3 に置き、署名に大きさを入れる', async () => {
    const created = await create(await join(), 'c1', { size: 4321 });
    const put = mockSign.mock.calls.map(c => c[1]).find(c => c.constructor.name === 'PutObjectCommand');
    expect(put.input.Key).toBe(`play/${created.body.shareId}/project.sb3`);
    expect(put.input.ContentLength).toBe(4321);
  });
});

describe('QR コード 1 つに 1 つの、メッシュのドメイン（#6021）', () => {
  const start = async (share: { shareId: string; code: string }) => [
    await call('POST', '/play/start', undefined, { id: share.shareId }),
    await call('POST', '/play/code/start', undefined, { code: share.code }),
  ];

  test('出した人・QR の値で開いた人・合言葉で開いた人に、同じドメインが届く', async () => {
    for (const token of [await join(), TEACHER]) {
      const share = await issue(token);
      // メッシュが受け取れる形（scratch3_mesh_v2/utils.js の validateDomain）
      expect(share.meshDomain).toMatch(/^[a-zA-Z0-9-._]{1,256}$/);
      expect((await start(share)).map(r => r.body.meshDomain)).toEqual([share.meshDomain, share.meshDomain]);
      // 確定を 2 回呼んでも変わらない
      expect((await complete(token, share.shareId)).body.meshDomain).toBe(share.meshDomain);
    }
  });

  test('ドメインから、QR の値・合言葉・クラスの値が分からない', async () => {
    const share = await issue(await join());
    expect(share.meshDomain).toMatch(/^[0-9a-f]{32}$/);
    const hex = Buffer.from(share.shareId, 'base64url').toString('hex');
    for (const value of [share.shareId, hex, share.code, 'abc234', CSID]) {
      expect(share.meshDomain).not.toContain(value);
    }
  });

  test('出し直すと変わる', async () => {
    const token = await join();
    const first = await issue(token);
    const second = await issue(token);
    expect(second.meshDomain).toMatch(/^[0-9a-f]{32}$/);
    expect(second.meshDomain).not.toBe(first.meshDomain);
  });

  test('この変更の前に出した記録は、ドメインなしで、いままでどおり開ける', async () => {
    const token = await join();
    const share = await issue(token);
    tables[SHARES].forEach(row => delete row.meshDomain);
    await expectOpen(share);
    for (const res of [...await start(share), await complete(token, share.shareId)]) {
      expect(res.status).toBe(200);
      expect(res.body).not.toHaveProperty('meshDomain');
    }
  });

  test('題だけを返す open と、開けない作品では返さない', async () => {
    const token = await join();
    const share = await issue(token);
    for (const [path, body] of [['/play/open', { id: share.shareId }], ['/play/code/open', { code: share.code }]] as const) {
      expect((await call('POST', path, undefined, body)).raw).not.toContain(share.meshDomain);
    }
    await call('DELETE', '/classrooms/c1/play-share', token);
    await expectClosed(share);
  });
});

describe('A8: 条件が外れたら、すぐ開けない（生徒）', () => {
  test('1 時間がすぎる', async () => {
    const share = await issue(await join());
    jest.setSystemTime(NOW + HOUR - 1000);
    await expectOpen(share);
    jest.setSystemTime(NOW + HOUR);
    await expectClosed(share);
  });

  test('見せるのをやめる。ファイルと記録もすぐ消える。2 回やめてもよい', async () => {
    const token = await join();
    const share = await issue(token);
    expect((await call('DELETE', '/classrooms/c1/play-share', token)).status).toBe(204);
    await expectClosed(share);
    expect(objects).toEqual({});
    expect(tables[SHARES]).toEqual([]);
    expect((await call('DELETE', '/classrooms/c1/play-share', token)).status).toBe(204);
  });

  test('出し直すと、前のものは開けず、ファイルも消える。新しいものは開ける', async () => {
    const token = await join();
    const first = await issue(token);
    const second = await issue(token);
    await expectClosed(first);
    await expectOpen(second);
    expect(Object.keys(objects)).toEqual([`play/${second.shareId}/project.sb3`]);
    expect(tables[SHARES]).toHaveLength(3);
  });

  test('先生が設定を切にする', async () => {
    const share = await issue(await join());
    const res = await call('PATCH', '/classroom-groups/g1', TEACHER, { playShare: { enabled: false } });
    expect(res.status).toBe(200);
    await expectClosed(share);
  });

  test('切にしてから入に戻しても、前に出したものは開けない。入のまま送りなおしただけなら開ける', async () => {
    const token = await join();
    const setting = async (enabled: boolean) => {
      const res = await call('PATCH', '/classroom-groups/g1', TEACHER, { playShare: { enabled } });
      expect([res.status, res.body.playShare]).toEqual([200, { enabled }]);
    };
    const share = await issue(token);
    jest.setSystemTime(NOW + MINUTE);
    await setting(true);
    await expectOpen(share);
    await setting(false);
    jest.setSystemTime(NOW + 2 * MINUTE);
    await setting(true);
    await expectClosed(share);
    const again = await issue(token);
    jest.setSystemTime(NOW + 3 * MINUTE);
    await setting(true);
    await expectOpen(again);
  });

  test('課題が終わる・クラスが終わる', async () => {
    const share = await issue(await join());
    tables.Classrooms[0].status = 'archived';
    await expectClosed(share);
    tables.Classrooms.find(c => c.classroomId === 'c1')!.status = 'active';
    await expectOpen(share);
    tables.ClassroomGroups[0].status = 'archived';
    await expectClosed(share);
  });

  test('クラスから出る。同じ印で入り直しても、前のものは開けない', async () => {
    const token = await join();
    const share = await issue(token);
    expect((await leave(token, 'c1')).status).toBe(204);
    await expectClosed(share);
    jest.setSystemTime(NOW + MINUTE);
    await join();
    await expectClosed(share);
  });

  test('先生が席を空ける。同じ印で入り直しても、前のものは開けない', async () => {
    const share = await issue(await join());
    expect((await kick('c1')).status).toBe(204);
    await expectClosed(share);
    jest.setSystemTime(NOW + MINUTE);
    await join();
    await expectClosed(share);
  });

  test('記録を消しそこねても、出た・席を空けたあとの入り直しでは開けない', async () => {
    const token = await join();
    const share = await issue(token);
    const kept = tables[SHARES].map(r => ({ ...r }));
    await leave(token, 'c1');
    tables[SHARES] = kept;
    objects[`play/${share.shareId}/project.sb3`] = { size: 1000, etag: '"e1"' };
    await expectClosed(share);
    jest.setSystemTime(NOW + MINUTE);
    await join();
    await expectClosed(share);
  });

  test('8 時間使われていない席を別の端末が引き継ぐと、期限の中でも開けない', async () => {
    const token = await join();
    jest.setSystemTime(NOW + 8 * HOUR + MINUTE);
    const share = await issue(token);
    await expectOpen(share);
    await join('abc234', 7, CSID_OTHER);
    await expectClosed(share);
  });

  test('同じ印の別の端末が引き継いだときも、入り直しと同じで開けない', async () => {
    const token = await join();
    jest.setSystemTime(NOW + 8 * HOUR + MINUTE);
    const share = await issue(token);
    await join('abc234', 7, CSID);
    await expectClosed(share);
  });
});

describe('課題を移る', () => {
  test('移っただけ・戻ったときは、期限まで開ける', async () => {
    const token = await join();
    const share = await issue(token);
    jest.setSystemTime(NOW + MINUTE);
    const token2 = await switchTo(token, 'c1', 'c2');
    await expectOpen(share);
    jest.setSystemTime(NOW + 2 * MINUTE);
    await switchTo(token2, 'c2', 'c1');
    await expectOpen(share);
  });

  test('移った先でクラスから出る・席を空けられると、移る前に出したものも開けない', async () => {
    for (const end of [(t: string) => leave(t, 'c2'), () => kick('c2')]) {
      const token = await join();
      const share = await issue(token);
      const token2 = await switchTo(token, 'c1', 'c2');
      await expectOpen(share);
      expect((await end(token2)).status).toBe(204);
      await expectClosed(share);
      tables.ClassroomMemberships = [];
    }
  });

  test('席の印が無い古い参加の行でも、移った先でクラスから出たあとは開けない', async () => {
    const token = await join();
    delete tables.ClassroomMemberships[0].classSeatId;
    const share = await issue(token);
    await expectOpen(share);
    const token2 = await switchTo(token, 'c1', 'c2');
    expect((await leave(token2, 'c2')).status).toBe(204);
    await expectClosed(share);
  });

  test('移る前の課題に残った席を空けても、移った先で出したものは開ける', async () => {
    const token2 = await switchTo(await join(), 'c1', 'c2');
    const share = await issue(token2, 'c2');
    await kick('c1');
    await expectOpen(share);
  });

  test('移った先からも、前のものを止められ、出し直せる（1 人 1 つ）', async () => {
    const token = await join();
    const first = await issue(token);
    const token2 = await switchTo(token, 'c1', 'c2');
    const second = await issue(token2, 'c2');
    await expectClosed(first);
    await expectOpen(second);
    await call('DELETE', '/classrooms/c2/play-share', token2);
    await expectClosed(second);
  });
});

describe('先生が出したもの', () => {
  test('開ける。生徒が出たり席を空けたりしても変わらない', async () => {
    const token = await join();
    const share = await issue(TEACHER);
    await leave(token, 'c1');
    await expectOpen(share);
  });

  test('期限・やめる・出し直す・設定を切・課題とクラスの終わりで開けない', async () => {
    const ends: (() => unknown)[] = [
      () => jest.setSystemTime(Date.now() + HOUR),
      () => call('DELETE', '/classrooms/c1/play-share', TEACHER),
      () => issue(TEACHER),
      () => { tables.ClassroomGroups[0].playShare = { enabled: false }; },
      () => { tables.Classrooms.find(c => c.classroomId === 'c1')!.status = 'archived'; },
      () => { tables.ClassroomGroups[0].status = 'archived'; },
    ];
    for (const end of ends) {
      tables.ClassroomGroups[0].playShare = { enabled: true };
      tables.Classrooms.forEach((c) => { c.status = 'active'; });
      const share = await issue(TEACHER);
      await expectOpen(share);
      await end();
      await expectClosed(share);
    }
  });

  test('受け持っていないクラスの課題では出せない', async () => {
    tables.ClassroomGroups[0].teacherSub = 'another';
    expect((await create(TEACHER)).status).toBe(401);
  });
});

describe('出すとき・確定のとき', () => {
  test('設定が切・クラスに属さない課題では出せない（403）', async () => {
    const token = await join();
    delete tables.ClassroomGroups[0].playShare;
    const off = await create(token);
    expect([off.status, off.body.reason]).toEqual([403, 'playShareDisabled']);
    tables.ClassroomGroups[0].playShare = { enabled: true };
    delete tables.Classrooms.find(c => c.classroomId === 'c1')!.groupId;
    expect((await create(token)).status).toBe(403);
  });

  test('10MB ちょうどは出せ、超える・0・数でない大きさは 400', async () => {
    const token = await join();
    expect((await create(token, 'c1', { size: 10 * 1024 * 1024 })).status).toBe(201);
    for (const size of [10 * 1024 * 1024 + 1, 0, -1, 1.5, '1000', undefined]) {
      expect((await create(token, 'c1', { size })).status).toBe(400);
    }
  });

  test('置かれたファイルが 10MB を超えていたら確定せず、消す', async () => {
    const token = await join();
    const created = await create(token);
    upload(created.body.uploadUrl, '"big"', 10 * 1024 * 1024 + 1);
    expect((await complete(token, created.body.shareId)).status).toBe(400);
    expect(objects).toEqual({});
  });

  test('確定の前は開けない。ファイルが無いまま確定すると 409', async () => {
    const token = await join();
    const created = await create(token);
    const code = tables[SHARES].find(r => r.shareKey.startsWith('code:'))!.shareKey.slice(5);
    await expectClosed({ shareId: created.body.shareId, code });
    expect((await complete(token, created.body.shareId)).status).toBe(409);
  });

  test('確定のあとに中身を替えると開けない', async () => {
    const share = await issue(await join());
    objects[`play/${share.shareId}/project.sb3`].etag = '"changed"';
    await expectClosed(share);
  });

  test('続けて 2 回出すと、あとのものだけ確定できる。確定を 2 回呼んでも期限は延びない', async () => {
    const token = await join();
    const first = await create(token);
    const second = await create(token);
    upload(first.body.uploadUrl);
    upload(second.body.uploadUrl);
    expect((await complete(token, first.body.shareId)).status).toBe(404);
    const done = await complete(token, second.body.shareId);
    jest.setSystemTime(NOW + MINUTE);
    expect((await complete(token, second.body.shareId)).body).toEqual(done.body);
  });

  test('ほかの生徒・ログインしていない人は、確定もやめることもできない', async () => {
    const token = await join();
    const share = await issue(token);
    const other = await join('abc234', 8, CSID_OTHER);
    expect((await complete(other, share.shareId)).status).toBe(404);
    await call('DELETE', '/classrooms/c1/play-share', other);
    expect((await call('DELETE', '/classrooms/c1/play-share')).status).toBe(401);
    await expectOpen(share);
  });

  test('ほかの課題のセッションでは出せない', async () => {
    expect((await create(await join(), 'c2')).status).toBe(401);
  });
});

describe('期限の数字', () => {
  afterEach(() => load());

  test('環境変数の分で決まる', async () => {
    load({ PLAY_SHARE_MINUTES: '30' });
    const share = await issue(await join());
    expect(share.expiresAt).toBe(new Date(NOW + 30 * MINUTE).toISOString());
  });

  test('stg では短い期限で確かめられ、prod では効かない', async () => {
    const short = await issue(await join(), 'c1', { expiresInSeconds: 5 });
    expect(short.expiresAt).toBe(new Date(NOW + 5000).toISOString());
    load({ STAGE: 'prod' });
    const prod = await issue(await join('abc234', 9, CSID_OTHER), 'c1', { expiresInSeconds: 5 });
    expect(prod.expiresAt).toBe(new Date(NOW + HOUR).toISOString());
  });
});

test('合言葉は、同じ IP の 40 人が 1 分のうちに開いて始められる。201 回めは止まり、QR と別の IP には影響しない', async () => {
  const share = await issue(await join());
  const statuses: number[] = [];
  for (let i = 0; i < 40; i++) {
    for (const path of ['/play/code/start', '/play/code/open']) {
      statuses.push((await call('POST', path, undefined, { code: share.code })).status!);
    }
  }
  expect(statuses).toEqual(Array(80).fill(200));
  // 外れの合言葉も同じ回数に数える（総当たりを止める）。
  const wrong = () => call('POST', '/play/code/open', undefined, { code: 'aaaaaaaa' });
  for (let i = 81; i <= 200; i++) expect((await wrong()).status).toBe(404);
  expect((await wrong()).status).toBe(429);
  expect((await call('POST', '/play/open', undefined, { id: share.shareId })).status).toBe(200);
  expect((await call('POST', '/play/code/open', undefined, { code: share.code }, '10.9.9.9')).status).toBe(200);
});

describe('クラスの設定', () => {
  test('はじめは切。入にすると、先生にも生徒（lookup・join・verify-session）にも届く', async () => {
    delete tables.ClassroomGroups[0].playShare;
    const lookup = () => call('POST', '/classrooms/lookup', undefined, { joinCode: 'abc234' });
    expect((await lookup()).body.playShare).toEqual({ enabled: false });
    const patched = await call('PATCH', '/classroom-groups/g1', TEACHER, { playShare: { enabled: true } });
    expect(patched.body.playShare).toEqual({ enabled: true });
    expect((await lookup()).body.playShare).toEqual({ enabled: true });
    const joined = await call('POST', '/classrooms/join', undefined, { joinCode: 'abc234', seatNumber: 7 });
    expect(joined.body.playShare).toEqual({ enabled: true });
    const verified = await call('POST', '/classrooms/verify-session', joined.body.sessionToken);
    expect(verified.body.playShare).toEqual({ enabled: true });
  });

  test('形がちがう設定は 400', async () => {
    for (const playShare of [null, true, [], {}, { enabled: 'yes' }]) {
      expect((await call('PATCH', '/classroom-groups/g1', TEACHER, { playShare })).status).toBe(400);
    }
  });
});
