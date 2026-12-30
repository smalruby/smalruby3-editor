import { googleClassroomMock, googleClassroomMockScenario } from '../google-classroom-mock';

const ON = { stage: 'stg', devBypassToken: 'dummy-bypass' };
const get = async (scenario: string, path: string, method = 'GET') => {
  const response = googleClassroomMock(scenario, method, path);
  return { status: response.status, body: await response.json() as any };
};
const send = async (scenario: string, path: string, body: unknown) => {
  const response = googleClassroomMock(scenario, 'POST', path, body);
  return { status: response.status, body: await response.json() as any };
};
const LIST = 'courses?teacherId=me&courseStates=ACTIVE&pageSize=100';

describe('googleClassroomMockScenario（モックを使うかどうか）', () => {
  test('stg で確認用のログインが有効なときだけ使う', () => {
    expect(googleClassroomMockScenario('mock-google:ok', ON)).toBe('ok');
  });
  test.each([
    ['本番', { stage: 'prod', devBypassToken: 'dummy-bypass' }],
    ['知らないステージ', { stage: 'production', devBypassToken: 'dummy-bypass' }],
    ['確認用のログインが無い', { stage: 'stg', devBypassToken: '' }],
  ])('%s では使わない', (_name, env) => {
    expect(googleClassroomMockScenario('mock-google:ok', env)).toBeNull();
  });
  test('本物のトークンと、知らない場面では使わない', () => {
    expect(googleClassroomMockScenario('ya29.real', ON)).toBeNull();
    expect(googleClassroomMockScenario('mock-google:unknown', ON)).toBeNull();
    expect(googleClassroomMockScenario('mock-google:constructor', ON)).toBeNull();
  });
});

describe('googleClassroomMock（本物から採った形）', () => {
  test('生徒は、何人頼んでも 1 回に 30 人までで、続きの印が付く', async () => {
    const list = await get('ok', LIST);
    const big = list.body.courses.find((c: any) => c.section === '２年１組');
    const first = await get('ok', `courses/${big.id}/students?pageSize=100`);
    expect(first.body.students).toHaveLength(30);
    const next = await get('ok', `courses/${big.id}/students?pageSize=100&pageToken=${first.body.nextPageToken}`);
    expect(next.body.students).toHaveLength(6);
    expect(next.body.nextPageToken).toBeUndefined();
  });
  test('生徒が 0 人のクラスは、students の欄そのものが無い', async () => {
    const list = await get('ok', LIST);
    const none = list.body.courses.find((c: any) => c.section === '３年２組');
    expect((await get('ok', `courses/${none.id}/students?pageSize=0`)).body).toEqual({});
  });
  test('学年の欄は無く、セクションの無いクラスがある', async () => {
    const { courses } = (await get('ok', LIST)).body;
    expect(courses.every((c: any) => !('levels' in c))).toBe(true);
    expect(courses.some((c: any) => !('section' in c))).toBe(true);
  });
  test('100 を超えるクラスは、続きのページに分かれる', async () => {
    const first = await get('many', LIST);
    expect(first.body.courses).toHaveLength(100);
    const next = await get('many', `${LIST}&pageToken=${first.body.nextPageToken}`);
    expect(next.body.courses).toHaveLength(20);
  });
  test.each([['denied', 403, 'PERMISSION_DENIED'], ['expired', 401, 'UNAUTHENTICATED']])(
    '%s は %d を返す', async (scenario, status, name) => {
      expect(await get(scenario, LIST)).toMatchObject({ status, body: { error: { code: status, status: name } } });
    });
  test('クラスが無い・自分のものでないクラス・名簿だけ読めない', async () => {
    expect((await get('empty', LIST)).body).toEqual({});
    expect((await get('ok', 'courses/1')).status).toBe(404);
    expect((await get('noroster', LIST)).status).toBe(200);
    expect((await get('noroster', 'courses/mock-1/students?pageSize=0')).status).toBe(403);
  });
  test('配信: 本物と同じ形で返し、リンクの題はページの題に置きかわる', async () => {
    const link = { url: 'https://smalruby.app/?classcode=abc234', title: 'スモウルビーで開く' };
    const work = { title: '第 1 時', workType: 'ASSIGNMENT', state: 'PUBLISHED', materials: [{ link }] };
    const { status, body } = await send('ok', 'courses/mock-1/courseWork', work);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      courseId: 'mock-1', title: '第 1 時', state: 'PUBLISHED', associatedWithDeveloper: true, assigneeMode: 'ALL_STUDENTS',
      materials: [{ link: { url: link.url, title: 'Smalruby' } }],
    });
    expect(body.alternateLink).toMatch(/^https:\/\/classroom\.google\.com\//);
    const list = await get('ok', 'courses/mock-1/courseWork?pageSize=100');
    expect(list.body.courseWork.map((w: any) => w.id)).toContain(body.id);
  });
  test('配信のまだ無いクラスの一覧は、欄そのものが無い', async () => {
    expect((await get('ok', 'courses/mock-2/courseWork')).body).toEqual({});
  });
  test('配信だけができない場面: 許可が足りない・先生でない・返事だけ失われる', async () => {
    expect(await send('nopost', 'courses/mock-1/courseWork', {})).toMatchObject({
      status: 403, body: { error: { details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } },
    });
    expect((await get('nopost', LIST)).status).toBe(200);
    expect((await send('notteacher', 'courses/mock-1/courseWork', {})).status).toBe(404);
    expect((await send('lostpost', 'courses/mock-3/courseWork', { title: 'あ' })).status).toBe(503);
    expect((await get('lostpost', 'courses/mock-3/courseWork')).body.courseWork).toHaveLength(1);
  });
  test('トピックは、いまの許可では読めない', async () => {
    expect((await get('ok', 'courses/mock-1/topics')).status).toBe(403);
  });
  test('まだ形を採っていない呼び出しは、成功したふりをしない', async () => {
    expect((await send('ok', 'courses/mock-1/topics', { name: 'x' })).status).toBe(501);
    expect((await send('ok', 'courses', { name: 'x' })).status).toBe(501);
  });
});
