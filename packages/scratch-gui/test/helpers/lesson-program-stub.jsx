/* eslint-env jest */
// 答えを書く問題のプログラムを見せる、日本語タブのエディタ（Monaco）の代わり。jsdom では Monaco が動かないので、同じ情報を
// 行・欄・ボタンで描く。本物のエディタでの見え方と動きは、プレビューで確かめる（tools/playwright-verify/）。
import { configure } from '@testing-library/react';
import React from 'react';
import { useIntl } from 'react-intl';
import { answerMessage, lineLabel } from '../../src/components/lesson-answer/answer-messages';
import BlankSelect from '../../src/components/lesson-answer/blank-select.jsx';
import FollowPanel, { useFollow } from '../../src/components/lesson-answer/follow-panel.jsx';
import { useLessonProgram } from '../../src/lib/lessons/answer-problems/lesson-program';
import { promiseLineCount } from '../../src/lib/lessons/answer-problems/program-lines';

// 1 問めは scratch-vm を読みこんでから動かすので、混んだ機械では既定の 1 秒を超えることがある
configure({ asyncUtilTimeout: 10000 });

const Program = ({ lesson }) => {
    const intl = useIntl();
    const { blanks, canRun, firstProgram, follow, isEditable, markedLine, onBlank, onMove, onRun, onWrite, program } =
        lesson;
    const { currentLine, goToLine, lastLine, move } = useFollow(follow, onMove);
    const rules = promiseLineCount(program);
    const renderPart = (part, index, line) => {
        const [, name] = /^【(.)】$/.exec(part) || [];
        if (!name || !blanks) return part;
        return (
            <BlankSelect
                isLocked={lesson.isLocked}
                key={index}
                line={line}
                name={name}
                options={blanks[name]}
                showsName={lesson.showsNames}
                value={lesson.values[name]}
                onChange={onBlank}
            />
        );
    };
    return (
        <div data-testid="lesson-answer-program">
            <button
                aria-disabled={!canRun}
                data-testid="lesson-answer-run"
                title={intl.formatMessage(answerMessage(canRun ? 'run' : lesson.runLocked))}
                onClick={canRun ? onRun : null}
            />
            {lesson.promises.length > 0 && <i data-testid="lesson-answer-promise">{lesson.promises.join(' ')}</i>}
            {isEditable && (
                <>
                    <button data-testid="lesson-answer-reset" onClick={() => onWrite(firstProgram)} />
                    <textarea
                        data-testid="lesson-answer-editor"
                        value={program}
                        onChange={(e) => onWrite(e.target.value)}
                    />
                </>
            )}
            {program
                .split('\n')
                .slice(rules)
                .map((text, index) => {
                    const line = index + 1;
                    return (
                        <div
                            aria-current={line === currentLine ? 'step' : null}
                            data-marked={line === markedLine}
                            data-testid={`lesson-answer-line-${line}`}
                            key={line}
                        >
                            {follow ? (
                                <button
                                    data-testid={`lesson-answer-line-number-${line}`}
                                    onClick={() => goToLine(line)}
                                >
                                    {lineLabel(line)}
                                </button>
                            ) : (
                                lineLabel(line)
                            )}
                            {text.split(/(【.】)/).map((part, i) => renderPart(part, i, line))}
                        </div>
                    );
                })}
            {follow && (
                <FollowPanel
                    lineCount={program.split('\n').length - rules}
                    onGoToLine={goToLine}
                    lastLine={lastLine}
                    position={follow.position}
                    record={follow.record}
                    onMove={move}
                />
            )}
        </div>
    );
};

const LessonProgramStub = () => {
    const lesson = useLessonProgram();
    return lesson && <Program key={lesson.id} lesson={lesson} />;
};

export default LessonProgramStub;
