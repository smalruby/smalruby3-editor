/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonTaskBar, { HOVER_DELAY_MS } from '../../../src/components/lesson-task-bar/lesson-task-bar.jsx';
import { findChallenge } from '../../../src/lib/lessons/courses';
import { ROLES, challengeForRole } from '../../../src/lib/lessons/role-swap';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

// defaultMessage は ja なので、英語の表示は en の messages を渡して確かめる
const renderBar = (props = {}, { locale = 'en', messages = en } = {}) => {
    const { challenge, lesson } = findChallenge(props.challengeId || 'blocks-l1-click-say');
    const onHint = jest.fn();
    const onQuit = jest.fn();
    const onEnd = jest.fn();
    const utils = render(
        <IntlProvider locale={locale} messages={messages}>
            <LessonTaskBar
                challenge={challenge}
                challengeCount={lesson.challenges.length}
                hintAvailable
                onHint={onHint}
                onQuit={onQuit}
                onEnd={onEnd}
                {...props}
            />
        </IntlProvider>,
    );
    return { ...utils, onHint, onQuit, onEnd };
};

describe('LessonTaskBar', () => {
    test('shows the task line and "n of N" (the number within the lesson)', () => {
        const { getByTestId } = renderBar();
        expect(getByTestId('lesson-task-bar')).toBeInTheDocument();
        expect(getByTestId('lesson-task-bar-position')).toHaveTextContent('3 of 4');
        expect(getByTestId('lesson-task-bar-task')).toHaveTextContent(
            'Add a costume you like to the cat, and make it say "Hello!" and change its look when it is clicked',
        );
    });

    test('the hint button glows only while the student seems stuck (#2132)', () => {
        const calm = renderBar();
        expect(calm.getByTestId('lesson-task-bar-hint')).toHaveAttribute('data-nudge', 'false');
        calm.unmount();
        const { getByTestId } = renderBar({ hintNudge: true });
        expect(getByTestId('lesson-task-bar-hint')).toHaveAttribute('data-nudge', 'true');
    });

    test('falls back to the challenge name when there is no task line yet', () => {
        // レッスン 1 のチャレンジはどれも課題があるので、課題の無いチャレンジに見せかける
        const { challenge } = findChallenge('blocks-l1-broadcast');
        const { getByTestId } = renderBar({ challenge: { ...challenge, task: null } });
        expect(getByTestId('lesson-task-bar-position')).toHaveTextContent('2 of 4');
        expect(getByTestId('lesson-task-bar-task')).toHaveTextContent('Signal a friend');
    });

    test('uses the Japanese strings', () => {
        const { getByTestId } = renderBar({}, { locale: 'ja', messages: ja });
        expect(getByTestId('lesson-task-bar-position')).toHaveTextContent('3 / 4');
        expect(getByTestId('lesson-task-bar-quit')).toHaveTextContent('ほかのチャレンジへ');
        expect(getByTestId('lesson-task-bar-hint')).toHaveTextContent('ヒント');
    });

    test('uses the English label for the button that opens the lessons library', () => {
        const { getByTestId } = renderBar();
        expect(getByTestId('lesson-task-bar-quit')).toHaveTextContent('Try another challenge');
    });

    test('"End lesson" is the last button of the bar and calls onEnd', () => {
        const { getByTestId, onEnd, onQuit } = renderBar();
        const end = getByTestId('lesson-task-bar-end');
        expect(end).toHaveTextContent('End lesson');
        expect(getByTestId('lesson-task-bar').lastElementChild).toBe(end);
        fireEvent.click(end);
        expect(onEnd).toHaveBeenCalledTimes(1);
        expect(onQuit).not.toHaveBeenCalled();
    });

    test('"End lesson" uses the Japanese string', () => {
        const { getByTestId } = renderBar({}, { locale: 'ja', messages: ja });
        expect(getByTestId('lesson-task-bar-end')).toHaveTextContent('レッスンをおえる');
    });

    test('omits "End lesson" without onEnd', () => {
        const { queryByTestId } = renderBar({ onEnd: undefined });
        expect(queryByTestId('lesson-task-bar-end')).not.toBeInTheDocument();
    });

    test('quit button calls onQuit', () => {
        const { getByTestId, onQuit } = renderBar();
        fireEvent.click(getByTestId('lesson-task-bar-quit'));
        expect(onQuit).toHaveBeenCalledTimes(1);
    });

    // 画面の部分の名前の札（#2133）
    test('the "Guide" button is shown only with onTogglePartNames and sits before the hint button', () => {
        const { queryByTestId, unmount } = renderBar();
        expect(queryByTestId('lesson-task-bar-part-names')).not.toBeInTheDocument();
        unmount();
        const onTogglePartNames = jest.fn();
        const bar = renderBar({ onTogglePartNames, partNamesVisible: true });
        const button = bar.getByTestId('lesson-task-bar-part-names');
        expect(button).toHaveTextContent('Guide');
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(button.nextElementSibling).toBe(bar.getByTestId('lesson-task-bar-hint'));
        fireEvent.click(button);
        expect(onTogglePartNames).toHaveBeenCalledTimes(1);
    });

    test('the "Guide" button shows whether the names are out with an eye icon and aria-pressed (ja: ガイド)', () => {
        const hidden = renderBar({ onTogglePartNames: jest.fn() }, { locale: 'ja', messages: ja });
        const button = hidden.getByTestId('lesson-task-bar-part-names');
        expect(button).toHaveTextContent('ガイド');
        expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(hidden.getByTestId('lesson-task-bar-part-names-icon')).toHaveAttribute('data-open', 'false');
        hidden.unmount();
        const shown = renderBar({ onTogglePartNames: jest.fn(), partNamesVisible: true });
        expect(shown.getByTestId('lesson-task-bar-part-names')).toHaveAttribute('aria-pressed', 'true');
        expect(shown.getByTestId('lesson-task-bar-part-names-icon')).toHaveAttribute('data-open', 'true');
    });

    test('showing the part names hides the full text that the mouse opened (the mouse is on the bar)', () => {
        jest.useFakeTimers();
        try {
            const { getByTestId, queryByTestId, rerender } = renderBar({ onTogglePartNames: jest.fn() });
            // jsdom には PointerEvent が無いので、pointerType を持たせた MouseEvent で乗せる
            const over = new MouseEvent('pointerover', { bubbles: true, cancelable: true });
            Object.defineProperty(over, 'pointerType', { value: 'mouse' });
            act(() => {
                getByTestId('lesson-task-bar').dispatchEvent(over);
                jest.advanceTimersByTime(HOVER_DELAY_MS);
            });
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            const { challenge, lesson } = findChallenge('blocks-l1-click-say');
            rerender(
                <IntlProvider locale="en" messages={en}>
                    <LessonTaskBar
                        challenge={challenge}
                        challengeCount={lesson.challenges.length}
                        hintAvailable
                        onHint={jest.fn()}
                        onQuit={jest.fn()}
                        onTogglePartNames={jest.fn()}
                        partNamesVisible
                    />
                </IntlProvider>,
            );
            expect(queryByTestId('lesson-task-bar-full-text')).not.toBeInTheDocument();
        } finally {
            jest.useRealTimers();
        }
    });

    test('hint button calls onHint', () => {
        const { getByTestId, onHint } = renderBar();
        fireEvent.click(getByTestId('lesson-task-bar-hint'));
        expect(onHint).toHaveBeenCalledTimes(1);
    });

    test('hint button is disabled when the challenge has no hints', () => {
        const { getByTestId } = renderBar({ hintAvailable: false });
        expect(getByTestId('lesson-task-bar-hint')).toBeDisabled();
    });

    describe('full text panel', () => {
        beforeEach(() => {
            jest.useFakeTimers();
        });
        afterEach(() => {
            jest.useRealTimers();
        });

        // jsdom には PointerEvent が無いので、pointerType を持たせた MouseEvent で代わりにする
        const pointer = (el, type, pointerType = 'mouse', relatedTarget = null) => {
            const event = new MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget });
            Object.defineProperty(event, 'pointerType', { value: pointerType });
            act(() => {
                el.dispatchEvent(event);
            });
        };
        // 乗せてから HOVER_DELAY_MS 待って出る
        const hover = (el) => {
            pointer(el, 'pointerover');
            act(() => {
                jest.advanceTimersByTime(HOVER_DELAY_MS);
            });
        };
        const unhover = (el) => pointer(el, 'pointerout', 'mouse', document.body);
        const tap = (el) => {
            pointer(el, 'pointerdown', 'touch');
            fireEvent.click(el);
        };

        test('is closed at first and has no "Read all" button', () => {
            const { queryByTestId, getByTestId } = renderBar();
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            expect(queryByTestId('lesson-task-bar-full-text-toggle')).toBeNull();
            expect(getByTestId('lesson-task-bar-task')).toHaveAttribute('aria-expanded', 'false');
        });

        test('shows the whole task under the bar while the mouse is on the bar, even for a short task', () => {
            const { getByTestId, queryByTestId } = renderBar({ challengeId: 'blocks-l1-key-sound' });
            hover(getByTestId('lesson-task-bar'));
            expect(getByTestId('lesson-task-bar-full-text')).toHaveTextContent(
                'Make the cat meow when the space key is pressed',
            );
            unhover(getByTestId('lesson-task-bar'));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });

        test('does not flash when the mouse only crosses the bar', () => {
            const { getByTestId, queryByTestId } = renderBar();
            pointer(getByTestId('lesson-task-bar'), 'pointerover');
            act(() => {
                jest.advanceTimersByTime(HOVER_DELAY_MS - 50);
            });
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            unhover(getByTestId('lesson-task-bar'));
            act(() => {
                jest.advanceTimersByTime(HOVER_DELAY_MS);
            });
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });

        test('keeps the line breaks of the task in the panel and joins them in the bar', () => {
            const { getByTestId } = renderBar({ challengeId: 'blocks-l1-if' }, { locale: 'ja', messages: ja });
            // バーの 1 行は改行を取って 1 行にする（日本語は空白を入れない）
            expect(getByTestId('lesson-task-bar-task').textContent).toBe(
                'マウスでネコにさわったら「くすぐったい！」、さわっていないときは「さわってみて」と言うようにしよう',
            );
            hover(getByTestId('lesson-task-bar'));
            expect(getByTestId('lesson-task-bar-full-text-text').textContent).toBe(
                'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言うようにしよう',
            );
        });

        test('joins English lines with a space in the bar', () => {
            const { getByTestId } = renderBar({ challengeId: 'blocks-l1-if' });
            expect(getByTestId('lesson-task-bar-task').textContent).toBe(
                'Make the cat say "That tickles!" when the mouse touches it, and "Touch me" when it does not',
            );
        });

        test('shows the image of the challenge with its alt text', () => {
            const { getByTestId } = renderBar({ challengeId: 'blocks-l1-arrow-move' });
            hover(getByTestId('lesson-task-bar'));
            const image = getByTestId('lesson-task-bar-full-text-image');
            expect(image.tagName).toBe('IMG');
            expect(image).toHaveAttribute(
                'alt',
                'The up arrow key moves the cat up, and the down arrow key moves it down',
            );
        });

        const diagramLayout = (height) => ({
            width: 200,
            height,
            shapes: [{ type: 'action', x: 10, y: 10, w: 100, h: 24, label: 'a', lines: ['a'] }],
            edges: [],
        });
        const withWindow = (width, height, fn) => {
            const saved = [window.innerWidth, window.innerHeight];
            window.innerWidth = width;
            window.innerHeight = height;
            try {
                fn();
            } finally {
                [window.innerWidth, window.innerHeight] = saved;
            }
        };

        test('shows the activity diagram of the answer under the task text', () => {
            withWindow(1300, 600, () => {
                const { getByTestId, queryByTestId } = renderBar({ activityDiagram: diagramLayout(120) });
                hover(getByTestId('lesson-task-bar'));
                const wrapper = getByTestId('lesson-task-bar-full-text-diagram');
                const svg = getByTestId('lesson-activity-diagram');
                expect(wrapper).toContainElement(svg);
                // 入るので縮めずに描く
                expect(svg.style.width).toBe('200px');
                expect(queryByTestId('lesson-task-bar-full-text-diagram-note')).toBeNull();
                // 文の後ろ（下）に出す
                expect(
                    getByTestId('lesson-task-bar-full-text-text').compareDocumentPosition(wrapper) &
                        Node.DOCUMENT_POSITION_FOLLOWING,
                ).toBeTruthy();
            });
        });

        test('shrinks a diagram a little too tall for the panel (1300×600)', () => {
            withWindow(1300, 600, () => {
                const { getByTestId } = renderBar({ activityDiagram: diagramLayout(240) });
                hover(getByTestId('lesson-task-bar'));
                // 60vh - 8.5rem = 224px に入るよう縮める
                expect(parseFloat(getByTestId('lesson-activity-diagram').style.height)).toBeCloseTo(224);
            });
        });

        test('shows a line pointing to the hint instead of a diagram too tall to read (1300×600)', () => {
            withWindow(1300, 600, () => {
                const { getByTestId, queryByTestId } = renderBar(
                    { activityDiagram: diagramLayout(600) },
                    { locale: 'ja', messages: ja },
                );
                hover(getByTestId('lesson-task-bar'));
                expect(queryByTestId('lesson-activity-diagram')).toBeNull();
                expect(getByTestId('lesson-task-bar-full-text-diagram-note')).toHaveTextContent(
                    '図はヒントの 1 ページ目で見られます',
                );
            });
        });

        test('uses the measured height of the task text, not a guess', () => {
            const spy = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
                return this.dataset && this.dataset.testid === 'lesson-task-bar-full-text-text' ? 72 : 0;
            });
            try {
                withWindow(1300, 600, () => {
                    // 文が 72px なら 360 - 72 - 36 = 252px 使えるので、高さ 270 の図は読める大きさで入る
                    // （2 行ぶんの見積もり 100px のままだと 224px しかなく、入らない）
                    const { getByTestId } = renderBar({ activityDiagram: diagramLayout(270) });
                    hover(getByTestId('lesson-task-bar'));
                    expect(parseFloat(getByTestId('lesson-activity-diagram').style.height)).toBeCloseTo(252);
                });
            } finally {
                spy.mockRestore();
            }
        });

        test('the line pointing to the hint is in English too', () => {
            withWindow(1300, 600, () => {
                const { getByTestId } = renderBar({ activityDiagram: diagramLayout(600) });
                hover(getByTestId('lesson-task-bar'));
                expect(getByTestId('lesson-task-bar-full-text-diagram-note')).toHaveTextContent(
                    'See the diagram on page 1 of the hint',
                );
            });
        });

        test('shows no activity diagram without one', () => {
            const { getByTestId, queryByTestId } = renderBar();
            hover(getByTestId('lesson-task-bar'));
            expect(queryByTestId('lesson-task-bar-full-text-diagram')).toBeNull();
        });

        test('shows no image for a challenge without one', () => {
            const { getByTestId, queryByTestId } = renderBar({ challengeId: 'blocks-l1-key-sound' });
            hover(getByTestId('lesson-task-bar'));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            expect(queryByTestId('lesson-task-bar-full-text-image')).toBeNull();
        });

        test('does not open on a touch "hover" and a mouse click does not pin it', () => {
            const { getByTestId, queryByTestId } = renderBar();
            pointer(getByTestId('lesson-task-bar'), 'pointerover', 'touch');
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            // マウスで押しても開いたままにはならない（離せば消える）
            hover(getByTestId('lesson-task-bar'));
            pointer(getByTestId('lesson-task-bar-task'), 'pointerdown', 'mouse');
            fireEvent.click(getByTestId('lesson-task-bar-task'));
            unhover(getByTestId('lesson-task-bar'));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });

        test('opens with a tap on the task and closes with another tap (SP)', () => {
            const { getByTestId, queryByTestId } = renderBar();
            const task = getByTestId('lesson-task-bar-task');
            tap(task);
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            expect(task).toHaveAttribute('aria-expanded', 'true');
            expect(task).toHaveAttribute('aria-controls', getByTestId('lesson-task-bar-full-text').id);
            tap(task);
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            expect(task).toHaveAttribute('aria-expanded', 'false');
        });

        // 全文を閉じたことを知らせる（クイズのある「できた！」を出し直すため・#1639）
        test('tells when a tapped panel closes (tap, outside, Escape), not when it opens', () => {
            const onCloseFullText = jest.fn();
            const { getByTestId } = renderBar({ onCloseFullText });
            tap(getByTestId('lesson-task-bar-task'));
            expect(onCloseFullText).not.toHaveBeenCalled();
            tap(getByTestId('lesson-task-bar-task'));
            expect(onCloseFullText).toHaveBeenCalledTimes(1);
            tap(getByTestId('lesson-task-bar-task'));
            fireEvent.pointerDown(document.body);
            expect(onCloseFullText).toHaveBeenCalledTimes(2);
            tap(getByTestId('lesson-task-bar-task'));
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(onCloseFullText).toHaveBeenCalledTimes(3);
        });

        test('a tapped panel closes by pressing outside or Escape, not by pressing inside', () => {
            const { getByTestId, queryByTestId } = renderBar();
            tap(getByTestId('lesson-task-bar-task'));
            fireEvent.pointerDown(getByTestId('lesson-task-bar-full-text'));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            fireEvent.pointerDown(document.body);
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            tap(getByTestId('lesson-task-bar-task'));
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });

        const barWith = (extra, handlers) => {
            const { challenge, lesson } = findChallenge('blocks-l1-click-say');
            return (
                <IntlProvider locale="en" messages={en}>
                    <LessonTaskBar
                        challenge={challenge}
                        challengeCount={lesson.challenges.length}
                        hintAvailable
                        onHint={handlers.onHint}
                        onQuit={handlers.onQuit}
                        {...extra}
                    />
                </IntlProvider>
            );
        };

        test('closes a tapped panel when the hint balloon or the "You did it!" toast shows', () => {
            const { getByTestId, queryByTestId, rerender, onHint, onQuit } = renderBar();
            const bar = (extra) => barWith(extra, { onHint, onQuit });
            tap(getByTestId('lesson-task-bar-task'));
            rerender(bar({ hintVisible: true }));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            rerender(bar({ hintVisible: false }));
            // 吹き出しが閉じても、閉じたパネルは勝手に開き直さない
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            tap(getByTestId('lesson-task-bar-task'));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            rerender(bar({ toastVisible: true }));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });

        test('shows the whole task on hover even while the hint balloon is open', () => {
            const { getByTestId, queryByTestId, onHint, onQuit } = renderBar({ hintVisible: true });
            hover(getByTestId('lesson-task-bar'));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            expect(getByTestId('lesson-task-bar-task')).toHaveAttribute('aria-expanded', 'true');
            // 吹き出しには触らない（閉じるよう頼まない）
            expect(onHint).not.toHaveBeenCalled();
            expect(onQuit).not.toHaveBeenCalled();
            unhover(getByTestId('lesson-task-bar'));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });

        test('hides the hover panel when the hint balloon is opened from the bar, until the mouse comes back', () => {
            const { getByTestId, queryByTestId, rerender, onHint, onQuit } = renderBar();
            const bar = (extra) => barWith(extra, { onHint, onQuit });
            hover(getByTestId('lesson-task-bar'));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            rerender(bar({ hintVisible: true }));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            unhover(getByTestId('lesson-task-bar'));
            hover(getByTestId('lesson-task-bar'));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
        });

        test('does not open on hover while a menu of the menu bar is open', () => {
            // パネルはメニューバーと同じ z-index（DOM では後ろ）なので、開いたメニューの項目を隠してしまう
            const { getByTestId, queryByTestId, rerender, onHint, onQuit } = renderBar({ menuOpen: true });
            hover(getByTestId('lesson-task-bar'));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
            rerender(barWith({ menuOpen: false }, { onHint, onQuit }));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
        });

        test('does not open on hover while the "You did it!" toast shows', () => {
            const { getByTestId, queryByTestId } = renderBar({ toastVisible: true });
            hover(getByTestId('lesson-task-bar'));
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });

        test('a tap while the hint balloon is open asks to close the balloon and opens the panel', () => {
            const onOpenFullText = jest.fn();
            const { getByTestId, rerender, onHint, onQuit } = renderBar({ hintVisible: true, onOpenFullText });
            tap(getByTestId('lesson-task-bar-task'));
            expect(onOpenFullText).toHaveBeenCalledTimes(1);
            // 親（lesson-mode）が吹き出しを閉じる
            rerender(barWith({ hintVisible: false, onOpenFullText }, { onHint, onQuit }));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
            // タップで開いたので、マウスが離れても開いたまま
            unhover(getByTestId('lesson-task-bar'));
            expect(getByTestId('lesson-task-bar-full-text')).toBeInTheDocument();
        });

        test('asks to close the hint and the toast when it is opened with a tap', () => {
            const onOpenFullText = jest.fn();
            const { getByTestId } = renderBar({ onOpenFullText });
            tap(getByTestId('lesson-task-bar-task'));
            expect(onOpenFullText).toHaveBeenCalledTimes(1);
            // 閉じるときは呼ばない
            tap(getByTestId('lesson-task-bar-task'));
            expect(onOpenFullText).toHaveBeenCalledTimes(1);
        });

        test('closes a tapped panel when the challenge changes', () => {
            const { getByTestId, queryByTestId, rerender } = renderBar();
            tap(getByTestId('lesson-task-bar-task'));
            const { challenge, lesson } = findChallenge('blocks-l1-if');
            rerender(
                <IntlProvider locale="en" messages={en}>
                    <LessonTaskBar
                        challenge={challenge}
                        challengeCount={lesson.challenges.length}
                        hintAvailable
                        onHint={jest.fn()}
                        onQuit={jest.fn()}
                    />
                </IntlProvider>,
            );
            expect(queryByTestId('lesson-task-bar-full-text')).toBeNull();
        });
    });

    test('shows the read-and-build tag only for a challenge with mode readDiagram', () => {
        const { challenge } = findChallenge('blocks-l1-click-say');
        const plain = renderBar();
        expect(plain.queryByTestId('lesson-task-bar-read-diagram')).toBeNull();
        plain.unmount();
        const read = renderBar({ challenge: { ...challenge, mode: 'readDiagram' } }, { locale: 'ja', messages: ja });
        expect(read.getByTestId('lesson-task-bar-read-diagram')).toHaveTextContent('読んで作る');
        // 課題の 1 行はそのまま出す
        expect(read.getByTestId('lesson-task-bar-task')).toBeInTheDocument();
    });
});

describe('LessonTaskBar: the role of a pair challenge (#2062)', () => {
    test('no role buttons without a role', () => {
        const { queryByTestId } = renderBar({ challengeId: 'chat-l3-mesh-signal' });
        expect(queryByTestId('lesson-task-bar-role')).toBeNull();
    });

    test('the Shimacat role shows the task with the names swapped (ja)', () => {
        const { challenge, lesson } = findChallenge('chat-l3-mesh-variable');
        const swapped = challengeForRole(challenge, ROLES.SHIMACAT);
        const onChooseRole = jest.fn();
        const { getByTestId } = render(
            <IntlProvider locale="ja" messages={ja}>
                <LessonTaskBar
                    challenge={swapped}
                    challengeCount={lesson.challenges.length}
                    hintAvailable
                    onHint={jest.fn()}
                    onQuit={jest.fn()}
                    onChooseRole={onChooseRole}
                    role={{ role: ROLES.SHIMACAT, source: 'chosen' }}
                />
            </IntlProvider>,
        );
        expect(getByTestId('lesson-task-bar-task')).toHaveTextContent('変数「シマネコのきぶん」');
        expect(getByTestId('lesson-task-bar-role-shimacat')).toHaveTextContent('シマネコの役');
        expect(getByTestId('lesson-task-bar-role-shimacat')).toHaveAttribute('aria-pressed', 'true');
        // ヒントの「役を決めよう」の吹き出しが指す、役のボタンの並び（hint-targets.js の ROLE_PICKER）
        expect(getByTestId('lesson-task-bar-role-buttons')).toContainElement(
            getByTestId('lesson-task-bar-role-shimaraby'),
        );
        // いまの役をもう一度押しても何もしない
        fireEvent.click(getByTestId('lesson-task-bar-role-shimacat'));
        expect(onChooseRole).not.toHaveBeenCalled();
        fireEvent.click(getByTestId('lesson-task-bar-role-shimaraby'));
        expect(onChooseRole).toHaveBeenCalledWith(ROLES.SHIMARABY);
    });
});

describe('［どこがまだ？］（#5858）', () => {
    const pointer = (el, type, pointerType = 'mouse', relatedTarget = null) => {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget });
        Object.defineProperty(event, 'pointerType', { value: pointerType });
        act(() => {
            el.dispatchEvent(event);
        });
    };
    const JA = { locale: 'ja', messages: ja };
    const PANEL = 'lesson-task-bar-full-text';
    const BUTTON = 'lesson-task-bar-not-yet';
    const DONE = [false, true, true, false];

    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('there is no button until the parts are given', () => {
        const { queryByTestId } = renderBar();
        expect(queryByTestId(BUTTON)).not.toBeInTheDocument();
    });

    test('marks only the first phrase that is not done, and puts ✓ on the done ones', () => {
        const onOpenNotYet = jest.fn();
        const { getByTestId, getAllByTestId, queryByTestId } = renderBar({ notYetDone: DONE, onOpenNotYet }, JA);
        const button = getByTestId(BUTTON);
        expect(button).toHaveTextContent('どこがまだ？');
        expect(button).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(button);
        expect(button).toHaveAttribute('aria-expanded', 'true');
        expect(getByTestId('lesson-task-bar-not-yet-mark')).toHaveTextContent('好きなコスチュームを足して');
        expect(getByTestId('lesson-task-bar-not-yet-tag')).toHaveTextContent('まだ');
        expect(getAllByTestId('lesson-task-bar-done').map((el) => el.dataset.words)).toEqual([
            '押したら',
            '「こんにちは！」と言って',
        ]);
        expect(queryByTestId(PANEL)).toHaveTextContent('「まだ」の所を読もう。');
        // 押した所は taskParts の番号（0 から）
        expect(onOpenNotYet).toHaveBeenCalledWith(0);
    });

    test('the order is the place in the shown text (English has the trigger last)', () => {
        const { getByTestId } = renderBar({ notYetDone: [true, false, true, false] });
        fireEvent.click(getByTestId(BUTTON));
        expect(getByTestId('lesson-task-bar-not-yet-mark')).toHaveTextContent('change its look');
    });

    test('the text of the task stays as it is, without the marks', () => {
        const { challenge } = findChallenge('blocks-l1-click-say');
        const { getByTestId } = renderBar({ notYetDone: DONE }, JA);
        fireEvent.click(getByTestId(BUTTON));
        const text = getByTestId('lesson-task-bar-full-text-text').cloneNode(true);
        text.querySelectorAll('[data-mark]').forEach((el) => el.remove());
        expect(text.textContent).toBe(ja[challenge.task.id]);
    });

    test('follows the program while it is open', () => {
        const { challenge, lesson } = findChallenge('blocks-l1-click-say');
        const bar = (done) => (
            <IntlProvider {...JA}>
                <LessonTaskBar
                    challenge={challenge}
                    challengeCount={lesson.challenges.length}
                    notYetDone={done}
                    onQuit={jest.fn()}
                />
            </IntlProvider>
        );
        const { getByTestId, queryByTestId, rerender } = render(bar(DONE));
        fireEvent.click(getByTestId(BUTTON));
        rerender(bar([true, true, true, false]));
        expect(getByTestId('lesson-task-bar-not-yet-mark')).toHaveTextContent('見た目がかわる');
        // 「できた！」・始めなおし
        rerender(bar(null));
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
        rerender(bar(DONE));
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
    });

    test.each([
        ['the button again', (el) => fireEvent.click(el)],
        ['Esc', () => fireEvent.keyDown(document, { key: 'Escape' })],
        ['a press outside', () => fireEvent.pointerDown(document.body)],
    ])('%s closes it, even with the mouse still on the bar', (_name, close) => {
        const { getByTestId, queryByTestId } = renderBar({ notYetDone: DONE });
        pointer(getByTestId('lesson-task-bar'), 'pointerover');
        act(() => {
            jest.advanceTimersByTime(HOVER_DELAY_MS);
        });
        expect(getByTestId(PANEL)).toBeInTheDocument();
        expect(queryByTestId('lesson-task-bar-not-yet-mark')).not.toBeInTheDocument();
        fireEvent.click(getByTestId(BUTTON));
        expect(getByTestId('lesson-task-bar-not-yet-mark')).toBeInTheDocument();
        close(getByTestId(BUTTON));
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
    });

    test('a quick press does not bring the plain text back after it is closed', () => {
        const { getByTestId, queryByTestId } = renderBar({ notYetDone: DONE });
        pointer(getByTestId('lesson-task-bar'), 'pointerover');
        fireEvent.click(getByTestId(BUTTON));
        fireEvent.click(getByTestId(BUTTON));
        act(() => {
            jest.advanceTimersByTime(HOVER_DELAY_MS * 2);
        });
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
    });

    test('the full text opened by the task line has no marks', () => {
        const { getByTestId, queryByTestId } = renderBar({ notYetDone: DONE });
        fireEvent.click(getByTestId('lesson-task-bar-task'));
        expect(getByTestId(PANEL)).toBeInTheDocument();
        expect(queryByTestId('lesson-task-bar-not-yet-mark')).not.toBeInTheDocument();
        // 開いたまま押すと、印の付いた全文に替わる
        fireEvent.click(getByTestId(BUTTON));
        expect(getByTestId('lesson-task-bar-not-yet-mark')).toBeInTheDocument();
    });

    test('［ヒントを見る］ asks for the hint, and Esc gives the focus back to the button', () => {
        const { getByTestId, queryByTestId, onHint } = renderBar({ notYetDone: DONE });
        fireEvent.click(getByTestId(BUTTON));
        const hint = getByTestId('lesson-task-bar-not-yet-hint');
        expect(hint).toHaveTextContent('See the hint');
        act(() => hint.focus());
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(getByTestId(BUTTON)).toHaveFocus();
        fireEvent.click(getByTestId(BUTTON));
        fireEvent.click(getByTestId('lesson-task-bar-not-yet-hint'));
        expect(onHint).toHaveBeenCalledTimes(1);
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
    });

    // ブラウザと同じに、押すとボタンにフォーカスが移る。detail は、マウス・タッチでは押した回数、キーボードでは 0
    const press = (el) => {
        act(() => el.focus());
        fireEvent.click(el, { detail: 1 });
    };
    const pressByKey = (el) => {
        act(() => el.focus());
        fireEvent.click(el, { detail: 0 });
    };

    // フォーカスが本文にあれば、次のキーは作品に届く（vm-listener-hoc.jsx）
    test('after a press by the mouse or a finger, the keys go to the project, open or closed (#5921)', () => {
        const { getByTestId, queryByTestId } = renderBar({ notYetDone: DONE });
        press(getByTestId(BUTTON));
        expect(getByTestId(PANEL)).toBeInTheDocument();
        expect(document.body).toHaveFocus();
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
        expect(document.body).toHaveFocus();
        press(getByTestId(BUTTON));
        press(getByTestId(BUTTON));
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
        expect(document.body).toHaveFocus();
    });

    test('after ［ヒントを見る］ is pressed by the mouse, the focus does not go back to the button (#5921)', () => {
        const { getByTestId, onHint } = renderBar({ notYetDone: DONE });
        press(getByTestId(BUTTON));
        press(getByTestId('lesson-task-bar-not-yet-hint'));
        expect(onHint).toHaveBeenCalledTimes(1);
        expect(document.body).toHaveFocus();
    });

    test('a press by the keyboard keeps the focus on the button (#5921)', () => {
        const { getByTestId, queryByTestId } = renderBar({ notYetDone: DONE });
        const button = getByTestId(BUTTON);
        pressByKey(button);
        expect(getByTestId(PANEL)).toBeInTheDocument();
        expect(button).toHaveFocus();
        pressByKey(button);
        expect(queryByTestId(PANEL)).not.toBeInTheDocument();
        expect(button).toHaveFocus();
        pressByKey(button);
        pressByKey(getByTestId('lesson-task-bar-not-yet-hint'));
        expect(button).toHaveFocus();
    });

    test.each(['task', 'part-names', 'hint', 'quit', 'end', 'role-shimacat'])(
        'the keys go to the project after %s of the bar is pressed by the mouse too (#5921)',
        (name) => {
            const { getByTestId } = renderBar({
                onChooseRole: jest.fn(),
                onTogglePartNames: jest.fn(),
                role: { role: ROLES.SHIMARABY },
            });
            const button = getByTestId(`lesson-task-bar-${name}`);
            pressByKey(button);
            expect(button).toHaveFocus();
            press(button);
            expect(document.body).toHaveFocus();
        },
    );

    test('the diagram of the answer and the picture are not shown there', () => {
        const { getByTestId, queryByTestId } = renderBar({
            challengeId: 'chat-l4-send-once',
            notYetDone: [true, false, false, false],
            activityDiagram: { width: 10, height: 10, shapes: [], edges: [] },
        });
        fireEvent.click(getByTestId(BUTTON));
        expect(getByTestId(PANEL)).toBeInTheDocument();
        expect(queryByTestId('lesson-task-bar-full-text-diagram')).not.toBeInTheDocument();
    });

    // メッシュで相手を待つ所は、自分の作品が正しくても、相手が送らないと進まない
    test.each([
        ['ja', ja, '相手（練習相手）から送ってもらおう。'],
        ['ja-Hira', jaHira, 'あいて（れんしゅうあいて）から おくってもらおう。'],
        ['en', en, 'Have the other side (or the practice partner) send it.'],
    ])('says to have the other side send it only where the phrase waits for it (%s)', (locale, messages, line) => {
        const id = 'chat-l4-both-ways';
        const LINE = 'lesson-task-bar-not-yet-partner';
        const { getByTestId, queryByTestId, unmount } = renderBar(
            { challengeId: id, challenge: findChallenge(id).challenge, notYetDone: [false, false] },
            { locale, messages },
        );
        expect(queryByTestId(LINE)).not.toBeInTheDocument();
        fireEvent.click(getByTestId(BUTTON));
        expect(getByTestId(LINE)).toHaveTextContent(line);
        unmount();

        const received = renderBar(
            { challengeId: id, challenge: findChallenge(id).challenge, notYetDone: [true, false] },
            { locale, messages },
        );
        fireEvent.click(received.getByTestId(BUTTON));
        expect(received.queryByTestId(LINE)).not.toBeInTheDocument();
    });

    test('works in the role of Shimacat', () => {
        const { challenge } = findChallenge('chat-l4-send-once');
        const { getByTestId } = renderBar(
            {
                challengeId: 'chat-l4-send-once',
                challenge: challengeForRole(challenge, ROLES.SHIMACAT),
                notYetDone: [true, false, false, false],
            },
            JA,
        );
        fireEvent.click(getByTestId(BUTTON));
        expect(getByTestId('lesson-task-bar-not-yet-mark')).toHaveTextContent('シマネコが「メッセージを入力」と聞き');
    });
});
