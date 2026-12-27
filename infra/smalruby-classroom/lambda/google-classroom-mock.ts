/**
 * stg だけで使う、Google Classroom の代わり。
 *
 * 人間が Google にログインしなくても、クラスの取り込みを画面からサーバーまで通して確かめるためのもの。
 * 応答の形（1 回に返る人数・欄の有無・続きの印・失敗の形）は本物から採り、名前と人数は作った値にしてある。
 * 形を採っていない呼び出しは 501 にする（成功したふりをすると、本物で動かないことに気づけない）。
 * 0 件のとき（欄を出さない）と 403 は、本物から採れていないので、Google の API の決まりに合わせた。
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

/** 場面 → クラスの一覧。denied / expired / noroster は、下で失敗を返す。 */
const SCENARIOS = new Map<string, MockCourse[]>([
  ['ok', CLASSES], ['many', MANY], ['empty', []], ['denied', CLASSES], ['expired', CLASSES], ['noroster', CLASSES],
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

/**
 * Google Classroom の代わりに応答を作る。
 * @param scenario - 場面の名前
 * @param method - HTTP のメソッド
 * @param path - `https://classroom.googleapis.com/v1/` の後ろ（クエリーを含む）
 * @returns 本物と同じ形の応答
 */
export function googleClassroomMock(scenario: string, method: string, path: string): Response {
  if (scenario === 'expired') return failure(401, 'UNAUTHENTICATED');
  if (scenario === 'denied') return failure(403, 'PERMISSION_DENIED');
  const url = new URL(path, 'https://classroom.googleapis.com/v1/');
  const [, , resource, courseId, child, rest] = url.pathname.split('/');
  if (method !== 'GET' || resource !== 'courses' || rest) return failure(501, 'UNIMPLEMENTED');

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
  if (child !== 'students') return failure(501, 'UNIMPLEMENTED');
  if (scenario === 'noroster') return failure(403, 'PERMISSION_DENIED');
  const size = Math.min(Number(url.searchParams.get('pageSize')) || STUDENTS_PER_PAGE, STUDENTS_PER_PAGE);
  const students = Array.from({ length: course.students }, (_, i) => ({
    courseId, userId: `mock-student-${i + 1}`, profile: {},
  }));
  return page('students', students, size, token);
}
