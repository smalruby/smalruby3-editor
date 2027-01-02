import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, findByXpath, getDriver, loadUri } = seleniumHelper;
const { fillInRubyProgram } = new RubyHelper(seleniumHelper);

const uri = path.resolve(__dirname, '../../build/index.html');

let driver;

// Many steps in the browser for each test
jest.setTimeout(60000);

// The blocks workspace, found through the React fiber of the Blocks container (as in
// dncl-leave-untouched.test.js), the block that the test put, and what the VM and the workspace have of it.
// The menu is changed by `setValue` of the field, the same as a click on an item of the menu does; one test
// clicks the menu itself.
const PAGE_SCRIPT = `
    if (!window.methodBlockTest) {
        const root = document.querySelector('[class*="index_app"]');
        const key = Object.keys(root).find(k => k.startsWith('__reactContainer'));
        let ws = null;
        const walk = (fiber) => {
            for (let one = fiber; one && !ws; one = one.sibling) {
                const inst = one.stateNode;
                if (inst && inst.workspace && inst.flyoutWorkspace) ws = inst.workspace;
                walk(one.child);
            }
        };
        walk(root[key].stateNode.current);
        const errors = [];
        window.addEventListener('error', e => errors.push(e.message));
        const vmBlocks = () => window.smalruby.vm.editingTarget.blocks;
        const put = (type) => {
            const source = ws.getFlyout().getWorkspace().getAllBlocks(false).find(b => b.type === type);
            const block = ws.getFlyout().createBlock(source);
            // Out of the palette, which would take the clicks
            block.moveBy(400, 0);
            return block;
        };
        // The text of a shadow block, and the number of one for numbers: '3' and 3
        const textOf = (block) => (block.type === 'text' ? block.getFieldValue('TEXT') : Number(block.getFieldValue('NUM')));
        const vmTextOf = (block) => (block.opcode === 'text' ? block.fields.TEXT.value : Number(block.fields.NUM.value));
        const read = (id) => {
            const block = ws.getBlockById(id);
            const inVm = vmBlocks().getBlock(id);
            const shown = {};
            for (const input of block.inputList) {
                if (!input.connection) continue;
                const target = input.connection.targetBlock();
                shown[input.name] = target.isShadow() ? textOf(target) : target.type;
            }
            const vmInputs = {};
            for (const [name, input] of Object.entries(inVm.inputs)) {
                const target = vmBlocks().getBlock(input.block);
                vmInputs[name] = target && target.shadow ? vmTextOf(target) : target && target.opcode;
            }
            const vmFields = {};
            for (const [name, field] of Object.entries(inVm.fields)) vmFields[name] = field.value;
            return {
                shown,
                method: block.getFieldValue('METHOD'),
                receiverField: block.getFieldValue('RECEIVER'),
                vmInputs,
                vmFields,
                errors: errors.slice(),
            };
        };
        // The words of the block in the workspace, without its inputs and menus
        const words = (block) => block.inputList
            .flatMap(input => input.fieldRow)
            .filter(field => !field.name && typeof field.getValue() === 'string' && !field.getValue().startsWith('data:'))
            .map(field => field.getText().trim())
            .filter(text => text);
        window.methodBlockTest = { ws, put, read, words };
    }
    const { ws, put, read, words } = window.methodBlockTest;
`;

const inPage = async (script, ...args) => {
    const result = await driver.executeScript(`${PAGE_SCRIPT} ${script}`, ...args);
    // The events of the workspace reach the VM about one frame later
    await driver.sleep(200);
    return result;
};

const put = (type) => inPage('return put(arguments[0]).id;', type);
const read = (id) => driver.executeScript(`${PAGE_SCRIPT} return read(arguments[0]);`, id);
const choose = (id, method) =>
    inPage("ws.getBlockById(arguments[0]).getField('METHOD').setValue(arguments[1]);", id, method);
const type = (id, input, text) =>
    inPage(
        "ws.getBlockById(arguments[0]).getInputTargetBlock(arguments[1]).setFieldValue(arguments[2], 'TEXT');",
        id,
        input,
        text,
    );
const undo = () => inPage('ws.undo(false);');
const redo = () => inPage('ws.undo(true);');
const currentRuby = async () => {
    await clickText('Ruby', '*[@role="tab"]');
    await driver.sleep(1000);
    return driver.executeScript('return window.monacoEditor.getValue();');
};

// What the workspace shows and what the VM has are the same
const expectBlock = async (id, method, inputs) => {
    expect(await read(id)).toEqual({
        shown: inputs,
        method,
        receiverField: null,
        vmInputs: inputs,
        vmFields: { METHOD: method },
        errors: [],
    });
};

const STRING = 'smalrubyRuby_stringMethod';
const ARRAY = 'smalrubyRuby_arrayMethod';

describe('Choosing a method in the menu of the String and Array blocks (issue #5346)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    beforeEach(async () => {
        await loadUri(`${uri}?ruby_version=2&no_beforeunload=1`);
        await clickText('Ruby', '*[@role="tab"]');
        // A program that needs the extension, to have its blocks in the palette
        await fillInRubyProgram('when_flag_clicked do\n  @r = "ab".upcase\nend\n');
        await clickText('Code', '*[@role="tab"]');
        await driver.wait(
            () =>
                driver.executeScript(
                    `${PAGE_SCRIPT} return ws.getFlyout().getWorkspace().getAllBlocks(false)
                        .some(b => b.type === arguments[0]);`,
                    STRING,
                ),
            10000,
        );
        await driver.sleep(500);
    });

    test('every method of String can be chosen, and the inputs are those of the method', async () => {
        const id = await put(STRING);
        await type(id, 'RECEIVER', 'typed');

        await choose(id, 'delete');
        await expectBlock(id, 'delete', { RECEIVER: 'typed', ARG1: 'l' });
        await choose(id, 'gsub');
        await expectBlock(id, 'gsub', { RECEIVER: 'typed', ARG1: 'l', ARG2: 'r' });
        await type(id, 'ARG1', 'x');
        await choose(id, 'split');
        await expectBlock(id, 'split', { RECEIVER: 'typed', ARG1: 'x' });
        await choose(id, 'gsub!');
        await expectBlock(id, 'gsub!', { RECEIVER: 'typed', ARG1: 'x', ARG2: 'r' });
        // Drawn again from the blocks of the VM, as when the sprite is changed
        await inPage('window.smalruby.vm.emitWorkspaceUpdate();');
        await expectBlock(id, 'gsub!', { RECEIVER: 'typed', ARG1: 'x', ARG2: 'r' });
        await choose(id, 'delete!');
        await expectBlock(id, 'delete!', { RECEIVER: 'typed', ARG1: 'x' });
        await choose(id, 'upcase');
        await expectBlock(id, 'upcase', { RECEIVER: 'typed' });
        await choose(id, '*');
        await expectBlock(id, '*', { RECEIVER: 'typed', ARG1: 3 });
        // An input for a number becomes one for a text, to be able to type letters
        await choose(id, 'delete');
        await expectBlock(id, 'delete', { RECEIVER: 'typed', ARG1: '3' });
        await type(id, 'ARG1', 'x');
        await choose(id, '*');
        await expectBlock(id, '*', { RECEIVER: 'typed', ARG1: 3 });
        await choose(id, 'reverse!');
        await expectBlock(id, 'reverse!', { RECEIVER: 'typed' });
    });

    test('every method of Array can be chosen, and the inputs are those of the method', async () => {
        const id = await put(ARRAY);
        await choose(id, 'join');
        await expectBlock(id, 'join', { RECEIVER: 'list', ARG1: '' });
        await choose(id, '[]');
        await expectBlock(id, '[]', { RECEIVER: 'list', ARG1: 0 });
        await undo();
        await expectBlock(id, 'join', { RECEIVER: 'list', ARG1: '' });
        await redo();
        await expectBlock(id, '[]', { RECEIVER: 'list', ARG1: 0 });
        await choose(id, 'max');
        await expectBlock(id, 'max', { RECEIVER: 'list' });
        await choose(id, '[]');
        await expectBlock(id, '[]', { RECEIVER: 'list', ARG1: 0 });
        expect(await currentRuby()).toContain('[0]');
    });

    test('undo and redo bring back the method, the inputs and the typed texts', async () => {
        const id = await put(STRING);
        await choose(id, 'upcase');
        await choose(id, 'split');
        await type(id, 'ARG1', ';');
        await choose(id, 'reverse!');
        await expectBlock(id, 'reverse!', { RECEIVER: 'hello' });

        await undo();
        await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ';' });
        await undo();
        await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ':' });
        await undo();
        await expectBlock(id, 'upcase', { RECEIVER: 'hello' });
        await undo();
        await expectBlock(id, 'reverse', { RECEIVER: 'hello' });

        await redo();
        await expectBlock(id, 'upcase', { RECEIVER: 'hello' });
        await redo();
        await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ':' });
        await redo();
        await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ';' });
        await redo();
        await expectBlock(id, 'reverse!', { RECEIVER: 'hello' });
    });

    test('undo brings back a number of the Ruby as a number', async () => {
        await clickText('Ruby', '*[@role="tab"]');
        await fillInRubyProgram('when_flag_clicked do\n  @r = "8:9".split(":")[1]\n  @s = "ab" * 3\nend\n');
        await clickText('Code', '*[@role="tab"]');
        const find = `const found = ws.getAllBlocks(false).find(b =>
            b.type === arguments[0] && b.getFieldValue('METHOD') === arguments[1]); return found && found.id;`;
        await driver.wait(() => driver.executeScript(`${PAGE_SCRIPT} ${find}`, ARRAY, '[]'), 10000);
        await driver.sleep(500);
        const ruby = await driver.executeScript('return window.monacoEditor.getValue();');
        const index = await inPage(find, ARRAY, '[]');
        const times = await inPage(find, STRING, '*');

        await choose(index, 'max');
        await choose(times, 'reverse');
        await undo();
        await expectBlock(times, '*', { RECEIVER: 'ab', ARG1: 3 });
        await undo();
        await expectBlock(index, '[]', { RECEIVER: 'smalrubyRuby_returnValue', ARG1: 1 });
        expect(await currentRuby()).toBe(ruby);
    });

    test('undo of typing works after the block is deleted and brought back', async () => {
        const id = await put(STRING);
        await choose(id, 'split');
        await type(id, 'ARG1', ';');
        await choose(id, 'reverse');
        await inPage('ws.getBlockById(arguments[0]).checkAndDelete();', id);
        await undo();
        await expectBlock(id, 'reverse', { RECEIVER: 'hello' });
        await undo();
        await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ';' });
        await undo();
        await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ':' });
    });

    test('blocks connected to it stay, and a block in an input that goes away is left on the workspace', async () => {
        const id = await put(STRING);
        const ids = await inPage(
            `const block = ws.getBlockById(arguments[0]);
            const above = put('smalrubyRuby_arrayMethod');
            const below = put('smalrubyRuby_arrayMethod');
            const inReceiver = ws.newBlock('operator_join');
            const inArgument = ws.newBlock('operator_length');
            for (const one of [inReceiver, inArgument]) { one.initSvg(); one.render(); }
            above.nextConnection.connect(block.previousConnection);
            block.nextConnection.connect(below.previousConnection);
            block.getInput('RECEIVER').connection.connect(inReceiver.outputConnection);
            return { above: above.id, below: below.id, inArgument: inArgument.id };`,
            id,
        );
        const neighbors = () =>
            inPage(
                `const block = ws.getBlockById(arguments[0]);
                const inVm = window.smalruby.vm.editingTarget.blocks.getBlock(arguments[0]);
                return [block.getPreviousBlock().id, block.getNextBlock().id, inVm.parent, inVm.next];`,
                id,
            );
        const connected = [ids.above, ids.below, ids.above, ids.below];

        await choose(id, 'split');
        await expectBlock(id, 'split', { RECEIVER: 'operator_join', ARG1: ':' });
        expect(await neighbors()).toEqual(connected);

        await inPage(
            `ws.getBlockById(arguments[0]).getInput('ARG1').connection
                .connect(ws.getBlockById(arguments[1]).outputConnection);`,
            id,
            ids.inArgument,
        );
        await choose(id, 'gsub!');
        await expectBlock(id, 'gsub!', { RECEIVER: 'operator_join', ARG1: 'operator_length', ARG2: 'r' });
        await choose(id, 'reverse');
        await expectBlock(id, 'reverse', { RECEIVER: 'operator_join' });
        expect(await neighbors()).toEqual(connected);
        const argumentParent = `return [ws.getBlockById(arguments[0]).getParent(),
            window.smalruby.vm.editingTarget.blocks.getBlock(arguments[0]).parent];`;
        expect(await inPage(argumentParent, ids.inArgument)).toEqual([null, null]);

        await undo();
        await expectBlock(id, 'gsub!', { RECEIVER: 'operator_join', ARG1: 'operator_length', ARG2: 'r' });
        await redo();
        await expectBlock(id, 'reverse', { RECEIVER: 'operator_join' });
        await undo();
        await expectBlock(id, 'gsub!', { RECEIVER: 'operator_join', ARG1: 'operator_length', ARG2: 'r' });

        // Taking the blocks out shows the texts under them again
        await inPage("ws.getBlockById(arguments[0]).getInputTargetBlock('RECEIVER').unplug();", id);
        await inPage('ws.getBlockById(arguments[0]).unplug();', ids.inArgument);
        await expectBlock(id, 'gsub!', { RECEIVER: 'hello', ARG1: ':', ARG2: 'r' });
        expect(await neighbors()).toEqual(connected);
    });

    test('a block with the menu of variables changes to a method that takes a text, and back by undo', async () => {
        await clickText('Ruby', '*[@role="tab"]');
        await fillInRubyProgram('when_flag_clicked do\n  @a = "x"\n  @r = "ab"\n  @r.reverse!\nend\n');
        await clickText('Code', '*[@role="tab"]');
        const find = `const found = ws.getAllBlocks(false).find(b => b.type === arguments[0]); return found && found.id;`;
        await driver.wait(() => driver.executeScript(`${PAGE_SCRIPT} ${find}`, STRING), 10000);
        await driver.sleep(500);
        const id = await inPage(find, STRING);
        const before = await read(id);
        expect(before).toMatchObject({
            shown: {},
            receiverField: 'r',
            vmFields: { METHOD: 'reverse!', RECEIVER: 'r' },
        });

        await choose(id, 'gsub!');
        expect(await read(id)).toMatchObject({
            shown: { ARG1: 'l', ARG2: 'r' },
            receiverField: 'r',
            vmInputs: { ARG1: 'l', ARG2: 'r' },
            vmFields: { METHOD: 'gsub!', RECEIVER: 'r' },
            errors: [],
        });
        await choose(id, 'upcase');
        await expectBlock(id, 'upcase', { RECEIVER: 'hello' });
        await undo();
        await undo();
        expect(await read(id)).toEqual(before);
    });

    test('clicking the menu changes the method, and the Ruby has its arguments', async () => {
        const id = await put(STRING);
        const clickMenu = async (method) => {
            const field = await driver.executeScript(
                `${PAGE_SCRIPT} return ws.getBlockById(arguments[0]).getField('METHOD').getSvgRoot();`,
                id,
            );
            await driver.actions().move({ origin: field }).click().perform();
            const item = await findByXpath(
                `//*[contains(@class, "blocklyDropDownDiv")]//*[contains(@class, "blocklyMenuItemContent") and normalize-space()="${method}"]`,
            );
            await item.click();
            await driver.sleep(300);
        };
        await clickMenu('split');
        await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ':' });
        await clickMenu('gsub');
        await expectBlock(id, 'gsub', { RECEIVER: 'hello', ARG1: ':', ARG2: 'r' });
        expect(await currentRuby()).toContain('"hello".gsub(":", "r")');

        await clickText('Code', '*[@role="tab"]');
        await driver.sleep(500);
        await clickMenu('upcase');
        await expectBlock(id, 'upcase', { RECEIVER: 'hello' });
        const ruby = await currentRuby();
        expect(ruby).toContain('"hello".upcase');
        expect(ruby).not.toContain('upcase(');
    });

    test('the name of the block is the one of the palette, also after a choice and for the Ruby (issue #5359)', async () => {
        const nameInPalette = () =>
            inPage(
                `return words(ws.getFlyout().getWorkspace().getAllBlocks(false).find(b => b.type === arguments[0]))[0];`,
                STRING,
            );
        const names = () =>
            inPage(
                `return ws.getAllBlocks(false).filter(b => b.type === arguments[0]).map(b => words(b)[0]);`,
                STRING,
            );
        const setLocale = async (locale) => {
            await driver.executeAsyncScript(
                `const [locale, done] = arguments;
                const store = document.querySelector('[class*="index_app"]');
                const key = Object.keys(store).find(k => k.startsWith('__reactContainer'));
                let found = null;
                const walk = (fiber) => {
                    for (let one = fiber; one && !found; one = one.sibling) {
                        const props = one.memoizedProps;
                        if (props && props.store && props.store.dispatch) found = props.store;
                        walk(one.child);
                    }
                };
                walk(store[key].stateNode.current);
                found.dispatch({ type: 'scratch-gui/locales/SELECT_LOCALE', locale });
                // The page is made again in the other language, with another workspace
                delete window.methodBlockTest;
                setTimeout(done, 1500);`,
                locale,
            );
        };

        const id = await put(STRING);
        for (const [locale, name] of [
            ['ja', '文字列'],
            ['ja-Hira', 'もじれつ'],
            ['en', 'String'],
            ['ja', '文字列'],
        ]) {
            await setLocale(locale);
            expect(await nameInPalette()).toBe(name);
            // The block of the Ruby, and the one from the palette
            expect(await names()).toEqual([name, name]);
            await choose(id, 'split');
            expect(await names()).toEqual([name, name]);
            await choose(id, 'reverse');
            await undo();
            await expectBlock(id, 'split', { RECEIVER: 'hello', ARG1: ':' });
            expect(await names()).toEqual([name, name]);
        }
    });
});
