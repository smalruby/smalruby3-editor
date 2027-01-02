/**
 * 生徒の「ふりかえり」（EPIC #5514）から出す・取り戻すときの判断。いま開いている作品が、その回の提出とどういう関係か
 * （openWorkOf）と、その回で何ができるか（reflectionActionOf）。画面の決まりは docs/classroom/screens/student-reflection.md。
 * メニューの［提出する］の確認（submitViewOf・student-submit.md）も、同じ見分け方を使う。
 *
 * 作品がこの課題のために作ったものかは、変更の印（save-target.js の changeMark）で見分ける。redux の classroom に持つ:
 *   - `studentWorkBase`: ここから変えていなければ、新しく作ったものではない（スターター・前回の作品を読み込んだ・
 *     課題を移った・提出した・席を空けた）。課題を移ったときは、だれのために作ったか（`madeFor`）も持ち、
 *     その課題へ戻れば、また作ったものになる
 *   - `studentWorkOrigin`: この印の作品は、その課題に出した提出と同じ（ここから出した・その提出を読み込んだ）
 *   - `studentPendingSubmission`: 送り終えたのに返事が来なかった提出
 */
import { canSubmitAssignment } from './lessons/assignment-progress.js';
import { getSaveTargetController } from './save-target.js';

// 新しい作品に入っているコスチューム（lib/default-project）
const DEFAULT_COSTUMES = ['cd21514d0531fdffb22204e0ec5ed84a', '7499cf6ec438d0c7af6f896bc6adc294'];
const DEFAULT_TARGETS = 2;

/**
 * いまの作品の変更の印。
 * @param {object} vm - VM
 * @returns {?{generation: number, changeCount: number}} 印。変更を数えていなければ null
 */
const workMarkOf = (vm) => {
    const controller = getSaveTargetController(vm);
    return controller ? controller.changeMark() : null;
};

const isUnchangedFrom = (vm, work) => {
    const controller = getSaveTargetController(vm);
    return !!(controller && work && work.mark && !work.touched && !controller.changedSince(work.mark));
};

/**
 * いま開いている作品は、どの課題のために作ったものか。課題を移るときに studentWorkBase に入れる。
 * @param {object} state - いまの状態
 * @param {object} state.vm - VM
 * @param {?object} state.base - studentWorkBase
 * @param {string} state.classroomId - いま開いている課題（移る前）
 * @returns {?string} 課題。読み込んだだけの作品なら null
 */
const madeForOf = ({ vm, base, classroomId }) => (isUnchangedFrom(vm, base) ? base.madeFor || null : classroomId);

/**
 * 作ったものがあるか。空の新しい作品（ねこを動かしただけ）と、まだ読めない作品には無い。
 * @param {object} vm - VM
 * @param {boolean} rubyModified - Ruby タブに、まだブロックにしていない文字がある
 * @returns {boolean} あるなら true
 */
const hasContent = (vm, rubyModified) => {
    const targets = ((vm && vm.runtime && vm.runtime.targets) || []).filter((t) => t.isOriginal);
    if (targets.length === 0) return false;
    if (rubyModified || targets.length > DEFAULT_TARGETS) return true;
    return targets.some(
        ({ blocks, sprite }) =>
            Object.keys((blocks && blocks._blocks) || {}).length > 0 ||
            ((sprite && sprite.costumes) || []).some(({ assetId }) => !DEFAULT_COSTUMES.includes(assetId)),
    );
};

/**
 * サーバーにある提出が、返事の来なかった提出か。提出の時刻はサーバーが確定したときに付けるので、
 * 送り始めてから失敗を知るまでのあいだなら、その提出とみる。
 * @param {?object} pending - studentPendingSubmission（`from` / `to` はサーバーの時計の ms）
 * @param {?string} classroomId - 課題
 * @param {?object} submission - サーバーにある提出
 * @returns {boolean} そうなら true
 */
const isPendingSubmission = (pending, classroomId, submission) => {
    if (!pending || !submission || pending.classroomId !== classroomId) return false;
    const at = Date.parse(submission.submittedAt);
    return at >= pending.from && at <= pending.to;
};

/**
 * いま開いている作品は、その課題の提出とどういう関係か。
 * @param {object} state - いまの状態
 * @param {object} state.vm - VM
 * @param {boolean} [state.rubyModified] - Ruby タブに、まだブロックにしていない文字がある
 * @param {?object} [state.base] - studentWorkBase
 * @param {?object} [state.origin] - studentWorkOrigin
 * @param {?object} [state.pending] - studentPendingSubmission
 * @param {?string} state.classroomId - いま開いている課題
 * @param {?object} state.submission - その課題の提出（無ければ null）
 * @returns {string} none 作ったものが無い / new まだ出していない作品 / unchanged 出した作品のまま /
 *   changed 出したあとに変えた / other 出した作品とは別に作った（別の端末で出したなど）
 */
const openWorkOf = ({
    vm,
    rubyModified = false,
    base = null,
    origin = null,
    pending = null,
    classroomId,
    submission,
}) => {
    const content = hasContent(vm, rubyModified);
    const controller = getSaveTargetController(vm);
    let submitted = null;
    if (isPendingSubmission(pending, classroomId, submission)) submitted = pending;
    else if (
        origin &&
        submission &&
        origin.classroomId === classroomId &&
        origin.submittedAt === submission.submittedAt
    ) {
        submitted = origin;
    }
    if (submitted && submitted.mark && controller && !controller.replacedSince(submitted.mark)) {
        return content && !isUnchangedFrom(vm, submitted) ? 'changed' : 'unchanged';
    }
    if (!content || (isUnchangedFrom(vm, base) && base.madeFor !== classroomId)) return 'none';
    return submission ? 'other' : 'new';
};

/**
 * 提出の確認に出す画面（#6019）。前に出した作品が、生徒の気づかないまま別の作品・空の作品に置きかわらないようにする。
 * @param {object} state - openWorkOf の状態
 * @param {boolean} state.hasOtherToday - 今日の課題がほかにあり、そこへ出せる
 * @returns {string} empty まだ作っていない（出せない） / submit はじめての提出 / resubmit 出した作品を出し直す /
 *   today 別に作った作品で、今日の課題がほかにある / replace 別に作った作品で、前に出した作品と置きかわる
 */
const submitViewOf = ({ hasOtherToday, ...state }) => {
    if (!hasContent(state.vm, state.rubyModified)) return 'empty';
    if (!state.submission) return 'submit';
    if (['changed', 'unchanged'].includes(openWorkOf(state))) return 'resubmit';
    return hasOtherToday ? 'today' : 'replace';
};

/**
 * ふりかえりの回でできること。
 * @param {object} slide - reflectionOf の回
 * @param {object} state - いまの状態
 * @param {boolean} state.isOpen - いま開いている課題の回
 * @param {string} state.work - openWorkOf の結果（いま開いている課題の回だけで使う）
 * @param {?object} [state.lesson] - いま開いている課題のレッスンの設定
 * @param {?object} [state.lessonStatus] - レッスンの進み具合（assignmentProgress の結果）
 * @returns {?{kind: string, remaining: (number|undefined)}} start この課題に取り組む / startNoWork 同じ（提出のない回） /
 *   submit ここまでを提出する / notMade まだ作っていません / locked レッスンの条件を満たしていない（残りの数） /
 *   resubmit もう一度提出する / replace 同じ（置きかわることを確かめる） / fix 作品を開いて直す /
 *   fixHint 直すと、もう一度提出できます。できることが無ければ null
 */
const reflectionActionOf = (slide, { isOpen, work, lesson = null, lessonStatus = null }) => {
    if (slide.closed) return null;
    if (slide.submitWork === false) return isOpen || slide.submission ? null : { kind: 'startNoWork' };
    if (!slide.submission) {
        if (!isOpen) return { kind: 'start' };
        if (slide.hasLesson) {
            if (!lesson || !lessonStatus) return null;
            // 一度出した課題を出し直すときは、条件を見ない（下）
            if (!canSubmitAssignment(lesson, lessonStatus))
                return { kind: 'locked', remaining: lessonStatus.remaining };
        }
        return { kind: work === 'new' ? 'submit' : 'notMade' };
    }
    if (isOpen && work === 'changed') return { kind: 'resubmit' };
    if (slide.kind === 'again') return { kind: isOpen && work === 'unchanged' ? 'fixHint' : 'fix' };
    return isOpen && work === 'other' ? { kind: 'replace' } : null;
};

export { isPendingSubmission, madeForOf, openWorkOf, reflectionActionOf, submitViewOf, workMarkOf };
