/**
 * stg だけで使う、Google Classroom の代わり。
 *
 * 人間が Google にログインしなくても、クラスの取り込みを画面からサーバーまで通して確かめるためのもの。
 * 応答の形（1 回に返る人数・欄の有無・続きの印・失敗の形）は本物から採り、名前と人数は作った値にしてある。
 * 形を採っていない呼び出しは 501 にする（成功したふりをすると、本物で動かないことに気づけない）。
 * 0 件のときは、欄そのものが無い。
 *
 * 配信した課題は、Lambda のこの 1 つが動いているあいだだけ覚える（返事だけが失われたあと、一覧で見つける場面のため）。
 *
 * 使うのは、`X-Google-Access-Token` が `mock-google:<場面>` で、stg で、確認用のログイン（DEV_BYPASS_TOKEN）が
 * 有効なときだけ。本番では、この値はただの無効なトークンとして Google に送られ、断られる。
 */
const PREFIX = 'mock-google:';
/** 本物は、pageSize を 100 にしても、生徒を 1 回に 30 人までしか返さない。 */
const STUDENTS_PER_PAGE = 30;
const COURSES_PER_PAGE = 100;

interface MockCourse { id: string; name: string; section?: string; students: number; creationTime: string }

const toCourses = (rows: Array<[string, string, number]>): MockCourse[] =>
  rows.map(([name, section, students], i) => ({
    id: `mock-${i + 1}`, name, ...(section ? { section } : {}), students,
    creationTime: `${/2026/.test(name) ? 2026 : 2027}-04-0${(i % 9) + 1}T01:00:00.000Z`,
  }));

const CLASSES = toCourses([
  ['技術2027', '１年１組', 34],
  ['技術2027', '１年２組', 35],
  ['技術2027', '２年１組', 36],
  ['技術2027', '２年２組', 31],
  ['技術2027', '２年３組', 30],
  ['技術2027', '３年１組', 29],
  ['技術2027', '３年２組', 0],
  ['技術2026', '２年１組', 33],
  ['学級活動', '２年１組', 36],
  ['生徒会', '', 12],
  ['技術・家庭科研究会', '2027年度', 5],
]);
const MANY = toCourses(Array.from({ length: 120 }, (_, i) => ['技術2027', `${i + 1}組`, 3]));

/** 場面 → クラスの一覧。denied / expired / noroster と、配信だけができない nopost / notteacher / lostpost は、下で失敗を返す。 */
const SCENARIOS = new Map<string, MockCourse[]>([
  ['ok', CLASSES], ['many', MANY], ['empty', []], ['denied', CLASSES], ['expired', CLASSES], ['noroster', CLASSES],
  ['nopost', CLASSES], ['notteacher', CLASSES], ['lostpost', CLASSES],
]);

/**
 * このトークンでモックを使うか。
 * @param accessToken - `X-Google-Access-Token` の値
 * @param env - ステージと、確認用のログインの値
 * @returns 場面の名前。使わないときは null
 */
export function googleClassroomMockScenario(
  accessToken: string,
  env: { stage: string; devBypassToken: string },
): string | null {
  if (env.stage !== 'stg' || !env.devBypassToken || !accessToken.startsWith(PREFIX)) return null;
  const scenario = accessToken.slice(PREFIX.length);
  return SCENARIOS.has(scenario) ? scenario : null;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const failure = (code: number, status: string): Response =>
  json(code, { error: { code, message: `Mock: ${status}`, status } });

/** `key` の配列を 1 ページぶん返す。空なら欄そのものを出さず、続きがあるときだけ印を付ける。 */
const page = (key: string, all: unknown[], size: number, token: string | null): Response => {
  const from = Number(token) || 0;
  const items = all.slice(from, from + size);
  return json(200, {
    ...(items.length ? { [key]: items } : {}),
    ...(from + size < all.length ? { nextPageToken: String(from + size) } : {}),
  });
};

/** 許可（スコープ）が足りないとき。本物は `details` に理由が付く。 */
const scopeMissing = (): Response => json(403, {
  error: {
    code: 403, message: 'Request had insufficient authentication scopes.', status: 'PERMISSION_DENIED',
    details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT', domain: 'googleapis.com' }],
  },
});

/** 場面とクラス → 配信した課題（新しいものが先）。古いものは捨てる。 */
const posted = new Map<string, Array<Record<string, unknown>>>();
const POSTED_MAX = 100;
let postCount = 0;

/** 課題の配信と一覧。形は本物から採った（リンクの題は、送った題ではなくページの題になる）。 */
const courseWork = (scenario: string, method: string, courseId: string, body: unknown, size: number, token: string | null): Response => {
  const key = `${scenario} ${courseId}`;
  const works = posted.get(key) ?? [];
  if (method === 'GET') return page('courseWork', works, size, token);
  if (scenario === 'nopost') return scopeMissing();
  if (scenario === 'notteacher') return failure(404, 'NOT_FOUND');
  const sent = (body ?? {}) as { title?: string; description?: string; materials?: Array<{ link?: { url?: string } }> };
  const id = `mock-work-${Date.now()}-${postCount += 1}`;
  const now = new Date().toISOString();
  const work = {
    courseId, id, title: sent.title, ...(sent.description ? { description: sent.description } : {}),
    ...(sent.materials ? { materials: sent.materials.map(m => ({ link: { url: m.link?.url, title: 'Smalruby', thumbnailUrl: 'https://classroom.google.com/mock' } })) } : {}),
    state: 'PUBLISHED', alternateLink: `https://classroom.google.com/c/${courseId}/a/${id}/details`, creationTime: now, updateTime: now,
    workType: 'ASSIGNMENT', submissionModificationMode: 'MODIFIABLE_UNTIL_TURNED_IN', assignment: { studentWorkFolder: { id: 'mock-folder' } },
    associatedWithDeveloper: true, assigneeMode: 'ALL_STUDENTS', creatorUserId: 'mock-teacher',
  };
  posted.set(key, [work, ...works].slice(0, POSTED_MAX));
  return scenario === 'lostpost' ? failure(503, 'UNAVAILABLE') : json(200, work);
};

/**
 * Google Classroom の代わりに応答を作る。
 * @param scenario - 場面の名前
 * @param method - HTTP のメソッド
 * @param path - `https://classroom.googleapis.com/v1/` の後ろ（クエリーを含む）
 * @param body - 送る中身（配信のとき）
 * @returns 本物と同じ形の応答
 */
export function googleClassroomMock(scenario: string, method: string, path: string, body?: unknown): Response {
  if (scenario === 'expired') return failure(401, 'UNAUTHENTICATED');
  if (scenario === 'denied') return failure(403, 'PERMISSION_DENIED');
  const url = new URL(path, 'https://classroom.googleapis.com/v1/');
  const [, , resource, courseId, child, rest] = url.pathname.split('/');
  const posting = method === 'POST' && child === 'courseWork';
  if ((method !== 'GET' && !posting) || resource !== 'courses' || rest) return failure(501, 'UNIMPLEMENTED');

  const courses = SCENARIOS.get(scenario) || [];
  const shown = ({ students: _students, ...course }: MockCourse) => ({ ...course, courseState: 'ACTIVE' });
  const token = url.searchParams.get('pageToken');
  if (!courseId) {
    const size = Math.min(Number(url.searchParams.get('pageSize')) || COURSES_PER_PAGE, COURSES_PER_PAGE);
    return page('courses', courses.map(shown), size, token);
  }
  const course = courses.find(c => c.id === courseId);
  if (!course) return failure(404, 'NOT_FOUND');
  if (!child) return json(200, shown(course));
  if (child === 'courseWork') {
    return courseWork(scenario, method, courseId, body, Math.min(Number(url.searchParams.get('pageSize')) || 20, 100), token);
  }
  if (child === 'topics') return scopeMissing();
  if (child !== 'students') return failure(501, 'UNIMPLEMENTED');
  if (scenario === 'noroster') return failure(403, 'PERMISSION_DENIED');
  const size = Math.min(Number(url.searchParams.get('pageSize')) || STUDENTS_PER_PAGE, STUDENTS_PER_PAGE);
  const students = Array.from({ length: course.students }, (_, i) => ({
    courseId, userId: `mock-student-${i + 1}`, profile: {},
  }));
  return page('students', students, size, token);
}
