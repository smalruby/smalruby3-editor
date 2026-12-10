// チャレンジを始めるとき「現在のプロジェクトの内容を置き換えますか？」を聞くかどうか（#3350）。
// ▶ や旗で動かしただけでも作品は「変わった」になるので、レッスンの中で次のチャレンジへ移るたびに聞かれていた。
// いまの作品がレッスンのチャレンジのために作った作品（直前のチャレンジの作品）なら聞かない。
// レッスンの外で作っていた作品・あとから読みこんだ作品は、いままでどおり聞く（作品を失わないため）。

/**
 * チャレンジを始める前に、作品を置きかえる確認を出すか。
 * 「レッスンの作品か」は、チャレンジを開いたときのステージの target が、いまもそのままかで決める
 * （作品を読みこむ・新しくすると target が作り直される）。
 * @param {object} options - 判定に使う値。
 * @param {boolean} options.projectChanged - いまの作品に変更があるか。
 * @param {?object} options.lessonStage - 最後にチャレンジを開いたときのステージの target（レッスンをおえたら null）。
 * @param {?object} options.stage - いまのステージの target。
 * @param {boolean} [options.restartsCurrent] - いま開いているチャレンジを始めなおすか（役を変えた・同じチャレンジを選んだ）。
 * @returns {boolean} 確認を出すなら true。
 */
export const startNeedsReplaceConfirm = ({ projectChanged, lessonStage, stage, restartsCurrent = false }) => {
    if (!projectChanged) return false;
    // 同じチャレンジの始めなおしは、取り組み中のプログラムが消えるので聞く
    if (restartsCurrent) return true;
    const isLessonProject = Boolean(lessonStage) && Boolean(stage) && lessonStage === stage;
    return !isLessonProject;
};
