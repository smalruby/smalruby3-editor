/**
 * 生徒のクラスの画面（ClassroomModal）が、閉じられずに作り直されたときに、見ていた画面へ戻すための覚え（#4271）。
 *
 * 画面の大きさを変えて PC の画面（<GUI>）とスマホの画面（<MobileGui>）が入れかわると（ResponsiveGui）、
 * GUI ごと作り直され、このモーダルも作り直される。作り直したモーダルは最初の画面（おかえりなさい）から始まり、
 * セッションを確かめ直すので、開いていたふりかえりと見ていた回から放り出される。そこで、課題の一覧（と、その中の
 * ふりかえり）にいるあいだは、描画のたびにその画面をここへ覚え、作り直したモーダルはそれを読んで続きから始める。
 *
 * 作り直しでは、新しいモーダルの描画が古いモーダルの片づけより先に走るので、片づけのときに覚えるのでは間に合わない。
 * そのため描画のたびに覚え、モーダルが閉じて外れたときだけ忘れる（次に開いたときは、これまでどおり最初の画面から）。
 * 覚えるのはページを開いているあいだだけ（localStorage には書かない）。
 */

let remembered = null;

/**
 * 覚える画面: 課題の一覧（ふりかえりを含む）にいるときだけ。ほかの画面は、作り直してもこれまでどおり最初から。
 * @param {object} view - いまの画面
 * @param {?string} view.sessionToken - 生徒のセッション
 * @param {?string} view.classroomId - いまの課題
 * @param {string} view.phase - クラスの画面の phase
 * @returns {?object} 覚える画面（覚えないときは null）
 */
const studentViewToRemember = (view) => {
    if (!view || !view.sessionToken || view.phase !== 'student-class-assignments') return null;
    return view;
};

/**
 * 画面を覚える（null なら忘れる）。
 * @param {?object} view - studentViewToRemember の結果
 */
const rememberStudentView = (view) => {
    remembered = view || null;
};

/**
 * 覚えた画面を、同じセッション・同じ課題のときだけ返す。読んでも消さない（描画が 2 回呼ばれることがあるため）。
 * @param {?object} session - いまの生徒のセッション（sessionToken・classroomId）
 * @returns {?object} 覚えた画面
 */
const peekStudentView = (session) => {
    if (!remembered || !session) return null;
    if (remembered.sessionToken !== session.sessionToken || remembered.classroomId !== session.classroomId) {
        return null;
    }
    return remembered;
};

/**
 * 覚えた画面の、ふりかえりで見ている回を変える（回を移っても描画し直さないので、描画のたびの覚えでは追いつかない）。
 * @param {number} index - 見ている回
 */
const rememberReflectionIndex = (index) => {
    if (remembered) remembered = { ...remembered, reflectionIndex: index };
};

/** 覚えた画面を忘れる。 */
const forgetStudentView = () => {
    remembered = null;
};

export { forgetStudentView, peekStudentView, rememberReflectionIndex, rememberStudentView, studentViewToRemember };
