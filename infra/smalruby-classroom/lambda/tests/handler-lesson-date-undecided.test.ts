// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * 課題の授業日が未定（`lessonDateUndecided: true`, issue #3481 / #3470）の handler 分。
 *
 * 守る性質（どれも後方互換な追加）:
 *
 * 1. POST /classrooms は任意の `lessonDateUndecided: true` を保存する。`sortDate` はこれまでどおり
 *    作成時刻（並べる鍵）。送らない・false なら保存しない。boolean でない値は 400。
 * 2. PATCH は `lessonDateUndecided: true` で付け、`sortDate`（授業日）か `lessonDateUndecided: false`
 *    で外す。
 * 3. 先生の読む応答（作成・更新・課題の一覧・課題の詳細・複製・取り込み）に boolean で載る。
 *    属性の無い古い課題は false。
 * 4. 複製・取り込みは写さない（複製した課題は今日の授業日）。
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
const CLASS_TTL = Math.floor(Date.now() / 1000) + 3600;

const classroom = (over: Row = {}): Row => ({
  classroomId: 'c1',
  status: 'active',
  teacherSub: 'dev-test-teacher',
  assignmentName: '第3回',
  className: '2年1組',
  studentCount: 30,
  joinCode: 'abcdef',
  createdAt: '2026-10-08T00:00:00.000Z',
  sortDate: '2026-10-08T00:00:00.000Z',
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
    if (name === 'QueryCommand' && input.TableName === 'Classrooms' && input.IndexName === 'teacherSub-index') {
      return Promise.resolve({ Items: [item] });
    }
    if (name === 'QueryCommand') return Promise.resolve({ Items: [] });
    if (name === 'UpdateCommand' && input.TableName === 'Classrooms') {
      // UpdateExpression の SET / REMOVE をそのまま当てた ALL_NEW を返す。
      const next: Row = { ...item };
      const names = input.ExpressionAttributeNames || {};
      const values = input.ExpressionAttributeValues || {};
      const [setPart, removePart] = String(input.UpdateExpression).replace(/^SET /, '').split(' REMOVE ');
      for (const assign of setPart.split(', ')) {
        const [n, v] = assign.split(' = ');
        next[names[n] || n] = values[v];
      }
      for (const n of (removePart || '').split(', ').filter(Boolean)) {
        delete next[names[n] || n];
      }
      return Promise.resolve({ Attributes: next });
    }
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

  test('lessonDateUndecided: true を保存し、sortDate は作成時刻のまま', async () => {
    useData({ item: classroom() });
    const { status, body } = await create({ lessonDateUndecided: true });
    expect(status).toBe(201);
    expect(body.lessonDateUndecided).toBe(true);
    const [put] = commands('PutCommand', 'Classrooms');
    expect(put.input.Item.lessonDateUndecided).toBe(true);
    expect(put.input.Item.sortDate).toBe(put.input.Item.createdAt);
    expect(body.sortDate).toBe(body.createdAt);
  });

  test('送らなければ今までどおり（保存しない・応答は false）', async () => {
    useData({ item: classroom() });
    const { status, body } = await create();
    expect(status).toBe(201);
    expect(body.lessonDateUndecided).toBe(false);
    expect(commands('PutCommand', 'Classrooms')[0].input.Item).not.toHaveProperty('lessonDateUndecided');
  });

  test('false も保存しない', async () => {
    useData({ item: classroom() });
    const { status, body } = await create({ lessonDateUndecided: false });
    expect(status).toBe(201);
    expect(body.lessonDateUndecided).toBe(false);
    expect(commands('PutCommand', 'Classrooms')[0].input.Item).not.toHaveProperty('lessonDateUndecided');
  });

  test('boolean でない値は 400（課題を作らない）', async () => {
    useData({ item: classroom() });
    const { status, body } = await create({ lessonDateUndecided: 'yes' });
    expect(status).toBe(400);
    expect(body.error).toMatch(/lessonDateUndecided/);
    expect(commands('PutCommand', 'Classrooms')).toHaveLength(0);
  });
});

describe('PATCH /classrooms/{id}（課題を直す）', () => {
  const patch = (body: Row) => call('PATCH', '/classrooms/c1', DEV_TOKEN, body);
  const update = () => commands('UpdateCommand', 'Classrooms')[0];

  test('lessonDateUndecided: true で未定に戻す', async () => {
    useData({ item: classroom() });
    const { status, body } = await patch({ lessonDateUndecided: true });
    expect(status).toBe(200);
    expect(body.lessonDateUndecided).toBe(true);
    expect(Object.values(update().input.ExpressionAttributeNames)).toContain('lessonDateUndecided');
    expect(Object.values(update().input.ExpressionAttributeValues)).toContain(true);
  });

  test('sortDate（授業日）を送ると未定を外す', async () => {
    useData({ item: classroom({ lessonDateUndecided: true }) });
    const { status, body } = await patch({ sortDate: '2026-12-15' });
    expect(status).toBe(200);
    expect(body.lessonDateUndecided).toBe(false);
    expect(update().input.UpdateExpression).toMatch(/REMOVE .*lessonDateUndecided/);
  });

  test('lessonDateUndecided: false でも外す', async () => {
    useData({ item: classroom({ lessonDateUndecided: true }) });
    const { body } = await patch({ lessonDateUndecided: false });
    expect(body.lessonDateUndecided).toBe(false);
    expect(update().input.UpdateExpression).toMatch(/REMOVE .*lessonDateUndecided/);
  });

  test('sortDate と lessonDateUndecided: true を同時に送ると未定のまま（SET と REMOVE を重ねない）', async () => {
    useData({ item: classroom() });
    const { status, body } = await patch({ sortDate: '2026-12-15', lessonDateUndecided: true });
    expect(status).toBe(200);
    expect(body.lessonDateUndecided).toBe(true);
    expect(update().input.UpdateExpression).not.toContain('REMOVE');
  });

  test('送らない PATCH は値を保つ', async () => {
    useData({ item: classroom({ lessonDateUndecided: true }) });
    const { body } = await patch({ assignmentName: '第4回' });
    expect(body.lessonDateUndecided).toBe(true);
    expect(Object.values(update().input.ExpressionAttributeNames)).not.toContain('lessonDateUndecided');
    expect(update().input.UpdateExpression).not.toContain('REMOVE');
  });

  test('boolean でない値は 400', async () => {
    useData({ item: classroom() });
    const { status } = await patch({ lessonDateUndecided: 1 });
    expect(status).toBe(400);
    expect(commands('UpdateCommand', 'Classrooms')).toHaveLength(0);
  });
});

describe('先生の読む応答', () => {
  test('課題の詳細に載る（属性の無い古い課題は false）', async () => {
    useData({ item: classroom({ lessonDateUndecided: true }) });
    expect((await call('GET', '/classrooms/c1', DEV_TOKEN)).body.lessonDateUndecided).toBe(true);
    useData({ item: classroom() });
    expect((await call('GET', '/classrooms/c1', DEV_TOKEN)).body.lessonDateUndecided).toBe(false);
  });

  test('課題の一覧に載る（属性の無い古い課題は false）', async () => {
    useData({ item: classroom({ lessonDateUndecided: true }) });
    expect((await call('GET', '/classrooms', DEV_TOKEN)).body.classrooms[0].lessonDateUndecided).toBe(true);
    useData({ item: classroom() });
    expect((await call('GET', '/classrooms', DEV_TOKEN)).body.classrooms[0].lessonDateUndecided).toBe(false);
  });
});

describe('複製・取り込みは写さない', () => {
  test('複製した課題は授業日が決まっている（今日）', async () => {
    useData({ item: classroom({ lessonDateUndecided: true }) });
    const { status, body } = await call('POST', '/classrooms/c1/duplicate', DEV_TOKEN, {});
    expect(status).toBe(201);
    expect(body.lessonDateUndecided).toBe(false);
    expect(commands('PutCommand', 'Classrooms')[0].input.Item).not.toHaveProperty('lessonDateUndecided');
  });

  test('みんなの課題の取り込みも false', async () => {
    const group = { groupId: 'g1', teacherSub: 'dev-test-teacher', name: '2年1組', studentCount: 30, status: 'active' };
    const shared = {
      sharedId: 's1', status: 'published', visibility: 'public', title: 'L',
      authorSub: 'dev-test-teacher', content: { pages: [{ text: 'p' }] }, lessonDateUndecided: true,
    };
    useData({ item: classroom(), shared, group });
    const { status, body } = await call('POST', '/shared-assignments/s1/import', DEV_TOKEN, { groupId: 'g1' }, { sharedId: 's1' });
    expect(status).toBe(201);
    expect(body.lessonDateUndecided).toBe(false);
    expect(commands('PutCommand', 'Classrooms')[0].input.Item).not.toHaveProperty('lessonDateUndecided');
  });
});
