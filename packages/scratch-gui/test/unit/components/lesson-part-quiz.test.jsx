/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonPartQuiz from '../../../src/components/lesson-part-quiz/lesson-part-quiz.jsx';
import { PART_QUIZ_REVEAL_MS } from '../../../src/lib/lessons/part-quiz';
import ja from '../../../src/locales/ja';

// jsdom は layout をしないので getBoundingClientRect を差し替える
const addPart = (testId, r) => {
    const el = document.createElement('div');
    el.setAttribute('data-testid', testId);
    el.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top });
    document.body.appendChild(el);
    return el;
};

const quizElement = (props = {}) => (
    <IntlProvider locale="ja" messages={ja}>
        <LessonPartQuiz questions={['taskBar', 'hint']} solved={0} onSolve={jest.fn()} {...props} />
    </IntlProvider>
);
const renderQuiz = (props) => render(quizElement(props));

const q = (testId) => document.querySelector(`[data-testid="${testId}"]`);

describe('LessonPartQuiz (#2134)', () => {
    // jsdom には PointerEvent が無い（clientX が渡らない）ので MouseEvent で代える
    const hadPointerEvent = 'PointerEvent' in window;
    beforeAll(() => {
        if (!hadPointerEvent) window.PointerEvent = window.MouseEvent;
    });
    afterAll(() => {
        if (!hadPointerEvent) delete window.PointerEvent;
    });
    beforeEach(() => {
        document.body.innerHTML = '';
        jest.useFakeTimers();
        addPart('lesson-task-bar', { left: 0, top: 0, right: 1300, bottom: 40 });
        addPart('lesson-task-bar-hint', { left: 1100, top: 50, right: 1180, bottom: 80 });
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    test('asks for the part by its name and counts the questions', () => {
        renderQuiz();
        expect(q('lesson-part-quiz-title')).toHaveTextContent('どこでしょう？ 1 / 2');
        expect(q('lesson-part-quiz-question')).toHaveTextContent('「課題バー」はどこ？ クリックしよう');
    });

    test('a click on the right part answers the question', () => {
        const onSolve = jest.fn();
        renderQuiz({ onSolve });
        fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 200, clientY: 20 });
        expect(onSolve).toHaveBeenCalledWith(0);
        expect(q('lesson-part-quiz-feedback')).toHaveAttribute('data-result', 'correct');
    });

    test('a wrong click calls onMiss with the question, a right click does not', () => {
        const onMiss = jest.fn();
        renderQuiz({ onMiss, solved: 1 });
        fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 1150, clientY: 60 });
        expect(onMiss).not.toHaveBeenCalled();
        fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 200, clientY: 20 });
        expect(onMiss).toHaveBeenCalledWith(1);
    });

    test('the panel stays 16px inside the screen when its width has a fraction (#4936)', () => {
        // offsetWidth は 407 に丸めるので、それで置くと右の余白が 16px に足りなくなる
        const width = 407.33;
        const rectSpy = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
            const isPanel = this.getAttribute('data-testid') === 'lesson-part-quiz-panel';
            const w = isPanel ? width : 0;
            return { left: 0, top: 0, right: w, bottom: 0, width: w, height: 0 };
        });
        const offsetSpy = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(407);
        // 置き場（エディタ）が画面の外まで続く
        addPart('ruby-editor', { left: 900, top: 0, right: 1400, bottom: 600 });
        renderQuiz({ questions: [{ rubyLine: 1, name: { id: 'x', defaultMessage: 'x' } }] });
        const left = parseFloat(q('lesson-part-quiz-panel').style.left);
        rectSpy.mockRestore();
        offsetSpy.mockRestore();
        expect(window.innerWidth - (left + width / 2)).toBeGreaterThanOrEqual(16);
    });

    describe('with the side rail of a phone (#4936)', () => {
        // レールは受け皿より上の層なので、押したクリックは受け皿ではなくレールのボタンに来る
        let onRailClick;
        const addRail = () => {
            const rail = addPart('mobile-side-rail', { left: 0, top: 0, right: 56, bottom: 600 });
            const buttons = {
                menu: { left: 4, top: 4, right: 52, bottom: 36 },
                sound: { left: 4, top: 180, right: 52, bottom: 224 },
                code: { left: 4, top: 90, right: 52, bottom: 134 },
            };
            onRailClick = jest.fn();
            Object.entries(buttons).forEach(([key, r]) => {
                const button = addPart(`mobile-side-rail-${key}`, r);
                button.addEventListener('click', () => onRailClick(key));
                rail.appendChild(button);
            });
        };
        const press = (key, at) => {
            fireEvent.pointerDown(q(`mobile-side-rail-${key}`), at);
            fireEvent.click(q(`mobile-side-rail-${key}`), at);
        };

        test('a press on the right button answers the question and does not switch the tab', () => {
            addRail();
            const onSolve = jest.fn();
            renderQuiz({ questions: ['soundsTab'], onSolve });
            press('sound', { clientX: 28, clientY: 200 });
            expect(onSolve).toHaveBeenCalledWith(0);
            expect(onRailClick).not.toHaveBeenCalled();
        });

        test('the press that answers the last question does not switch the tab either', () => {
            addRail();
            const LastQuestion = () => {
                const [solved, setSolved] = React.useState(0);
                return <LessonPartQuiz questions={['soundsTab']} solved={solved} onSolve={() => setSolved(1)} />;
            };
            render(
                <IntlProvider locale="ja" messages={ja}>
                    <LastQuestion />
                </IntlProvider>,
            );
            press('sound', { clientX: 28, clientY: 200 });
            expect(q('lesson-part-quiz-done')).toBeInTheDocument();
            expect(onRailClick).not.toHaveBeenCalled();
            // 終わったあとは、いつもどおり押せる
            press('sound', { clientX: 28, clientY: 200 });
            expect(onRailClick).toHaveBeenCalledWith('sound');
        });

        test('after the last press on the rail, the keyboard can use the rail at once', () => {
            addRail();
            const { rerender } = renderQuiz({ questions: ['soundsTab'] });
            press('sound', { clientX: 28, clientY: 200 });
            rerender(
                <IntlProvider locale="ja" messages={ja}>
                    <LessonPartQuiz questions={['soundsTab']} solved={1} onSolve={jest.fn()} />
                </IntlProvider>,
            );
            // Enter はクリックだけを出す（pointerdown は無い）
            fireEvent.click(q('mobile-side-rail-code'));
            expect(onRailClick).toHaveBeenCalledTimes(1);
            expect(onRailClick).toHaveBeenCalledWith('code');
        });

        test('a press on another button is a miss and lights the right button above the rail', () => {
            addRail();
            renderQuiz({ questions: ['soundsTab'] });
            press('code', { clientX: 28, clientY: 110 });
            expect(q('lesson-part-quiz-feedback')).toHaveAttribute('data-result', 'wrong');
            expect(onRailClick).not.toHaveBeenCalled();
            expect(q('lesson-part-quiz-reveal')).toHaveStyle({ left: '4px', top: '180px' });
            // 受け皿の重なり（レールより下の層）の外に出す
            expect(q('lesson-part-quiz')).not.toContainElement(q('lesson-part-quiz-reveal'));
        });

        test('the menu button of the rail can still be used', () => {
            addRail();
            const onMiss = jest.fn();
            renderQuiz({ questions: ['soundsTab'], onMiss });
            press('menu', { clientX: 28, clientY: 20 });
            expect(onRailClick).toHaveBeenCalledWith('menu');
            expect(onMiss).not.toHaveBeenCalled();
        });
    });

    test('a wrong click says so and lights the right part for a while', () => {
        const onSolve = jest.fn();
        renderQuiz({ onSolve, solved: 1 });
        fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 200, clientY: 20 });
        expect(onSolve).not.toHaveBeenCalled();
        expect(q('lesson-part-quiz-feedback')).toHaveTextContent('ちがうよ');
        expect(q('lesson-part-quiz-reveal')).toHaveStyle({ left: '1100px', top: '50px', width: '80px' });
        act(() => {
            jest.advanceTimersByTime(PART_QUIZ_REVEAL_MS);
        });
        expect(q('lesson-part-quiz-reveal')).toBeNull();
    });

    test('the catcher keeps the clicks from the parts under it', () => {
        const under = jest.fn();
        document.addEventListener('mousedown', under);
        document.addEventListener('click', under);
        renderQuiz();
        fireEvent.mouseDown(q('lesson-part-quiz-catcher'));
        fireEvent.click(q('lesson-part-quiz-catcher'));
        expect(under).not.toHaveBeenCalled();
        document.removeEventListener('mousedown', under);
        document.removeEventListener('click', under);
    });

    test('when all are answered, it says so and stops catching the clicks', () => {
        renderQuiz({ solved: 2 });
        expect(q('lesson-part-quiz-done')).toHaveTextContent('2 問ぜんぶ せいかい！');
        expect(q('lesson-part-quiz-catcher')).toBeNull();
    });

    describe('questions on the lines of the Ruby tab (#3046)', () => {
        const name = { id: 'gui.lessons.challenge.x.quiz1', defaultMessage: '10 歩動かす' };
        let scrollTop = 0;
        beforeEach(() => {
            const wrapper = addPart('ruby-editor', { left: 0, top: 100, right: 600, bottom: 500 });
            const node = document.createElement('div');
            node.getBoundingClientRect = wrapper.getBoundingClientRect;
            wrapper.appendChild(node);
            scrollTop = 0;
            window.monaco = {
                editor: {
                    getEditors: () => [
                        {
                            getDomNode: () => node,
                            getModel: () => ({ getLineCount: () => 30 }),
                            // エディタの高さは 400px（20 行ぶん）。はみ出す行は見えない
                            getScrolledVisiblePosition: ({ lineNumber }) => ({
                                top: (lineNumber - 1) * 20 - scrollTop,
                                left: 60,
                                height: 20,
                            }),
                            getScrollTop: () => scrollTop,
                            setScrollTop: (value) => {
                                scrollTop = value;
                            },
                            // 行を真ん中（上から 200px）に出す
                            revealLineInCenter: (line) => {
                                scrollTop = Math.max(0, (line - 1) * 20 - 190);
                            },
                        },
                    ],
                },
            };
        });
        afterEach(() => {
            delete window.monaco;
        });

        test('asks which line the block is in, and a click on the row answers it', () => {
            const onSolve = jest.fn();
            renderQuiz({ questions: [{ rubyLine: 2, name }, 'taskBar'], onSolve });
            expect(q('lesson-part-quiz-title')).toHaveTextContent('何行目でしょう？ 1 / 2');
            expect(q('lesson-part-quiz-question')).toHaveTextContent('「10 歩動かす」は何行目？');
            expect(q('lesson-part-quiz-question')).toHaveAttribute('data-ruby-line', '2');
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 130 });
            expect(onSolve).toHaveBeenCalledWith(0);
        });

        test('does not judge a click on a line while another sprite is in the editor (#3316)', () => {
            const onSolve = jest.fn();
            const onMiss = jest.fn();
            renderQuiz({ questions: [{ rubyLine: 2, name }], onSolve, onMiss, editingAnswerSprite: false });
            // 行 2 を押しても、行 1 を押しても答えにしない（ほかのスプライトのプログラムの行なので）
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 130 });
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 105 });
            expect(onSolve).not.toHaveBeenCalled();
            expect(onMiss).not.toHaveBeenCalled();
            expect(q('lesson-part-quiz-reveal')).toBeNull();
            expect(q('lesson-part-quiz-feedback')).toBeNull();
        });

        test('still judges a part of the screen while another sprite is in the editor', () => {
            const onSolve = jest.fn();
            renderQuiz({ questions: ['taskBar'], onSolve, editingAnswerSprite: false });
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 200, clientY: 20 });
            expect(onSolve).toHaveBeenCalledWith(0);
        });

        test('a click on another line lights the row of the right line', () => {
            const onSolve = jest.fn();
            renderQuiz({ questions: [{ rubyLine: 2, name }], onSolve });
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 105 });
            expect(onSolve).not.toHaveBeenCalled();
            expect(q('lesson-part-quiz-reveal')).toHaveStyle({ left: '0px', top: '120px', height: '20px' });
        });

        test('the wheel on the catcher scrolls the Ruby editor while it asks a line', () => {
            renderQuiz({ questions: [{ rubyLine: 25, name }] });
            fireEvent.wheel(q('lesson-part-quiz-catcher'), { deltaY: 120, deltaMode: 0 });
            expect(scrollTop).toBe(120);
            fireEvent.wheel(q('lesson-part-quiz-catcher'), { deltaY: -3, deltaMode: 1 });
            expect(scrollTop).toBe(72);
        });

        test('the wheel does not scroll the editor while it asks a part of the screen', () => {
            renderQuiz();
            fireEvent.wheel(q('lesson-part-quiz-catcher'), { deltaY: 120, deltaMode: 0 });
            expect(scrollTop).toBe(0);
        });

        test('a miss shows the right line in the middle of the editor when it is out of the editor', () => {
            renderQuiz({ questions: [{ rubyLine: 25, name }] });
            // 25 行目は 400px の外（見えない）。まちがえたら真ん中に出してから光らせる
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 105 });
            expect(scrollTop).toBe(290);
            expect(q('lesson-part-quiz-reveal')).toHaveStyle({ top: '290px', height: '20px' });
        });

        const touch = (type, x, y, pointerId = 1) => {
            // jsdom の MouseEvent には pointerType・pointerId が無い
            const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
            Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: pointerId } });
            fireEvent(q('lesson-part-quiz-catcher'), event);
        };

        test('a finger on the catcher scrolls the Ruby editor and does not answer (#4944)', () => {
            const onMiss = jest.fn();
            const onSolve = jest.fn();
            renderQuiz({ questions: [{ rubyLine: 25, name }], onMiss, onSolve });
            touch('pointerdown', 300, 400);
            touch('pointermove', 300, 397);
            expect(scrollTop).toBe(0);
            touch('pointermove', 300, 340);
            touch('pointermove', 300, 300);
            expect(scrollTop).toBe(100);
            // もう 1 本の指は動かさない
            touch('pointermove', 300, 100, 2);
            touch('pointerup', 300, 300);
            expect(scrollTop).toBe(100);
            expect(onMiss).not.toHaveBeenCalled();
            expect(onSolve).not.toHaveBeenCalled();
            // 指をはなしたあとは動かない
            touch('pointermove', 300, 200);
            expect(scrollTop).toBe(100);
        });

        test('a tap with a finger answers the line when the finger leaves (#4944)', () => {
            const onSolve = jest.fn();
            renderQuiz({ questions: [{ rubyLine: 2, name }], onSolve });
            touch('pointerdown', 300, 130);
            expect(onSolve).not.toHaveBeenCalled();
            touch('pointermove', 302, 133);
            touch('pointerup', 302, 133);
            expect(onSolve).toHaveBeenCalledWith(0);
        });

        test('the click of the tap that answers the last line does not reach what comes under the finger (#4944)', () => {
            const onClick = jest.fn();
            const under = document.createElement('button');
            under.addEventListener('click', onClick);
            document.body.appendChild(under);
            const click = (detail) =>
                under.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
            const { rerender } = renderQuiz({ questions: [{ rubyLine: 2, name }] });
            touch('pointerdown', 300, 130);
            touch('pointerup', 300, 130);
            // 答えると受け皿が外れ、スマホでは同じ所に命令一覧がもどる。押しのつづきの click は、そこに当たる
            rerender(quizElement({ questions: [{ rubyLine: 2, name }], solved: 1 }));
            expect(q('lesson-part-quiz-catcher')).toBeNull();
            click(1);
            expect(onClick).not.toHaveBeenCalled();
            // つぎの押しは届く
            fireEvent.pointerDown(under);
            click(1);
            expect(onClick).toHaveBeenCalledTimes(1);
            under.remove();
        });

        test('a keyboard click after a swipe, which has no click, is not stopped (#4944)', () => {
            const onClick = jest.fn();
            const button = document.createElement('button');
            button.addEventListener('click', onClick);
            document.body.appendChild(button);
            renderQuiz({ questions: [{ rubyLine: 25, name }] });
            touch('pointerdown', 300, 400);
            touch('pointermove', 300, 300);
            touch('pointerup', 300, 300);
            button.click();
            expect(onClick).toHaveBeenCalledTimes(1);
            button.remove();
        });

        test('a finger that moves sideways does not answer (#4944)', () => {
            const onMiss = jest.fn();
            const onSolve = jest.fn();
            renderQuiz({ questions: [{ rubyLine: 2, name }], onMiss, onSolve });
            touch('pointerdown', 400, 130);
            touch('pointermove', 340, 131);
            touch('pointerup', 300, 131);
            expect(scrollTop).toBe(0);
            expect(onSolve).not.toHaveBeenCalled();
            expect(onMiss).not.toHaveBeenCalled();
        });

        test('a cancelled touch does not answer (#4944)', () => {
            const onSolve = jest.fn();
            renderQuiz({ questions: [{ rubyLine: 2, name }], onSolve });
            touch('pointerdown', 300, 130);
            touch('pointercancel', 300, 130);
            touch('pointerup', 300, 130);
            expect(onSolve).not.toHaveBeenCalled();
        });

        test('the light follows the line when the editor scrolls (#4944)', () => {
            renderQuiz({ questions: [{ rubyLine: 10, name }] });
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 105 });
            expect(q('lesson-part-quiz-reveal')).toHaveStyle({ top: '280px' });
            fireEvent.wheel(q('lesson-part-quiz-catcher'), { deltaY: 40, deltaMode: 0 });
            expect(q('lesson-part-quiz-reveal')).toHaveStyle({ top: '240px' });
        });

        test('a miss keeps the line out of the panel, which grows with the words of the miss (#4944)', () => {
            renderQuiz({ questions: [{ rubyLine: 10, name }] });
            // 結果の文が出る前の札は 320 から下。文が出ると 250 から下で、10 行目（280〜300）も真ん中（290〜310）も隠れる
            q('lesson-part-quiz-panel').getBoundingClientRect = () => ({
                left: 100,
                top: q('lesson-part-quiz-feedback') ? 250 : 320,
                right: 500,
                bottom: 490,
                width: 400,
            });
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 105 });
            // 見えているのは 100〜250。その真ん中
            expect(q('lesson-part-quiz-reveal')).toHaveStyle({ top: '165px', height: '20px' });
        });

        test('puts the panel under the sprite pane, not on the lines of the editor (#3352)', () => {
            const pane = document.createElement('div');
            pane.className = 'sprite-selector_sprite-selector_x';
            pane.getBoundingClientRect = () => ({
                left: 620,
                top: 300,
                right: 1000,
                bottom: 560,
                width: 380,
                height: 260,
            });
            document.body.appendChild(pane);
            window.innerHeight = 600;
            renderQuiz({ questions: [{ rubyLine: 2, name }] });
            expect(q('lesson-part-quiz-panel')).toHaveStyle({ left: '810px', bottom: '56px', maxWidth: '364px' });
        });

        test('puts the panel under the sprite pane and the backdrop when the stage is small (#5216)', () => {
            const addColumn = (className, left, right) => {
                const el = addPart('x', { left, top: 340, right, bottom: 600 });
                el.className = className;
            };
            addColumn('sprite-selector_sprite-selector_x', 1052, 1216);
            addColumn('stage-selector_stage-selector_x', 1220, 1292);
            window.innerHeight = 600;
            // 札は画面の端で止まるので（#4936）、列が入る幅の画面にする
            const { innerWidth } = window;
            window.innerWidth = 1300;
            try {
                renderQuiz({ questions: [{ rubyLine: 2, name }] });
                expect(q('lesson-part-quiz-panel')).toHaveStyle({
                    left: '1172px',
                    bottom: '16px',
                    maxWidth: '224px',
                });
            } finally {
                window.innerWidth = innerWidth;
            }
        });

        test('puts the panel at the bottom of the editor without the sprite pane', () => {
            window.innerHeight = 600;
            renderQuiz({ questions: [{ rubyLine: 2, name }] });
            expect(q('lesson-part-quiz-panel')).toHaveStyle({ left: '300px', bottom: '116px' });
        });

        test('a miss shows the right line in the middle when the question panel hides it', () => {
            renderQuiz({ questions: [{ rubyLine: 18, name }] });
            // 問いの札がエディタの下のほう（420〜500）を隠している。18 行目（440〜460）は見えない
            q('lesson-part-quiz-panel').getBoundingClientRect = () => ({
                left: 100,
                top: 420,
                right: 500,
                bottom: 500,
            });
            fireEvent.pointerDown(q('lesson-part-quiz-catcher'), { clientX: 300, clientY: 105 });
            expect(scrollTop).toBe(150);
            expect(q('lesson-part-quiz-reveal')).toHaveStyle({ top: '290px' });
        });
    });
});
