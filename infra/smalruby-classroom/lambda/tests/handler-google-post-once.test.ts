// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * Google Classroom への配信を 1 回だけにする（POST /classrooms/{id}/google-assignment）。
 * Google は同じ中身を 2 回送ると課題を 2 つ作る。返事だけが失われることもある。
 */
const mockSend = jest.fn();
jest.mock('@aws-sdk/lib-dynamodb', () => ({
  ...jest.requireActual('@aws-sdk/lib-dynamodb'),
  DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
}));

type Row = Record<string, any>;
const LINK = 'https://smalruby.app/?classcode=abc234';
let item: Row;
let google: Row[];
let calls: string[];
/** 次の配信で起きること */
let next: { status?: number; lost?: boolean; network?: boolean; list?: number };
let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;
const realFetch = global.fetch;

const conditionFailed = () => Object.assign(new Error('condition'), { name: 'ConditionalCheckFailedException' });

const fakeSend = async (cmd: { constructor: { name: string }; input: Row }) => {
  if (cmd.constructor.name === 'GetCommand') return { Item: { ...item } };
  if (cmd.constructor.name !== 'UpdateCommand') return {};
  const { UpdateExpression: expr, ConditionExpression: cond, ExpressionAttributeValues: v = {} } = cmd.input;
  if (cond && cond.includes('googlePostStartedAt')) {
    const started = item.googlePostStartedAt;
    if (item.googleClassroomCourseWorkId || (started !== undefined && started >= v[':stale'])) throw conditionFailed();
  }
  const old = { ...item };
  for (const [, key, value] of expr.matchAll(/(\w+) = (:\w+)/g)) item[key] = v[value];
  const removed = /REMOVE (\w+)/.exec(expr);
  if (removed) delete item[removed[1]];
  return { Attributes: old };
};

const fakeFetch = async (url: string, init: Row) => {
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const fail = (status: number) => reply(status, { error: { code: status, message: 'x', status: 'X' } });
  calls.push(init.method);
  if (init.method === 'GET') return next.list ? fail(next.list) : reply(200, google.length ? { courseWork: google } : {});
  const n = next;
  next = {};
  if (n.network) throw new TypeError('fetch failed');
  if (n.status) {
    if (n.lost) google.unshift({ id: 'cw-lost', alternateLink: 'https://classroom.google.com/lost', materials: [{ link: { url: LINK, title: 'Smalruby' } }] });
    return fail(n.status);
  }
  const made = { id: `cw-${google.length + 1}`, alternateLink: 'https://classroom.google.com/new', materials: [{ link: { url: LINK, title: 'Smalruby' } }] };
  google.unshift(made);
  return reply(200, made);
};

const post = async () => {
  const res = await handler({
    requestContext: { http: { method: 'POST', path: '/classrooms/c1/google-assignment', sourceIp: `10.0.4.${Math.floor(Math.random() * 250)}` } },
    headers: { origin: 'http://localhost:8601', authorization: 'Bearer dummy-bypass', 'x-google-access-token': 'token' },
    pathParameters: { classroomId: 'c1' },
    body: JSON.stringify({ title: '第 1 時', link: LINK }),
  });
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};

beforeEach(() => {
  jest.resetModules();
  process.env.STAGE = 'stg';
  process.env.DEV_BYPASS_TOKEN = 'dummy-bypass';
  item = {
    classroomId: 'c1', teacherSub: 'dev-test-teacher', status: 'active', googleClassroomCourseId: 'course-1',
    ttl: Math.floor(Date.now() / 1000) + 86400,
  };
  google = [];
  calls = [];
  next = {};
  mockSend.mockReset();
  mockSend.mockImplementation(fakeSend);
  global.fetch = fakeFetch as unknown as typeof fetch;
  handler = require('../handler').handler;
});
afterEach(() => { global.fetch = realFetch; });

test('ふつうの配信では、Google の一覧を読まない。始めた印は残さない', async () => {
  const res = await post();
  expect(res.status).toBe(201);
  expect(calls).toEqual(['POST']);
  expect(item.googleClassroomCourseWorkId).toBe('cw-1');
  expect(item.googlePostStartedAt).toBeUndefined();
});

test('もう配信した課題は、もう一度送らずに、前の配信を返す', async () => {
  await post();
  const res = await post();
  expect(res).toMatchObject({ status: 200, body: { courseWorkId: 'cw-1', alreadyPosted: true } });
  expect(google).toHaveLength(1);
});

test('配信の途中にもう一度押しても、2 つめを始めない', async () => {
  item.googlePostStartedAt = Date.now() - 1000;
  const res = await post();
  expect(res).toMatchObject({ status: 409, body: { reason: 'googlePostInProgress' } });
  expect(calls).toEqual([]);
});

test.each([['5xx', { status: 503, lost: true }]])('課題ができたのに返事が %s なら、一覧で見つけて配信できたことにする', async (_n, n) => {
  next = n;
  const res = await post();
  expect(res).toMatchObject({ status: 201, body: { courseWorkId: 'cw-lost' } });
  expect(google).toHaveLength(1);
  expect(item.googleClassroomCourseWorkId).toBe('cw-lost');
});

test('返事が無く、一覧も読めなければ「分からない」と返し、次は一覧を調べてから配信する', async () => {
  next = { status: 503, lost: true, list: 503 };
  const listStatus = 503;
  const orig = global.fetch;
  global.fetch = (async (u: string, i: Row) => (i.method === 'GET'
    ? new Response('{}', { status: listStatus }) : orig(u, i as RequestInit))) as unknown as typeof fetch;
  expect(await post()).toMatchObject({ status: 502, body: { reason: 'googlePostUnknown' } });
  global.fetch = orig;
  expect(await post()).toMatchObject({ status: 201, body: { courseWorkId: 'cw-lost' } });
  expect(google).toHaveLength(1);
});

test('通信が切れて課題ができていなければ失敗を返し、すぐにやり直せる', async () => {
  next = { network: true };
  expect((await post()).status).toBe(502);
  expect((await post()).status).toBe(201);
  expect(google).toHaveLength(1);
});

test.each([[401, 'googleTokenExpired'], [403, 'googlePermissionDenied'], [404, 'googleCourseNotFound'], [400, 'googleInvalidRequest']])(
  'Google に断られた（%i）ときは今までの理由を返し、すぐにやり直せる', async (status, reason) => {
    next = { status };
    expect(await post()).toMatchObject({ status, body: { reason } });
    expect(item.googlePostStartedAt).toBeUndefined();
    expect((await post()).status).toBe(201);
    expect(calls).toEqual(['POST', 'POST']);
  });

test('前の配信が途中で落ちたまま時間がたっていたら、一覧を調べてから配信する', async () => {
  item.googlePostStartedAt = Date.now() - 60_000;
  google = [{ id: 'cw-old', alternateLink: 'https://classroom.google.com/old', materials: [{ link: { url: LINK } }] }];
  expect(await post()).toMatchObject({ status: 201, body: { courseWorkId: 'cw-old' } });
  expect(calls).toEqual(['GET']);
});
