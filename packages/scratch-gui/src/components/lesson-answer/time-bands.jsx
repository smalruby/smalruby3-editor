// 時間の帯の図。表に書いた始まりと終わりを帯に、来てから始まるまでの待ちを点線にする。どの列を使うかと「来た」などの言葉は、
// 問題のデータの `panels` に書く（docs/lessons/README.md の「時間の帯の図」）。計算は lib/lessons/answer-problems/time-bands.js。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { bandsOf } from '../../lib/lessons/answer-problems/time-bands';
import { answerMessage } from './answer-messages';
import styles from './lesson-answer.css';

const percents = (place) => Object.fromEntries(Object.entries(place).map(([side, value]) => [side, `${value}%`]));

const TimeBands = ({ model, panel, values }) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const { rows, ticks } = bandsOf(panel, model, values);
    const { markWord, unit = '' } = panel;
    // 読み上げでも、図と同じことが分かるようにする
    const spoken = rows.map(({ name, band }) => {
        if (!band) return t('bandNone', { name });
        const { from, mark, to } = band;
        return t(band.wait ? 'bandAfterWait' : 'band', { from, mark, markWord, name, to, unit });
    });
    return (
        <figure
            aria-label={[t('bands'), ...spoken].join(t('sentenceEnd'))}
            className={styles.bands}
            data-testid="lesson-answer-bands"
            role="img"
        >
            <div className={styles.bandRow}>
                <span />
                <div className={styles.bandScale}>
                    {ticks.map(({ value, left }) => (
                        <span key={value} style={percents({ left })}>
                            {value}
                        </span>
                    ))}
                </div>
            </div>
            {rows.map(({ name, band }, row) => (
                <div className={styles.bandRow} key={row}>
                    <span className={styles.bandName}>{name}</span>
                    <div className={styles.bandTrack}>
                        {band && band.wait && (
                            <span
                                className={styles.bandWait}
                                data-testid="lesson-answer-band-wait"
                                style={percents(band.wait)}
                            />
                        )}
                        {band && (
                            <span data-testid="lesson-answer-band">
                                <span
                                    className={styles.band}
                                    style={percents({ left: band.left, width: band.width })}
                                >
                                    {!band.beside && band.label}
                                </span>
                                {band.beside && (
                                    <span
                                        className={classNames(styles.band, styles.bandBeside)}
                                        style={percents(band.beside)}
                                    >
                                        {band.label}
                                    </span>
                                )}
                            </span>
                        )}
                    </div>
                </div>
            ))}
            <figcaption>{t('bandsLegend')}</figcaption>
        </figure>
    );
};

TimeBands.propTypes = {
    model: PropTypes.object.isRequired,
    panel: PropTypes.shape({
        markWord: PropTypes.string.isRequired,
        unit: PropTypes.string,
    }).isRequired,
    values: PropTypes.objectOf(PropTypes.string).isRequired,
};

export default TimeBands;
