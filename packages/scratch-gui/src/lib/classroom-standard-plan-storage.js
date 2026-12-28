/**
 * クラスに割り当てようとして、まだ作り終えていない標準課題（EPIC #5413 の P7）。
 *
 * 途中で切れたことは、課題の数だけでは分からない（わざと数時間だけ作ったクラスと見分けられない・2 つ目が 0 件で
 * 止まったことも分からない）ので、この端末に残す。先生ごと・クラスごとに分け、作り終えたら消す。
 * 先生は、ログインの ID（`sub`）で分ける。メールアドレスは残さない。
 */
import { loadTeacherOwn, saveTeacherOwn } from './classroom-teacher-own-storage.js';

const STANDARD_PLAN_STORAGE_KEY = 'smalruby:classroomStandardPlans';

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isPlan = (plan) => isObject(plan) && Array.isArray(plan.units) && Array.isArray(plan.unsent);

/**
 * @param {string} idToken - 先生の ID トークン
 * @returns {{[groupId: string]: {units: Array<string>, unsent: Array<string>}}} クラスごとの、作り終えていない単元の名前と、
 *   スターターを送り終えたか分からない課題の id
 */
const loadStandardPlans = (idToken) => {
    const mine = loadTeacherOwn(STANDARD_PLAN_STORAGE_KEY, idToken);
    return isObject(mine) ? Object.fromEntries(Object.entries(mine).filter(([, plan]) => isPlan(plan))) : {};
};

/**
 * @param {string} idToken - 先生の ID トークン
 * @param {string} groupId - クラス
 * @param {{units: Array<string>, unsent: Array<string>}} plan - 残っているもの。`units` が空なら消す
 */
const saveStandardPlan = (idToken, groupId, plan) => {
    const { [groupId]: _old, ...mine } = loadStandardPlans(idToken);
    if (plan.units.length > 0) mine[groupId] = plan;
    // 残せなくても、課題作りは続ける（同じ標準課題を選べば、まだの分だけができる）。
    saveTeacherOwn(STANDARD_PLAN_STORAGE_KEY, idToken, Object.keys(mine).length > 0 ? mine : null);
};

export { loadStandardPlans, saveStandardPlan, STANDARD_PLAN_STORAGE_KEY };
