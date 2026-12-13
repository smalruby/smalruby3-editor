/**
 * Integration test of ［スターターから説明を作る］ on the assignment's ［説明］ tab (#2517).
 *
 * Teacher: open an assignment → the AI button cannot be pressed without a starter →
 * 「今開いているプロジェクトを使う」 → press → the starter is sent as text with no works
 * (`describe`) → the draft is put into page 1 with 「AI の案です…」 → with text in page 1
 * the next press asks first, and ［やめる］ keeps the page.
 *
 * The classroom API is not used: `window.fetch` is replaced with a stub for the
 * classroom paths (like smalruby-lessons-classroom-assignment.test.js). The teacher
 * menu is only rendered when the build has CLASSROOM_API_ENDPOINT (CI builds with a dummy one).
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, loadUri } = seleniumHelper;

const uri = `${path.resolve(__dirname, '../../build/index.html')}?no_beforeunload=1&devlogin=stub-token`;

const DRAFT = '旗を押すと、ねこが 10 歩動きます。動く歩数を変えてみよう。';

let driver;

const byTestId = (testId) => `[data-testid="${testId}"]`;

const waitForTestId = (testId, message, timeout = 10000) =>
    driver.wait(
        async () => (await driver.findElements({ css: byTestId(testId) }))[0],
        timeout,
        message || `${testId} did not appear`,
    );

const clickByTestId = (testId) => driver.executeScript(`document.querySelector('${byTestId(testId)}').click();`);

const countByTestId = (testId) =>
    driver.executeScript(`return document.querySelectorAll('${byTestId(testId)}').length;`);

const isDisabled = (testId) => driver.executeScript(`return document.querySelector('${byTestId(testId)}').disabled;`);

const pageText = () =>
    driver.executeScript(`return document.querySelector('${byTestId('classroom-assignment-page-text-0')}').value;`);

const waitForVm = () =>
    driver.wait(
        () => driver.executeScript('return Boolean(window.smalruby && window.smalruby.vm);'),
        20000,
        'window.smalruby.vm did not become available',
    );

// Replace fetch for the classroom API paths. Every call (and its body) is kept in
// window.__classroomCalls.
const installClassroomStub = (draft) =>
    driver.executeScript(
        `
        const draft = arguments[0];
        const day = 24 * 60 * 60 * 1000;
        const iso = ms => new Date(ms).toISOString();
        const classroom = {
            classroomId: 'c1', className: '技術', assignmentName: '01_うごかす', joinCode: 'abc234',
            studentCount: 5, googleClassroomCourseId: null, coTeacherEmails: [], groupId: 'g1', topic: null,
            hasAssignment: true, hasLesson: false, status: 'active', role: 'owner',
            createdAt: iso(Date.now() - 10 * day), expiresAt: iso(Date.now() + 80 * day),
            sortDate: iso(Date.now() - 2 * day), meshGroupLimit: 6
        };
        const routes = [
            [/\\/notifications/, () => ({notifications: [], unreadCount: 0})],
            [/\\/kick-requests/, () => ({requests: []})],
            [/\\/classroom-groups\\/migrate$/, () => ({migrated: 0})],
            [/\\/classroom-groups$/, () => ({groups: [{groupId: 'g1', name: '技術', year: 2026, section: '2年1組',
                status: 'active', schemaVersion: 2, topics: []}]})],
            [/\\/teacher\\/evaluation-quota$/, () => ({quota: {used: 0, limit: 100, resetsAt: null}})],
            [/\\/evaluate$/, () => ({mode: 'describe', description: draft, quota: {used: 1, limit: 100}})],
            [/\\/assignment$/, () => ({assignment: {pages: [{text: ''}]}})],
            [/\\/members$/, () => ({members: []})],
            [/\\/submissions$/, () => ({submissions: []})],
            [/\\/classrooms\\/c1$/, () => classroom],
            [/\\/classrooms(\\?.*)?$/, () => ({classrooms: [classroom]})]
        ];
        window.__classroomCalls = [];
        const original = window.__originalFetch || window.fetch;
        window.__originalFetch = original;
        window.fetch = (url, options) => {
            const href = String(url && url.url ? url.url : url);
            const route = routes.find(([re]) => re.test(href.split('#')[0]));
            if (!route) return original(url, options);
            const method = (options && options.method) || 'GET';
            window.__classroomCalls.push({
                call: method + ' ' + href.replace(/^https?:\\/\\/[^/]+/, ''),
                body: options && options.body ? JSON.parse(options.body) : null
            });
            return Promise.resolve(new Response(JSON.stringify(route[1]()), {
                status: 200,
                headers: {'Content-Type': 'application/json'}
            }));
        };
        `,
        draft,
    );

// The open project gets one script, so the starter has something to describe.
const addScriptToOpenProject = () =>
    driver.executeScript(`
        const target = window.smalruby.vm.editingTarget;
        target.blocks.createBlock({
            id: 'starter-hat', opcode: 'event_whenflagclicked', next: null, parent: null,
            topLevel: true, shadow: false, inputs: {}, fields: {}, x: 0, y: 0
        });`);

const openDescriptionTab = async () => {
    await waitForTestId('classroom-teacher-menu-button', 'the teacher menu did not appear', 15000);
    await clickByTestId('classroom-teacher-menu-button');
    await waitForTestId('classroom-teacher-menu-class-list');
    await clickByTestId('classroom-teacher-menu-class-list');
    await waitForTestId('classroom-class-open-g1', 'the class card did not appear', 15000);
    await clickByTestId('classroom-class-open-g1');
    await waitForTestId('classroom-board-tab-classwork', 'the class screen did not appear', 15000);
    await clickByTestId('classroom-board-tab-classwork');
    await waitForTestId('classroom-board-row-toggle-c1');
    await clickByTestId('classroom-board-row-toggle-c1');
    await waitForTestId('classroom-board-open-c1');
    await clickByTestId('classroom-board-open-c1');
    await waitForTestId('classroom-tab-description', 'the assignment detail did not appear', 15000);
    await clickByTestId('classroom-tab-description');
    await waitForTestId('classroom-assignment-describe-starter');
};

describe('Assignment description drafted from the starter (#2517)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('teacher: the AI drafts page 1 from the starter, and asks before replacing text', async () => {
        await loadUri(uri);
        await waitForVm();
        await installClassroomStub(DRAFT);
        await addScriptToOpenProject();
        await openDescriptionTab();

        // No starter yet: the button cannot be pressed and says why.
        expect(await isDisabled('classroom-assignment-describe-starter')).toBe(true);
        expect(await countByTestId('classroom-assignment-describe-starter-reason')).toBe(1);

        // The open project as the starter: the button can be pressed.
        await clickByTestId('classroom-assignment-starter-current');
        await driver.wait(
            async () => !(await isDisabled('classroom-assignment-describe-starter')),
            10000,
            'the AI button did not become pressable',
        );
        expect(await countByTestId('classroom-assignment-describe-starter-reason')).toBe(0);

        // Press: the draft goes into the empty page 1.
        await clickByTestId('classroom-assignment-describe-starter');
        await waitForTestId('classroom-assignment-describe-starter-drafted', 'the draft note did not appear', 15000);
        expect(await pageText()).toBe(DRAFT);
        const evaluates = await driver.executeScript(
            `return window.__classroomCalls.filter(c => c.call.startsWith('POST /classrooms/c1/evaluate'));`,
        );
        expect(evaluates).toHaveLength(1);
        expect(evaluates[0].body.mode).toBe('describe');
        expect(evaluates[0].body.submissions).toEqual([]);
        expect(evaluates[0].body.starterPseudocode).toBeTruthy();
        // Not saved by itself.
        const puts = await driver.executeScript(
            `return window.__classroomCalls.filter(c => c.call.startsWith('PUT /classrooms/c1/assignment'));`,
        );
        expect(puts).toHaveLength(0);

        // Page 1 has text now: the next press asks first, and［やめる］keeps it.
        await clickByTestId('classroom-assignment-describe-starter');
        await waitForTestId('classroom-assignment-describe-starter-confirm');
        await clickByTestId('classroom-assignment-describe-starter-cancel');
        await driver.wait(
            async () => (await countByTestId('classroom-assignment-describe-starter-confirm')) === 0,
            5000,
            'the question did not close',
        );
        expect(await pageText()).toBe(DRAFT);
        const after = await driver.executeScript(
            `return window.__classroomCalls.filter(c => c.call.startsWith('POST /classrooms/c1/evaluate')).length;`,
        );
        expect(after).toBe(1);
    });
});
