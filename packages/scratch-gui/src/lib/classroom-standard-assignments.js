/**
 * 標準課題（`assignments/`）から課題を作る部品（#3036・EPIC #2086）。
 *
 * 標準課題はエディタと同じオリジンの `assignments/` に置かれている（ブランチのプレビューでも
 * `preview.smalruby.app/<slug>/assignments/` で読める）。ここでは
 * 目録の `index.json` と、時間ごとの `assignment.json`（版を固定した `<単元>/v<版>/<時間>/`）を読み、
 * 選んだものを単元の順に並べ、課題の内容（課題の名前・ページ・レッスンの設定・`standardSource`）に変える。
 * `standardSource` は `{id: "<単元>-<時間>", version: "<単元の版>"}`。URL は目録の id から引く。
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
 * 時間の `assignment.json` の置き場（版を固定した URL）。`/assignments/<単元>/v<版>/<時間>/`。
 * @param {string} baseUrl - standardAssignmentsBaseUrl
 * @param {{unit: string, name: string, version: string}} ref - 単元の名前・時間の名前・単元の版
 * @returns {string} 時間の置き場（`/` で終わる）
 */
export const standardTimeBaseUrl = (baseUrl, { unit, name, version }) => `${baseUrl}${unit}/v${version}/${name}/`;

/**
 * 版を固定した assignment.json（作った課題に残す版と同じもの）。
 * @param {string} baseUrl - standardAssignmentsBaseUrl
 * @param {{unit: string, name: string, version: string}} ref - 単元の名前・時間の名前・単元の版
 * @param {Function} [fetchFn] - fetch
 * @returns {Promise<object>} assignment.json
 */
export const fetchStandardAssignment = (baseUrl, ref, fetchFn = fetch) =>
    fetchJson(`${standardTimeBaseUrl(baseUrl, ref)}assignment.json`, fetchFn);

/**
 * @param {?object} index - index.json
 * @param {string} schoolType - 'all' / 'es' / 'jhs' / 'hs'
 * @returns {Array<object>} 学校の種類で絞った単元（`units`）
 */
export const filterUnitsBySchool = (index, schoolType) => {
    const units = index && Array.isArray(index.units) ? index.units : [];
    return schoolType && schoolType !== 'all' ? units.filter((u) => u.schoolType === schoolType) : units;
};

/**
 * @param {?object} unit - index.json の単元
 * @returns {Array<object>} 単元の時間（単元の順）
 */
export const standardTimesOf = (unit) => (unit && Array.isArray(unit.times) ? unit.times : []);

/** `moved` をたどる回数の上限（輪になっていても止まるように）。 */
const MAX_MOVED_HOPS = 8;

/**
 * 時間の id（`<単元>-<時間>`）から、目録の単元と時間を引く。見つからなければ目録の `moved`
 * （`kind: "time"` は id、`kind: "unit"` は単元の名前の付けかえ）をたどる。
 * @param {?object} index - index.json
 * @param {?string} id - 時間の id
 * @returns {?{unit: object, time: object}} 見つかったもの。無ければ null
 */
export const findStandardTime = (index, id) => {
    const units = filterUnitsBySchool(index, 'all');
    const moved = index && Array.isArray(index.moved) ? index.moved : [];
    const lookup = (timeId) => {
        for (const unit of units) {
            const time = standardTimesOf(unit).find((t) => t.id === timeId);
            if (time) return { unit, time };
        }
        return null;
    };
    let current = id;
    for (let hop = 0; current && hop <= MAX_MOVED_HOPS; hop++) {
        const found = lookup(current);
        if (found) return found;
        const from = current;
        const timeMove = moved.find((m) => m.kind === 'time' && m.from === from);
        const unitMove = moved.find((m) => m.kind === 'unit' && from.startsWith(`${m.from}-`));
        if (timeMove) current = timeMove.to;
        else if (unitMove) current = `${unitMove.to}${from.slice(unitMove.from.length)}`;
        else current = null;
    }
    return null;
};

/**
 * 「学校の種類」の絞り込みをどれで始めるか（#3431）。前に選んだ種類の課題が目録（index.json）に
 * あればそれ、無い（覚えていない・目録から消えた・時間の無い単元しか無い）なら「すべて」。
 * @param {?object} index - index.json
 * @param {?string} saved - 前に選んだ学校の種類
 * @returns {string} 'all' か、目録に課題がある学校の種類
 */
export const initialStandardSchool = (index, saved) => {
    if (!saved || saved === 'all') return 'all';
    return filterUnitsBySchool(index, saved).some((u) => standardTimesOf(u).length > 0) ? saved : 'all';
};

/**
 * 選んだ時間を、作る順（単元は index.json の順、単元の中は時間の順）に並べる。
 * @param {?object} index - index.json
 * @param {Array<string>} ids - 選んだ時間の id
 * @returns {Array<{unit: object, time: object}>} 並べたもの（index.json に無い id は捨てる）
 */
export const orderStandardSelection = (index, ids) => {
    const selected = new Set(ids);
    const result = [];
    for (const unit of filterUnitsBySchool(index, 'all')) {
        standardTimesOf(unit)
            .filter((time) => selected.has(time.id))
            .forEach((time) => result.push({ unit, time }));
    }
    return result;
};

/**
 * 標準課題の `lessons` を課題のレッスンの設定（API の `lesson`）にする。最初のコースだけを使い
 * （課題のレッスンは 1 コース）、挙げたレッスンのチャレンジを全部、全部クリアで課題クリアにする。
 * `challenges` にあるチャレンジのレッスンは、挙げたチャレンジだけにする。
 * `required` があれば、それだけを必須（★）にし、必須が全部できたら課題クリアにする（残りは早く終わった人向け。
 * 全部クリアのままだと、早い人向けのものまでやらないと作品を提出できない）。
 * 並びは、生徒の「次はこれ！」（assignment-progress.js の assignmentLibraryFocus）が進む順: 必須が先で、その中は
 * `lessons` に挙げたレッスンの順（コースの順と違ってよい。例: レッスン 4 の続き → 1-4）、レッスンの中はコースの順。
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
    const listed = [];
    const position = (lesson) => {
        const at = (entry.lessons || []).indexOf(lesson.id);
        return at === -1 ? course.lessons.length : at;
    };
    for (const lesson of [...course.lessons].sort((a, b) => position(a) - position(b))) {
        const ids = lesson.challenges.map((c) => c.id);
        const narrowed = ids.filter((id) => picked.has(id));
        // `challenges` にそのレッスンのチャレンジがあれば、それだけ（例: 第 3 時はメッシュの前まで）。
        if (narrowed.length > 0) listed.push(...narrowed);
        else if (lessonIds.has(lesson.id)) listed.push(...ids);
    }
    if (listed.length === 0) return null;
    const requiredChallengeIds = listed.filter((id) => (entry.required || []).includes(id));
    const challengeIds = [...requiredChallengeIds, ...listed.filter((id) => !requiredChallengeIds.includes(id))];
    return {
        courseId: course.id,
        challengeIds,
        requiredChallengeIds,
        completion:
            requiredChallengeIds.length > 0
                ? { type: 'count', count: requiredChallengeIds.length }
                : { type: 'all', count: null },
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
 * @param {object} assignment - assignment.json（`unit`・`name`・`version`）
 * @param {string} file - 聞き手のフォルダから書いたパス（`student/worksheet.pdf`）
 * @returns {string} 版を固定した URL
 */
export const standardFileUrl = (baseUrl, assignment, file) => `${standardTimeBaseUrl(baseUrl, assignment)}${file}`;

/**
 * 生徒向けの単元の入口で、その時間を「今日」として開く URL（`/assignments/<単元>/#<時間>`）。
 * @param {string} baseUrl - standardAssignmentsBaseUrl
 * @param {object} assignment - assignment.json（`unit`・`name`）
 * @returns {string} 単元の入口の URL
 */
export const standardUnitEntryUrl = (baseUrl, assignment) => `${baseUrl}${assignment.unit}/#${assignment.name}`;

const truncate = (text, length) => (text.length > length ? `${text.slice(0, Math.max(0, length - 1))}…` : text);

/**
 * 課題のページ 1 の文: 題・`*めあて*`・作品の名前・生徒用の資料（URL）と単元の入口。
 * 資料は「・<種類> <版を固定した URL>」の行で書き、最後に「・<単元のページ> <単元の入口の URL>」を足す。生徒の画面と先生のプレビューは、この行を押せるリンクにして出す
 * （`classroom-assignment-text.js` の standardMaterialLink）。500 文字に収まらなければめあてを縮める。
 * @param {object} assignment - assignment.json
 * @param {object} options - options
 * @param {string} options.baseUrl - standardAssignmentsBaseUrl
 * @param {object} options.messages - `{goal, project, materials, unitPage, kinds: {worksheet, rubric, map, script}}`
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
    if (assignment.unit && assignment.name && messages.unitPage) {
        if (files.length === 0) tail.push(`${messages.materials}:`);
        tail.push(`・${messages.unitPage} ${standardUnitEntryUrl(baseUrl, assignment)}`);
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
 * @param {object} unit - index.json の単元
 * @returns {string} 単元をまとめて作ったときに入れるトピックの名前
 */
export const standardTopicName = (unit) => String(unit.title || unit.name).slice(0, MAX_TOPIC_NAME_LENGTH);

/**
 * @param {?object} classroom - 課題（`standardSource`）
 * @param {?object} index - index.json
 * @returns {?{unit: object, time: object}} 目録の単元と時間。標準課題から作っていない・目録に無いなら null
 */
const standardTimeOf = (classroom, index) => {
    const source = classroom && classroom.standardSource;
    return source && typeof source.id === 'string' ? findStandardTime(index, source.id) : null;
};

/**
 * 標準課題から作った課題の、単元の第何時か（#3470。単元のトピックの中を何時間目の順に並べるため）。
 * `standardMarkNumbers` と違い、単元の時間が 1 種類でも返す。目録に無いものは入れない。
 * @param {?Array<object>} classrooms - 課題（`classroomId` と `standardSource`）
 * @param {?object} index - index.json
 * @returns {{[classroomId: string]: number}} classroomId → 番号
 */
export const standardTimeNumbers = (classrooms, index) => {
    const numbers = {};
    for (const classroom of classrooms || []) {
        const found = standardTimeOf(classroom, index);
        if (found) numbers[classroom.classroomId] = found.time.number;
    }
    return numbers;
};

/**
 * 標準課題から作った課題の、単元の名前（#5550。同じ題材の年度版 `chat` と `chat-2027` を混ぜないため）。
 * 目録に無いものは入れない。
 * @param {?Array<object>} classrooms - 課題（`classroomId` と `standardSource`）
 * @param {?object} index - index.json
 * @returns {{[classroomId: string]: string}} classroomId → 単元の名前
 */
export const standardUnitNames = (classrooms, index) => {
    const names = {};
    for (const classroom of classrooms || []) {
        const found = standardTimeOf(classroom, index);
        if (found) names[classroom.classroomId] = found.unit.name;
    }
    return names;
};

/**
 * 課題の行に「📘 第 N 時」の札を付けるもの（#3424）。同じクラスの中で、同じ単元から作った課題の
 * 番号が 2 種類以上あるときだけ、その単元の課題に付ける。1 時間だけの単元や、同じ時間の課題だけなら、
 * 続く時間が無いので付けない。単元と番号は、`standardSource.id` を目録（index.json）で引いて決める
 * （id の `<単元>-<時間>` は、単元の名前にもハイフンがあるので分けられない）。目録が無い・id が目録に
 * 無いものには付けない。数えるのは一覧に見えている課題（アーカイブしたものは渡さない）。
 * @param {?Array<object>} classrooms - 課題（`classroomId` と `standardSource`）
 * @param {?object} index - index.json
 * @returns {{[classroomId: string]: number}} 札を付ける課題の classroomId → 番号
 */
export const standardMarkNumbers = (classrooms, index) => {
    const byUnit = new Map();
    for (const classroom of classrooms || []) {
        const found = standardTimeOf(classroom, index);
        if (!found) continue;
        const rows = byUnit.get(found.unit.name) || [];
        rows.push({ classroomId: classroom.classroomId, number: found.time.number });
        byUnit.set(found.unit.name, rows);
    }
    const marks = {};
    for (const rows of byUnit.values()) {
        if (new Set(rows.map((row) => row.number)).size < 2) continue;
        for (const row of rows) marks[row.classroomId] = row.number;
    }
    return marks;
};

/**
 * このクラスで、標準課題のどの時間から課題を作ったか（#3432）。`standardSource.id` を目録で引き
 * （`moved` もたどる）、目録の時間の id ごとに数える。目録に無い id は数えない。
 * 数えるのは渡した課題（授業の一覧に見えている課題。アーカイブしたものは渡さない）。
 * 途中で切れて中身が空のまま残った課題は、まだ作れていないので数えない（作るときに中身を入れる・#5416）。
 * @param {?Array<object>} classrooms - 課題（`standardSource`・`hasAssignment`・`hasLesson`）
 * @param {?object} index - index.json
 * @returns {{[timeId: string]: number}} 時間の id → 作った数
 */
export const standardCreatedCounts = (classrooms, index) => {
    const counts = {};
    for (const classroom of classrooms || []) {
        const source = classroom && classroom.standardSource;
        const found = source && typeof source.id === 'string' ? findStandardTime(index, source.id) : null;
        if (!found || (classroom.hasAssignment === false && !classroom.hasLesson)) continue;
        counts[found.time.id] = (counts[found.time.id] || 0) + 1;
    }
    return counts;
};

/**
 * 単元の見出しのチェックで選ぶ時間（#3432）。作成済みの時間は外す。単元の時間が全部作成済みなら、
 * 全部を選ぶ（押しても何も起きない、を避ける）。外した時間は、先生がチェックを入れればもう 1 つ作れる。
 * @param {?object} unit - index.json の単元
 * @param {?object} counts - standardCreatedCounts の結果
 * @returns {{pick: Array<string>, skipped: Array<string>}} 選ぶ時間の id と、外した時間の id
 */
export const standardUnitPick = (unit, counts) => {
    const ids = standardTimesOf(unit).map((t) => t.id);
    const fresh = ids.filter((id) => !(counts && counts[id]));
    if (fresh.length === 0) return { pick: ids, skipped: [] };
    return { pick: fresh, skipped: ids.filter((id) => !fresh.includes(id)) };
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
 * @param {Array<{unit: object}>} ordered - orderStandardSelection
 * @returns {Array<?string>} それぞれのトピック
 */
export const standardTopicsFor = (ordered) =>
    ordered.map(({ unit }) => (ordered.length > 1 ? standardTopicName(unit) : null));

/**
 * まとめて作るとき、並べる鍵（sortDate）を単元の順に 1 秒ずつ進める。標準課題から作った課題は授業日が
 * 未定（`lessonDateUndecided`・#3470）で、未定の課題はトピックの中のいちばん下に sortDate の古い順
 * （= 何時間目の順）で並ぶ（サーバーの sortClassAssignments の順。画面では先生の一覧も生徒の一覧も、目録が読めれば第何時の順・
 * `compareLessonOrder`）。
 */
const SORT_DATE_STEP_MS = 1000;

/**
 * 選んだ標準課題から、作る課題の一覧を作る（時間ごとに、版を固定した assignment.json を読む）。
 * assignment.json が読めなければ失敗する。
 * @param {object} params - params
 * @param {object} params.index - index.json
 * @param {Array<string>} params.ids - 選んだ時間の id
 * @param {string} params.baseUrl - standardAssignmentsBaseUrl
 * @param {object} params.messages - standardPageText の messages
 * @param {Array<object>} params.courses - コース
 * @param {Function} [params.fetchFn] - fetch
 * @param {number} [params.now] - いまの時刻（ms）
 * @returns {Promise<Array<object>>} 作る順の課題: standardAssignmentContent に `topic` / `sortDate` /
 *     `lessonDateUndecided`（いつも true）/ `number`
 */
export const buildStandardCreations = async ({ index, ids, baseUrl, messages, courses, fetchFn = fetch, now }) => {
    const ordered = orderStandardSelection(index, ids);
    const assignments = await Promise.all(
        ordered.map(({ unit, time }) =>
            fetchStandardAssignment(baseUrl, { unit: unit.name, name: time.name, version: unit.version }, fetchFn),
        ),
    );
    const topics = standardTopicsFor(ordered);
    const start = typeof now === 'number' ? now : Date.now();
    return assignments.map((assignment, i) => ({
        ...standardAssignmentContent(assignment, { baseUrl, messages, courses }),
        topic: topics[i],
        sortDate: new Date(start + i * SORT_DATE_STEP_MS).toISOString(),
        lessonDateUndecided: true,
        number: ordered[i].time.number,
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
 * 作った課題に残した版より新しい版が index.json にあり、その時間の中身が変わっていれば、その版（単元の版）。
 * 単元の版が上がっても、その時間の中身が変わっていない（目録の `contentVersion` が残した版より新しくない）
 * ときは知らせない。`contentVersion` の無い目録では、単元の版で比べる。
 * @param {?object} standardSource - 課題の `standardSource`
 * @param {?object} index - index.json
 * @returns {?string} 新しい版。無ければ null
 */
export const newerStandardVersion = (standardSource, index) => {
    if (!standardSource || !standardSource.id) return null;
    const found = findStandardTime(index, standardSource.id);
    if (!found) return null;
    const latest = found.unit.version;
    const changed = found.time.contentVersion || latest;
    return compareStandardVersions(latest, standardSource.version) > 0 &&
        compareStandardVersions(changed, standardSource.version) > 0
        ? latest
        : null;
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
