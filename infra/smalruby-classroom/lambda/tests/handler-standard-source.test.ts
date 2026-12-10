// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * 課題を作るもとにした標準課題（`standardSource: {id, version}`, issue #3035 / EPIC #2086）の handler 分。
 *
 * 守る性質:
 *
 * 1. 課題を作る API（POST /classrooms）と PUT /assignment は任意の `standardSource` を検証して
 *    保存する。送らない（古い画面）なら今までどおり（作成は保存しない・PUT は値を保つ）。
 *    PUT の null は外す。形の誤りは 400。
 * 2. 先生の読む応答（課題の一覧・課題の詳細・GET /assignment）に載る。値の無い課題は null。
 *    生徒の GET /assignment には載せない（先生の画面だけが使う）。
 * 3. 複製・共有（みんなの課題）・共有の詳細・取り込み・共有の更新（中身の取り直し）は値を引き継ぐ。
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
  getSignedUrl: jest.fn(async (_client: unknown, cmd: { input: { Key: string } }) => `https://signed.example/${cmd.input.Key}`),
}));
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  return {
    ...actual,
    S3Client: jest.fn(() => ({ send: jest.fn(async () => ({ ContentLength: 10 })) })),
  };
});

type Row = Record<string, any>;

const DEV_TOKEN = 'test-dev-bypass';
const SESSION = 'student-session-token';
const CLASS_TTL = Math.floor(Date.now() / 1000) + 3600;
const SOURCE = { id: 'jhs-tech-d3-control-03-auto-light', version: '0.1.0' };

const classroom = (over: Row = {}): Row => ({
  classroomId: 'c1',
  status: 'active',
  teacherSub: 'dev-test-teacher',
  assignmentName: '第3回',
  className: '2年1組',
  studentCount: 30,
  joinCode: 'abcdef',
  createdAt: '2026-10-08T00:00:00.000Z',
  ttl: CLASS_TTL,
  ...over,
});

const makeEvent = (method: string, path: string, pathParameters: Record<string, string>, token: string, body?: unknown) => ({
  requestContext: { http: { method, path, sourceIp: '127.0.0.1' } },
  headers: { authorization: `Bearer ${token}`, origin: 'http://localhost:8601' },
  pathParameters,
  body: body === undefined ? undefined : JSON.stringify(body),
});

interface Data {
  item: Row;
  shared?: Row;
  group?: Row;
}

const useData = ({ item, shared, group }: Data) => {
  mockSend.mockImplementation((cmd: { constructor: { name: string }; input: Record<string, any> }) => {
    const name = cmd.constructor.name;
    const input = cmd.input;
    if (name === 'GetCommand' && input.TableName === 'Classrooms') {
      return Promise.resolve({ Item: input.Key.classroomId === item.classroomId ? item : undefined });
    }
    if (name === 'GetCommand' && input.TableName === 'SharedAssignments') {
      return Promise.resolve({ Item: shared });
    }
    if (name === 'GetCommand' && input.TableName === 'ClassroomGroups') {
      return Promise.resolve({ Item: group });
    }
    if (name === 'QueryCommand' && input.IndexName === 'sessionToken-index') {
      return Promise.resolve({ Items: [{ classroomId: 'c1', memberId: 'seat-03', sessionToken: SESSION }] });
    }
    if (name === 'QueryCommand' && input.TableName === 'Classrooms' && input.IndexName === 'teacherSub-index') {
      return Promise.resolve({ Items: [item] });
    }
    if (name === 'QueryCommand') return Promise.resolve({ Items: [] });
    if (name === 'UpdateCommand' && input.TableName === 'SharedAssignments') {
      return Promise.resolve({ Attributes: { ...shared } });
    }
    if (name === 'UpdateCommand') return Promise.resolve({ Attributes: { ...item } });
    return Promise.resolve({});
  });
};

const commands = (name: string, table: string) =>
  mockSend.mock.calls.map((c) => c[0]).filter((cmd) => cmd.constructor.name === name && cmd.input.TableName === table);

let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;

beforeEach(() => {
  jest.resetModules();
  process.env.DEV_BYPASS_TOKEN = DEV_TOKEN;
  process.env.STAGE = 'stg';
  mockSend.mockReset();
  handler = require('../handler').handler;
});

const call = async (method: string, path: string, token: string, body?: unknown, params: Record<string, string> = {}) => {
  const res = await handler(makeEvent(method, path, { classroomId: 'c1', ...params }, token, body));
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};

describe('POST /classrooms（課題を作る）', () => {
  const create = (extra: Row = {}) =>
    call('POST', '/classrooms', DEV_TOKEN, { className: '2年1組', assignmentName: '自動点灯', studentCount: 30, ...extra });

  test('standardSource を保存し、応答にも返す', async () => {
    useData({ item: classroom() });
    const { status, body } = await create({ standardSource: { ...SOURCE, title: '捨てる' } });
    expect(status).toBe(201);
    expect(body.standardSource).toEqual(SOURCE);
    const [put] = commands('PutCommand', 'Classrooms');
    expect(put.input.Item.standardSource).toEqual(SOURCE);
  });

  test('送らなければ今までどおり（保存しない・応答は null）', async () => {
    useData({ item: classroom() });
    const { status, body } = await create();
    expect(status).toBe(201);
    expect(body.standardSource).toBeNull();
    const [put] = commands('PutCommand', 'Classrooms');
    expect(put.input.Item).not.toHaveProperty('standardSource');
  });

  test('null は保存しない', async () => {
    useData({ item: classroom() });
    const { status } = await create({ standardSource: null });
    expect(status).toBe(201);
    expect(commands('PutCommand', 'Classrooms')[0].input.Item).not.toHaveProperty('standardSource');
  });

  test('形の誤りは 400（課題を作らない）', async () => {
    useData({ item: classroom() });
    const { status, body } = await create({ standardSource: { id: 'Bad Id', version: '0.1.0' } });
    expect(status).toBe(400);
    expect(body.error).toMatch(/standardSource\.id/);
    expect(commands('PutCommand', 'Classrooms')).toHaveLength(0);
  });
});

describe('PUT /classrooms/{id}/assignment', () => {
  const put = (body: Row) => call('PUT', '/classrooms/c1/assignment', DEV_TOKEN, body);
  const update = () => commands('UpdateCommand', 'Classrooms')[0];

  test('standardSource を保存し、応答にも返す', async () => {
    useData({ item: classroom() });
    const { status, body } = await put({ pages: [{ text: 'p' }], standardSource: SOURCE });
    expect(status).toBe(200);
    expect(body.standardSource).toEqual(SOURCE);
    expect(update().input.UpdateExpression).toContain('standardSource = :ss');
    expect(update().input.ExpressionAttributeValues[':ss']).toEqual(SOURCE);
  });

  test('ページもスターターも無い PUT でも保存する', async () => {
    useData({ item: classroom() });
    const { status, body } = await put({ pages: [], standardSource: SOURCE });
    expect(status).toBe(200);
    expect(body.standardSource).toEqual(SOURCE);
    expect(update().input.UpdateExpression).toContain('standardSource = :ss');
  });

  test('送らない PUT（古い画面）は値を保つ', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const { body } = await put({ pages: [{ text: 'p' }] });
    expect(body.standardSource).toEqual(SOURCE);
    expect(update().input.UpdateExpression).not.toContain('standardSource');
  });

  test('null は外す', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const { body } = await put({ pages: [{ text: 'p' }], standardSource: null });
    expect(body.standardSource).toBeNull();
    expect(update().input.UpdateExpression).toMatch(/REMOVE .*standardSource/);
  });

  test('中身を空にする PUT の null も外す', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const { body } = await put({ pages: [], standardSource: null });
    expect(body.standardSource).toBeNull();
    expect(update().input.UpdateExpression).toMatch(/REMOVE .*standardSource/);
  });

  test('形の誤りは 400', async () => {
    useData({ item: classroom() });
    const { status } = await put({ pages: [{ text: 'p' }], standardSource: { id: SOURCE.id, version: 'v1' } });
    expect(status).toBe(400);
    expect(commands('UpdateCommand', 'Classrooms')).toHaveLength(0);
  });
});

describe('先生の読む応答', () => {
  test('GET /assignment（先生）に載る（中身が無くても）', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const { body } = await call('GET', '/classrooms/c1/assignment', DEV_TOKEN);
    expect(body.assignment).toBeNull();
    expect(body.standardSource).toEqual(SOURCE);
  });

  test('GET /assignment（先生）: 中身のある課題にも載る・値の無い課題は null', async () => {
    useData({ item: classroom({ standardSource: SOURCE, assignment: { pages: [{ text: 'p' }] } }) });
    expect((await call('GET', '/classrooms/c1/assignment', DEV_TOKEN)).body.standardSource).toEqual(SOURCE);
    useData({ item: classroom({ assignment: { pages: [{ text: 'p' }] } }) });
    expect((await call('GET', '/classrooms/c1/assignment', DEV_TOKEN)).body.standardSource).toBeNull();
  });

  test('GET /assignment（生徒）には載せない', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const empty = await call('GET', '/classrooms/c1/assignment', SESSION);
    expect(empty.status).toBe(200);
    expect(empty.body).not.toHaveProperty('standardSource');
    useData({ item: classroom({ standardSource: SOURCE, assignment: { pages: [{ text: 'p' }] } }) });
    const full = await call('GET', '/classrooms/c1/assignment', SESSION);
    expect(full.body).not.toHaveProperty('standardSource');
  });

  test('課題の詳細に載る', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const { body } = await call('GET', '/classrooms/c1', DEV_TOKEN);
    expect(body.standardSource).toEqual(SOURCE);
  });

  test('課題の一覧に載る（値の無い課題は null）', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const withSource = await call('GET', '/classrooms', DEV_TOKEN);
    expect(withSource.body.classrooms[0].standardSource).toEqual(SOURCE);
    useData({ item: classroom() });
    const without = await call('GET', '/classrooms', DEV_TOKEN);
    expect(without.body.classrooms[0].standardSource).toBeNull();
  });
});

describe('引き継ぎ', () => {
  test('複製は値を写す', async () => {
    useData({ item: classroom({ standardSource: SOURCE }) });
    const { status, body } = await call('POST', '/classrooms/c1/duplicate', DEV_TOKEN, {});
    expect(status).toBe(201);
    expect(body.standardSource).toEqual(SOURCE);
    expect(commands('PutCommand', 'Classrooms')[0].input.Item.standardSource).toEqual(SOURCE);
  });

  test('値の無い課題の複製は今までどおり', async () => {
    useData({ item: classroom() });
    const { body } = await call('POST', '/classrooms/c1/duplicate', DEV_TOKEN, {});
    expect(body.standardSource).toBeNull();
    expect(commands('PutCommand', 'Classrooms')[0].input.Item).not.toHaveProperty('standardSource');
  });

  test('共有すると値を写す', async () => {
    useData({ item: classroom({ standardSource: SOURCE, assignment: { pages: [{ text: 'p' }] } }) });
    const { status } = await call('POST', '/shared-assignments', DEV_TOKEN, {
      classroomId: 'c1', title: '自動点灯', visibility: 'limited',
    });
    expect(status).toBe(201);
    expect(commands('PutCommand', 'SharedAssignments')[0].input.Item.standardSource).toEqual(SOURCE);
  });

  test('値の無い課題の共有は今までどおり', async () => {
    useData({ item: classroom({ assignment: { pages: [{ text: 'p' }] } }) });
    await call('POST', '/shared-assignments', DEV_TOKEN, { classroomId: 'c1', title: 'x', visibility: 'limited' });
    expect(commands('PutCommand', 'SharedAssignments')[0].input.Item).not.toHaveProperty('standardSource');
  });

  const sharedItem = (over: Row = {}): Row => ({
    sharedId: 's1', status: 'published', visibility: 'public', title: 'L',
    authorSub: 'dev-test-teacher', content: { pages: [{ text: 'p' }] }, ...over,
  });
  const group = { groupId: 'g1', teacherSub: 'dev-test-teacher', name: '2年1組', studentCount: 30, status: 'active' };

  test('共有の詳細に載る', async () => {
    useData({ item: classroom(), shared: sharedItem({ standardSource: SOURCE }) });
    const { body } = await call('GET', '/shared-assignments/s1', DEV_TOKEN, undefined, { sharedId: 's1' });
    expect(body.standardSource).toEqual(SOURCE);
  });

  test('取り込むと値が課題に載る', async () => {
    useData({ item: classroom(), shared: sharedItem({ standardSource: SOURCE }), group });
    const { status, body } = await call('POST', '/shared-assignments/s1/import', DEV_TOKEN, { groupId: 'g1' }, { sharedId: 's1' });
    expect(status).toBe(201);
    expect(body.standardSource).toEqual(SOURCE);
    expect(commands('PutCommand', 'Classrooms')[0].input.Item.standardSource).toEqual(SOURCE);
  });

  test('値の無い共有の取り込みは今までどおり', async () => {
    useData({ item: classroom(), shared: sharedItem(), group });
    const { body } = await call('POST', '/shared-assignments/s1/import', DEV_TOKEN, { groupId: 'g1' }, { sharedId: 's1' });
    expect(body.standardSource).toBeNull();
    expect(commands('PutCommand', 'Classrooms')[0].input.Item).not.toHaveProperty('standardSource');
  });

  test('共有の中身を取り直すと値も課題に合わせる（載せる・外す）', async () => {
    useData({
      item: classroom({ standardSource: SOURCE, assignment: { pages: [{ text: 'p' }] } }),
      shared: sharedItem(),
    });
    await call('PATCH', '/shared-assignments/s1', DEV_TOKEN, { classroomId: 'c1' }, { sharedId: 's1' });
    const [set] = commands('UpdateCommand', 'SharedAssignments');
    expect(Object.values(set.input.ExpressionAttributeNames)).toContain('standardSource');
    expect(Object.values(set.input.ExpressionAttributeValues)).toContainEqual(SOURCE);

    mockSend.mockReset();
    useData({
      item: classroom({ assignment: { pages: [{ text: 'p' }] } }),
      shared: sharedItem({ standardSource: SOURCE }),
    });
    await call('PATCH', '/shared-assignments/s1', DEV_TOKEN, { classroomId: 'c1' }, { sharedId: 's1' });
    const [remove] = commands('UpdateCommand', 'SharedAssignments');
    expect(remove.input.UpdateExpression).toMatch(/REMOVE .*standardSource/);
  });
});
