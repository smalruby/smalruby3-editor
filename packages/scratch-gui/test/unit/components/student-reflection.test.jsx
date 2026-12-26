/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentReflection from '../../../src/components/classroom-modal/student-reflection.jsx';
import jaHiraMessages from '../../../src/locales/ja-Hira.js';
import jaMessages from '../../../src/locales/ja.js';

const slides = [
    {
        classroomId: 'l1',
        name: 'ねこを動かそう',
        topic: '単元1',
        number: 1,
        dateLabel: '12/7',
        undecided: false,
        status: 'returned',
        submitted: true,
        submission: {
            thumbnailUrl: 'https://example.test/stage1.png',
            screenshotUrls: ['https://example.test/cat.png', 'https://example.test/bg.png'],
            screenshotLabels: ['ねこ', null],
            teacherComment: '動きがなめらかでよいです。',
        },
        description: null,
    },
    {
        classroomId: 'l2',
        name: 'くりかえしで歩かせる',
        topic: '単元1',
        number: 2,
        dateLabel: '12/14',
        undecided: false,
        status: 'todo',
        submitted: false,
        submission: null,
        description: null,
    },
    {
        classroomId: 'l3',
        name: 'もしものとき',
        topic: '単元1',
        number: null,
        dateLabel: null,
        undecided: true,
        status: 'submitted',
        submitted: true,
        submission: {
            thumbnailUrl: 'https://example.test/stage3.png',
            screenshotUrls: ['https://example.test/only.png'],
            screenshotLabels: null,
            teacherComment: null,
        },
        description: 'もしもの 1 行目',
    },
];

const noop = () => {};
const renderScreen = (props = {}) =>
    render(
        <IntlProvider locale="en">
            <StudentReflection slides={slides} onBack={noop} onRetry={noop} {...props} />
        </IntlProvider>,
    );

describe('StudentReflection (#3816)', () => {
    // 見出しの「 ・ 〈トピック〉」の区切りは翻訳の文に入れる（#4336）。英語に全角の中黒を混ぜない。
    describe('the heading with the topic (#4336)', () => {
        const renderIn = (locale, messages, props = {}) =>
            render(
                <IntlProvider locale={locale} messages={messages}>
                    <StudentReflection slides={slides} onBack={noop} onRetry={noop} {...props} />
                </IntlProvider>,
            );

        test('English uses an em dash, not the full-width middle dot', () => {
            renderIn('en');
            const title = screen.getByTestId('reflection-title');
            expect(title).toHaveTextContent('Reflection — 単元1');
            expect(title.textContent).not.toContain('・');
        });

        test('Japanese and hiragana keep " ・ "', () => {
            const { unmount } = renderIn('ja', jaMessages);
            expect(screen.getByTestId('reflection-title')).toHaveTextContent('ふりかえり ・ 単元1');
            unmount();
            renderIn('ja-Hira', jaHiraMessages);
            expect(screen.getByTestId('reflection-title')).toHaveTextContent('ふりかえり ・ 単元1');
        });

        test('without a topic the heading is only the title', () => {
            renderIn('en', undefined, { slides: slides.map((s) => ({ ...s, topic: null })) });
            expect(screen.getByTestId('reflection-title').textContent).toBe('Reflection');
        });
    });

    test('starts at the first lesson with the stage, the program and the teacher comment', () => {
        renderScreen();
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('1 / 3');
        expect(screen.getByTestId('reflection-slide')).toHaveTextContent('ねこを動かそう');
        expect(screen.getByTestId('reflection-session')).toHaveTextContent('Lesson 1');
        expect(screen.getByTestId('reflection-date')).toHaveTextContent('Lesson date 12/7');
        expect(screen.getByTestId('class-assignment-status')).toHaveTextContent('Returned');
        expect(screen.getByTestId('reflection-stage-image')).toHaveAttribute(
            'src',
            'https://example.test/stage1.png',
        );
        expect(screen.getByTestId('reflection-program-image')).toHaveAttribute('src', 'https://example.test/cat.png');
        expect(screen.getByTestId('reflection-teacher-comment')).toHaveTextContent('動きがなめらかでよいです。');
        expect(screen.getByTestId('reflection-prev')).toBeDisabled();
    });

    test('the sprite name tabs switch the program image (a missing name reads "Sprite N")', () => {
        renderScreen();
        expect(screen.getByTestId('reflection-sprite-1')).toHaveTextContent('Sprite 2');
        fireEvent.click(screen.getByTestId('reflection-sprite-1'));
        expect(screen.getByTestId('reflection-program-image')).toHaveAttribute('src', 'https://example.test/bg.png');
        expect(screen.getByTestId('reflection-sprite-1')).toHaveAttribute('aria-pressed', 'true');
    });

    // プログラムの画像の大きさ（#4819）。jsdom は画像を読まないので、枠と画像の大きさを決めて load を起こす。
    describe('the size of the program image (#4819)', () => {
        let offsetWidth;
        let offsetHeight;
        beforeEach(() => {
            offsetWidth = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => 442);
            offsetHeight = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => 190);
        });
        afterEach(() => {
            offsetWidth.mockRestore();
            offsetHeight.mockRestore();
        });
        const load = (naturalWidth, naturalHeight) => {
            const img = screen.getByTestId('reflection-program-image');
            Object.defineProperty(img, 'naturalWidth', { configurable: true, value: naturalWidth });
            Object.defineProperty(img, 'naturalHeight', { configurable: true, value: naturalHeight });
            fireEvent.load(img);
            return img;
        };

        test('a small program is not stretched, and every sprite follows the same rule', () => {
            renderScreen();
            expect(load(240, 300)).toHaveStyle({ width: '120px' });
            fireEvent.click(screen.getByTestId('reflection-sprite-1'));
            // 前のスプライトの大きさを引き継がない
            expect(screen.getByTestId('reflection-program-image').style.width).toBe('');
            expect(load(700, 560)).toHaveStyle({ width: '237px' });
        });

        test('a submission from before the 2x export is not halved', () => {
            const [first, ...rest] = slides;
            const submission = { ...first.submission, submittedAt: '2026-06-01T01:00:00Z' };
            renderScreen({ slides: [{ ...first, submission }, ...rest] });
            expect(load(200, 150)).toHaveStyle({ width: '200px' });
        });

        test('the image is hidden until its size is decided, but shows its alt text when it cannot be read', () => {
            renderScreen();
            const img = screen.getByTestId('reflection-program-image');
            expect(img).toHaveAttribute('data-sized', 'false');
            fireEvent.error(img);
            expect(screen.getByTestId('reflection-program-image')).toHaveAttribute('data-sized', 'true');
        });
    });

    // 低い画面（844x390 など）では、コメントを 1 行にたたみ、［全部見る］で上に広げる（#4102）。
    // 開くボタンは CSS で低い画面だけに出す。状態は 1 枚を移ると、たたんだ形に戻す。
    // ボタンは、たたんだ行がはみ出したとき（scrollWidth > clientWidth）だけ出す（#4273）。
    // jsdom は幅を測らないので、コメントの本文の幅を文字数から決める（30 字で行の幅 600px）。
    describe('the folded teacher comment', () => {
        const longComment =
            'ねこが端で止まらずに歩き続けるところまでできています。次は「もし端に着いたら」を使って向きを変えてみよう。';
        const longSlides = slides.map((s, i) =>
            i === 0 ? { ...s, submission: { ...s.submission, teacherComment: longComment } } : s,
        );
        let scrollWidth;
        let clientWidth;
        beforeEach(() => {
            scrollWidth = jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function () {
                return (this.textContent || '').length * 20;
            });
            clientWidth = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => 600);
        });
        afterEach(() => {
            scrollWidth.mockRestore();
            clientWidth.mockRestore();
        });

        test('a comment that fits in the folded line has no "Show all" (#4273)', () => {
            renderScreen();
            expect(screen.getByTestId('reflection-teacher-comment')).toHaveTextContent('動きがなめらかでよいです。');
            expect(screen.queryByTestId('reflection-comment-toggle')).toBeNull();
        });

        test('a long comment opens with its toggle and folds again on moving (#4102)', () => {
            renderScreen({ slides: longSlides });
            const comment = screen.getByTestId('reflection-teacher-comment');
            const toggle = screen.getByTestId('reflection-comment-toggle');
            expect(toggle).toHaveAttribute('aria-expanded', 'false');
            expect(toggle).toHaveTextContent('Show all');
            fireEvent.click(toggle);
            expect(toggle).toHaveAttribute('aria-expanded', 'true');
            expect(toggle).toHaveTextContent('Show less');
            expect(comment).toHaveAttribute('data-expanded', 'true');
            fireEvent.click(screen.getByTestId('reflection-next'));
            fireEvent.click(screen.getByTestId('reflection-prev'));
            expect(screen.getByTestId('reflection-comment-toggle')).toHaveAttribute('aria-expanded', 'false');
            expect(screen.getByTestId('reflection-teacher-comment')).toHaveAttribute('data-expanded', 'false');
        });

        test('moving from a long comment to a short one hides the toggle (#4273)', () => {
            const mixed = [
                longSlides[0],
                { ...slides[0], classroomId: 'l1b', number: 2, submission: { ...slides[0].submission } },
            ];
            renderScreen({ slides: mixed });
            expect(screen.getByTestId('reflection-comment-toggle')).toBeInTheDocument();
            fireEvent.click(screen.getByTestId('reflection-next'));
            expect(screen.getByTestId('reflection-teacher-comment')).toHaveTextContent('動きがなめらかでよいです。');
            expect(screen.queryByTestId('reflection-comment-toggle')).toBeNull();
        });
    });

    test('a lesson not submitted only says so (no image)', () => {
        renderScreen();
        fireEvent.click(screen.getByTestId('reflection-next'));
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('2 / 3');
        expect(screen.getByTestId('reflection-not-submitted')).toHaveTextContent('Not submitted');
        expect(screen.queryByTestId('reflection-stage-image')).toBeNull();
        expect(screen.queryByTestId('reflection-program-image')).toBeNull();
        expect(screen.queryByTestId('reflection-teacher-comment')).toBeNull();
        expect(screen.getByTestId('reflection-thumb-1')).toHaveTextContent('Not submitted');
    });

    // 授業日が過ぎて参加だけした回（取り組み中）でも、見出しの札は本文と同じ灰色の「未提出」（#4270）
    test('the badge of a lesson joined but not submitted reads "Not submitted", not "Working" (#4270)', () => {
        renderScreen({ slides: [{ ...slides[1], status: 'inProgress' }] });
        const badge = screen.getByTestId('class-assignment-status');
        expect(badge).toHaveTextContent('Not submitted');
        expect(badge).toHaveAttribute('data-status', 'notSubmitted');
    });

    test('a small image without a session number is labelled by its date or "Undecided", not its position (#4101)', () => {
        const mixed = [slides[0], { ...slides[1], classroomId: 'x', number: null, dateLabel: '12/8' }, slides[2]];
        renderScreen({ slides: mixed });
        const label = (i) => screen.getByTestId(`reflection-thumb-label-${i}`).textContent;
        expect(label(0)).toBe('Lesson 1');
        expect(screen.getByTestId('reflection-thumb-0')).toHaveAttribute('aria-label', 'Lesson 1: ねこを動かそう');
        expect(label(1)).toBe('12/8');
        expect(screen.getByTestId('reflection-thumb-1')).toHaveAttribute('aria-label', '12/8: くりかえしで歩かせる');
        expect(label(2)).toBe('Undecided');
        expect(screen.getByTestId('reflection-thumb-2')).toHaveAttribute('aria-label', 'Undecided: もしものとき');
    });

    test('two lessons without a session number on the same date are told apart by their position (#4272)', () => {
        const sameDay = [
            slides[0],
            { ...slides[1], classroomId: 'a', name: '同じ日の課題 A', number: null, dateLabel: '12/14' },
            { ...slides[1], classroomId: 'b', name: '同じ日の課題 B', number: null, dateLabel: '12/14' },
        ];
        renderScreen({ slides: sameDay });
        const label = (i) => screen.getByTestId(`reflection-thumb-label-${i}`).textContent;
        expect(label(0)).toBe('Lesson 1');
        expect(label(1)).toBe('12/14 ①');
        expect(label(2)).toBe('12/14 ②');
        expect(screen.getByTestId('reflection-thumb-1')).toHaveAttribute('aria-label', '12/14 ①: 同じ日の課題 A');
        expect(screen.getByTestId('reflection-thumb-2')).toHaveAttribute('aria-label', '12/14 ②: 同じ日の課題 B');
        expect(screen.getByTestId('reflection-thumb-2')).toHaveAttribute('title', '12/14 ②: 同じ日の課題 B');
    });

    test('the small images jump there; the last one disables Next and shows the undecided date', () => {
        renderScreen();
        fireEvent.click(screen.getByTestId('reflection-thumb-2'));
        expect(screen.getByTestId('reflection-thumb-2')).toHaveAttribute('aria-current', 'true');
        expect(screen.getByTestId('reflection-date')).toHaveTextContent('Lesson date undecided');
        expect(screen.queryByTestId('reflection-session')).toBeNull();
        expect(screen.getByTestId('reflection-slide')).toHaveTextContent('もしもの 1 行目');
        expect(screen.getByTestId('reflection-next')).toBeDisabled();
        // スプライトが 1 つなら札は押せない名前だけ
        expect(screen.queryByTestId('reflection-sprite-0')).toBeNull();
        expect(screen.getByTestId('reflection-program-image')).toHaveAttribute(
            'src',
            'https://example.test/only.png',
        );
        fireEvent.click(screen.getByTestId('reflection-prev'));
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('2 / 3');
    });

    test('the arrow keys move between lessons', () => {
        renderScreen();
        // 開いたときに画面がフォーカスを受ける（押したリンクは一覧と一緒に消えるため）
        expect(screen.getByTestId('student-reflection')).toHaveFocus();
        fireEvent.keyDown(screen.getByTestId('student-reflection'), { key: 'ArrowRight' });
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('2 / 3');
        fireEvent.keyDown(screen.getByTestId('student-reflection'), { key: 'ArrowLeft' });
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('1 / 3');
    });

    test('starts at the slide given and tells which slide is shown (kept when the screen is made again, #4271)', () => {
        const onIndexChange = jest.fn();
        renderScreen({ initialIndex: 2, onIndexChange });
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('3 / 3');
        expect(screen.getByTestId('reflection-slide')).toHaveTextContent('もしものとき');
        fireEvent.click(screen.getByTestId('reflection-prev'));
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('2 / 3');
        expect(onIndexChange).toHaveBeenLastCalledWith(1);
    });

    // 長い行は 1 行で切るので、全体は title で読めるようにする（#4436）。
    test('the first line of the description is under the name with the whole line in title, and absent without one', () => {
        renderScreen();
        expect(screen.queryByTestId('reflection-description')).toBeNull();
        fireEvent.click(screen.getByTestId('reflection-thumb-2'));
        const line = screen.getByTestId('reflection-description');
        expect(line).toHaveTextContent('もしもの 1 行目');
        expect(line).toHaveAttribute('title', 'もしもの 1 行目');
    });

    // 1 枚の中身は移るたびに作り直すので（#4820）、押したスプライトの札ごとフォーカスが消える。
    // 画面に戻さないと、次の矢印のキーが効かない。
    test('the arrow keys keep working after a sprite tab was pressed and its slide went away', () => {
        const twoSprites = slides.map((s) => ({ ...s, submitted: true, submission: slides[0].submission }));
        renderScreen({ slides: twoSprites });
        screen.getByTestId('reflection-sprite-1').focus();
        fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('2 / 3');
        fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('3 / 3');
    });

    // ［もう一度］は読みなおすあいだに消える。画面に戻さないと、読めたあとの矢印のキーが効かない（#4847）
    test('the arrow keys work after a failed read was retried and read', () => {
        const { rerender } = renderScreen({ slides: [], error: 'failed' });
        screen.getByTestId('reflection-retry').focus();
        const again = (props) =>
            rerender(
                <IntlProvider locale="en">
                    <StudentReflection slides={[]} onBack={noop} onRetry={noop} {...props} />
                </IntlProvider>,
            );
        again({ isLoading: true });
        again({ slides });
        fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('2 / 3');
    });

    // 列の端で半分だけ見えている画像に Tab で着いたら、枠まで見えるように列を動かす。:focus-visible を知らない
    // 古いブラウザ（Safari 15.3 以前など）では matches が例外を投げる（#4847）
    test.each([
        ['the keyboard', () => true, 1],
        ['the mouse', () => false, 0],
        [
            'a browser without :focus-visible',
            () => {
                throw new SyntaxError('unknown pseudo-class');
            },
            0,
        ],
    ])('the strip follows a small image focused by %s', (_name, focusVisible, times) => {
        renderScreen();
        const thumb = screen.getByTestId('reflection-thumb-2');
        thumb.scrollIntoView = jest.fn();
        thumb.matches = jest.fn(focusVisible);
        const onError = jest.fn((e) => e.preventDefault());
        window.addEventListener('error', onError);
        fireEvent.focus(thumb);
        window.removeEventListener('error', onError);
        expect(onError).not.toHaveBeenCalled();
        expect(thumb.matches).toHaveBeenCalledWith(':focus-visible');
        expect(thumb.scrollIntoView).toHaveBeenCalledTimes(times);
    });

    // 列（strip）の見える範囲は左右 100〜300。小さな画像は 60px ずつ並び、scrollLeft の分だけ左へずれる
    describe('the strip follows the shown lesson (#4859)', () => {
        const manySlides = Array.from({ length: 12 }, (_, i) => ({ ...slides[0], classroomId: `many-${i}` }));
        const scrolled = [];
        let left = 0;

        beforeEach(() => {
            left = 0;
            scrolled.length = 0;
            jest.spyOn(Element.prototype, 'scrollLeft', 'get').mockImplementation(() => left);
            jest.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(function (value) {
                left = value;
                scrolled.push(this.dataset.testid);
            });
            jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
                const thumb = /^reflection-thumb-(\d+)$/.exec(this.dataset.testid || '');
                const start = thumb ? 100 + Number(thumb[1]) * 60 - left : 100;
                return { left: start, right: start + (thumb ? 60 : 200), top: 0, bottom: 0, width: 0, height: 0 };
            });
        });

        afterEach(() => jest.restoreAllMocks());

        test('Next moves only the strip, and only when the small image is not fully seen', () => {
            renderScreen({ slides: manySlides });
            const next = screen.getByTestId('reflection-next');
            fireEvent.click(next);
            fireEvent.click(next);
            expect(scrolled).toEqual([]);
            // 4 枚目は 280〜340 なので、右端の 300 に合わせて 40 だけ動く
            fireEvent.click(next);
            expect(left).toBe(40);
            expect(scrolled).toEqual(['reflection-strip']);
        });

        test('Previous and the arrow keys move the strip back', () => {
            renderScreen({ slides: manySlides, initialIndex: 11 });
            left = 520;
            fireEvent.keyDown(screen.getByTestId('student-reflection'), { key: 'ArrowLeft' });
            fireEvent.click(screen.getByTestId('reflection-prev'));
            expect(left).toBe(520);
            fireEvent.keyDown(screen.getByTestId('student-reflection'), { key: 'ArrowLeft' });
            expect(left).toBe(480);
            fireEvent.click(screen.getByTestId('reflection-prev'));
            expect(left).toBe(420);
        });

        test('opening at a later lesson shows its small image (the screen made again, #4271)', () => {
            renderScreen({ slides: manySlides, initialIndex: 11 });
            expect(left).toBe(520);
        });
    });

    test('moving by a button keeps the focus on the button', () => {
        renderScreen();
        screen.getByTestId('reflection-next').focus();
        fireEvent.click(screen.getByTestId('reflection-next'));
        expect(screen.getByTestId('reflection-next')).toHaveFocus();
    });

    // 下の行の高さは、見えない形で重ねた全部の回のうち、いちばん高い回で決まる（#4820）。
    // 場所そのものは tools/playwright-verify/verify-classroom-reflection.mjs が測る（jsdom は大きさを測らない）。
    describe('the space kept for the tallest lesson (#4820)', () => {
        test('every lesson keeps its space on every slide, hidden from reading and without images', () => {
            renderScreen();
            for (let i = 0; i < slides.length; i++) {
                const spaces = screen.getAllByTestId('reflection-space');
                expect(spaces).toHaveLength(slides.length);
                spaces.forEach((space, j) => {
                    expect(space).toHaveAttribute('aria-hidden', 'true');
                    expect(space).toHaveTextContent(slides[j].name);
                    expect(space.querySelector('img')).toBeNull();
                });
                expect(spaces[0]).toHaveTextContent('動きがなめらかでよいです。');
                fireEvent.click(screen.getByTestId('reflection-next'));
            }
        });

        test('the kept space has no other data-testid, so the shown slide is found alone', () => {
            renderScreen();
            screen.getAllByTestId('reflection-space').forEach((space) => {
                expect(space.querySelector('[data-testid]')).toBeNull();
            });
        });

        // Safari では react-modal が Tab の送り先を自分で選び、visibility: hidden の中のボタンも数える（#4842）。
        // 見えない回にフォーカスできるものがあると、Tab がそこで止まって［次へ ▶］に届かない。
        test('the kept space has nothing to focus, so Tab reaches Next in Safari (#4842)', () => {
            renderScreen();
            const spaces = screen.getAllByTestId('reflection-space');
            // スプライトの札が 2 つと、先生のコメントの［全部見る］のある回（場所は取ったまま）
            expect(spaces[0]).toHaveTextContent('Sprite 2');
            expect(spaces[0]).toHaveTextContent('Show all');
            spaces.forEach((space) => {
                expect(
                    space.querySelectorAll(
                        'a[href], button, input, select, textarea, object, iframe, [tabindex], [contenteditable]',
                    ),
                ).toHaveLength(0);
            });
        });
    });

    test('back goes to the list', () => {
        const onBack = jest.fn();
        renderScreen({ onBack });
        fireEvent.click(screen.getByTestId('reflection-back'));
        expect(onBack).toHaveBeenCalled();
    });

    test('loading, error with retry, ended without retry, and nothing yet', () => {
        const onRetry = jest.fn();
        const { rerender } = renderScreen({ isLoading: true, slides: [] });
        expect(screen.getByTestId('reflection-loading')).toBeInTheDocument();
        const again = (props) =>
            rerender(
                <IntlProvider locale="en">
                    <StudentReflection slides={[]} onBack={noop} onRetry={onRetry} {...props} />
                </IntlProvider>,
            );
        again({ error: 'failed' });
        fireEvent.click(screen.getByTestId('reflection-retry'));
        expect(onRetry).toHaveBeenCalled();
        again({ error: 'ended' });
        expect(screen.getByTestId('reflection-error')).toHaveTextContent('has ended');
        expect(screen.queryByTestId('reflection-retry')).toBeNull();
        again({});
        expect(screen.getByTestId('reflection-empty')).toBeInTheDocument();
    });
});
