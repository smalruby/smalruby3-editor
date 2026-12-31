// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * GET /classrooms/{id}/my-class-submissions（#3814）。
 * 生徒が、同じクラスの課題ごとに自分の席の最新の提出（画像だけ）を読む。ふりかえりのため。
 * 設計の正は docs/classroom/architecture.md の「自分の提出のふりかえり」。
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
    S3Client: jest.fn(() => ({ send: jest.fn(async () => ({})) })),
  };
});

type Row = Record<string, any>;

const FUTURE = () => Math.floor(Date.now() / 1000) + 3600;
const CSID = '11111111-1111-4111-8111-111111111111';
const TEACHER = 'dev-test-teacher';

let tables: Record<string, Row[]>;

const keyOf: Record<string, string[]> = {
  Classrooms: ['classroomId'],
  ClassroomGroups: ['groupId'],
  ClassroomMemberships: ['classroomId', 'memberId'],
  ClassroomSubmissions: ['classroomId', 'submissionId'],
};

const findRow = (table: string, key: Row) =>
  (tables[table] || []).find(r => (keyOf[table] || Object.keys(key)).every(k => r[k] === key[k]));

const fakeSend = (cmd: { constructor: { name: string }; input: Row }) => {
  const name = cmd.constructor.name;
  const input = cmd.input;
  const table = input.TableName as string;
  tables[table] = tables[table] || [];
  if (name === 'GetCommand') {
    return Promise.resolve({ Item: findRow(table, input.Key) });
  }
  if (name === 'QueryCommand') {
    const values = input.ExpressionAttributeValues || {};
    let items = tables[table];
    if (input.IndexName === 'groupId-index') items = items.filter(r => r.groupId === values[':gid']);
    else if (input.IndexName === 'sessionToken-index') items = items.filter(r => r.sessionToken === values[':st']);
    else if (input.IndexName === 'classroomId-memberId-index') {
      items = items.filter(r => r.classroomId === values[':cid'] && r.memberId === values[':mid']);
    } else if (values[':cid'] !== undefined) items = items.filter(r => r.classroomId === values[':cid']);
    else items = [];
    return Promise.resolve({ Items: items.map(r => ({ ...r })), Count: items.length });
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

const submission = (classroomId: string, submissionId: string, seat: number, over: Row = {}): Row => ({
  classroomId, submissionId, memberId: `seat-${String(seat).padStart(2, '0')}`,
  displayName: 'たろう', projectName: '作品', status: 'submitted', submittedAt: '2026-10-02T00:00:00.000Z',
  s3Key: `${classroomId}/${submissionId}/project.sb3`,
  thumbnailS3Key: `${classroomId}/${submissionId}/thumbnail.png`,
  screenshotCount: 2, screenshotLabels: ['ねこ', 'いぬ'], ttl: FUTURE(), ...over,
});

let handler: (event: unknown) => Promise<{ statusCode?: number; body?: string }>;

beforeEach(() => {
  jest.resetModules();
  process.env.STAGE = 'stg';
  process.env.DEV_BYPASS_TOKEN = 'dummy-bypass';
  tables = {
    ClassroomGroups: [group()],
    Classrooms: [
      classroom('c1', { topic: 'A', sortDate: '2026-10-01' }),
      classroom('c2', { topic: 'A', sortDate: '2026-10-08' }),
      classroom('c3', { topic: 'B', sortDate: '2026-11-01' }),
      classroom('c4', { topic: 'B', sortDate: '2026-12-01', status: 'archived' }),
      classroom('other', { groupId: 'g2' }),
      classroom('solo', { groupId: undefined }),
    ],
    ClassroomMemberships: [member('c2', 5, { classSeatId: CSID })],
    ClassroomSubmissions: [],
  };
  mockSend.mockReset();
  mockSend.mockImplementation(fakeSend);
  handler = require('../handler').handler;
});

const STUDENT = 'tok-c2-5';

const list = async (id = 'c2', token = STUDENT) => {
  const res = await handler({
    requestContext: { http: { method: 'GET', path: `/classrooms/${id}/my-class-submissions`, sourceIp: '10.0.3.1' } },
    headers: { origin: 'http://localhost:8601', authorization: `Bearer ${token}` },
    pathParameters: { classroomId: id },
  });
  return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};

describe('GET /classrooms/{id}/my-class-submissions', () => {
  test('課題ごとに自分の席の最新の提出の画像を返す（提出の無い課題は状態だけ）', async () => {
    tables.ClassroomSubmissions.push(
      submission('c1', 'old', 5, { submittedAt: '2026-10-01T00:00:00.000Z', screenshotCount: 0 }),
      submission('c1', 'new', 5, {
        submittedAt: '2026-10-03T00:00:00.000Z', status: 'returned', teacherComment: 'よくできました',
      }),
      submission('c3', 's3', 5, { teacherComment: 'まだ返していないコメント', screenshotLabels: undefined }),
    );
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.groupId).toBe('g1');
    expect(res.body.className).toBe('2年1組');
    expect(res.body.topics).toEqual(['A', 'B']);
    expect(res.body.assignments).toEqual([
      {
        classroomId: 'c1', name: '課題 c1', topic: 'A', sortDate: '2026-10-01', lessonDateUndecided: false,
        status: 'returned', description: null,
        taught: false, standardSource: null, hasLesson: false, submitWork: true, archived: false,
        submission: {
          submittedAt: '2026-10-03T00:00:00.000Z',
          projectName: '作品',
          projectNameWritten: null,
          thumbnailUrl: 'https://signed.example/c1/new/thumbnail.png',
          screenshotUrls: [
            'https://signed.example/c1/new/screenshot-0.png',
            'https://signed.example/c1/new/screenshot-1.png',
          ],
          screenshotLabels: ['ねこ', 'いぬ'],
          teacherComment: 'よくできました',
          resubmitRequested: false,
          previousTeacherComment: null,
        },
      },
      {
        classroomId: 'c2', name: '課題 c2', topic: 'A', sortDate: '2026-10-08', lessonDateUndecided: false,
        status: 'inProgress', description: null, submission: null,
        taught: true, standardSource: null, hasLesson: false, submitWork: true, archived: false,
      },
      {
        classroomId: 'c3', name: '課題 c3', topic: 'B', sortDate: '2026-11-01', lessonDateUndecided: false,
        status: 'submitted', description: null,
        taught: false, standardSource: null, hasLesson: false, submitWork: true, archived: false,
        submission: {
          submittedAt: '2026-10-02T00:00:00.000Z',
          projectName: '作品',
          projectNameWritten: null,
          thumbnailUrl: 'https://signed.example/c3/s3/thumbnail.png',
          screenshotUrls: [
            'https://signed.example/c3/s3/screenshot-0.png',
            'https://signed.example/c3/s3/screenshot-1.png',
          ],
          screenshotLabels: null,
          // 返却していない提出の先生のコメントは返さない
          teacherComment: null,
          resubmitRequested: false,
          previousTeacherComment: null,
        },
      },
    ]);
    expect(res.body.todayAssignmentId).toBeNull();
    expect(res.body.currentExpired).toBe(false);
  });

  test('課題ごとに説明（生徒が課題の画面で読む、最初の空でないページの文）を返す（#4438）', async () => {
    const find = (id: string) => tables.Classrooms.find(c => c.classroomId === id)!;
    find('c1').assignment = {
      pages: [{ text: '', imageKey: 'c1/assignment/a.png' }, { text: '  ねこを動かそう\n2 行目  ' }],
    };
    find('c2').assignment = { pages: [{ text: 'くり返しを使おう' }], starterKey: 'c2/assignment/starter.sb3' };
    find('c3').assignment = { starterKey: 'c3/assignment/starter.sb3' };
    const res = await list();
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.assignments.map((a: Row) => [a.classroomId, a.description]));
    expect(byId).toEqual({ c1: 'ねこを動かそう\n2 行目', c2: 'くり返しを使おう', c3: null });
  });

  test('説明のほかに課題の項目（画像やスターターのキー・レッスンの設定の中身）を含めない（#4438）。標準課題の元は class-assignments と同じ {id, version} だけ（#5513）', async () => {
    const c1 = tables.Classrooms.find(c => c.classroomId === 'c1')!;
    c1.assignment = { pages: [{ text: 'ねこを動かそう', imageKey: 'c1/assignment/secret-image.png' }], starterKey: 'c1/assignment/starter.sb3' };
    c1.standardSource = { id: 'std-1', version: '1.0.0', note: 'teacher-only-source' };
    c1.lesson = { courseId: 'jhs-intro', challengeIds: ['ch-1'], scoring: 'teacher-only-note' };
    c1.joinCode = 'secret';
    const { body } = await list();
    expect(body.assignments[0].standardSource).toEqual({ id: 'std-1', version: '1.0.0' });
    const text = JSON.stringify(body);
    expect(text).toContain('ねこを動かそう');
    expect(text).not.toContain('secret-image');
    expect(text).not.toContain('starter.sb3');
    expect(text).not.toContain('teacher-only-source');
    expect(text).not.toContain('jhs-intro');
    expect(text).not.toContain('secret');
    expect(text).not.toContain('teacher-only-note');
  });

  test('ほかの席の提出・ほかのクラスの課題は返さない', async () => {
    tables.ClassroomSubmissions.push(
      submission('c1', 'peer', 6),
      submission('other', 'x', 5),
    );
    const res = await list();
    const ids = res.body.assignments.map((a: Row) => a.classroomId);
    expect(ids).toEqual(['c1', 'c2', 'c3']);
    expect(res.body.assignments.every((a: Row) => a.submission === null)).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('peer');
    expect(JSON.stringify(res.body)).not.toContain('other');
  });

  test('作品ファイル（.sb3）の URL とニックネームを含まない', async () => {
    tables.ClassroomSubmissions.push(submission('c1', 's1', 5));
    const res = await list();
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('project.sb3');
    expect(text).not.toContain('projectUrl');
    expect(text).not.toContain('たろう');
    expect(text).not.toContain('memberId');
  });

  test('作品の名前と「自分で書いた」印を返す。印の無い古い提出は null（#5720）', async () => {
    tables.ClassroomSubmissions.push(
      submission('c1', 's1', 5, { projectName: 'おばあちゃんの買い物メモ', projectNameWritten: true }),
      submission('c2', 's2', 5, { projectName: '課題 c2', projectNameWritten: false }),
      submission('c3', 's3', 5, { projectName: undefined }),
    );
    const byId = Object.fromEntries((await list()).body.assignments.map((a: Row) => [a.classroomId, a.submission]));
    expect(byId.c1).toMatchObject({ projectName: 'おばあちゃんの買い物メモ', projectNameWritten: true });
    expect(byId.c2).toMatchObject({ projectName: '課題 c2', projectNameWritten: false });
    expect(byId.c3).toMatchObject({ projectName: null, projectNameWritten: null });
  });

  test('アップロードが済んでいない提出は無いものとして扱う', async () => {
    tables.ClassroomSubmissions.push(submission('c1', 'pending', 5, { status: 'uploading' }));
    const res = await list();
    const c1 = res.body.assignments.find((a: Row) => a.classroomId === 'c1');
    expect(c1.status).toBe('todo');
    expect(c1.submission).toBeNull();
  });

  test('TTL が切れた提出は無いものとして扱う（消えるのを待っている行を見せない）', async () => {
    tables.ClassroomSubmissions.push(
      submission('c1', 'live', 5, { submittedAt: '2026-10-01T00:00:00.000Z' }),
      submission('c1', 'expired', 5, { submittedAt: '2026-10-05T00:00:00.000Z', ttl: Math.floor(Date.now() / 1000) - 60 }),
      submission('c3', 'gone', 5, { ttl: Math.floor(Date.now() / 1000) - 60 }),
    );
    const res = await list();
    const c1 = res.body.assignments.find((a: Row) => a.classroomId === 'c1');
    expect(c1.status).toBe('submitted');
    expect(c1.submission.thumbnailUrl).toBe('https://signed.example/c1/live/thumbnail.png');
    const c3 = res.body.assignments.find((a: Row) => a.classroomId === 'c3');
    expect(c3.status).toBe('todo');
    expect(c3.submission).toBeNull();
  });

  test('パスとセッションの課題が違えば 401', async () => {
    expect((await list('c1')).status).toBe(401);
  });

  test('クラスに属さない課題は空の一覧', async () => {
    tables.ClassroomMemberships.push(member('solo', 2));
    const res = await list('solo', 'tok-solo-2');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ groupId: null, assignments: [], todayAssignmentId: null, currentExpired: false });
  });

  test('もう一度の印は返却済みのときだけ、前のコメントはあれば返す（#5513）', async () => {
    tables.ClassroomSubmissions.push(
      submission('c1', 'a', 5, { status: 'returned', teacherComment: '直そう', resubmitRequested: true }),
      submission('c3', 'b', 5, { resubmitRequested: true, previousTeacherComment: '前のコメント' }),
    );
    const byId = Object.fromEntries((await list()).body.assignments.map((a: Row) => [a.classroomId, a.submission]));
    expect(byId.c1).toMatchObject({ teacherComment: '直そう', resubmitRequested: true, previousTeacherComment: null });
    expect(byId.c3).toMatchObject({
      teacherComment: null, resubmitRequested: false, previousTeacherComment: '前のコメント',
    });
  });

  test('今日の課題・授業をしたか・レッスンの有無と作品を出す課題かを返す（#5513）', async () => {
    const find = (id: string) => tables.Classrooms.find(c => c.classroomId === id)!;
    tables.ClassroomGroups[0].todayAssignmentId = 'c3';
    tables.ClassroomMemberships.push(member('c1', 7));
    find('c1').lesson = { courseId: 'jhs-intro', challengeIds: ['ch-1'], submitWork: false };
    find('c3').lesson = { courseId: 'jhs-intro', challengeIds: ['ch-1'], submitWork: true };
    const { body } = await list();
    expect(body.todayAssignmentId).toBe('c3');
    expect(body.assignments.map((a: Row) => [a.classroomId, a.taught, a.hasLesson, a.submitWork])).toEqual([
      ['c1', true, true, false], ['c2', true, false, true], ['c3', false, true, true],
    ]);
  });

  test('いまの課題の保存期限が切れていても、残りの回を返す（#5513）', async () => {
    tables.Classrooms.find(c => c.classroomId === 'c2')!.ttl = Math.floor(Date.now() / 1000) - 60;
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.currentExpired).toBe(true);
    expect(res.body.assignments.map((a: Row) => a.classroomId)).toEqual(['c1', 'c3']);
  });

  test('いまの課題がアーカイブされていても、残りの回とその回を返す。ほかのアーカイブは返さない（#5513）', async () => {
    tables.Classrooms.find(c => c.classroomId === 'c2')!.status = 'archived';
    tables.ClassroomGroups[0].todayAssignmentId = 'c2';
    tables.ClassroomSubmissions.push(submission('c2', 'mine', 5), submission('c4', 'hidden', 5));
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.assignments.map((a: Row) => [a.classroomId, a.archived])).toEqual([
      ['c1', false], ['c2', true], ['c3', false],
    ]);
    expect(res.body.assignments[1].submission.thumbnailUrl).toContain('c2/mine/');
    // アーカイブした課題は、もう「今日の課題」ではない（class-assignments と同じ）
    expect(res.body.todayAssignmentId).toBeNull();
    expect(res.body.currentExpired).toBe(false);
  });

  test('アーカイブされて保存期限も切れた課題は、その回を返さず、残りの回だけを返す（#5513）', async () => {
    Object.assign(tables.Classrooms.find(c => c.classroomId === 'c2')!, {
      status: 'archived', ttl: Math.floor(Date.now() / 1000) - 60,
    });
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.currentExpired).toBe(true);
    expect(res.body.assignments.map((a: Row) => a.classroomId)).toEqual(['c1', 'c3']);
  });

  test('アーカイブでも active でもない課題は 404。class-assignments はアーカイブで 404 のまま（#5513）', async () => {
    const c2 = tables.Classrooms.find(c => c.classroomId === 'c2')!;
    c2.status = 'deleted';
    expect((await list()).status).toBe(404);
    c2.status = 'archived';
    const res = await handler({
      requestContext: { http: { method: 'GET', path: '/classrooms/c2/class-assignments', sourceIp: '10.0.3.1' } },
      headers: { origin: 'http://localhost:8601', authorization: `Bearer ${STUDENT}` },
      pathParameters: { classroomId: 'c2' },
    });
    expect(res.statusCode).toBe(404);
  });
});
