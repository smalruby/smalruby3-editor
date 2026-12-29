/**
 * 標準課題（`assignments/`）の年度版の決まり（#5548）。同じ題材の単元が年度ごとに並ぶとき、どれを前に出すかを決める。
 *
 * クラス管理の画面と、静的なページ（`assignments/src/pages/build.mjs`）が同じ決まりを使う。静的なページは
 * この中身をページにそのまま入れられるように、**ほかのファイルを import しない**・DOM と localStorage に触らない。
 *
 * 目録（`index.json`）の単元に書く項目（どちらも、知らない読み手は無視できる）:
 * - `schoolYear`: 年度（例 `2026`）
 * - `replaces`: `{unit: 'chat', from: '2027-04-01'}`。`from` の 0 時（日本時間）から、`unit` の代わりに前に出る。
 *   新しい単元の側にだけ書く
 *
 * 日付（`date`）は、どれも日本時間の `YYYY-MM-DD`。形と決まりの正は `docs/standard-assignments/README.md` の「年度版」。
 */

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日付だけを進めて見る URL のパラメータ。 */
const DATE_PARAM = 'assignments_date';

/** 代わりの単元をたどる回数の上限（目録が誤って輪になっていても止まるように）。 */
const MAX_EDITION_HOPS = 20;

/** Classroom のトピックの名前の長さ（`classroom-standard-assignments.js` の MAX_TOPIC_NAME_LENGTH と同じ）。 */
const TOPIC_NAME_LENGTH = 50;

const unitsOf = (index) => (index && Array.isArray(index.units) ? index.units : []);
const findUnit = (index, name) => unitsOf(index).find((u) => u.name === name) || null;
const hasYear = (unit) => !!unit && Number.isInteger(unit.schoolYear);

// 本当にある日の `YYYY-MM-DD` か（`2027-02-30` を 3 月 2 日と読まない）
const isDate = (text) => {
    if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    const time = Date.parse(`${text}T00:00:00Z`);
    return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
};

/**
 * @param {number|Date} now - 時刻（端末の時計）
 * @returns {string} 日本時間の日付（`YYYY-MM-DD`）。端末の時間帯によらない
 */
export const jstDate = (now) => new Date(Number(now) + JST_OFFSET_MS).toISOString().slice(0, 10);

/**
 * URL の `?assignments_date=2027-04-01`。その日の画面を、前もって見て確かめるためのもの。
 * @param {string} search - `location.search`
 * @returns {?string} 日付。無い・読めないときは null
 */
export const assignmentsDateParam = (search) => {
    const text = (new URLSearchParams(search).get(DATE_PARAM) || '').trim();
    return isDate(text) ? text : null;
};

/**
 * @param {string} search - `location.search`
 * @param {number|Date} [now] - 時刻（端末の時計）
 * @returns {string} 並べ方に使う日付。URL の指定があればそれ、無ければ日本時間のきょう
 */
export const assignmentsDate = (search, now = Date.now()) => assignmentsDateParam(search) || jstDate(now);

// この単元の代わりになる単元（まだ日が来ていないものも返す）
const successorOf = (index, name) =>
    unitsOf(index).find((u) => u.replaces && u.replaces.unit === name && u.name !== name) || null;

// この単元の代わりになる単元のうち、もう前に出ているもの
const startedSuccessorOf = (index, name, date) => {
    const next = successorOf(index, name);
    return next && date >= next.replaces.from ? next : null;
};

/**
 * 単元を、前に出すものと「前の年度版」に分ける。代わりになる単元は、置きかえる単元のすぐ下に並べてから分けるので、
 * ほかの単元の並びは目録のまま。単元を減らさない。学校の種類で絞るときは、**分けたあとの 2 つを絞る**。
 * @param {?object} index - index.json
 * @param {string} date - 日付
 * @returns {{front: Array<object>, previous: Array<object>}} 前に出す単元と、前の年度版（新しい年度から）
 */
export const arrangeUnits = (index, date) => {
    const units = unitsOf(index);
    const ordered = new Set();
    const put = (unit) => {
        for (let u = unit; u && !ordered.has(u); u = successorOf(index, u.name)) ordered.add(u);
    };
    units.filter((u) => !u.replaces || !findUnit(index, u.replaces.unit)).forEach(put);
    // 目録が誤っていて（輪・1 つを 2 つが置きかえる）上でたどれなかった単元も、落とさない
    units.forEach(put);
    const isPrevious = (u) => !!startedSuccessorOf(index, u.name, date);
    const all = [...ordered];
    return {
        front: all.filter((u) => !isPrevious(u)),
        previous: all.filter(isPrevious).sort((a, b) => (b.schoolYear || 0) - (a.schoolYear || 0)),
    };
};

/**
 * @param {?object} index - index.json
 * @param {string} name - 単元の名前
 * @param {string} date - 日付
 * @returns {string} いま前に出ている、いちばん新しい年度版の単元の名前。代わりが無ければ同じ名前
 */
export const currentUnitName = (index, name, date) => {
    let current = name;
    for (let hop = 0; hop < MAX_EDITION_HOPS; hop++) {
        const next = startedSuccessorOf(index, current, date);
        if (!next) break;
        current = next.name;
    }
    return current;
};

/**
 * 先生用の単元のページに出す案内の行き先。
 * @param {?object} index - index.json
 * @param {string} name - 単元の名前
 * @param {string} date - 日付
 * @returns {{newer: ?string, older: ?string}} `newer` = いちばん新しい年度版（その日が来てから）、
 *     `older` = 1 つ前の年度版（いつも）。無ければ null
 */
export const editionLinks = (index, name, date) => {
    const current = currentUnitName(index, name, date);
    const unit = findUnit(index, name);
    const previous = unit && unit.replaces ? findUnit(index, unit.replaces.unit) : null;
    return { newer: current === name ? null : current, older: previous ? previous.name : null };
};

/**
 * @param {object} unit - index.json の単元
 * @returns {?string} 年度を付けた別名（`chat` → `chat-2026`）。年度が無い・名前がもう年度で終わるときは null
 */
export const unitAlias = (unit) =>
    hasYear(unit) && !unit.name.endsWith(`-${unit.schoolYear}`) ? `${unit.name}-${unit.schoolYear}` : null;

/**
 * URL の単元の名前（別名でもよい）から、本当の名前を引く。
 * @param {?object} index - index.json
 * @param {string} name - 単元の名前か別名
 * @returns {?string} 単元の名前。目録に無ければ null
 */
export const resolveUnitName = (index, name) => {
    const unit = findUnit(index, name) || unitsOf(index).find((u) => unitAlias(u) === name);
    return unit ? unit.name : null;
};

// `chat-2027` なのに `replaces` が無い。書き忘れると、その日が来ても前後が入れ替わらず、2 つとも前に出続ける
const missingReplacesProblems = (index, unit) => {
    const suffix = `-${unit.schoolYear}`;
    const base = unit.name.endsWith(suffix) ? findUnit(index, unit.name.slice(0, -suffix.length)) : null;
    return base && base.schoolYear < unit.schoolYear ? [`前の年度版（${base.name}）があるのに replaces が無い`] : [];
};

const replacesProblems = (index, unit) => {
    const { unit: target, from } = unit.replaces;
    const problems = [];
    if (!unit.name.endsWith(`-${unit.schoolYear}`)) problems.push('名前の終わりが年度でない');
    if (!isDate(from)) problems.push('前に出る日付の形が違う（YYYY-MM-DD）');
    const previous = target === unit.name ? null : findUnit(index, target);
    if (!previous) return [...problems, '代わりの相手が目録に無い'];
    const rivals = unitsOf(index).filter((u) => u.replaces && u.replaces.unit === target);
    if (rivals.length > 1) problems.push(`同じ単元（${target}）を 2 つが置きかえる`);
    if (!(unit.schoolYear > previous.schoolYear)) problems.push('年度が代わりの相手より新しくない');
    if (previous.replaces && !(from > previous.replaces.from)) {
        problems.push('前に出る日が、代わりの相手の前に出る日より後でない');
    }
    if (unit.schoolType !== previous.schoolType) problems.push('学校の種類が代わりの相手と違う');
    return problems;
};

/**
 * 目録の年度まわりの誤り。CI のテスト（`test/unit/standard-assignments.test.js`）が、1 つでもあれば止める。
 * @param {?object} index - index.json
 * @returns {Array<string>} 誤りの文（無ければ空）
 */
export const catalogProblems = (index) => {
    const units = unitsOf(index);
    // 題は、まとめて作るときのトピックの名前になる。切りつめたあとに同じだと、2 つの単元の課題が混ざる
    const topicName = (u) => String(u.title || u.name).slice(0, TOPIC_NAME_LENGTH);
    return units.flatMap((unit) => {
        const problems = [];
        if (!hasYear(unit)) problems.push('年度が無い');
        if (units.some((u) => u !== unit && topicName(u) === topicName(unit))) {
            problems.push('題がほかの単元と同じ');
        }
        const alias = unitAlias(unit);
        if (alias && findUnit(index, alias)) problems.push(`別名（${alias}）がほかの単元の名前`);
        problems.push(...(unit.replaces ? replacesProblems : missingReplacesProblems)(index, unit));
        return problems.map((problem) => `${unit.name}: ${problem}`);
    });
};
