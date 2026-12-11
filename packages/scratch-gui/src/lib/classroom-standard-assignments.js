/**
 * 標準課題（`assignments/`）から課題を作る部品（#3036・EPIC #2086）。
 *
 * 標準課題はエディタと同じオリジンの `assignments/` に置かれている（ブランチのプレビューでも
 * `preview.smalruby.app/<slug>/assignments/` で読める）。ここでは
 * `index.json` / `series.json` / `assignment.json` を読み、選んだものを単元の順に並べ、
 * 課題の内容（課題の名前・ページ・レッスンの設定・`standardSource`）に変える。
 * 形は `docs/standard-assignments/README.md`、課題の API は `docs/classroom/architecture.md`。
 *
 * 先生用の資料（`audience: "teacher"`）は課題の内容に入れない。課題の内容は生徒にも返るため。
 * 先生の画面は `standardSource` から `assignment.json` を読み直して先生用の資料を出す。
 */
/** 課題の名前の上限（サーバーの validateClassName と同じ）。 */
export const MAX_ASSIGNMENT_NAME_LENGTH = 50;
/** トピックの名前の上限（サーバーの MAX_TOPIC_NAME_LENGTH と同じ）。 */
export const MAX_TOPIC_NAME_LENGTH = 50;
/** 課題のページの文の上限（サーバーの MAX_ASSIGNMENT_PAGE_TEXT_LENGTH と同じ）。 */
export const MAX_PAGE_TEXT_LENGTH = 500;

/**
 * @param {string} baseURI - いまのページの URL（`document.baseURI`）
 * @returns {string} 標準課題の置き場の URL（`/` で終わる）
 */
export const standardAssignmentsBaseUrl = (baseURI) => new URL('assignments/', baseURI).href;

const fetchJson = async (url, fetchFn) => {
    const response = await fetchFn(url);
    if (!response || !response.ok) {
        throw new Error(`Failed to load ${url} (${response ? response.status : 'no response'})`);
    }
    return response.json();
};

/**
 * @param {string} baseUrl - standardAssignmentsBaseUrl
 * @param {Function} [fetchFn] - fetch
 * @returns {Promise<object>} index.json
 */
export const fetchStandardIndex = (baseUrl, fetchFn = fetch) => fetchJson(`${baseUrl}index.json`, fetchFn);

/**
 * 版を固定した assignment.json（作った課題に残す版と同じもの）。
 * @param {string} baseUrl - standardAssignmentsBaseUrl
 * @param {string} id - 課題の ID
 * @param {string} version - 版
 * @param {Function} [fetchFn] - fetch
 * @returns {Promise<object>} assignment.json
 */
export const fetchStandardAssignment = (baseUrl, id, version, fetchFn = fetch) =>
    fetchJson(`${baseUrl}${id}/${version}/assignment.json`, fetchFn);

/**
 * @param {string} baseUrl - standardAssignmentsBaseUrl
 * @param {string} id - シリーズ（単元）の ID
 * @param {string} version - 版
 * @param {Function} [fetchFn] - fetch
 * @returns {Promise<object>} series.json
 */
export const fetchStandardSeries = (baseUrl, id, version, fetchFn = fetch) =>
    fetchJson(`${baseUrl}${id}/${version}/series.json`, fetchFn);

/**
 * @param {?object} index - index.json
 * @param {string} schoolType - 'all' / 'es' / 'jhs'
 * @returns {Array<object>} 学校の種類で絞ったシリーズ
 */
export const filterSeriesBySchool = (index, schoolType) => {
    const series = index && Array.isArray(index.series) ? index.series : [];
    return schoolType && schoolType !== 'all' ? series.filter((s) => s.schoolType === schoolType) : series;
};

/**
 * 選んだ課題を、作る順（シリーズは index.json の順、シリーズの中は series.json の `assignments` の順。
 * series.json が無ければ index.json の順）に並べる。
 * @param {?object} index - index.json
 * @param {Array<string>} ids - 選んだ課題の ID
 * @param {object} [seriesById] - シリーズの ID → series.json
 * @returns {Array<{series: object, item: object}>} 並べたもの（index.json に無い ID は捨てる）
 */
export const orderStandardSelection = (index, ids, seriesById = {}) => {
    const selected = new Set(ids);
    const result = [];
    for (const series of filterSeriesBySchool(index, 'all')) {
        const items = (series.assignments || []).filter((item) => selected.has(item.id));
        const order = seriesById[series.id] && seriesById[series.id].assignments;
        if (Array.isArray(order)) {
            const rank = (item) => {
                const i = order.indexOf(item.id);
                return i < 0 ? order.length : i;
            };
            items.sort((a, b) => rank(a) - rank(b));
        }
        items.forEach((item) => result.push({ series, item }));
    }
    return result;
};

/**
 * 標準課題の `lessons` を課題のレッスンの設定（API の `lesson`）にする。最初のコースだけを使い
 * （課題のレッスンは 1 コース）、挙げたレッスンのチャレンジを全部、全部クリアで課題クリアにする。
 * `challenges` にあるチャレンジのレッスンは、挙げたチャレンジだけにする。
 * はじめのレッスン（レッスン 0）はクラスの課題で選べないので入れない。
 * @param {?Array<object>} lessons - assignment.json の `lessons`
 * @param {object} options - options
 * @param {boolean} options.submitProject - 作品も提出する（`submit.project` がある）
 * @param {Array<object>} courses - コース（`lib/lessons/courses.js` の COURSES）
 * @returns {?object} レッスンの設定。レッスンが無い・知らないコースなら null
 */
export const standardLessonSetting = (lessons, { submitProject } = {}, courses = []) => {
    const entry = Array.isArray(lessons) ? lessons[0] : null;
    if (!entry) return null;
    const course = courses.find((c) => c.id === entry.course);
    if (!course) return null;
    const lessonIds = new Set(entry.lessons || []);
    const picked = new Set(entry.challenges || []);
    const challengeIds = [];
    for (const lesson of course.lessons) {
        const ids = lesson.challenges.map((c) => c.id);
        const narrowed = ids.filter((id) => picked.has(id));
        // `challenges` にそのレッスンのチャレンジがあれば、それだけ（例: 3 時間めはメッシュの前まで）。
        if (narrowed.length > 0) challengeIds.push(...narrowed);
        else if (lessonIds.has(lesson.id)) challengeIds.push(...ids);
    }
    if (challengeIds.length === 0) return null;
    return {
        courseId: course.id,
        challengeIds,
        requiredChallengeIds: [],
        completion: { type: 'all', count: null },
        submitWork: !!submitProject,
        scoring: null,
    };
};

/**
 * @param {object} assignment - assignment.json
 * @param {string} audience - 'student'（生徒にも見せるものだけ）/ 'all'
 * @returns {Array<object>} 資料
 */
export const standardFilesFor = (assignment, audience) => {
    const files = Array.isArray(assignment && assignment.files) ? assignment.files : [];
    return audience === 'student' ? files.filter((f) => f.audience === 'student') : files;
};

/**
 * @param {string} baseUrl - standardAssignmentsBaseUrl
 * @param {object} assignment - assignment.json
 * @param {string} file - ファイル名
 * @returns {string} 版を固定した URL
 */
export const standardFileUrl = (baseUrl, assignment, file) =>
    `${baseUrl}${assignment.id}/${assignment.version}/${file}`;

const truncate = (text, length) => (text.length > length ? `${text.slice(0, Math.max(0, length - 1))}…` : text);

/**
 * 課題のページ 1 の文: 題・`*めあて*`・作品の名前・生徒用の資料（URL）。
 * ページの文はリンクにならないので、資料は URL をそのまま書く。500 文字に収まらなければめあてを縮める。
 * @param {object} assignment - assignment.json
 * @param {object} options - options
 * @param {string} options.baseUrl - standardAssignmentsBaseUrl
 * @param {object} options.messages - `{goal, project, materials, kinds: {worksheet, rubric, map, script}}`
 * @returns {string} ページの文
 */
export const standardPageText = (assignment, { baseUrl, messages }) => {
    const head = [assignment.title];
    const tail = [];
    const project = assignment.submit && assignment.submit.project;
    if (project) tail.push(`${messages.project}: 【${project}】`);
    const files = standardFilesFor(assignment, 'student');
    if (files.length > 0) {
        tail.push(`${messages.materials}:`);
        files.forEach((f) => {
            const label = (messages.kinds && messages.kinds[f.kind]) || f.kind;
            tail.push(`・${label} ${standardFileUrl(baseUrl, assignment, f.file)}`);
        });
    }
    const goalPrefix = `*${messages.goal}*: `;
    const fixed = [...head, goalPrefix, ...tail].join('\n').length;
    const goal = truncate(String(assignment.goal || ''), MAX_PAGE_TEXT_LENGTH - fixed);
    return [...head, `${goalPrefix}${goal}`, ...tail].join('\n').slice(0, MAX_PAGE_TEXT_LENGTH);
};

/**
 * 標準課題から作る課題の内容。
 * @param {object} assignment - assignment.json
 * @param {object} options - options
 * @param {string} options.baseUrl - standardAssignmentsBaseUrl
 * @param {object} options.messages - standardPageText の messages
 * @param {Array<object>} options.courses - コース
 * @returns {{assignmentName: string, pages: Array<{text: string}>, lesson: ?object,
 *   standardSource: {id: string, version: string}, starterUrl: ?string}} 課題の内容
 */
export const standardAssignmentContent = (assignment, { baseUrl, messages, courses }) => ({
    assignmentName: String(assignment.title || assignment.id).slice(0, MAX_ASSIGNMENT_NAME_LENGTH),
    pages: [{ text: standardPageText(assignment, { baseUrl, messages }) }],
    lesson: standardLessonSetting(
        assignment.lessons,
        { submitProject: !!(assignment.submit && assignment.submit.project) },
        courses,
    ),
    standardSource: { id: assignment.id, version: assignment.version },
    starterUrl: assignment.starter ? standardFileUrl(baseUrl, assignment, assignment.starter) : null,
});

/**
 * @param {object} series - index.json のシリーズ
 * @returns {string} 単元をまとめて作ったときに入れるトピックの名前
 */
export const standardTopicName = (series) => String(series.title || series.id).slice(0, MAX_TOPIC_NAME_LENGTH);

/** 標準課題の ID（`<シリーズ>-<番号 2 桁>-<内容>`）: 1 がシリーズ、2 が番号。 */
const STANDARD_ID_PATTERN = /^(.+)-(\d{2})-[a-z][a-z0-9-]*$/;

/**
 * 課題の行の「📘 第 N 時」の N。index.json があればその `number`、無ければ ID の番号の部分
 * （`<シリーズ>-<番号>-<内容>`）から。
 * @param {?object} standardSource - 課題の `standardSource`
 * @param {?object} index - index.json
 * @returns {?number} 番号
 */
export const standardNumberOf = (standardSource, index) => {
    if (!standardSource || typeof standardSource.id !== 'string') return null;
    for (const series of filterSeriesBySchool(index, 'all')) {
        const item = (series.assignments || []).find((a) => a.id === standardSource.id);
        if (item && Number.isInteger(item.number)) return item.number;
    }
    const match = STANDARD_ID_PATTERN.exec(standardSource.id);
    return match ? Number(match[2]) : null;
};

/**
 * 課題の行に「📘 第 N 時」の札を付けるもの（#3424）。同じクラスの中で、同じ単元（ID の
 * `<シリーズ>-<番号>-<内容>` のシリーズ）から作った課題の番号が 2 種類以上あるときだけ、その単元の
 * 課題に付ける。1 時間だけの単元や、同じ時間の課題だけなら、続く時間が無いので付けない。
 * 数えるのは一覧に見えている課題（アーカイブしたものは渡さない）。
 * @param {?Array<object>} classrooms - 課題（`classroomId` と `standardSource`）
 * @returns {{[classroomId: string]: number}} 札を付ける課題の classroomId → 番号
 */
export const standardMarkNumbers = (classrooms) => {
    const bySeries = new Map();
    for (const classroom of classrooms || []) {
        const source = classroom && classroom.standardSource;
        const match = source && typeof source.id === 'string' && STANDARD_ID_PATTERN.exec(source.id);
        if (!match) continue;
        const rows = bySeries.get(match[1]) || [];
        rows.push({ classroomId: classroom.classroomId, number: Number(match[2]) });
        bySeries.set(match[1], rows);
    }
    const marks = {};
    for (const rows of bySeries.values()) {
        if (new Set(rows.map((row) => row.number)).size < 2) continue;
        for (const row of rows) marks[row.classroomId] = row.number;
    }
    return marks;
};

/**
 * トピックの見出しに「📘 標準課題から」を付けるか: 名前のあるトピックで、課題が全部標準課題から作ったもの。
 * @param {{topic: ?string, classrooms: Array<object>}} section - buildAssignmentSections の 1 つ
 * @returns {boolean} 付ける
 */
export const isStandardTopicSection = (section) =>
    !!section.topic && section.classrooms.length > 0 && section.classrooms.every((c) => !!c.standardSource);

/**
 * まとめて作るときのトピック: 2 つ以上作るときは単元の名前、1 つだけならトピックなし。
 * @param {Array<{series: object}>} ordered - orderStandardSelection
 * @returns {Array<?string>} それぞれのトピック
 */
export const standardTopicsFor = (ordered) =>
    ordered.map(({ series }) => (ordered.length > 1 ? standardTopicName(series) : null));

/** まとめて作るとき、上から単元の順に並ぶように授業日（sortDate）を 1 秒ずつずらす（一覧は新しい順）。 */
const SORT_DATE_STEP_MS = 1000;

/**
 * 選んだ標準課題から、作る課題の一覧を作る（series.json と assignment.json を読む）。
 * series.json が読めないシリーズは index.json の順で作る。assignment.json が読めなければ失敗する。
 * @param {object} params - params
 * @param {object} params.index - index.json
 * @param {Array<string>} params.ids - 選んだ課題の ID
 * @param {string} params.baseUrl - standardAssignmentsBaseUrl
 * @param {object} params.messages - standardPageText の messages
 * @param {Array<object>} params.courses - コース
 * @param {Function} [params.fetchFn] - fetch
 * @param {number} [params.now] - いまの時刻（ms）
 * @returns {Promise<Array<object>>} 作る順の課題: standardAssignmentContent に `topic` / `sortDate` / `number`
 */
export const buildStandardCreations = async ({ index, ids, baseUrl, messages, courses, fetchFn = fetch, now }) => {
    const first = orderStandardSelection(index, ids);
    const seriesList = [...new Map(first.map(({ series }) => [series.id, series])).values()];
    const seriesById = {};
    await Promise.all(
        seriesList.map((series) =>
            fetchStandardSeries(baseUrl, series.id, series.version, fetchFn)
                .then((json) => {
                    seriesById[series.id] = json;
                })
                .catch(() => null),
        ),
    );
    const ordered = orderStandardSelection(index, ids, seriesById);
    const assignments = await Promise.all(
        ordered.map(({ item }) => fetchStandardAssignment(baseUrl, item.id, item.version, fetchFn)),
    );
    const topics = standardTopicsFor(ordered);
    const start = typeof now === 'number' ? now : Date.now();
    return assignments.map((assignment, i) => ({
        ...standardAssignmentContent(assignment, { baseUrl, messages, courses }),
        topic: topics[i],
        sortDate: new Date(start - i * SORT_DATE_STEP_MS).toISOString(),
        number: ordered[i].item.number,
    }));
};

// ---- 先生用の資料と新しい版の知らせ（#3037） ----

/**
 * 標準課題の版（`x.y.z`）を数として比べる。
 * @param {string} a - 版
 * @param {string} b - 版
 * @returns {number} a が古ければ負、同じなら 0、新しければ正
 */
export const compareStandardVersions = (a, b) => {
    const pa = String(a || '').split('.');
    const pb = String(b || '').split('.');
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (parseInt(pa[i], 10) || 0) - (parseInt(pb[i], 10) || 0);
        if (diff !== 0) return diff;
    }
    return 0;
};

/**
 * 作った課題に残した版より新しい版が index.json にあれば、その版。
 * @param {?object} standardSource - 課題の `standardSource`
 * @param {?object} index - index.json
 * @returns {?string} 新しい版。無ければ null
 */
export const newerStandardVersion = (standardSource, index) => {
    if (!standardSource || !standardSource.id) return null;
    for (const series of filterSeriesBySchool(index, 'all')) {
        const item = (series.assignments || []).find((a) => a.id === standardSource.id);
        if (item) {
            return compareStandardVersions(item.version, standardSource.version) > 0 ? item.version : null;
        }
    }
    return null;
};

/**
 * 先生用の資料（生徒に見せないもの）。課題の内容には入れず、先生の画面だけが出す。
 * @param {?object} assignment - assignment.json
 * @returns {Array<object>} 資料
 */
export const standardTeacherFiles = (assignment) =>
    standardFilesFor(assignment, 'all').filter((f) => f.audience !== 'student');

const lessonsText = (lessons) =>
    (Array.isArray(lessons) ? lessons : [])
        .map((l) => {
            const parts = [...(l.lessons || []), ...(l.challenges || [])];
            return `${l.course}: ${parts.join(', ')}`;
        })
        .join(' / ');

// 違いを見る部分と、その文にするしかた（課題の内容に入るもの）。レッスンは画面が名前の文にする。
const DIFF_FIELDS = [
    ['title', (a) => String(a.title || '')],
    ['goal', (a) => String(a.goal || '')],
    ['lessons', (a, { lessonsText: text = lessonsText } = {}) => text(a.lessons)],
    ['project', (a) => String((a.submit && a.submit.project) || '')],
    ['starter', (a) => String(a.starter || '')],
    [
        'files',
        (a) =>
            standardFilesFor(a, 'all')
                .map((f) => f.file)
                .join(', '),
    ],
];

/**
 * 2 つの版の assignment.json の違い（［違いを見る］）。
 * @param {object} before - いまの版
 * @param {object} after - 新しい版
 * @param {object} [options] - options
 * @param {function(?Array<object>): string} [options.lessonsText] - `lessons` を文にする
 *     （画面は standardLessonsText でレッスンの名前にする。無ければ id のまま）
 * @returns {Array<{key: string, before: string, after: string}>} 変わった部分（変わっていなければ空）
 */
export const standardAssignmentDiff = (before, after, options = {}) =>
    DIFF_FIELDS.map(([key, text]) => ({
        key,
        before: text(before || {}, options),
        after: text(after || {}, options),
    })).filter((d) => d.before !== d.after);

/**
 * ［新しい版の内容にする］: ページ 1 の文を新しい版の文にする。ページ 1 の画像とほかのページは残す
 * （先生が足したものは消さない）。
 * @param {Array<object>} pages - 編集中のページ
 * @param {{pages: Array<{text: string}>}} content - standardAssignmentContent
 * @returns {Array<object>} 新しいページ
 */
export const pagesWithStandardContent = (pages, content) => {
    const text = content.pages[0].text;
    if (!pages || pages.length === 0) return [{ text }];
    return pages.map((page, i) => (i === 0 ? { ...page, text } : page));
};

/**
 * @param {?object} a - standardSource
 * @param {?object} b - standardSource
 * @returns {boolean} 同じ標準課題の同じ版（どちらも無いときも同じ）
 */
export const sameStandardSource = (a, b) => {
    if (!a || !b) return !a && !b;
    return a.id === b.id && a.version === b.version;
};
