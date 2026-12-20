import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import { computerFileAlertMessage } from '../../lib/computer-file.js';
import useIsMobileGui from '../../lib/use-is-mobile-gui.js';

/**
 * パソコンのファイルの知らせの文（#4387）。スマホの画面（MobileGui）では、ドロワーにある項目の名前を指す文に差しかえる。
 * @param {object} props - props。
 * @param {string} props.name - 知らせの名前（computerFileMessages のキー）。
 * @param {string} props.testId - data-testid の後ろの部分。
 * @returns {JSX.Element} 知らせの文。
 */
const ComputerFileAlertText = ({ name, testId }) => {
    const isMobile = useIsMobileGui();
    return (
        <span data-testid={`computer-file-alert-${testId}`}>
            <FormattedMessage {...computerFileAlertMessage(name, isMobile)} />
        </span>
    );
};

ComputerFileAlertText.propTypes = {
    name: PropTypes.string.isRequired,
    testId: PropTypes.string.isRequired,
};

export default ComputerFileAlertText;
