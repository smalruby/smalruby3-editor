import PropTypes from 'prop-types';
import React, { useMemo } from 'react';
import { IntlProvider } from 'react-intl';
import { useSelector } from 'react-redux';
import { EditorIntlContext } from '../components/classroom-modal/classroom-student-intl.jsx';
import { teacherIntlOverride } from '../lib/classroom-teacher-intl.js';

/**
 * クラス管理の先生の画面を包む（#3750）。エディタの言語が ja-Hira のときだけ、
 * locale `ja`・文言を ja にした IntlProvider で包み、先生の画面を漢字かな交じりで出す。
 * ほかの言語ではそのまま出す。生徒の画面（参加・提出・席・ピアのパネルなど）は包まない。
 * 包むときは、エディタ本来の言語を EditorIntlContext で渡す。先生の画面の中の「生徒に見える部分」
 * （プレビューのゴールの欄）は、ClassroomStudentIntl でその言語に包みなおす（#4211）。
 * @param {object} props - props
 * @param {React.ReactNode} props.children - 先生の画面
 * @returns {React.ReactElement} 包んだ（または、そのままの）先生の画面
 */
const ClassroomTeacherIntl = ({ children }) => {
    const locales = useSelector((state) => state.locales);
    const override = teacherIntlOverride(locales);
    const editorLocale = locales && locales.locale;
    const editorMessages = locales && locales.messages;
    const editorIntl = useMemo(
        () => ({ locale: editorLocale, messages: editorMessages }),
        [editorLocale, editorMessages],
    );
    if (!override) return <React.Fragment>{children}</React.Fragment>;
    return (
        <EditorIntlContext.Provider value={editorIntl}>
            <IntlProvider locale={override.locale} messages={override.messages} textComponent="span">
                {children}
            </IntlProvider>
        </EditorIntlContext.Provider>
    );
};

ClassroomTeacherIntl.propTypes = {
    children: PropTypes.node,
};

export default ClassroomTeacherIntl;
