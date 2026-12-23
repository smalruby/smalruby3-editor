import PropTypes from 'prop-types';
import React, { useContext } from 'react';
import { IntlProvider } from 'react-intl';

/**
 * エディタ本来の言語（Redux の `locales.locale` と、その文言）。先生の画面を ja で包みなおしたとき
 * （ClassroomTeacherIntl・#3750）だけ値が入り、それ以外は null。
 */
export const EditorIntlContext = React.createContext(null);

/**
 * 先生の画面の中で「生徒に見える部分」を、生徒の画面と同じ言語で出す（#4211）。
 * 先生の画面を ja-Hira から ja へ包みなおしているときだけ、エディタ本来の言語（ja-Hira）の
 * IntlProvider で包みなおす。それ以外（ja・en など・包みなおしていない）は、そのまま出す。
 * 例: 「生徒に見える内容（プレビュー）」のゴールの欄。
 * @param {object} props - props
 * @param {React.ReactNode} props.children - 生徒に見える部分
 * @returns {React.ReactElement} 包んだ（または、そのままの）生徒に見える部分
 */
const ClassroomStudentIntl = ({ children }) => {
    const editorIntl = useContext(EditorIntlContext);
    if (!editorIntl) return <React.Fragment>{children}</React.Fragment>;
    return (
        <IntlProvider locale={editorIntl.locale} messages={editorIntl.messages} textComponent="span">
            {children}
        </IntlProvider>
    );
};

ClassroomStudentIntl.propTypes = {
    children: PropTypes.node,
};

export default ClassroomStudentIntl;
