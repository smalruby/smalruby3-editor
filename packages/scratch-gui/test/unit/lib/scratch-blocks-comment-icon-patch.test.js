import { installCommentIconPatch } from '../../../src/lib/scratch-blocks-comment-icon-patch';

// scratch-blocks の代わり。コメントのアイコンの元のクラスと、registry だけを持つ
const makeScratchBlocks = () => {
    class BaseCommentIcon {
        constructor(sourceBlock) {
            this.sourceBlock = sourceBlock;
            this.bubble = {
                xy: { x: 0, y: 0 },
                getRelativeToSurfaceXY() {
                    return this.xy;
                },
            };
        }

        getBubble() {
            return this.bubble;
        }
    }
    const classes = { comment: BaseCommentIcon };
    return {
        registry: {
            Type: { ICON: 'icon' },
            getClass: (_type, key) => classes[key],
            unregister: (_type, key) => {
                delete classes[key];
            },
            register: (_type, key, cls) => {
                classes[key] = cls;
            },
        },
        icons: { IconType: { COMMENT: { toString: () => 'comment' } } },
        getIconClass: () => classes.comment,
    };
};

const makeVm = (comment) => {
    const target = { comments: { 'block-1_comment': comment } };
    return { editingTarget: target, runtime: { targets: [target] } };
};

describe('scratch-blocks-comment-icon-patch: captureNaturalAnchor', () => {
    let ScratchBlocks;
    let IconClass;

    beforeEach(() => {
        jest.useFakeTimers();
        ScratchBlocks = makeScratchBlocks();
        installCommentIconPatch(ScratchBlocks);
        IconClass = ScratchBlocks.getIconClass();
    });

    afterEach(() => {
        jest.useRealTimers();
        delete window.smalruby;
    });

    test('does not overwrite the position the VM already has when the workspace is redrawn (#3832)', () => {
        // スプライトの切りかえ・コードのタブへ戻るとき: VM には描いた位置がある。
        // 描く前のアイコンの仮の位置を書くと、そのあとの block_comment_move が「変更あり」になる
        const comment = { x: 721, y: 385 };
        window.smalruby = { vm: makeVm(comment) };
        const icon = new IconClass({ id: 'block-1' });
        icon.bubble.xy = { x: 435, y: 401.5 };

        jest.advanceTimersByTime(1000);

        expect(comment).toEqual({ x: 721, y: 385 });
    });

    test('captures the natural anchor for a comment that has no position yet (Ruby-converted)', () => {
        const comment = { x: 0, y: 0 };
        window.smalruby = { vm: makeVm(comment) };
        const icon = new IconClass({ id: 'block-1' });
        icon.bubble.xy = { x: 100, y: 50 };

        jest.advanceTimersByTime(0);
        expect(comment).toEqual({ x: 100, y: 50 });

        // Blockly のあとの配置で動いた位置も、待ちの終わりに取りなおす
        icon.bubble.xy = { x: 120, y: 60 };
        jest.advanceTimersByTime(1000);
        expect(comment).toEqual({ x: 120, y: 60 });
    });

    test('captures the natural anchor for a comment whose position is null', () => {
        const comment = { x: null, y: null };
        window.smalruby = { vm: makeVm(comment) };
        const icon = new IconClass({ id: 'block-1' });
        icon.bubble.xy = { x: 100, y: 50 };

        jest.advanceTimersByTime(1000);

        expect(comment).toEqual({ x: 100, y: 50 });
    });
});
