// 生徒の作品に「まだ提出していない変更」があるかを見分ける (#5301)。
//   - 変更の数は、保存先のコントローラー（save-target.js）が数えている。読み込みの直後に scratch-blocks が
//     描きなおして出す PROJECT_CHANGED は、人の変更ではないので数えない（isSettlingAfterLoad）。
//   - 提出しても projectChanged は消さない（パソコンやドライブにはまだ保存していない）。提出したときの
//     変更の印を redux の classroom.submittedWorkMark に覚え、課題を移る前の確認だけがそれを見る。
//   - 読み込んだだけの作品を「変更なし」に戻すのは、先生が生徒の作品を開いたとき（use-teacher-submissions.js）も使う。
import { setProjectUnchanged } from '../reducers/project-changed.js';
import { getSaveTargetController } from './save-target.js';

/**
 * 読み込んだばかりの作品を「変更なし」にする。遅れて届く描きなおしの知らせで「変更あり」に戻ったら、また戻す。
 * 人が変えたものは「変更あり」のままにする。
 * @param {object} vm - 作品を読み込み終えた VM
 * @param {Function} dispatch - redux の dispatch
 */
const markLoadedProjectUnchanged = (vm, dispatch) => {
    const controller = getSaveTargetController(vm);
    const mark = controller && controller.changeMark();
    // 変更の知らせを受けた側が「変更あり」にし終えてから戻すため、次のタスクで行う
    const setUnchangedSoon = () =>
        setTimeout(() => {
            if (!controller || !controller.changedSince(mark)) dispatch(setProjectUnchanged());
        });
    setUnchangedSoon();
    if (!controller) return;
    const handleProjectChanged = () => {
        if (!controller.replacedSince(mark) && controller.isSettlingAfterLoad()) {
            setUnchangedSoon();
        } else {
            vm.removeListener('PROJECT_CHANGED', handleProjectChanged);
        }
    };
    vm.on('PROJECT_CHANGED', handleProjectChanged);
};

/**
 * 提出し終えた作品の、いまの変更の印。
 * @param {object} vm - VM
 * @returns {?{generation: number, changeCount: number}} 印。変更を数えていなければ null
 */
const submittedWorkMarkOf = (vm) => {
    const controller = getSaveTargetController(vm);
    return controller ? controller.changeMark() : null;
};

/**
 * 提出したあと、作品を変えていないか。分からないときは false（確かめる側）。
 * @param {object} vm - VM
 * @param {?object} mark - submittedWorkMarkOf の印（提出していなければ null）
 * @returns {boolean} 変えていないなら true
 */
const isUnchangedSinceSubmit = (vm, mark) => {
    const controller = getSaveTargetController(vm);
    return !!controller && !!mark && !controller.changedSince(mark);
};

export { isUnchangedSinceSubmit, markLoadedProjectUnchanged, submittedWorkMarkOf };
