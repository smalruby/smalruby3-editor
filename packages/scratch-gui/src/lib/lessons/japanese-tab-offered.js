// 日本語タブを出すか（A33）。タブを出す・ルビータブへ戻す・印のある作品で開く、のどれもこれを読む。
// 使う所: containers/gui.jsx・containers/ruby-tab.jsx・containers/dncl-project-mode-sync.jsx・
// components/mobile-side-rail/mobile-side-rail.jsx
import { selectStudentLesson } from '../../reducers/classroom';
import { isJapaneseLocale } from '../locale-utils';
import { LANGUAGES, findCourse } from './courses';

const isInJapaneseAssignment = (state) => {
    const lesson = selectStudentLesson(state);
    const course = lesson && findCourse(lesson.courseId);
    return Boolean(course) && course.language === LANGUAGES.DNCL;
};

/**
 * 日本語タブを出すか。出すのは、次のどれか。
 *   - 日本語の表示
 *   - 日本語のコースが付いた課題に入っているあいだ
 *   - 日本語のコースを一度開いたページ（答えを書くレッスンのあいだと、おえたあと）
 *   - 消えるときに、ルビーにできない書きかけがあったページ
 * 後ろの 2 つは Redux だけで覚え、端末には残さない（reducers/lesson-mode.js）。
 * @param {object} state - Redux の state。
 * @returns {boolean} 出すなら true。
 */
export const isJapaneseTabOffered = (state) => {
    const { lessonMode } = state.scratchGui;
    return (
        isJapaneseLocale(state.locales?.locale) ||
        Boolean(lessonMode && (lessonMode.openedJapaneseCourseId || lessonMode.isJapaneseTabKept)) ||
        isInJapaneseAssignment(state)
    );
};
