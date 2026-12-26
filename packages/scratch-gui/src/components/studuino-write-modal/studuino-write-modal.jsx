// Studuino モードの書きこみのモーダル（#2219・S13・S7）。検査 → hex を作る → 書きこむ の進み具合を出す。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { STUDUINO_IR_LIMITS } from '../../lib/studuino-ir/limits';
import { isAbortable, NOTICE_KIND, progressMarks, STEP } from '../../lib/studuino-write-steps';
import Box from '../box/box.jsx';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import styles from './studuino-write-modal.css';

/** ライブラリ（Studuino ライブラリ・GPL）のソースの入手先（アーテック社の公式の配布元）。 */
const LIBRARY_URL = 'https://www.artec-kk.co.jp/studuino/ja/arduino.php';
/** スモウルビー（構文木の検査と C++ の書き出しのコードを含む）のソース。 */
const SMALRUBY_SOURCE_URL = 'https://github.com/smalruby/smalruby3-editor';

const messages = defineMessages({
    title: {
        defaultMessage: 'Write to Studuino',
        description: 'Title of the modal to write the program to Studuino',
        id: 'gui.studuinoWrite.title',
    },
    notConfigured: {
        defaultMessage: 'Writing to Studuino is not available here.',
        description: 'The compile API is not configured',
        id: 'gui.studuinoWrite.error.notConfigured',
    },
    network: {
        defaultMessage: 'Could not connect to the server. Check the network and try again.',
        description: 'Network error of the compile API',
        id: 'gui.studuinoWrite.error.network',
    },
    invalidIr: {
        defaultMessage: 'The program has something that can not be written.',
        description: 'The compile API rejected the program',
        id: 'gui.studuinoWrite.error.invalidIr',
    },
    forbidden: {
        defaultMessage: 'Writing to Studuino is not available from this page.',
        description: 'The compile API rejected the origin',
        id: 'gui.studuinoWrite.error.forbidden',
    },
    tooLarge: {
        defaultMessage: 'The program is too large. Make it smaller.',
        description: 'The program is too large for the compile API',
        id: 'gui.studuinoWrite.error.tooLarge',
    },
    tooManyVariables: {
        defaultMessage: 'Too many variables. Studuino can use up to {limit} variables. Use fewer variables.',
        description: 'The program uses more variables than Studuino can hold',
        id: 'gui.studuinoWrite.error.tooManyVariables',
    },
    compileFailed: {
        defaultMessage: 'Could not make the program for Studuino.',
        description: 'The compile failed',
        id: 'gui.studuinoWrite.error.compileFailed',
    },
    flashOverflow: {
        defaultMessage:
            'The program is too large for Studuino. Studuino has 16 KB, and a program can use up to 15.5 KB. Make it smaller.',
        description: 'The compiled program does not fit in the flash',
        id: 'gui.studuinoWrite.error.flashOverflow',
    },
    rateLimited: {
        defaultMessage: 'Too many writes in a short time. Wait a little and try again.',
        description: 'The compile API rate limit',
        id: 'gui.studuinoWrite.error.rateLimited',
    },
    timeout: {
        defaultMessage: 'It took too long to make the program. Try again.',
        description: 'The compile timed out',
        id: 'gui.studuinoWrite.error.timeout',
    },
    internal: {
        defaultMessage: 'Something went wrong on the server. Try again.',
        description: 'Other errors of the compile API',
        id: 'gui.studuinoWrite.error.internal',
    },
});

const MESSAGE_BY_ID = Object.fromEntries(Object.values(messages).map((m) => [m.id, m]));

// 一覧の項目の文言（#2353・S7・S17）。キーは writeNotices の reason
const noticeMessages = defineMessages({
    used_flag: {
        defaultMessage: 'This "when green flag clicked" script runs on Studuino.',
        description: 'Notice in the Studuino write modal: the green flag script that runs on Studuino',
        id: 'gui.studuinoWrite.notice.usedFlag',
    },
    unused_flag: {
        defaultMessage:
            'This "when green flag clicked" script is not used. Studuino runs only one. Put them together.',
        description: 'Notice in the Studuino write modal: a second green flag script is not used',
        id: 'gui.studuinoWrite.notice.unusedFlag',
    },
    string_initial_value: {
        defaultMessage: 'The variable "{variable}" is not a number now. It starts from 0 on Studuino.',
        description: 'Warning in the Studuino write modal: the current value of a variable is not a number',
        id: 'gui.studuinoWrite.notice.stringInitialValue',
    },
    string_value: {
        defaultMessage: 'There are letters where a number goes.',
        description: 'Notice in the Studuino write modal: letters in a number input',
        id: 'gui.studuinoWrite.notice.stringValue',
    },
    port_not_assigned: {
        defaultMessage: 'This port has no part in the I/O settings.',
        description: 'Notice in the Studuino write modal: the port is not assigned',
        id: 'gui.studuinoWrite.notice.portNotAssigned',
    },
    wrong_part: {
        defaultMessage: 'Another part is set to this port in the I/O settings.',
        description: 'Notice in the Studuino write modal: another part is assigned to the port',
        id: 'gui.studuinoWrite.notice.wrongPart',
    },
    too_large: {
        defaultMessage: 'The program is too large around here.',
        description: 'Notice in the Studuino write modal: the program is too large',
        id: 'gui.studuinoWrite.notice.tooLarge',
    },
    too_many_variables: {
        defaultMessage: 'With this variable, there are more than {limit} variables.',
        description: 'Notice in the Studuino write modal: the variable over the limit of the number of variables',
        id: 'gui.studuinoWrite.notice.tooManyVariables',
    },
    recursive_call: {
        defaultMessage:
            'Here a block definition calls itself. Studuino can not use a block definition that calls itself.',
        description: 'Notice in the Studuino write modal: a block definition calls itself (recursion)',
        id: 'gui.studuinoWrite.notice.recursiveCall',
    },
    too_many_functions: {
        defaultMessage: 'With this block, there are more than {limit} block definitions.',
        description: 'Notice in the Studuino write modal: the call over the limit of the number of block definitions',
        id: 'gui.studuinoWrite.notice.tooManyFunctions',
    },
    too_many_arguments: {
        defaultMessage: 'This block definition has more than {limit} inputs.',
        description: 'Notice in the Studuino write modal: a block definition has too many inputs',
        id: 'gui.studuinoWrite.notice.tooManyArguments',
    },
    too_deep_calls: {
        defaultMessage:
            'Block definitions call each other too deeply from here. Studuino can go up to {limit} levels.',
        description: 'Notice in the Studuino write modal: block definitions call each other too deeply',
        id: 'gui.studuinoWrite.notice.tooDeepCalls',
    },
    unsupported_block: {
        defaultMessage: 'This block can not be used in the Studuino mode.',
        description: 'Notice in the Studuino write modal: a block that can not be used',
        id: 'gui.studuinoWrite.notice.unsupportedBlock',
    },
});

/** 知らせの文言の {limit}（何の上限か）。上限の無い知らせは {limit} を使わない。 */
const LIMIT_BY_REASON = {
    too_many_variables: STUDUINO_IR_LIMITS.maxVariables,
    too_many_functions: STUDUINO_IR_LIMITS.maxFunctions,
    too_many_arguments: STUDUINO_IR_LIMITS.maxArguments,
    too_deep_calls: STUDUINO_IR_LIMITS.maxCallDepth,
};
const noticeLimit = (reason) => LIMIT_BY_REASON[reason];

const noticeLabels = defineMessages({
    stop: {
        defaultMessage: 'Fix',
        description: 'Label of a notice that stopped writing to Studuino',
        id: 'gui.studuinoWrite.notice.label.stop',
    },
    warning: {
        defaultMessage: 'Note',
        description: 'Label of a warning when writing to Studuino',
        id: 'gui.studuinoWrite.notice.label.warning',
    },
    info: {
        defaultMessage: 'Used',
        description: 'Label of the green flag script that runs on Studuino',
        id: 'gui.studuinoWrite.notice.label.info',
    },
});

const NoticeItem = ({ index, notice, onShowNotice }) => {
    const handleClick = useCallback(() => onShowNotice(notice), [notice, onShowNotice]);
    return (
        <li>
            <button
                className={classNames(styles.notice, styles[notice.kind])}
                data-kind={notice.kind}
                data-reason={notice.reason}
                data-testid={`studuino-write-notice-${index}`}
                onClick={handleClick}
            >
                <span className={styles.noticeLabel}>
                    <FormattedMessage {...(noticeLabels[notice.kind] || noticeLabels.stop)} />
                </span>
                <span>
                    <FormattedMessage
                        {...(noticeMessages[notice.reason] || noticeMessages.unsupported_block)}
                        values={{ limit: noticeLimit(notice.reason), variable: notice.variable }}
                    />
                </span>
            </button>
        </li>
    );
};

const NOTICE_SHAPE = PropTypes.shape({
    blockId: PropTypes.string,
    kind: PropTypes.oneOf(Object.values(NOTICE_KIND)),
    reason: PropTypes.string,
    targetId: PropTypes.string,
    variable: PropTypes.string,
});

NoticeItem.propTypes = {
    index: PropTypes.number.isRequired,
    notice: NOTICE_SHAPE.isRequired,
    onShowNotice: PropTypes.func.isRequired,
};

const NoticeList = ({ notices, onShowNotice }) => (
    <div className={styles.notices}>
        <div className={styles.noticesHint}>
            <FormattedMessage
                defaultMessage="Click to see the block."
                description="Hint above the list of notices in the Studuino write modal"
                id="gui.studuinoWrite.notice.hint"
            />
        </div>
        <ul className={styles.noticeList} data-testid="studuino-write-notices">
            {notices.map((notice, index) => (
                <NoticeItem
                    index={index}
                    key={`${notice.targetId}:${notice.blockId}`}
                    notice={notice}
                    onShowNotice={onShowNotice}
                />
            ))}
        </ul>
    </div>
);

NoticeList.propTypes = {
    notices: PropTypes.arrayOf(NOTICE_SHAPE).isRequired,
    onShowNotice: PropTypes.func.isRequired,
};

// 手順の番号の丸（接続の画面の .help-step-number と同じ形）。終わったら ✓、失敗したら !
const STEP_SIGN = { done: '✓', failed: '!' };

const StepNumber = ({ number, status }) => (
    <span
        className={classNames(styles.stepNumber, styles[status])}
        data-status={status}
        data-testid="studuino-write-step-number"
    >
        {STEP_SIGN[status] || number}
    </span>
);
StepNumber.propTypes = { number: PropTypes.number.isRequired, status: PropTypes.string.isRequired };

// いまの段階の知らせを、どの手順の下に出すか
const FOCUS_BY_STEP = {
    [STEP.CHECKING]: 'check',
    [STEP.CHECK_FAILED]: 'check',
    [STEP.COMPILING]: 'compile',
    [STEP.COMPILE_FAILED]: 'compile',
};

const StepItem = ({ children, focused, label, name, number, status }) => (
    <li className={styles.step} data-status={status} data-testid={`studuino-write-step-${name}`}>
        <StepNumber number={number} status={status} />
        <div className={styles.stepBody}>
            <div className={classNames({ [styles.stepLabelFocused]: focused })}>{label}</div>
            {focused ? children : null}
        </div>
    </li>
);
StepItem.propTypes = {
    children: PropTypes.node,
    focused: PropTypes.bool,
    label: PropTypes.node.isRequired,
    name: PropTypes.string.isRequired,
    number: PropTypes.number.isRequired,
    status: PropTypes.string.isRequired,
};

const StuduinoWriteModal = ({
    step,
    blocks,
    notices,
    noFlag,
    tooManyVariables,
    percent,
    messageId,
    compiled,
    portBusy,
    webSerialSupported,
    onAbort,
    onClose,
    onRetry,
    onSaveSource,
    onShowBlocks,
    onShowNotice,
    onWrite,
}) => {
    const intl = useIntl();
    const marks = progressMarks(step);
    const focus = FOCUS_BY_STEP[step] || 'write';
    // 変数の数の上限（S1）は別の文で知らせるので、「使えないブロック」の数には入れない
    const unusableCount = blocks.filter(
        (b) => !(tooManyVariables && b.reason === 'too_large' && b.detail === 'too_many_variables'),
    ).length;
    const message = (
        <div className={styles.message} data-testid="studuino-write-message">
            {step === STEP.CHECK_FAILED && noFlag && blocks.length === 0 ? (
                <FormattedMessage
                    defaultMessage='Put a "when green flag clicked" block. It runs when Studuino is turned on.'
                    description="No green flag block in the Studuino mode"
                    id="gui.studuinoWrite.noFlag"
                />
            ) : null}
            {step === STEP.CHECK_FAILED && tooManyVariables ? (
                <FormattedMessage
                    {...messages.tooManyVariables}
                    values={{ limit: STUDUINO_IR_LIMITS.maxVariables }}
                />
            ) : null}
            {step === STEP.CHECK_FAILED && tooManyVariables && unusableCount > 0 ? ' ' : null}
            {step === STEP.CHECK_FAILED && unusableCount > 0 ? (
                <FormattedMessage
                    defaultMessage="{count, plural, one {# block can not be used. Fix it and try again.} other {# blocks can not be used. Fix them and try again.}}"
                    description="There are blocks that can not be written"
                    id="gui.studuinoWrite.unusableBlocks"
                    values={{ count: unusableCount }}
                />
            ) : null}
            {step === STEP.CHECK_FAILED && !noFlag && blocks.length === 0 ? (
                <FormattedMessage {...messages.tooLarge} />
            ) : null}
            {step === STEP.COMPILE_FAILED ? (
                <FormattedMessage {...(MESSAGE_BY_ID[messageId] || messages.internal)} />
            ) : null}
            {step === STEP.READY && webSerialSupported ? (
                <FormattedMessage
                    defaultMessage="Connect Studuino with the USB cable and press Write."
                    description="Ready to write to Studuino"
                    id="gui.studuinoWrite.ready"
                />
            ) : null}
            {step === STEP.READY && !webSerialSupported ? (
                <FormattedMessage
                    defaultMessage="This browser can not write to Studuino. Use Chrome or Edge."
                    description="Web Serial is not supported"
                    id="gui.studuinoWrite.noWebSerial"
                />
            ) : null}
            {step === STEP.WRITE_FAILED && !portBusy ? (
                <FormattedMessage
                    defaultMessage="Could not write to Studuino. Check the USB cable and try again."
                    description="Writing to Studuino failed"
                    id="gui.studuinoWrite.writeFailed"
                />
            ) : null}
            {step === STEP.WRITE_FAILED && portBusy ? (
                <FormattedMessage
                    defaultMessage="Studuino is in use somewhere else. Unplug the USB cable, plug it in again, and write again."
                    description="Writing to Studuino failed because the port is still open (InvalidStateError)"
                    id="gui.studuinoWrite.portBusy"
                />
            ) : null}
            {step === STEP.ABORTED && !compiled ? (
                <FormattedMessage
                    defaultMessage="Stopped."
                    description="Making the program for Studuino was stopped before writing"
                    id="gui.studuinoWrite.abortedCompile"
                />
            ) : null}
            {step === STEP.ABORTED && compiled ? (
                <FormattedMessage
                    defaultMessage="Stopped. Write again, or write back the firmware to use Studuino from the computer."
                    description="Writing to Studuino was stopped"
                    id="gui.studuinoWrite.aborted"
                />
            ) : null}
            {step === STEP.DONE ? (
                <FormattedMessage
                    defaultMessage="Done! Unplug the USB cable and connect the battery to run the program."
                    description="Writing to Studuino finished"
                    id="gui.studuinoWrite.done"
                />
            ) : null}
        </div>
    );
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(messages.title)}
            id="studuinoWriteModal"
            onRequestClose={onClose}
        >
            <Box className={styles.body} data-testid="studuino-write-modal">
                <ol className={styles.steps}>
                    <StepItem
                        focused={focus === 'check'}
                        label={
                            <FormattedMessage
                                defaultMessage="Check the program"
                                description="Step 1 of writing to Studuino"
                                id="gui.studuinoWrite.step.check"
                            />
                        }
                        name="check"
                        number={1}
                        status={marks.check}
                    >
                        {message}
                    </StepItem>
                    <StepItem
                        focused={focus === 'compile'}
                        label={
                            <FormattedMessage
                                defaultMessage="Make the program for Studuino"
                                description="Step 2 of writing to Studuino"
                                id="gui.studuinoWrite.step.compile"
                            />
                        }
                        name="compile"
                        number={2}
                        status={marks.compile}
                    >
                        {message}
                    </StepItem>
                    <StepItem
                        focused={focus === 'write'}
                        label={
                            <React.Fragment>
                                <FormattedMessage
                                    defaultMessage="Write to Studuino"
                                    description="Step 3 of writing to Studuino"
                                    id="gui.studuinoWrite.step.write"
                                />
                                {step === STEP.WRITING ? ` ${percent || 0}%` : null}
                            </React.Fragment>
                        }
                        name="write"
                        number={3}
                        status={marks.write}
                    >
                        {message}
                        {/* 2 回目の［書きこむ］は 3 段目の中に置く（USB のポートを選ぶのは人の操作のあとだけ） */}
                        {[STEP.READY, STEP.WRITE_FAILED].includes(step) && webSerialSupported ? (
                            <button
                                className={classNames(styles.button, styles.primary, styles.stepButton)}
                                data-testid="studuino-write-write"
                                onClick={onWrite}
                            >
                                <FormattedMessage
                                    defaultMessage="Write"
                                    description="Button to write the program to Studuino"
                                    id="gui.studuinoWrite.write"
                                />
                            </button>
                        ) : null}
                    </StepItem>
                </ol>

                {notices.length > 0 ? <NoticeList notices={notices} onShowNotice={onShowNotice} /> : null}

                <div className={styles.buttons}>
                    {/* モーダルがステージの停止をおおうので、作っている途中・書きこみの途中はここで止める（#3089） */}
                    {isAbortable(step) ? (
                        <button className={styles.button} data-testid="studuino-write-abort" onClick={onAbort}>
                            <FormattedMessage
                                defaultMessage="Stop"
                                description="Button to stop making or writing the program for Studuino"
                                id="gui.studuinoWrite.abort"
                            />
                        </button>
                    ) : (
                        <button className={styles.button} data-testid="studuino-write-close" onClick={onClose}>
                            <FormattedMessage
                                defaultMessage="Close"
                                description="Button to close the modal to write to Studuino"
                                id="gui.studuinoWrite.close"
                            />
                        </button>
                    )}
                    {[STEP.COMPILE_FAILED, STEP.ABORTED].includes(step) ? (
                        <button
                            className={classNames(styles.button, styles.primary)}
                            data-testid="studuino-write-retry"
                            onClick={onRetry}
                        >
                            <FormattedMessage
                                defaultMessage="Try again"
                                description="Button to try writing to Studuino again"
                                id="gui.studuinoWrite.retry"
                            />
                        </button>
                    ) : null}
                    {step === STEP.CHECK_FAILED && blocks.length > 0 ? (
                        <button
                            className={classNames(styles.button, styles.primary)}
                            data-testid="studuino-write-show-blocks"
                            onClick={onShowBlocks}
                        >
                            <FormattedMessage
                                defaultMessage="Show the blocks"
                                description="Button to show the blocks that can not be used"
                                id="gui.studuinoMode.switchDialog.showBlocks"
                            />
                        </button>
                    ) : null}
                </div>

                <div className={styles.license} data-testid="studuino-write-license">
                    <FormattedMessage
                        defaultMessage="The program uses the Studuino library of Artec (GPL). Get its source from {library}. The source of this page is at {smalruby}."
                        description="License notice of the Studuino library (GPL) used by the written program"
                        id="gui.studuinoWrite.license"
                        values={{
                            library: (
                                <a
                                    className={styles.link}
                                    href={LIBRARY_URL}
                                    rel="noopener noreferrer"
                                    target="_blank"
                                >
                                    Artec
                                    <ExternalLinkIcon />
                                </a>
                            ),
                            smalruby: (
                                <a
                                    className={styles.link}
                                    href={SMALRUBY_SOURCE_URL}
                                    rel="noopener noreferrer"
                                    target="_blank"
                                >
                                    GitHub
                                    <ExternalLinkIcon />
                                </a>
                            ),
                        }}
                    />{' '}
                    {compiled && compiled.source ? (
                        <button
                            className={styles.link}
                            data-testid="studuino-write-save-source"
                            onClick={onSaveSource}
                        >
                            <FormattedMessage
                                defaultMessage="Save the C++ of this program"
                                description="Button to save the generated C++ source (GPL corresponding source)"
                                id="gui.studuinoWrite.saveSource"
                            />
                        </button>
                    ) : null}
                    <div className={styles.trademark}>
                        <FormattedMessage
                            defaultMessage="Studuino® is a registered trademark of Artec Co., Ltd."
                            description="Trademark notice of Studuino"
                            id="gui.studuinoWrite.trademark"
                        />
                    </div>
                </div>
            </Box>
        </Modal>
    );
};

StuduinoWriteModal.propTypes = {
    blocks: PropTypes.arrayOf(PropTypes.object),
    compiled: PropTypes.shape({ source: PropTypes.string }),
    messageId: PropTypes.string,
    noFlag: PropTypes.bool,
    notices: PropTypes.arrayOf(NOTICE_SHAPE),
    tooManyVariables: PropTypes.bool,
    percent: PropTypes.number,
    portBusy: PropTypes.bool,
    step: PropTypes.string.isRequired,
    webSerialSupported: PropTypes.bool,
    onAbort: PropTypes.func,
    onClose: PropTypes.func.isRequired,
    onRetry: PropTypes.func.isRequired,
    onSaveSource: PropTypes.func.isRequired,
    onShowBlocks: PropTypes.func.isRequired,
    onShowNotice: PropTypes.func,
    onWrite: PropTypes.func.isRequired,
};

StuduinoWriteModal.defaultProps = {
    blocks: [],
    notices: [],
    onAbort: () => {},
    onShowNotice: () => {},
};

export default StuduinoWriteModal;
