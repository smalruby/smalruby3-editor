const tap = require('tap');
const path = require('path');
const readFileToBuffer = require('../fixtures/readProjectFile').readFileToBuffer;
const makeTestStorage = require('../fixtures/make-test-storage');
const VirtualMachine = require('../../src/virtual-machine');

let vm;
let projectChanged;
let blockContainer;

tap.beforeEach(() => {
    const projectUri = path.resolve(__dirname, '../fixtures/default.sb2');
    const project = readFileToBuffer(projectUri);

    vm = new VirtualMachine();

    vm.runtime.addListener('PROJECT_CHANGED', () => {
        projectChanged = true;
    });

    vm.attachStorage(makeTestStorage());
    return vm.loadProject(project).then(() => {
        blockContainer = vm.editingTarget.blocks;

        // Add mock blocks to use for tests
        blockContainer.createBlock({
            id: 'a parent block',
            opcode: 'my_testParentBlock',
            fields: {},
            inputs: {}
        });


        blockContainer.createBlock({
            id: 'a new block',
            opcode: 'my_testBlock',
            topLevel: true,
            x: -10,
            y: 35,
            fields: {
                A_FIELD: {
                    name: 'A_FIELD',
                    value: 10
                }
            },
            inputs: {},
            parent: 'a block'
        });

        // Reset project changes from new blocks
        projectChanged = false;

    });
});

const test = tap.test;

test('Creating a block should emit a project changed event', t => {
    blockContainer.createBlock({
        id: 'another block',
        opcode: 'my_testBlock',
        topLevel: true
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Deleting a block should emit a project changed event', t => {
    blockContainer.deleteBlock('a new block');

    t.equal(projectChanged, true);
    t.end();
});

test('Changing a block should emit a project changed event', t => {
    blockContainer.changeBlock({
        element: 'field',
        id: 'a new block',
        name: 'A_FIELD',
        value: 300
    });

    t.equal(projectChanged, true);
    projectChanged = false;

    blockContainer.changeBlock({
        element: 'checkbox',
        id: 'a new block',
        value: true
    });

    t.equal(projectChanged, true);
    projectChanged = false;

    blockContainer.changeBlock({
        element: 'mutation',
        id: 'a new block',
        value: '<mutation></mutation>'
    });

    t.equal(projectChanged, true);

    t.end();
});

test('Intermediate field change should not emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'block_field_intermediate_change',
        blockId: 'a new block',
        name: 'A_FIELD',
        oldValue: 10,
        newValue: 20
    });

    t.equal(projectChanged, false);
    t.end();
});

test('Moving a block to a new position should emit a project changed event', t => {
    blockContainer.moveBlock({
        id: 'a new block',
        newCoordinate: {
            x: -40,
            y: 350
        }
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Connecting a block to a new parent should emit a project changed event', t => {
    blockContainer.createBlock({
        id: 'another block',
        opcode: 'my_testBlock'
    });

    projectChanged = false;

    blockContainer.moveBlock({
        id: 'a new block',
        newParent: 'another block'
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Disconnecting a block from another should emit a project changed event', t => {
    blockContainer.moveBlock({
        id: 'a new block',
        oldParent: 'a parent block'
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Creating a local variable should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'var_create',
        varId: 'a new variable',
        varName: 'foo',
        varType: '',
        isLocal: true,
        isCloud: false
    });

    t.equal(projectChanged, true);

    projectChanged = false;

    // Creating the same variable twice should not emit a project changed event
    blockContainer.blocklyListen({
        type: 'var_create',
        varId: 'a new variable',
        varName: 'foo',
        varType: '',
        isLocal: true,
        isCloud: false
    });

    t.equal(projectChanged, false);

    t.end();
});

test('Creating a global variable should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'var_create',
        varId: 'a new variable',
        varName: 'foo',
        varType: '',
        isLocal: false,
        isCloud: false
    });

    t.equal(projectChanged, true);

    projectChanged = false;

    // Creating the same variable twice should not emit a project changed event
    blockContainer.blocklyListen({
        type: 'var_create',
        varId: 'a new variable',
        varName: 'foo',
        varType: '',
        isLocal: false,
        isCloud: false
    });

    t.equal(projectChanged, false);

    t.end();
});

test('Renaming a variable should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'var_create',
        varId: 'a new variable',
        varName: 'foo',
        varType: '',
        isLocal: false,
        isCloud: false
    });

    projectChanged = false;

    blockContainer.blocklyListen({
        type: 'var_rename',
        varId: 'a new variable',
        oldName: 'foo',
        newName: 'bar'
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Deleting a variable should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'var_create',
        varId: 'a new variable',
        varName: 'foo',
        varType: '',
        isLocal: false,
        isCloud: false
    });

    projectChanged = false;

    blockContainer.blocklyListen({
        type: 'var_delete',
        varId: 'a new variable',
        varName: 'foo',
        varType: '',
        isLocal: false,
        isCloud: false
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Creating a block comment should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_create',
        blockId: 'a new block',
        commentId: 'a new comment',
        json: {
            x: -40,
            y: 27,
            height: 250,
            width: 400
        },
        minimized: false,
        text: 'comment'
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Creating a workspace comment should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_create',
        blockId: null,
        commentId: 'a new comment',
        json: {
            x: -40,
            y: 27,
            height: 250,
            width: 400
        },
        minimized: false,
        text: 'comment'
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Changing a comment should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_create',
        blockId: null,
        commentId: 'a new comment',
        json: {
            x: -40,
            y: 27,
            height: 250,
            width: 400
        },
        minimized: false,
        text: 'comment'
    });

    projectChanged = false;

    blockContainer.blocklyListen({
        type: 'comment_change',
        blockId: null,
        commentId: 'a new comment',
        newContents_: {
            minimized: true
        },
        oldContents_: {
            minimized: false
        }
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Attempting to change a comment that does not exist should not emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_change',
        blockId: null,
        commentId: 'a new comment',
        newContents_: {
            minimized: true
        },
        oldContents_: {
            minimized: false
        }
    });

    t.equal(projectChanged, false);
    t.end();
});

test('Deleting a block comment should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_create',
        blockId: 'a new block',
        commentId: 'a new comment',
        json: {
            x: -40,
            y: 27,
            height: 250,
            width: 400
        },
        minimized: false,
        text: 'comment'
    });

    projectChanged = false;

    blockContainer.blocklyListen({
        type: 'comment_delete',
        blockId: 'a new block',
        commentId: 'a new comment',
        height: 250,
        width: 400,
        xy: {
            x: -40,
            y: 27
        },
        minimized: false,
        text: 'comment'
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Deleting a workspace comment should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_create',
        blockId: null,
        commentId: 'a new comment',
        json: {
            x: -40,
            y: 27,
            height: 250,
            width: 400
        },
        minimized: false,
        text: 'comment'
    });

    projectChanged = false;

    blockContainer.blocklyListen({
        type: 'comment_delete',
        blockId: null,
        commentId: 'a new comment',
        height: 250,
        width: 400,
        xy: {
            x: -40,
            y: 27
        },
        minimized: false,
        text: 'comment'
    });

    t.equal(projectChanged, true);
    t.end();
});

test('Deleting a comment that does not exist should not emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_delete',
        blockId: null,
        commentId: 'a new comment',
        height: 250,
        width: 400,
        xy: {
            x: -40,
            y: 27
        },
        minimized: false,
        text: 'comment'
    });

    t.equal(projectChanged, false);
    t.end();
});

test('Moving a comment should emit a project changed event', t => {
    blockContainer.blocklyListen({
        type: 'comment_create',
        blockId: null,
        commentId: 'a new comment',
        json: {
            x: -40,
            y: 27,
            height: 250,
            width: 400
        },
        minimized: false,
        text: 'comment'
    });

    projectChanged = false;

    blockContainer.blocklyListen({
        type: 'comment_move',
        blockId: null,
        commentId: 'a new comment',
        oldCoordinate_: {
            x: -40,
            y: 27
        },
        newCoordinate_: {
            x: -35,
            y: 50
        }
    });

    t.equal(projectChanged, true);
    t.end();
});

// === Smalruby: Start of unchanged comment events ===
// scratch-blocks redraws block comments on every workspaceUpdate (switching sprites, coming
// back to the Code tab) and fires comment_move / comment_collapse with the values the VM
// already has. They must not mark the project as changed (smalruby3-editor #3832).
const createTestComment = () => {
    blockContainer.blocklyListen({
        type: 'comment_create',
        blockId: null,
        commentId: 'a new comment',
        json: {
            x: -40,
            y: 27,
            height: 250,
            width: 400
        },
        minimized: false,
        text: 'comment'
    });
    projectChanged = false;
};

test('Moving a comment to where it already is should not emit a project changed event', t => {
    createTestComment();
    blockContainer.blocklyListen({
        type: 'block_comment_move',
        blockId: null,
        commentId: 'a new comment',
        oldCoordinate_: {x: 10, y: 10},
        newCoordinate_: {x: -40, y: 27}
    });
    const comment = vm.editingTarget.comments['a new comment'];
    t.equal(comment.x, -40);
    t.equal(comment.y, 27);
    t.equal(projectChanged, false);
    t.end();
});

test('Moving a comment by less than a pixel should not emit a project changed event', t => {
    // Projects saved by Scratch keep sub-pixel positions (839.24), while scratch-blocks
    // lays the bubble out on whole pixels (839) the first time the sprite is shown.
    createTestComment();
    const comment = vm.editingTarget.comments['a new comment'];
    comment.x = 839.2399291992188;
    comment.y = 497.50396728515625;
    blockContainer.blocklyListen({
        type: 'block_comment_move',
        blockId: null,
        commentId: 'a new comment',
        oldCoordinate_: {x: 0, y: 0},
        newCoordinate_: {x: 839, y: 497}
    });
    t.equal(comment.x, 839);
    t.equal(comment.y, 497);
    t.equal(projectChanged, false);
    t.end();
});

test('Moving a comment by one pixel should emit a project changed event', t => {
    createTestComment();
    blockContainer.blocklyListen({
        type: 'block_comment_move',
        blockId: null,
        commentId: 'a new comment',
        oldCoordinate_: {x: -40, y: 27},
        newCoordinate_: {x: -40, y: 28}
    });
    t.equal(projectChanged, true);
    t.end();
});

test('Collapsing a comment to the state it already has should not emit a project changed event', t => {
    createTestComment();
    blockContainer.blocklyListen({
        type: 'block_comment_collapse',
        blockId: null,
        commentId: 'a new comment',
        newCollapsed: false
    });
    t.equal(projectChanged, false);
    t.end();
});

test('Collapsing a comment should emit a project changed event', t => {
    createTestComment();
    blockContainer.blocklyListen({
        type: 'block_comment_collapse',
        blockId: null,
        commentId: 'a new comment',
        newCollapsed: true
    });
    t.equal(vm.editingTarget.comments['a new comment'].minimized, true);
    t.equal(projectChanged, true);
    t.end();
});

test('Resizing a comment to the size it already has should not emit a project changed event', t => {
    createTestComment();
    blockContainer.blocklyListen({
        type: 'block_comment_resize',
        blockId: null,
        commentId: 'a new comment',
        newSize: {width: 400, height: 250}
    });
    t.equal(projectChanged, false);
    t.end();
});

test('Resizing a comment should emit a project changed event', t => {
    createTestComment();
    blockContainer.blocklyListen({
        type: 'block_comment_resize',
        blockId: null,
        commentId: 'a new comment',
        newSize: {width: 300, height: 250}
    });
    t.equal(projectChanged, true);
    t.end();
});

test('Changing a comment to the text it already has should not emit a project changed event', t => {
    createTestComment();
    const comment = vm.editingTarget.comments['a new comment'];
    comment.text = 'same text';
    blockContainer.blocklyListen({
        type: 'block_comment_change',
        blockId: null,
        commentId: 'a new comment',
        oldContents_: '',
        newContents_: 'same text'
    });
    t.equal(projectChanged, false);
    t.end();
});
// === Smalruby: End of unchanged comment events ===
