/* eslint-env jest */
/**
 * 提出の画面の出し分け（#6019）: 今日の課題がほかにある・前に出した作品と置きかわる・まだ作っていない。
 */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentSubmitScreen from '../../../src/components/classroom-modal/student-submit-screen.jsx';
import ja from '../../../src/locales/ja.js';

const handlers = () => ({
    onCancelSubmit: jest.fn(),
    onChangeWorkName: jest.fn(),
    onConfirmSubmit: jest.fn(),
    onLeaveWorkName: jest.fn(),
    onMake: jest.fn(),
    onOpenSubmitted: jest.fn(),
    onSubmitToToday: jest.fn(),
});
const show = (extra) => {
    const props = { ...handlers(), thumbnailDataUrl: 'data:image/png;base64,now', workName: '第5時', ...extra };
    const view = render(
        <IntlProvider locale="ja" messages={ja}>
            <StudentSubmitScreen {...props} />
        </IntlProvider>,
    );
    return { ...view, props, phase: view.getByTestId('classroom-phase-submit-confirm') };
};

describe('A1: 今日の課題がほかにある', () => {
    const today = { view: 'today', todayName: '第6時', currentName: '第5時' };

    test('今日の課題と、いま開いている前の課題の名前を出し、主ボタンは今日の課題に出す', () => {
        const { getByTestId, phase, props } = show(today);
        expect(phase).toHaveTextContent('今日の課題は、『第6時』です');
        expect(phase).toHaveTextContent('いま開いているのは、前の時間の課題『第5時』です。');
        expect(phase).toHaveTextContent('前の時間に出した作品は、そのまま残ります。');
        expect(getByTestId('classroom-submit-preview')).toBeInTheDocument();
        fireEvent.click(getByTestId('classroom-submit-to-today'));
        expect(props.onSubmitToToday).toHaveBeenCalledTimes(1);
        expect(props.onConfirmSubmit).not.toHaveBeenCalled();
    });

    test('［前の時間の課題に出す］は、置きかわることを確かめてから出す', () => {
        const { getByTestId, queryByTestId, props } = show({ ...today, previousThumbnailUrl: 'before.png' });
        fireEvent.click(getByTestId('classroom-submit-to-open'));
        expect(props.onConfirmSubmit).not.toHaveBeenCalled();
        expect(getByTestId('classroom-phase-submit-confirm')).toHaveTextContent('前に出した作品と、置きかわります');
        expect(queryByTestId('classroom-submit-to-today')).toBeNull();
        fireEvent.click(getByTestId('classroom-submit-confirm'));
        expect(props.onConfirmSubmit).toHaveBeenCalledTimes(1);
    });

    test('移っているあいだは、どれも押せない', () => {
        const { getByTestId } = show({ ...today, busy: true });
        ['classroom-submit-to-today', 'classroom-submit-to-open', 'classroom-submit-cancel'].forEach((id) =>
            expect(getByTestId(id)).toBeDisabled(),
        );
    });

    test('移れなかったら理由を出す', () => {
        expect(show({ ...today, error: 'だめでした' }).getByTestId('classroom-error')).toHaveTextContent(
            'だめでした',
        );
    });
});

describe('A2: 前に出した作品と置きかわる', () => {
    test('前といまの作品の絵を並べ、名前の欄はいまのまま', () => {
        const { getByTestId, phase } = show({ view: 'replace', previousThumbnailUrl: 'before.png' });
        expect(phase).toHaveTextContent('前に出した作品と、置きかわります');
        expect(getByTestId('classroom-submit-before')).toHaveAttribute('src', 'before.png');
        expect(getByTestId('classroom-submit-preview')).toHaveAttribute('src', 'data:image/png;base64,now');
        expect(getByTestId('classroom-submit-work-name')).toHaveValue('第5時');
        expect(getByTestId('classroom-submit-confirm')).toHaveTextContent('もう一度提出する');
    });

    test('前の作品の絵が無い・読めないときは、そう言う', () => {
        const { getByTestId, queryByTestId } = show({ view: 'replace', previousThumbnailUrl: 'before.png' });
        fireEvent.error(getByTestId('classroom-submit-before'));
        expect(queryByTestId('classroom-submit-before')).toBeNull();
        expect(getByTestId('classroom-phase-submit-confirm')).toHaveTextContent('画像がありません');
    });

    test('前の作品の絵が無いと分かったら言い、読んでいるあいだは言わない', () => {
        expect(show({ view: 'replace', previousThumbnailUrl: null }).phase).toHaveTextContent('画像がありません');
        cleanup();
        expect(show({ view: 'replace' }).phase).not.toHaveTextContent('画像がありません');
    });

    test('返却のコメントは、いままでどおり出す', () => {
        const { getByTestId } = show({ view: 'replace', teacherComment: 'よい' });
        expect(getByTestId('classroom-submit-teacher-comment')).toHaveTextContent('よい');
    });
});

describe('A3: まだ作っていない', () => {
    test('出せない。前に出した作品を開ける', () => {
        const { getByTestId, queryByTestId, phase, props } = show({ view: 'empty', openKind: 'current' });
        expect(phase).toHaveTextContent('まだ作っていません');
        expect(phase).toHaveTextContent('何も作っていない作品は、提出できません。');
        expect(phase).toHaveTextContent('前に出した作品を開くと、続きから作れます。');
        expect(queryByTestId('classroom-submit-confirm')).toBeNull();
        fireEvent.click(getByTestId('classroom-submit-open-submitted'));
        expect(props.onOpenSubmitted).toHaveBeenCalledWith('current');
    });

    test('D2: 前に出した作品が無ければ、［つくる］で窓を閉じる', () => {
        const { getByTestId, queryByTestId, phase, props } = show({ view: 'empty' });
        expect(phase).not.toHaveTextContent('前に出した作品');
        expect(queryByTestId('classroom-submit-open-submitted')).toBeNull();
        expect(getByTestId('classroom-submit-make')).toHaveTextContent('つくる');
        fireEvent.click(getByTestId('classroom-submit-make'));
        expect(props.onMake).toHaveBeenCalledTimes(1);
    });

    test('置きかえの確かめが要るときは、ボタンの代わりに出す', () => {
        const { getByTestId, queryByTestId } = show({
            view: 'empty',
            openKind: 'current',
            replaceConfirm: <p data-testid="asked" />,
        });
        expect(getByTestId('asked')).toBeInTheDocument();
        expect(queryByTestId('classroom-submit-open-submitted')).toBeNull();
    });
});

describe('A4: いままでの画面は変わらない', () => {
    test.each([
        ['submit', '作品を提出します', '現在のプロジェクトを提出してよろしいですか？'],
        ['resubmit', 'もう一度提出します', '前に出した作品は、いまの作品に置きかわります。'],
    ])('%s', (view, title, text) => {
        const { getByTestId, phase, props } = show({ view });
        expect(phase).toHaveTextContent(title);
        expect(phase).toHaveTextContent(text);
        fireEvent.click(getByTestId('classroom-submit-confirm'));
        expect(props.onConfirmSubmit).toHaveBeenCalledTimes(1);
    });

    test('確かめているあいだは、静かな 1 行だけ', () => {
        const { getByTestId, queryByTestId } = show({ view: 'checking' });
        expect(getByTestId('classroom-submit-checking')).toBeInTheDocument();
        expect(queryByTestId('classroom-submit-confirm')).toBeNull();
    });
});
