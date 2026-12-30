// じゅんびチェック（#2299）の問いのパネル。コードエリアの上に、問いのブロックの絵（ヒントの吹き出しと同じ描き方・
// LessonHintBlocks）と 3 択（ふりかえりのクイズの部品・LessonCompletedQuiz の `oneTry`）を 1 問ずつ出す。1 回めに
// 選んだものだけを数え、まちがえたらその場で正しい答えと解説を出す。答えたら「次の問いへ」（最後は「結果を見る」）で進み、
// 全部の問いを進めたらパネルを閉じる（goal の `readinessCheck` を満たして「できた！」に結果が出る）。
// 選んだもの・進んだ数は Redux（reducers/lesson-mode.js の readinessChoice / readinessAnswered）に持つ。
// document.body への portal で出す（クリックは止めない。パネルの外の画面はふつうに使える）。
import PropTypes from 'prop-types';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defineMessages, useIntl } from 'react-intl';
import { HINT_TARGETS, findHintTargetRect, hintViewport } from '../../lib/lessons/hint-targets';
import LessonCompletedQuiz from '../lesson-completed-toast/lesson-completed-quiz.jsx';
import LessonHintBlocks from '../lesson-hint/lesson-hint-blocks.jsx';
import styles from './lesson-readiness-check.css';

const messages = defineMessages({
    title: {
        id: 'gui.lessons.readiness.title',
        defaultMessage: 'Readiness check {number} / {count}',
        description: 'Heading of a readiness check question, with the question number and the count',
    },
    next: {
        id: 'gui.lessons.readiness.next',
        defaultMessage: 'Next question',
        description: 'Button of the readiness check after answering a question: goes to the next question',
    },
    finish: {
        id: 'gui.lessons.readiness.finish',
        defaultMessage: 'See the result',
        description: 'Button of the readiness check after answering the last question: shows the result',
    },
});

// 「次の問いへ」をパネルの上の端に寄せるときに空けるすき間（px）
const REVEAL_MARGIN = 8;

// パネルの幅（rem）。画面・サイドレールとのあいだにも、この余白（rem）を残す
const PANEL_WIDTH_REM = 36;
const SIDE_MARGIN_REM = 1;
// コードエリア・エディタの上下とのあいだ（px）
const GAP = 12;
// コードエリアもエディタも無いタブ（コスチューム・音）で、タブの並びが見つからないとき（スマホ）の上の端（px）
const DEFAULT_TOP = 88;
// 測りなおす間隔（ミリ秒。ヒントの吹き出し〈lesson-hint.jsx〉と同じ）。resize が起きずに動くもの（あとから出る
// エディタ・開け閉めする命令一覧）についていく
const MEASURE_INTERVAL = 300;

// パネルを出す場所: コードエリア（ルビー・日本語のタブではエディタ）の上のほうの真ん中。エディタの上の端はツールバーと
// 日本語タブの帯の下なので、ツールバーのボタンを隠さない。コスチューム・音のタブではタブの並びの下（レッスン中は課題バーの
// 分だけ下がるので、測る）。左右は画面の中に収め、スマホのサイドレールも隠さない（#4879）
const placeOf = () => {
    const rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    const { left: railRight } = hintViewport(document, window);
    // スマホのタブはサイドレールのボタン（縦の並び）なので、下の端を使わない
    const tab = railRight > 0 ? null : findHintTargetRect(HINT_TARGETS.COSTUMES_TAB, document);
    const area = findHintTargetRect(HINT_TARGETS.CODE_AREA, document) ||
        findHintTargetRect(HINT_TARGETS.RUBY_EDITOR, document) || {
            left: 0,
            top: tab ? tab.bottom : DEFAULT_TOP,
            right: window.innerWidth,
            bottom: window.innerHeight,
        };
    const min = railRight + SIDE_MARGIN_REM * rem;
    const max = window.innerWidth - SIDE_MARGIN_REM * rem;
    const width = Math.min(PANEL_WIDTH_REM * rem, max - min);
    const center = (area.left + area.right) / 2;
    return {
        left: Math.min(Math.max(center, min + width / 2), max - width / 2),
        top: area.top + GAP,
        width,
        maxHeight: area.bottom - area.top - GAP * 2,
    };
};

const samePlace = (a, b) => Boolean(a) && Object.keys(b).every((key) => a[key] === b[key]);

/**
 * パネルの中をスクロールして、「次の問いへ」と、その下の解説が見えるようにする（ブロックの絵が高い問いでは、
 * 授業のパソコンの 1300×600 でパネルの下に隠れ、生徒が次に何をすればよいか分からずに止まるため）。
 * 解説まで入りきらないときは、「次の問いへ」が見えることを優先する。全部見えているときは動かさない。
 * @param {HTMLElement} panel - 問いのパネル（自分でスクロールする）。
 * @param {HTMLElement} next - 「次の問いへ」のボタン。
 */
const revealNext = (panel, next) => {
    const end = panel.scrollHeight - panel.clientHeight;
    const nextTop = next.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
    const top = Math.min(end, Math.max(nextTop - REVEAL_MARGIN, 0));
    if (top <= panel.scrollTop) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // jsdom には scrollTo が無い
    if (panel.scrollTo) panel.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    else panel.scrollTop = top;
};

const LessonReadinessCheck = ({
    activeTabIndex = 0,
    blocksXmls = [],
    choice = null,
    colorMode,
    index,
    mediaPath,
    onChoose,
    onNext,
    questions,
    scratchBlocks = null,
}) => {
    const intl = useIntl();
    const [place, setPlace] = useState(null);
    // 最後の問いのあとはパネルを出さないので、測らない
    const shown = index < questions.length;
    // タブを切りかえたら、描く前に測りなおす（ツールバーに一瞬でも重ならないように）
    useLayoutEffect(() => {
        if (!shown) return () => {};
        const update = () => {
            const next = placeOf();
            setPlace((prev) => (samePlace(prev, next) ? prev : next));
        };
        update();
        window.addEventListener('resize', update);
        const timer = window.setInterval(update, MEASURE_INTERVAL);
        return () => {
            window.removeEventListener('resize', update);
            window.clearInterval(timer);
        };
    }, [activeTabIndex, shown]);

    const panelRef = useRef(null);
    const nextRef = useRef(null);
    // 次の問いは初めから見せる
    useLayoutEffect(() => {
        if (panelRef.current) panelRef.current.scrollTop = 0;
    }, [index]);
    // 答えたら「次の問いへ」を見せる。答えたあとにブロックの絵が描かれた・画面の大きさが変わったときも見せなおす
    const answered = choice !== null;
    const drawnCount = scratchBlocks ? blocksXmls.length : 0;
    useEffect(() => {
        if (answered && panelRef.current && nextRef.current) revealNext(panelRef.current, nextRef.current);
    }, [answered, drawnCount, index, place]);

    if (typeof document === 'undefined' || !shown) return null;
    const question = questions[index];
    const last = index === questions.length - 1;
    const title = intl.formatMessage(messages.title, { number: index + 1, count: questions.length });
    return createPortal(
        <div
            ref={panelRef}
            className={styles.panel}
            data-testid="lesson-readiness-check"
            data-index={index}
            data-base-challenge-id={question.baseChallengeId}
            style={place}
        >
            {/* 問いのブロックの絵（スクリプトが 2 つなら左と右に並べる。変換できなかったときは文だけ） */}
            <div className={styles.blocks} data-testid="lesson-readiness-check-blocks">
                {scratchBlocks && place
                    ? blocksXmls.map((xml, i) => (
                          <div
                              // スクリプトの並びは問いごとに決まっている。絵は描いたときの幅に合わせて縮めるので、
                              // 札の幅が変わったら（スマホの向き）描き直す。幅を測る前には描かない（2 回描かないように）
                              key={`${i}-${place.width}`}
                              className={styles.script}
                          >
                              {/* ヒントと同じく、字が読める大きさ（0.55 倍）より小さくしない。入らない分は枠の中を
                                  横にスクロールする（#5542） */}
                              <LessonHintBlocks
                                  colorMode={colorMode}
                                  keepReadable
                                  mediaPath={mediaPath}
                                  scratchBlocks={scratchBlocks}
                                  xml={xml}
                              />
                          </div>
                      ))
                    : null}
            </div>
            {/* 問いが変わったら選んだものを作りなおす（key） */}
            <LessonCompletedQuiz
                key={question.baseChallengeId}
                label={title}
                oneTry
                quiz={question}
                selected={choice}
                onChoose={onChoose}
                action={
                    answered ? (
                        <button
                            ref={nextRef}
                            type="button"
                            className={styles.next}
                            onClick={onNext}
                            data-testid="lesson-readiness-check-next"
                            data-last={last ? 'true' : 'false'}
                        >
                            {intl.formatMessage(last ? messages.finish : messages.next)}
                        </button>
                    ) : null
                }
            />
        </div>,
        document.body,
    );
};

const messageShape = PropTypes.shape({ id: PropTypes.string.isRequired });

LessonReadinessCheck.propTypes = {
    // いま開いているタブ（reducers/editor-tab.js の activeTabIndex）。変わったら置き場所を測りなおす
    activeTabIndex: PropTypes.number,
    // いまの問いのブロックの絵の XML（スクリプトごと・lib/lessons/hint-blocks.js の rubyToBlocksXml）。空なら絵を出さない
    blocksXmls: PropTypes.arrayOf(PropTypes.string),
    // いまの問いで選んだ選択肢（0 から）。まだなら null
    choice: PropTypes.number,
    colorMode: PropTypes.string.isRequired,
    // いまの問いの番号（答えて進んだ数・0 から）。問いの数以上ならパネルを出さない
    index: PropTypes.number.isRequired,
    mediaPath: PropTypes.string.isRequired,
    // 選んだ（選択肢の番号を渡す）
    onChoose: PropTypes.func.isRequired,
    // 「次の問いへ」「結果を見る」
    onNext: PropTypes.func.isRequired,
    // チャレンジの `readinessCheck.questions`（courses.js の readinessQuestion）
    questions: PropTypes.arrayOf(
        PropTypes.shape({
            baseChallengeId: PropTypes.string.isRequired,
            question: messageShape.isRequired,
            choices: PropTypes.arrayOf(messageShape).isRequired,
            answer: PropTypes.number.isRequired,
            explanation: messageShape.isRequired,
        }),
    ).isRequired,
    scratchBlocks: PropTypes.object,
};

export { messages };
export default LessonReadinessCheck;
