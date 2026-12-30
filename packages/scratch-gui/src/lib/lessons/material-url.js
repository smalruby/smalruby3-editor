/**
 * 関連する教材のリンク先（#5551）。標準課題の年度版（`editions`）があれば、その日に前に出ているものを開く。
 * 年度版の決まりは `lib/standard-assignment-editions.js`、目録とのずれは `test/unit/standard-assignments.test.js` が見張る。
 * @param {object} material - コースの教材（courses.js の defineCourse の `materials`）。
 * @param {string} date - 日本時間の日付（`YYYY-MM-DD`）。
 * @returns {?string} URL。リンクの無い教材は null。
 */
export const materialUrl = (material, date) => {
    const started = (material.editions || []).filter((edition) => date >= edition.from);
    return started.length > 0 ? started[started.length - 1].url : material.url;
};
