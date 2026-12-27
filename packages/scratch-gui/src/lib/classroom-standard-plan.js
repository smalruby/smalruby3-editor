/**
 * クラスに標準課題（単元）を割り当てるとき、何が残っているかの判断（EPIC #5413 の P6・P7）。
 *
 * 課題作りは「作る → 中身を入れる → スターターを送る」の順で、どこでも切れる。いつも、いまのサーバーの課題と見比べて、
 * 時間ごとに「作る・中身だけ入れる・何もしない」を決める。はじめてでも、やり直しでも、同じ決め方になる。
 */
import { findStandardTime, standardTimesOf, standardTopicName } from './classroom-standard-assignments.js';

const STEP_MS = 1000;

// 中身とレッスンは 1 回で入る。レッスンだけがあるのは先生が直したものなので、書きかえない。
const hasContent = (row) => !!(row.hasAssignment || row.hasLesson);

/**
 * 時間ごとに、その課題がクラスにあるか。
 * @param {object} index - index.json
 * @param {object} unit - 単元
 * @param {Array<object>} classrooms - クラスの課題（アーカイブしたものは入れない）
 * @param {Array<string>} unsent - スターターを送り終えたか分からない課題の id
 * @returns {Array<{time: object, rows: Array<object>, done: boolean}>} 単元の順
 */
const unitProgress = (index, unit, classrooms, unsent) => {
    const rowsOf = new Map(standardTimesOf(unit).map((time) => [time.id, []]));
    for (const row of classrooms) {
        const found = row.standardSource && findStandardTime(index, row.standardSource.id);
        if (found && rowsOf.has(found.time.id)) rowsOf.get(found.time.id).push(row);
    }
    const isDone = (row) => hasContent(row) && !unsent.includes(row.classroomId);
    return standardTimesOf(unit).map((time) => {
        const rows = rowsOf.get(time.id);
        return { time, rows, done: rows.some(isDone) };
    });
};

/**
 * 単元の全部の時間が、このクラスにもうあるか。
 * @param {object} index - index.json
 * @param {object} unit - 単元
 * @param {Array<object>} classrooms - クラスの課題
 * @returns {boolean} ある
 */
const isUnitCreated = (index, unit, classrooms) => unitProgress(index, unit, classrooms, []).every((t) => t.done);

/**
 * まだ無い時間の並べる鍵（sortDate）。もうある課題のあいだに入れて、第 1 時からの順を保つ
 * （サーバーは、授業日が未定の課題をこの鍵の順に並べる）。
 * @param {Array<{rows: Array<object>}>} progress - unitProgress の結果
 * @param {number} now - いまの時刻（ms）
 * @returns {Array<number>} 時間ごとの鍵（ms）
 */
const sortKeys = (progress, now) => {
    // 授業日を決めた課題の sortDate は授業日なので、並べる鍵に使わない。
    const keys = progress.map(({ rows }) => {
        const row = rows.find((r) => r.lessonDateUndecided && !Number.isNaN(Date.parse(r.sortDate)));
        return row ? Date.parse(row.sortDate) : null;
    });
    let last = null;
    keys.forEach((key, i) => {
        if (key === null) {
            const next = keys.findIndex((k, j) => j > i && k !== null);
            if (next < 0) keys[i] = last === null ? now : Math.max(now, last + STEP_MS);
            else if (last === null) keys[i] = keys[next] - (next - i) * STEP_MS;
            else keys[i] = last + Math.max(1, Math.floor((keys[next] - last) / (next - i + 1)));
        }
        last = keys[i];
    });
    return keys;
};

// 2 時間以上の単元は、単元の名前のトピックに入れる。残りが 1 件でも同じ。先生がトピックの名前を変えていれば、それに合わせる。
const topicOf = (unit, progress) => {
    if (progress.length < 2) return null;
    const name = standardTopicName(unit);
    const used = progress.flatMap(({ rows }) => rows.map((row) => row.topic)).filter(Boolean);
    return used.length === 0 || used.includes(name) ? name : used[0];
};

/**
 * 単元をクラスに割り当てるために、残っていること。
 * @param {object} params - params
 * @param {object} params.index - index.json
 * @param {object} params.unit - 単元
 * @param {Array<object>} params.classrooms - このクラスの課題（アーカイブしたものは入れない）
 * @param {number} params.now - いまの時刻（ms）
 * @param {Array<string>} [params.unsent] - スターターを送り終えたか分からない課題の id
 * @returns {{total: number, done: number, steps: Array<{time: object, classroomId: ?string, filled: boolean,
 *   topic: ?string, sortDate: string}>}} `steps` は作る順。`classroomId` があれば、作らずにその課題へ中身を入れる。
 *   `filled` は中身がもうあるもの（スターターだけを送り直す。先生が直した中身を上書きしない）
 */
const planUnit = ({ index, unit, classrooms, now, unsent = [] }) => {
    const progress = unitProgress(index, unit, classrooms, unsent);
    const keys = sortKeys(progress, now);
    const topic = topicOf(unit, progress);
    return {
        total: progress.length,
        done: progress.filter((t) => t.done).length,
        steps: progress
            .map(({ time, rows, done }, i) => ({
                time,
                done,
                classroomId: rows.length > 0 ? rows[0].classroomId : null,
                filled: rows.length > 0 && hasContent(rows[0]),
                topic,
                sortDate: new Date(keys[i]).toISOString(),
            }))
            .filter((step) => !step.done)
            .map(({ done, ...step }) => step),
    };
};

/**
 * 途中で止まったクラスに、あと何件残っているか。
 * @param {object} params - params
 * @param {object} params.index - index.json
 * @param {{units: Array<string>, unsent: Array<string>}} params.plan - 端末の印（classroom-standard-plan-storage.js）
 * @param {Array<object>} params.classrooms - このクラスの課題（アーカイブしたものは入れない）
 * @returns {{units: Array<string>, left: number, finished: Array<string>}} まだの単元と、その件数。`finished` は、
 *   ほかの画面で作り終えていた単元。目録から無くなった単元は作れないので、どちらにも入れない
 */
const planLeft = ({ index, plan, classrooms }) => {
    const result = { units: [], left: 0, finished: [] };
    for (const name of plan.units) {
        const unit = index.units.find((u) => u.name === name);
        if (!unit) continue;
        const left = unitProgress(index, unit, classrooms, plan.unsent).filter((t) => !t.done).length;
        (left > 0 ? result.units : result.finished).push(name);
        result.left += left;
    }
    return result;
};

/**
 * 「標準課題から作成」で先生がチェックしたものを、いまのサーバーの課題と見比べる。先生が知らないうちに
 * 同じ課題が 2 つできないように、もうあるものは作らず、中身が空のものには中身を入れる。
 * 途中で止まった単元の続きなら、トピックと順番も続きにする。
 * @param {object} params - params
 * @param {?object} params.index - index.json
 * @param {Array<object>} params.creations - buildStandardCreations の結果
 * @param {Array<object>} params.classrooms - このクラスの課題（アーカイブしたものは入れない）
 * @param {Array<string>} [params.again] - 作成済みと知ったうえで、先生がもう 1 つ作ると答えた時間の id
 * @param {Array<string>} [params.units] - このクラスで途中の単元の名前（端末の印）
 * @param {Array<string>} [params.unsent] - スターターを送り終えたか分からない課題の id
 * @param {number} params.now - いまの時刻（ms）
 * @returns {{work: Array<{creation: object, classroomId: ?string}>, found: number, finished: Array<string>}}
 *   `classroomId` があれば、作らずにその課題へ中身を入れる。`found` は、もうあるので作らないものの数。`finished` は、
 *   `work` が全部できると作り終わる途中の単元
 */
const planCreations = ({ index, creations, classrooms, again = [], units = [], unsent = [], now }) => {
    const idOf = ({ standardSource }) => {
        const found = findStandardTime(index, standardSource.id);
        return found ? found.time.id : standardSource.id;
    };
    const rowsOf = (id) => classrooms.filter((row) => row.standardSource && idOf(row) === id);
    const plans = units
        .map((name) => index && index.units.find((u) => u.name === name))
        .filter(Boolean)
        .map((unit) => ({ name: unit.name, steps: planUnit({ index, unit, classrooms, now, unsent }).steps }));
    const steps = new Map(plans.flatMap((plan) => plan.steps).map((step) => [step.time.id, step]));
    const work = [];
    const making = new Set();
    for (const creation of creations) {
        const id = idOf(creation);
        const rows = rowsOf(id);
        if (rows.some(hasContent) && !again.includes(id)) continue;
        const empty = rows.find((row) => !hasContent(row));
        making.add(id);
        const step = rows.length === 0 && steps.get(id);
        work.push({
            creation: step ? { ...creation, topic: step.topic, sortDate: step.sortDate } : creation,
            classroomId: empty ? empty.classroomId : null,
        });
    }
    const isMade = (step) => !step.filled && making.has(step.time.id);
    const finished = plans.filter((plan) => plan.steps.every(isMade)).map((plan) => plan.name);
    return { work, found: creations.length - work.length, finished };
};

export { isUnitCreated, planCreations, planLeft, planUnit };
