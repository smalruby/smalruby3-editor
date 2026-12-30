/* eslint-env jest */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonActivityDiagram from '../../../src/components/lesson-activity-diagram/lesson-activity-diagram.jsx';
import {
    layoutActivityDiagram,
    linesWithBreakSpaces,
    MIN_DIAGRAM_SCALE,
    wrapText,
} from '../../../src/lib/lessons/activity-diagram/layout';
import { NODE_KINDS } from '../../../src/lib/lessons/activity-diagram/model';
import ja from '../../../src/locales/ja';

const model = (lanes) => ({ lanes });
const lane = (label, scripts) => ({ id: label || 'own', label, targets: [{ name: null, scripts }] });

const quiz = [
    {
        start: 'このスプライトが押されたとき',
        body: [
            { kind: NODE_KINDS.ACTION, label: '「4+3=?」と聞いて待つ' },
            {
                kind: NODE_KINDS.DECISION,
                label: '答え = 7？',
                yesGuard: '[答え = 7]',
                noGuard: '[それ以外]',
                yes: [{ kind: NODE_KINDS.ACTION, label: '「正解です」と2秒言う' }],
                no: [{ kind: NODE_KINDS.ACTION, label: '「ちがいます」と2秒言う' }],
            },
            { kind: NODE_KINDS.SEND, label: '「あいさつ」を送る', message: 'あいさつ' },
            {
                kind: NODE_KINDS.LOOP,
                label: 'ずっとくり返す',
                forever: true,
                continueGuard: null,
                exitGuard: null,
                body: [{ kind: NODE_KINDS.ACTION, label: '「a」と言う' }],
            },
        ],
    },
];

const renderDiagram = (layout, props = {}) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <LessonActivityDiagram layout={layout} {...props} />
        </IntlProvider>,
    );

describe('LessonActivityDiagram', () => {
    test('draws every symbol of the layout as SVG with the labels as text', () => {
        const layout = layoutActivityDiagram(model([lane(null, quiz)]));
        const { getByTestId, container } = renderDiagram(layout);
        const svg = getByTestId('lesson-activity-diagram');
        expect(svg.tagName.toLowerCase()).toBe('svg');
        expect(svg.getAttribute('viewBox')).toBe(`0 0 ${layout.width} ${layout.height}`);
        expect(svg.getAttribute('aria-label')).toBe('アクティビティ図');
        const count = (shape) => container.querySelectorAll(`[data-shape="${shape}"]`).length;
        expect(count('start')).toBe(1);
        // 最後が「ずっと」なので終了は描かない
        expect(count('end')).toBe(0);
        expect(count('action')).toBe(4);
        expect(count('send')).toBe(1);
        expect(count('decision')).toBe(1);
        // 分岐の合流と、ずっとの合流
        expect(count('merge')).toBe(2);
        // くり返しは枠でなく、ひし形と戻る線で描く
        expect(count('loop')).toBe(0);
        expect(count('lane')).toBe(0);
        expect(container.querySelectorAll('[data-edge]').length).toBe(layout.edges.length);
        [
            'このスプライトが押されたとき',
            '「4+3=?」と聞いて待つ',
            '[答え = 7]',
            '[それ以外]',
            '「あいさつ」を送る',
        ].forEach((text) => expect(svg.textContent).toContain(text));
        // ひし形の中には字を書かない（教科書の形）
        expect(svg.textContent).not.toContain('答え = 7？');
        expect(svg.textContent).not.toContain('ずっとくり返す');
    });

    test('draws swimlanes with their names when there are 2 lanes', () => {
        const partner = [
            {
                start: '「あいさつ」を受け取ったとき',
                receive: 'あいさつ',
                body: [{ kind: NODE_KINDS.SEND, label: '「やあ」を送る', message: 'やあ' }],
            },
        ];
        const layout = layoutActivityDiagram(model([lane('あなた', quiz), lane('ロボ', partner)]));
        const { container, getByTestId } = renderDiagram(layout);
        expect(container.querySelectorAll('[data-shape="lane"]').length).toBe(2);
        expect(getByTestId('lesson-activity-diagram').textContent).toContain('ロボ');
        // 受信の記号は、送り手（左のレーン）の側がへこむ。送信から受信へ矢印を引く
        const receive = container.querySelector('[data-shape="receive"]');
        expect(receive.getAttribute('data-notch')).toBe('left');
        expect(receive.textContent).toBe('「あいさつ」を受け取ったとき');
        expect(container.querySelector('[data-shape="send"]').getAttribute('data-direction')).toBe('right');
        expect(layout.edges.filter((e) => e.message)).toHaveLength(1);
    });

    test('draws nothing without a layout or without any script', () => {
        expect(renderDiagram(null).container.querySelector('svg')).toBeNull();
        const empty = layoutActivityDiagram(model([lane(null, [])]));
        expect(renderDiagram(empty).container.querySelector('svg')).toBeNull();
    });

    test('has a title and a text alternative that describes the flow', () => {
        const layout = { ...layoutActivityDiagram(model([lane(null, quiz)])), description: '旗が押されたとき → a' };
        const { getByTestId } = renderDiagram(layout);
        const svg = getByTestId('lesson-activity-diagram');
        expect(svg.querySelector('title').textContent).toBe('アクティビティ図');
        const desc = svg.querySelector('desc');
        expect(desc.textContent).toBe('旗が押されたとき → a');
        expect(svg.getAttribute('aria-describedby')).toBe(desc.id);
    });

    test('does not shrink below the readable scale, and draws at the given scale', () => {
        const layout = layoutActivityDiagram(model([lane(null, quiz)]));
        const first = renderDiagram(layout);
        const free = first.getByTestId('lesson-activity-diagram');
        expect(parseFloat(free.style.minHeight)).toBeCloseTo(layout.height * MIN_DIAGRAM_SCALE);
        expect(parseFloat(free.style.minWidth)).toBeCloseTo(layout.width * MIN_DIAGRAM_SCALE);
        first.unmount();
        const fixed = renderDiagram(layout, { scale: 0.95 }).getByTestId('lesson-activity-diagram');
        expect(parseFloat(fixed.style.height)).toBeCloseTo(layout.height * 0.95);
    });

    test('keeps the spaces of the English text at the line breaks, read as text (#3620)', () => {
        const label = 'store terrain and items within range (center player of position range 5)';
        const layout = layoutActivityDiagram(
            model([lane(null, [{ start: 'when flag clicked', body: [{ kind: NODE_KINDS.ACTION, label }] }])]),
        );
        const action = layout.shapes.find((shape) => shape.type === 'action');
        expect(action.lines.length).toBeGreaterThan(1);
        const { container } = renderDiagram(layout);
        const text = container.querySelector('[data-shape="action"] text');
        expect(text.textContent).toBe(label);
        // 画面の行は、これまでどおり空白で始まらない
        Array.from(text.querySelectorAll('tspan[x]')).forEach((tspan) => expect(tspan.textContent).not.toMatch(/^ /));
    });

    test('the space kept at a line break takes no width, so that the lines stay aligned (#5521)', () => {
        const label = 'store terrain and items within range (center player of position range 5)';
        const layout = layoutActivityDiagram(
            model([lane(null, [{ start: 'when flag clicked', body: [{ kind: NODE_KINDS.ACTION, label }] }])]),
        );
        const { container } = renderDiagram(layout);
        const lines = Array.from(container.querySelectorAll('[data-shape="action"] tspan[x]'));
        expect(lines.length).toBeGreaterThan(1);
        lines.slice(0, -1).forEach((line) => {
            expect(line.firstChild.textContent).not.toMatch(/ $/);
            expect(line.lastChild.textContent).toBe(' ');
            expect(line.lastChild.getAttribute('font-size')).toBe('0');
        });
    });
});

describe('linesWithBreakSpaces (#3620)', () => {
    test('puts back the space dropped at each line break', () => {
        const text = 'connect game server with the player name "player1"';
        const lines = wrapText(text, 120);
        expect(lines.length).toBeGreaterThan(1);
        expect(linesWithBreakSpaces(text, lines).join('')).toBe(text);
    });

    test('adds no space to Japanese lines broken between letters, nor without the text', () => {
        const text = 'プレイヤー名を「player1」にして、ゲームサーバへ接続する';
        const lines = wrapText(text, 80);
        expect(lines.length).toBeGreaterThan(1);
        expect(linesWithBreakSpaces(text, lines).join('')).toBe(text);
        expect(linesWithBreakSpaces(null, ['a', 'b'])).toEqual(['a', 'b']);
    });

    test('starts no line with a space, also when the text overflows just at the space (#5521)', () => {
        const texts = Array.from({ length: 40 }, (_, k) => `${'a'.repeat(k + 1)} b`);
        // あふれる字が空白になる文（空白の前までで幅を使い切る）が、この中にある
        expect(texts.some((one) => wrapText(one, 120).length === 2 && wrapText(one, 120)[1] === 'b')).toBe(true);
        texts.forEach((one) => {
            const lines = wrapText(one, 120);
            lines.forEach((line) => expect(line).not.toMatch(/^ /));
            expect(linesWithBreakSpaces(one, lines).join('')).toBe(one);
        });
    });

    test('starts no line of a Japanese text with a space (#5521)', () => {
        const text = '「こんにちは」と 2 秒言う';
        for (let width = 24; width <= 120; width += 6) {
            const lines = wrapText(text, width);
            lines.forEach((line) => expect(line).not.toMatch(/^ /));
            expect(linesWithBreakSpaces(text, lines).join('')).toBe(text);
        }
    });
});
