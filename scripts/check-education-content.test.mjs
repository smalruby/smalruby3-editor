// node --test scripts/check-education-content.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

import { findPrivatePaths } from './check-education-content.mjs';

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
