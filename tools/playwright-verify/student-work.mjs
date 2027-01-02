// 生徒のエディタで「何か作った」ことにする共通の部品。何も作っていない作品は提出できない（docs/classroom/screens/student-submit.md）。
// 単独では動かさない。

/**
 * いまのスプライトにブロックを足す（生徒の変更として数えられるように、先に画面を押したことにする）。
 * @param {import('playwright').Page} page - 生徒のページ
 * @param {number} [count] - 足す数
 */
export const makeWork = async (page, count = 1) => {
    await page.waitForFunction(() => window.smalruby?.vm?.editingTarget, null, { timeout: 30000 });
    await page.waitForTimeout(300);
    await page.evaluate((n) => {
        window.dispatchEvent(new Event('pointerdown'));
        const { vm } = window.smalruby;
        const { blocks } = vm.editingTarget;
        const made = Object.keys(blocks._blocks).length;
        for (let i = made; i < made + n; i++) {
            blocks.createBlock({
                id: `made${i}`, opcode: 'motion_ifonedgebounce', inputs: {}, fields: {},
                next: null, parent: null, shadow: false, topLevel: true, x: 40, y: 40 + i * 90,
            });
        }
        vm.emitWorkspaceUpdate();
        vm.runtime.emitProjectChanged();
    }, count);
    await page.waitForTimeout(400);
};
