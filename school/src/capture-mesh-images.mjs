// Take the images of the mesh page (school/mesh/images/) from the editor as it is now.
//
//   (cd packages/scratch-gui && npm start)          the dev server at http://localhost:8601
//   node school/src/capture-mesh-images.mjs         write the images
//   node school/src/build.mjs                       rebuild the page (it reads the sizes of the images)
//
// The blocks are put on the workspace through the VM and taken one by one, so they have the real colors
// of the editor (docs/school-setup/README.md "メッシュのページのブロックの絵"). Images are 2x.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../mesh/images');
const URL = process.env.GUI_URL || 'http://localhost:8601/?no_beforeunload=1&locale=ja&tab=ruby';

// In this container the default headless_shell crashes; the full chromium works. It sometimes crashes at start.
const launch = async () => {
    for (let i = 0; ; i++) {
        try {
            return await chromium.launch({
                headless: true,
                channel: 'chromium',
                args: ['--no-sandbox', '--disable-gpu'],
            });
        } catch (e) {
            if (i >= 4) throw e;
        }
    }
};

// Put the blocks on the workspace of the editing target. Runs in the page.
const putBlocks = async () => {
    const vm = window.smalruby.vm;
    await vm.extensionManager.loadExtensionURL('meshV2');
    const stage = vm.runtime.getTargetForStage();
    const msg =
        Object.values(stage.variables).find((v) => v.type === 'broadcast_msg' && v.name === 'メッセージ1') ||
        stage.createVariable('msg-1', 'メッセージ1', 'broadcast_msg') ||
        stage.variables['msg-1'];
    const msgId = msg ? msg.id : 'msg-1';
    const target = vm.editingTarget;
    const blocks = target.blocks;
    const shadow = (id, parent, opcode, fields) => ({
        id,
        opcode,
        parent,
        next: null,
        inputs: {},
        fields,
        shadow: true,
        topLevel: false,
    });
    const top = (id, opcode, x, y, inputs = {}, fields = {}) => ({
        id,
        opcode,
        parent: null,
        next: null,
        inputs,
        fields,
        shadow: false,
        topLevel: true,
        x,
        y,
    });
    const input = (name, id) => ({ [name]: { name, block: id, shadow: id } });
    const broadcastMenu = (id, parent) =>
        shadow(id, parent, 'event_broadcast_menu', {
            BROADCAST_OPTION: { name: 'BROADCAST_OPTION', value: 'メッセージ1', id: msgId, variableType: 'broadcast_msg' },
        });
    const list = [
        top('b-sensor', 'meshV2_getSensorValue', 400, 40, input('NAME', 's-sensor')),
        shadow('s-sensor', 'b-sensor', 'meshV2_menu_variableNames', {
            variableNames: { name: 'variableNames', value: '名前' },
        }),
        top('b-with', 'meshV2_broadcastWithValue', 400, 140, {
            ...input('BROADCAST_INPUT', 's-with-msg'),
            ...input('VALUE', 's-with-val'),
        }),
        broadcastMenu('s-with-msg', 'b-with'),
        shadow('s-with-val', 'b-with', 'text', { TEXT: { name: 'TEXT', value: 'こんにちは' } }),
        top('b-value', 'meshV2_messageValue', 400, 240),
        top('b-send', 'event_broadcast', 400, 340, input('BROADCAST_INPUT', 's-send')),
        broadcastMenu('s-send', 'b-send'),
        top('b-wait', 'event_broadcastandwait', 400, 420, input('BROADCAST_INPUT', 's-wait')),
        broadcastMenu('s-wait', 'b-wait'),
        top('b-recv', 'event_whenbroadcastreceived', 400, 500, {}, {
            BROADCAST_OPTION: { name: 'BROADCAST_OPTION', value: 'メッセージ1', id: msgId, variableType: 'broadcast_msg' },
        }),
    ];
    list.forEach((b) => blocks.createBlock(b));
    vm.emitWorkspaceUpdate();
};

// The union of the boxes of some elements, with a margin
const clipOf = async (page, selectors, margin = 4) => {
    const boxes = [];
    for (const s of selectors) boxes.push(await page.locator(s).boundingBox());
    const x = Math.min(...boxes.map((b) => b.x)) - margin;
    const y = Math.min(...boxes.map((b) => b.y)) - margin;
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + margin;
    const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + margin;
    return { x, y, width: right - x, height: bottom - y };
};

const main = async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await launch();
    try {
        const page = await browser.newPage({ viewport: { width: 1300, height: 800 }, deviceScaleFactor: 2 });
        await page.goto(URL);
        await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 120000 });
        // Back to the code tab (the first tab)
        await page.locator('[role="tab"]').first().click();
        await page.waitForSelector('.blocklyBlockCanvas', { state: 'attached' });
        await page.evaluate(putBlocks);
        await page.waitForSelector('.blocklyWorkspace .blocklyBlockCanvas > g[data-id="b-recv"]');
        // A plain white background behind the blocks
        await page.addStyleTag({ content: '.blocklyMainBackground{fill:#fff!important}' });
        await page.waitForTimeout(500);
        const shots = {
            'sensor-value.png': ['b-sensor'],
            'broadcast-with-value.png': ['b-with'],
            'message-value.png': ['b-value'],
            'event-broadcast.png': ['b-send', 'b-wait', 'b-recv'],
        };
        for (const [file, ids] of Object.entries(shots)) {
            const clip = await clipOf(
                page,
                ids.map((id) => `.blocklyWorkspace .blocklyBlockCanvas > g[data-id="${id}"]`),
            );
            await page.screenshot({ path: path.join(OUT, file), clip });
            console.log(`wrote school/mesh/images/${file}`);
        }
        // The connection window of the mesh (with the field for the domain), opened through the store
        await page.evaluate(() => {
            const all = [document.body, ...document.body.querySelectorAll('*')];
            const el = all.find((e) => Object.keys(e).some((k) => k.startsWith('__reactContainer')));
            const stack = [el[Object.keys(el).find((k) => k.startsWith('__reactContainer'))].stateNode.current];
            const seen = new WeakSet();
            let store = null;
            while (stack.length && !store) {
                const f = stack.pop();
                if (!f || seen.has(f)) continue;
                seen.add(f);
                const p = f.memoizedProps;
                if (p && p.store && typeof p.store.dispatch === 'function') store = p.store;
                if (f.child) stack.push(f.child);
                if (f.sibling) stack.push(f.sibling);
            }
            store.dispatch({ type: 'scratch-gui/connection-modal/setId', extensionId: 'meshV2' });
            store.dispatch({ type: 'scratch-gui/modals/OPEN_MODAL', modal: 'connectionModal' });
        });
        await page.waitForSelector('[data-testid="meshV2-domain-input"]', { timeout: 20000 });
        await page.waitForTimeout(1000);
        const modal = page.locator('.ReactModal__Content').first();
        await modal.screenshot({ path: path.join(OUT, 'domain-modal.png') });
        console.log('wrote school/mesh/images/domain-modal.png');
    } finally {
        await browser.close();
    }
};

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
