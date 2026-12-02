// node --test scripts/check-education-content.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

import { findAssignmentWords, findPrivatePaths, parseGitGrep } from './check-education-content.mjs';

test('exam and grading paths are caught', () => {
    assert.deepEqual(
        findPrivatePaths([
            'exams/2026-2nd-term/README.md',
            'education/exams/x.html',
            'notes/grading-g9/scores.csv',
            'units/d2/exam.md',
            'assignments/src/9年_計測・制御_期末試験.md',
            'docs/定期テスト.md',
        ]),
        [
            'exams/2026-2nd-term/README.md',
            'education/exams/x.html',
            'notes/grading-g9/scores.csv',
            'units/d2/exam.md',
            'assignments/src/9年_計測・制御_期末試験.md',
            'docs/定期テスト.md',
        ],
    );
});

test('the classroom grading feature and other files pass', () => {
    assert.deepEqual(
        findPrivatePaths([
            'packages/scratch-gui/src/lib/classroom-evaluation/grading-ai.js',
            'packages/scratch-gui/test/unit/lib/classroom-evaluation/grading-csv.test.js',
            'docs/classroom/ai-evaluation-guide.md',
            'assignments/jhs-tech-d3-control-01-intro/worksheet.pdf',
            'docs/examples/README.md',
            'example.md',
        ]),
        [],
    );
});

test('forbidden words under assignments/ are caught', () => {
    const lines = [
        { file: 'assignments/src/d2/worksheet.html', line: 3, text: '見本は programs/p3.sb3' },
        { file: 'assignments/src/d2/worksheet.html', line: 9, text: 'このページは期末試験に出る' },
        { file: 'assignments/src/d3/README.md', line: 1, text: '教科書（東京書籍）' },
    ];
    assert.deepEqual(findAssignmentWords(lines), [
        { file: 'assignments/src/d2/worksheet.html', line: 3, word: 'programs/' },
        { file: 'assignments/src/d2/worksheet.html', line: 9, word: '期末試験' },
        { file: 'assignments/src/d3/README.md', line: 1, word: '東京書籍' },
    ]);
});

test('the same words outside assignments/ pass', () => {
    const lines = [{ file: 'docs/lessons/README.md', line: 1, text: 'sample.sb3 を開く' }];
    assert.deepEqual(findAssignmentWords(lines), []);
});

test('git grep output is parsed', () => {
    assert.deepEqual(parseGitGrep('a/b.html\u00002\u0000x programs/ y\n'), [
        { file: 'a/b.html', line: 2, text: 'x programs/ y' },
    ]);
});
