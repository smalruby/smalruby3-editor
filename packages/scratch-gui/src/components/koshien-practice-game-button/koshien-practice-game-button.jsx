import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { isKoshienGameAvailable, isKoshienGameInColumn, showKoshienGame } from '../../reducers/koshien-mock-panel.js';
import styles from '../smalruby-console/smalruby-console-button.css';
import practiceGameIcon from './icon--practice-game.svg';

const messages = defineMessages({
    show: {
        id: 'gui.koshienPracticeGameButton.show',
        defaultMessage: 'Show the practice game',
        description:
            'Button next to the console button on the stage header: shows the practice game of the Smalruby Koshien ' +
            'in place of the stage',
    },
    shown: {
        id: 'gui.koshienPracticeGameButton.shown',
        defaultMessage: 'The practice game is shown',
        description: 'Tooltip of the practice game button of the Smalruby Koshien while the game is shown',
    },
});

/**
 * The practice game button next to `>_` (docs/design-system/code-tab.md「甲子園の練習ゲームの右の列」, #3640):
 * the same 2rem square as the green flag, stop and `>_`. Shown while the Smalruby Koshien extension is
 * loaded. It shows the practice game in the right column (the console and the stage go behind it); while the
 * game is shown it looks pressed.
 * @param {object} props - The props.
 * @param {boolean} props.loaded - Whether the game can be shown (the koshien extension is loaded, out of the
 * Studuino mode; the Japanese tab too, #4208).
 * @param {boolean} props.isShown - Whether the practice game is in the right column.
 * @param {Function} props.onShow - Shows the practice game.
 * @returns {?React.ReactElement} The button, or null.
 */
const KoshienPracticeGameButton = ({ loaded, isShown, onShow }) => {
    const intl = useIntl();
    if (!loaded) return null;
    const title = intl.formatMessage(isShown ? messages.shown : messages.show);
    return (
        <button
            aria-label={title}
            aria-pressed={isShown}
            className={classNames(styles.button, { [styles.isOpen]: isShown })}
            data-testid="koshien-practice-game-button"
            onClick={onShow}
            title={title}
            type="button"
        >
            <img alt="" className={styles.icon} draggable={false} src={practiceGameIcon} />
        </button>
    );
};

KoshienPracticeGameButton.propTypes = {
    isShown: PropTypes.bool.isRequired,
    loaded: PropTypes.bool.isRequired,
    onShow: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    isShown: isKoshienGameInColumn(state),
    loaded: isKoshienGameAvailable(state),
});

const mapDispatchToProps = (dispatch) => ({
    onShow: () => dispatch(showKoshienGame()),
});

export { KoshienPracticeGameButton };
export default connect(mapStateToProps, mapDispatchToProps)(KoshienPracticeGameButton);
