import fs from 'fs';
import path from 'path';
import { STORAGE_PREFIX } from '../../../src/containers/use-overall-grade-settings.js';
import { TEACHER_NOTIFICATIONS_STORAGE_KEY as HOOK_NOTIFICATIONS_KEY } from '../../../src/containers/use-teacher-notifications.js';
import { POSITION_STORAGE_KEY } from '../../../src/lib/classroom-teacher-panel.js';
import {
    OVERALL_GRADE_STORAGE_PREFIX,
    TEACHER_NOTIFICATIONS_STORAGE_KEY,
    TEACHER_PANEL_POSITION_STORAGE_KEY,
} from '../../../src/lib/classroom-teacher-storage-keys.js';

const REDUCER_PATH = path.resolve(__dirname, '../../../src/reducers/textbook-layout.js');

describe('classroom-teacher-storage-keys', () => {
    test('keeps the keys the devices already hold', () => {
        expect(OVERALL_GRADE_STORAGE_PREFIX).toBe('smalruby:classroomOverallGrade:');
        expect(TEACHER_NOTIFICATIONS_STORAGE_KEY).toBe('smalruby:classroomNotifications');
        expect(TEACHER_PANEL_POSITION_STORAGE_KEY).toBe('smalruby:classroomTeacherPanelPosition');
    });

    test('the hooks and the panel read the same keys', () => {
        expect(STORAGE_PREFIX).toBe(OVERALL_GRADE_STORAGE_PREFIX);
        expect(HOOK_NOTIFICATIONS_KEY).toBe(TEACHER_NOTIFICATIONS_STORAGE_KEY);
        expect(POSITION_STORAGE_KEY).toBe(TEACHER_PANEL_POSITION_STORAGE_KEY);
    });

    test('the textbook-layout reducer does not import hooks or modules that read UI parts', () => {
        const source = fs.readFileSync(REDUCER_PATH, 'utf8');
        const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
        expect(imports.filter((p) => p.includes('/containers/') || p.includes('/components/'))).toEqual([]);
        expect(imports).not.toContain('../lib/classroom-teacher-panel.js');
    });
});
