/**
 * 先生の画面が localStorage に残すキー（パネルの位置・お知らせの控え・総合評価の設定）。
 * 使う hooks・パネルと、教科書の画面に戻すときにクラスの跡を消す reducer（reducers/textbook-layout.js）の
 * 両方がここから読む。reducer が React の hooks や UI の部品を読みこまないように、キーだけを分けて置く。
 * キーの値は変えない（端末に残っている値を読み続けるため）。
 */

/** 先生の浮かぶパネル（lib/classroom-teacher-panel.js）の位置。 */
const TEACHER_PANEL_POSITION_STORAGE_KEY = 'smalruby:classroomTeacherPanelPosition';

/** お知らせセンター（containers/use-teacher-notifications.js）の日次の控え。 */
const TEACHER_NOTIFICATIONS_STORAGE_KEY = 'smalruby:classroomNotifications';

/** 総合評価の設定（containers/use-overall-grade-settings.js）。後ろにクラスの groupId が付く。 */
const OVERALL_GRADE_STORAGE_PREFIX = 'smalruby:classroomOverallGrade:';

/** メッシュを使った課題の印（lib/classroom-mesh-status.js）。これだけは sessionStorage に置く（タブごと・その日だけ）。 */
const CLASSROOM_MESH_SEEN_STORAGE_KEY = 'smalruby:classroomMeshSeen';

export {
    CLASSROOM_MESH_SEEN_STORAGE_KEY,
    OVERALL_GRADE_STORAGE_PREFIX,
    TEACHER_NOTIFICATIONS_STORAGE_KEY,
    TEACHER_PANEL_POSITION_STORAGE_KEY,
};
