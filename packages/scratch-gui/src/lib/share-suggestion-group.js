/**
 * 共有ステップ (#1106 バナー CTA・共有のすすめのお知らせ) を載せるボードのグループを選ぶ。
 * 優先順: この課題の所属グループ → 現在選択中 → 先頭のアクティブグループ。
 * @param {object} selectedClassroom - 対象の課題 (classroom summary)
 * @param {object|null} selectedGroup - 現在選択中のグループ
 * @param {Array<object>} groups - 先生の全グループ
 * @returns {object|null} 選ばれたグループ (無ければ null)
 */
export const pickShareSuggestionGroup = (selectedClassroom, selectedGroup, groups) =>
    (groups || []).find((g) => g.groupId === selectedClassroom?.groupId) ||
    selectedGroup ||
    (groups || []).find((g) => g.status !== 'archived') ||
    null;
