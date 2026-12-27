/**
 * クラス一覧（先生の入口）に出す要約を、課題の一覧（`GET /classrooms`）の値から作る純粋関数
 * （EPIC #1956 Q4・#1959）。
 *
 * - 次の授業日: そのクラスの課題（`sortDate` = 授業日。無ければ作成日）のうち、今日かそれより後で
 *   いちばん近いもの。授業日が未定の課題（`lessonDateUndecided`・#3470）は選ばない。
 * - 確認が必要な課題: 返却していない提出がある課題。数は課題の一覧の各課題の `unreturnedCount`
 *   （席ごとにいちばん新しい提出のうち、まだ返却していないものの数・#1972）を読む。提出の一覧は
 *   問い合わせない。`unreturnedCount` を返さない古い API のときは数がそろわないので null を返す。
 */

/**
 * その時刻の、利用者の時間帯での日付（`YYYY-MM-DD`）。授業日の入力（`<input type="date">`）と同じ形。
 * @param {number} ms - ms epoch
 * @param {string} [timeZone] - 時間帯（IANA 名）。省略すると利用者の時間帯（テストで固定するため）
 * @returns {string} 例 `2026-11-15`
 */
const localDateKey = (ms, timeZone) => {
    if (timeZone) {
        // en-CA は YYYY-MM-DD で書く。
        return new Intl.DateTimeFormat('en-CA', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date(ms));
    }
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * 課題の授業日が未定か（#3470）。標準課題から作った課題は授業日を未定にして作る。
 * 未定の課題も `sortDate` には作った時刻が入っている（並べる鍵）ので、授業日として読まない。
 * @param {object} classroom - 課題（`{lessonDateUndecided}`）
 * @returns {boolean} 未定なら true
 */
const isLessonDateUndecided = (classroom) => !!classroom && classroom.lessonDateUndecided === true;

/**
 * 課題の授業日（利用者の時間帯での `YYYY-MM-DD`）。授業日が無ければ作成日。どちらも無ければ null。
 * 授業日が未定の課題（`isLessonDateUndecided`）は null（次の授業日・いまの課題に選ばない）。
 * 時刻つきの ISO（UTC）は先頭の 10 文字で切らずに、その時間帯の日付に直す（日本時間の朝の授業日が
 * 前の日にずれないように）。日付だけの文字列はそのまま使う。
 * @param {object} classroom - 課題（`{sortDate, createdAt}`）
 * @param {string} [timeZone] - 時間帯（IANA 名）。省略すると利用者の時間帯
 * @returns {string|null} 日付
 */
const lessonDateKey = (classroom, timeZone) => {
    if (isLessonDateUndecided(classroom)) return null;
    const value = (classroom && (classroom.sortDate || classroom.createdAt)) || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : localDateKey(ms, timeZone);
};

/**
 * アーカイブしていない（status が無い古い値も含む）課題か。
 * @param {object} classroom - 課題
 * @returns {boolean} active なら true
 */
const isActive = (classroom) => !!classroom && (!classroom.status || classroom.status === 'active');

/**
 * 課題の保存期限（`expiresAt`）が切れているか（#3875）。境目はサーバーの `isLiveAssignment` と同じで、
 * 期限がいまより前なら切れている。サーバーは期限の切れた課題を生徒の一覧に返さないので、先生の
 * 「いまの課題」・📌 の今日の課題もこれで外し、先生と生徒で今日の課題を食い違わせない。
 * 期限が無い・読めない課題は切れていないものとして扱う。
 * @param {?object} classroom - 課題（`{expiresAt}`。ISO の時刻）
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {boolean} 切れていれば true
 */
const isAssignmentExpired = (classroom, now) => {
    if (!classroom || !classroom.expiresAt) return false;
    const ms = Date.parse(classroom.expiresAt);
    return !Number.isNaN(ms) && ms < now;
};

/**
 * クラスの次の授業日の課題。今日かそれより後の授業日でいちばん近いもの（同じ日なら名前順）。
 * @param {Array<object>} classrooms - 先生の課題の一覧（active）
 * @param {string} groupId - クラスの id
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {{classroom: object, date: string}|null} 課題と授業日。無ければ null
 */
const nextLessonFor = (classrooms, groupId, now) => {
    const today = localDateKey(now);
    let best = null;
    for (const c of classrooms || []) {
        if (!isActive(c) || c.groupId !== groupId) continue;
        const date = lessonDateKey(c);
        if (!date || date < today) continue;
        const name = c.assignmentName || c.className || '';
        if (!best || date < best.date || (date === best.date && name < best.name)) {
            best = { classroom: c, date, name };
        }
    }
    return best ? { classroom: best.classroom, date: best.date } : null;
};

/**
 * クラスの、授業日が未定の課題の数（#3470。クラスのカードで「次の授業日は未定」と出すため）。
 * 保存期限の切れた課題（`isAssignmentExpired`）は数えない（#4139）。ストリームのいまの課題のカードが
 * 「保存期限の切れた課題しかありません」と出すときに、クラスのカードが「未定」と言って食い違わないため。
 * @param {Array<object>} classrooms - 先生の課題の一覧（active）
 * @param {string} groupId - クラスの id
 * @param {number} [now] - いまの時刻（ms epoch）。省略するといま
 * @returns {number} 数
 */
const undecidedLessonCountFor = (classrooms, groupId, now = Date.now()) =>
    (classrooms || []).filter(
        (c) => isActive(c) && c.groupId === groupId && isLessonDateUndecided(c) && !isAssignmentExpired(c, now),
    ).length;

/**
 * 確認が必要な課題。アーカイブしていないクラスの課題のうち `unreturnedCount` が 1 以上のものを、
 * 授業日の新しい順に並べる。
 * - `unreturnedCount`（0 以上の整数）が無い課題（レッスンの課題・数を持っていない古い課題）は数えず、
 *   帯にも出さない。
 * - 対象の課題（アーカイブしていないクラスの active な課題）のどれにも `unreturnedCount` が無いとき
 *   （古い API・課題が無い）は null（帯を出さない）。
 * - 返却していない課題が 1 つも無く、数の無い課題が残っているときも null。数がそろわないのに
 *   「返却していない提出はありません」と言わないため（空の配列は「全部の数がそろって 0」のときだけ）。
 * @param {Array<object>} classrooms - 先生の課題の一覧（`GET /classrooms`）
 * @param {Array<object>} groups - 先生のクラスの一覧
 * @returns {?Array<{classroom: object, group: object, count: number}>} 課題。帯を出さないときは null
 */
const reviewItems = (classrooms, groups) => {
    const activeGroups = new Map(
        (groups || []).filter((g) => g && g.status !== 'archived').map((g) => [g.groupId, g]),
    );
    const targets = (classrooms || []).filter((c) => isActive(c) && activeGroups.has(c.groupId));
    const counted = targets.filter((c) => Number.isInteger(c.unreturnedCount) && c.unreturnedCount >= 0);
    if (counted.length === 0) return null;
    const items = counted.filter((c) => c.unreturnedCount > 0);
    if (items.length === 0 && counted.length < targets.length) return null;
    return items
        .map((c) => ({
            classroom: c,
            group: activeGroups.get(c.groupId),
            count: c.unreturnedCount,
            date: lessonDateKey(c) || '',
        }))
        .sort(
            (a, b) =>
                b.date.localeCompare(a.date) ||
                String(a.classroom.classroomId).localeCompare(b.classroom.classroomId),
        )
        .map(({ classroom, group, count }) => ({ classroom, group, count }));
};

/**
 * 日付（`YYYY-MM-DD`）の通し番号（日）。2 つの日付の差を、時間帯や夏時間に左右されずに数えるため。
 * @param {string} key - 日付
 * @returns {number} 1970-01-01 からの日数
 */
const dayNumber = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / (24 * 60 * 60 * 1000));
};

/**
 * 並べる鍵（配列）を前から順に比べる。
 * @param {Array<(number|string)>} a - 鍵
 * @param {Array<(number|string)>} b - 鍵
 * @returns {number} a が先なら負、同じなら 0
 */
const compareRank = (a, b) => {
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
};

/**
 * ストリームの「いまの課題」（#1960・Q8）。そのクラスの active で保存期限の切れていない課題
 * （`isAssignmentExpired`・#3875）のうち、
 * 1. 授業日（無ければ作成日）が今日のもの。
 * 2. 無ければ、授業日がいちばん近いもの（前でも後でも日数の差が小さいもの。差が同じなら
 *    これからの授業を先にする）。
 * 同じ日の課題が複数あれば、標準課題の第何時の小さいもの（#3920。先生は「第 3 時の課題」のように
 * 第何時で指示するため。先生の［授業］と生徒の一覧の今日の並び（`compareLessonOrder`・#3908）とそろえる）。
 * 第何時が分からない課題は番号のある課題の後ろ。その次は名前順、名前も同じなら作った順、最後は `classroomId` の順
 * （「今日の授業」のカードの `suggestTodayLesson` と同じ。応答の順に左右されない）。日付は利用者の時間帯で数える（`lessonDateKey`）。
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @param {number} now - いまの時刻（ms epoch）
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`。目録が読めなければ空）
 * @returns {{classroom: object, date: string, isToday: boolean}|null} 課題と授業日。無ければ null
 */
const currentAssignmentFor = (classrooms, now, { numberOf = {} } = {}) => {
    const today = dayNumber(localDateKey(now));
    let best = null;
    for (const c of classrooms || []) {
        if (!isActive(c) || isAssignmentExpired(c, now)) continue;
        const date = lessonDateKey(c);
        if (!date) continue;
        const diff = dayNumber(date) - today;
        // 並べる順: 日数の差 → これからの授業を先 → 第何時 → 名前 → 作った順 → classroomId。
        const number = numberOf && Number.isInteger(numberOf[c.classroomId]) ? numberOf[c.classroomId] : Infinity;
        const rank = [
            Math.abs(diff),
            diff < 0 ? 1 : 0,
            number,
            c.assignmentName || c.className || '',
            String(c.sortDate || c.createdAt || ''),
            String(c.classroomId || ''),
        ];
        if (!best || compareRank(rank, best.rank) < 0) best = { classroom: c, date, rank };
    }
    return best ? { classroom: best.classroom, date: best.date, isToday: best.rank[0] === 0 } : null;
};

/**
 * 「いまの課題」が無いとき（`currentAssignmentFor` が null）に、その理由（#3918）。
 * - `undecided`: 保存期限の切れていない、授業日が未定の課題（`isLessonDateUndecided`・#3470）がある。
 *   その課題の課題詳細に［今日にする］があるので、それを押す案内を出す。
 * - `unscheduled`: 未定の課題は無いが、保存期限の切れていない課題のうち授業日も作成日も読めない課題
 *   （`lessonDateKey` が null）がある（#4139）。その課題には［今日にする］が無いので、未定と分けて、
 *   行の 📌 で今日の課題を決める案内にする（#4194）。どちらも［授業］とクラスのカードには課題が出るので、
 *   「まだ課題がありません」「保存期限の切れた課題しかありません」とは言わない。
 * - `expired`: active な課題はあるが、どれも保存期限が切れている（#3875）。「まだ課題がありません」とは言わない。
 * - `none`: active な課題が無い。
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {'undecided'|'unscheduled'|'expired'|'none'} 理由
 */
const currentEmptyReason = (classrooms, now) => {
    const active = (classrooms || []).filter(isActive);
    const live = active.filter((c) => !isAssignmentExpired(c, now));
    if (live.some(isLessonDateUndecided)) return 'undecided';
    if (live.some((c) => !lessonDateKey(c))) return 'unscheduled';
    if (active.length > live.length) return 'expired';
    return 'none';
};

export {
    currentAssignmentFor,
    currentEmptyReason,
    isAssignmentExpired,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
    nextLessonFor,
    reviewItems,
    undecidedLessonCountFor,
};
