/**
 * 提案の帯（#3020・docs/design-system/components/alerts.md の「提案の帯」）。
 * 先生に「次にこうしてみませんか」と勧める帯。青（$color-suggestion*）で、
 * 済んだ知らせ（緑）・入力の誤り（赤）と色を分ける。
 * 操作は主ボタン 1 つと、任意の［あとで］まで（R2）。その画面にもう主ボタンがあるときは、`actionVariant` で
 * 副ボタンにする。狭い幅では操作が下に折り返す。
 */
import PropTypes from 'prop-types';
import React from 'react';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';

const SuggestionBanner = ({
    actionDisabled,
    actionLabel,
    actionVariant = 'primary',
    children,
    heading,
    icon = '★',
    laterLabel,
    onAction,
    onLater,
    testId,
}) => (
    <div className={styles.suggestionBanner} data-kind="suggestion" data-testid={testId}>
        <span aria-hidden="true" className={styles.suggestionBannerIcon}>
            {icon}
        </span>
        <div className={styles.suggestionBannerBody}>
            <p className={styles.suggestionBannerHeading}>{heading}</p>
            {children ? <p className={styles.suggestionBannerText}>{children}</p> : null}
        </div>
        <div className={styles.suggestionBannerActions}>
            {onLater ? (
                <ClassroomButton dataTestId={testId && `${testId}-later`} onClick={onLater}>
                    {laterLabel}
                </ClassroomButton>
            ) : null}
            <ClassroomButton
                dataTestId={testId && `${testId}-action`}
                disabled={actionDisabled}
                variant={actionVariant}
                onClick={onAction}
            >
                {actionLabel}
            </ClassroomButton>
        </div>
    </div>
);

SuggestionBanner.propTypes = {
    actionDisabled: PropTypes.bool,
    actionLabel: PropTypes.node.isRequired,
    actionVariant: PropTypes.oneOf(['primary', 'secondary']),
    children: PropTypes.node,
    heading: PropTypes.node.isRequired,
    icon: PropTypes.node,
    laterLabel: PropTypes.node,
    onAction: PropTypes.func.isRequired,
    onLater: PropTypes.func,
    testId: PropTypes.string,
};

export default SuggestionBanner;
