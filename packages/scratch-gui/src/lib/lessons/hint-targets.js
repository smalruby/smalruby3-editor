// ヒントの吹き出しが指す場所（`steps[].target`）と、その場所の DOM の探し方・吹き出しの置き方。
// 場所の名前はチャレンジのデータ（courses.js）が使い、DOM の探し方と置き方は吹き出しの部品
// （components/lesson-hint/）が使う。置き方は純粋関数にして unit テストで確かめる。

/** 指す場所の名前。`keyboard` は場所の無いもの（画面の左下に出す。スマホでは真ん中）。 */
export const HINT_TARGETS = Object.freeze({
    PALETTE: 'palette',
    CODE_AREA: 'code-area',
    STAGE: 'stage',
    SPRITE_LIST: 'sprite-list',
    SOUNDS_TAB: 'sounds-tab',
    COSTUMES_TAB: 'costumes-tab',
    BACKDROP: 'backdrop',
    EXTENSION_BUTTON: 'extension-button',
    GREEN_FLAG: 'green-flag',
    // 名前の札（「ガイド」）（lib/lessons/part-names.js）でも使う場所。停止ボタン・コードタブ・ルビータブ・課題バー・ヒントのボタン（#2133）
    STOP_BUTTON: 'stop-button',
    CODE_TAB: 'code-tab',
    RUBY_TAB: 'ruby-tab',
    TASK_BAR: 'task-bar',
    HINT_BUTTON: 'hint-button',
    // メッシュの練習相手のパネル（閉じているときは小さな「練習相手」のボタン）
    PRACTICE_PARTNER: 'practice-partner',
    // アーテックロボの練習用の基板のパネル（たたんでいるときは小さな「練習用の基板」のボタン・#2170）
    PRACTICE_BOARD: 'practice-board',
    // スモウルビー甲子園の練習ゲーム（右の列・#4979）。出しているあいだステージは隠れるので、ステージの代わりに指す
    PRACTICE_GAME: 'practice-game',
    // 課題バーの役のボタン（役のあるチャレンジの「役を決めよう」のページ）
    ROLE_PICKER: 'role-picker',
    // 「どこでしょう？」のクイズの問い（components/lesson-part-quiz/・#2134）
    PART_QUIZ: 'part-quiz',
    // ルビータブのエディタとツールバー（Ruby のコース。行・▶・命令一覧のスイッチは `focus` で指す）
    RUBY_EDITOR: 'ruby-editor',
    RUBY_TOOLBAR: 'ruby-toolbar',
    // 答えを書く問題のあいだの、日本語タブのエディタ（containers/ruby-tab.jsx）
    ANSWER_PROGRAM: 'answer-program',
    KEYBOARD: 'keyboard',
});

// 開いている練習用のパネル（練習相手・基板・甲子園の練習ゲーム）
const PRACTICE_PANELS = [
    '[data-testid="lesson-practice-partner"]',
    '[data-testid="studuino-practice-board"]',
    // Studuino モードの練習用の基板（右の列・components/studuino-practice-board/studuino-mode-practice-board.jsx）
    '[data-testid="studuino-mode-practice-board"]',
    // スモウルビー甲子園の練習ゲーム（右の列）。旗を押したあとに見る盤面を、旗を指す吹き出しが隠していた（#4979）
    '[data-testid="koshien-practice-game"]',
];

// 吹き出しをかぶせない部品（出ているときだけ）。練習相手のパネルはボタンを押しながらヒントを読むので、
// 吹き出しで隠さない（#1643）。練習用の基板のパネルも、スライダーを動かしながらヒントを読むので隠さない（#2170）。コスチュームタブ・音タブの左の一覧（components/asset-panel/selector.jsx）も、
// ヒントを読みながら絵や音をえらぶので隠さない（タブの下に置くと一覧にかぶり、2 つめの絵が見えなかった・#2146）
const AVOID_SELECTORS = [...PRACTICE_PANELS, '[class*="selector_wrapper_"]'];

/** 吹き出しを置く側。`inside` は指す場所の中、`center` は画面の真ん中（矢印なし）。 */
export const HINT_SIDES = Object.freeze({
    RIGHT: 'right',
    LEFT: 'left',
    BOTTOM: 'bottom',
    TOP: 'top',
    INSIDE: 'inside',
    CENTER: 'center',
});

/**
 * グループで決めた吹き出しの置き場所（画面の下）。`left-bottom` はパレットの側の角、`right-bottom` はステージの側の角、
 * `code-area-bottom` はスクリプトエリア（ルビータブではエディタ）の右下（パレットもスプライトエリアも隠さない）。
 */
export const HINT_CORNERS = Object.freeze({
    LEFT: 'left-bottom',
    RIGHT: 'right-bottom',
    CODE_AREA: 'code-area-bottom',
});

const STAGE_WRAPPER = '[class*="stage_stage-wrapper_"]';

// 押す場所のグループ → 押した結果を見る場所と、吹き出しの置き場所（#4975・#5085）。押す場所と見る場所のどちらも隠れない所を、
// グループごとに 1 つに決めておく（ページごとに空きを探すと、見る場所を隠す・ページで場所が変わる、が起きた）。
// 表に無い場所（タブ・課題バーなど）と、図を読むページ（lesson-hint.jsx の reading）は、指す場所のそばに置く（computeHintPlacement）
const HINT_GROUPS = [
    {
        // 動かして見る: 旗（と、となりの停止ボタン・ルビータブの ▶）・ステージ・キーボード・練習用のパネルを使い、
        // ステージとパネルを見る
        press: [
            HINT_TARGETS.GREEN_FLAG,
            HINT_TARGETS.STOP_BUTTON,
            HINT_TARGETS.RUBY_TOOLBAR,
            HINT_TARGETS.STAGE,
            HINT_TARGETS.KEYBOARD,
            HINT_TARGETS.PRACTICE_PARTNER,
            HINT_TARGETS.PRACTICE_BOARD,
            HINT_TARGETS.PRACTICE_GAME,
        ],
        look: HINT_TARGETS.STAGE,
        lookPanels: true,
        corner: HINT_CORNERS.LEFT,
    },
    {
        // スプライト・ステージをえらぶ: えらんだもののプログラムが出るスクリプトエリアを見る
        press: [HINT_TARGETS.SPRITE_LIST, HINT_TARGETS.BACKDROP],
        look: HINT_TARGETS.CODE_AREA,
        corner: HINT_CORNERS.LEFT,
    },
    {
        // 組み立てる: パレット（カテゴリ・下の拡張機能のボタンも）のブロックを、スクリプトエリアに置く
        press: [HINT_TARGETS.PALETTE, HINT_TARGETS.EXTENSION_BUTTON, HINT_TARGETS.CODE_AREA],
        look: HINT_TARGETS.CODE_AREA,
        corner: HINT_CORNERS.RIGHT,
    },
    {
        press: [HINT_TARGETS.RUBY_EDITOR],
        look: HINT_TARGETS.RUBY_EDITOR,
        corner: HINT_CORNERS.RIGHT,
    },
    {
        // 書きかえる: 左のプログラムを書きかえ、右のめざす表示とボタンを見る。どちらも隠さない所に置く（findHintCornerArea）
        press: [HINT_TARGETS.ANSWER_PROGRAM],
        look: HINT_TARGETS.ANSWER_PROGRAM,
        corner: HINT_CORNERS.CODE_AREA,
        area: HINT_TARGETS.ANSWER_PROGRAM,
        free: {
            // エディタの下の端（キーの説明と、動かしたあとに出る「1 行ずつ見る」）
            above: '[data-testid="lesson-answer-foot"]',
            // プログラムの行
            keep: ['[data-testid="lesson-answer-program-area"] .view-line'],
            panel: '[data-testid="lesson-answer-panel"]',
            // 右の欄のいちばん下のボタン
            keepInPanel: ['[data-testid="lesson-answer-reveal"]', '[data-testid="lesson-answer-next"]'],
        },
    },
];

// スプライトエリアでえらんでから、パレットのブロックを置くページ（`steps[].alsoTarget`）。左右のどちらの角に置いても
// 押す場所が隠れるので、スクリプトエリアの右下に置く
const TWO_PLACES_GROUP = {
    look: HINT_TARGETS.CODE_AREA,
    corner: HINT_CORNERS.CODE_AREA,
    area: HINT_TARGETS.CODE_AREA,
};

// 「何行目でしょう？」の問いの札が右の列の下に出ているあいだの、ルビータブのページ（#5207）。画面の右下に置くと問いの札が、
// 左下に置くとエディタの行の番号が隠れて答えられないので、どのグループもエディタの右下に置く。番号にかからない幅にする
// （hintGroupMaxWidth）。見る場所はグループのまま
const LINE_QUIZ_PLACE = { corner: HINT_CORNERS.CODE_AREA, area: HINT_TARGETS.RUBY_EDITOR, keepLineNumbers: true };

// 甲子園の練習ゲームが右の列に出ているあいだの、組み立てるページ（ルビーのエディタも）。画面の右下に置くと練習ゲームが隠れ、
// マスやターンを確かめながら書けない（#5209）。スクリプトエリア（エディタ）の右側が隠れるのは、人間が認めた
const practiceGamePlace = (group) => ({
    corner: HINT_CORNERS.CODE_AREA,
    area: group.look,
    keepLineNumbers: group.look === HINT_TARGETS.RUBY_EDITOR,
});

// Blockly のワークスペースは吹き出しの中にもあるので、コードタブの Blocks の中に限る
const BLOCKS = '[class*="blocks_blocks_"]';
// スクリプトエリアに置いてあるスクリプト（いちばん上のブロックの組）
const CODE_SCRIPTS = `${BLOCKS} .blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas > .blocklyBlock`;
// ルビータブの命令一覧（components/command-list/）とツールバーの「命令一覧」のスイッチ。ルビータブを指す吹き出しは
// これにかぶせない。命令一覧の命令を押させるページで、吹き出しが一覧やスイッチを隠して押せなかった（R1 の 0-4・#3351）
const RUBY_COMMAND_LIST_PARTS = ['[data-testid="command-list"]', '[data-testid="ruby-toolbar-command-list"]'];

// DOM の探し方。selectors は候補（最初に見えたもの。`union` なら見えたもの全部を合わせた矩形）。
// Smalruby の部品（サイドレール・拡張機能のボタン）は data-testid で探す。upstream の部品は
// data-testid を持たないので CSS Modules のクラス名の接頭辞（`<css ファイル名>_<クラス名>_`。
// localIdentName は scratch-webpack-configuration の `[name]_[local]_[hash:base64:5]`）で探す。
// upstream がクラス名を変えると壊れるので、使っているクラスが css に残っているかを
// test/unit/lib/lessons/hint-targets.test.js が見張る。
// SP（MobileGui）ではサイドレールのボタン（data-testid）を先に探す。
const TARGET_SPECS = {
    [HINT_TARGETS.PALETTE]: {
        selectors: [`${BLOCKS} .blocklyFlyout`, `${BLOCKS} .blocklyToolbox`],
        union: true,
        sides: [HINT_SIDES.RIGHT, HINT_SIDES.BOTTOM, HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.CODE_AREA]: {
        selectors: [`${BLOCKS} .blocklySvg`],
        // ワークスペースの svg はパレットの下にも広がっているので、パレットの右だけにする
        subtract: [`${BLOCKS} .blocklyFlyout`, `${BLOCKS} .blocklyToolbox`],
        sides: [HINT_SIDES.INSIDE],
        // スクリプトエリアに置いてあるスクリプト（いちばん上のブロックの組）にはかぶせない。「「15 度回す」の数を
        // 変えよう」のように、置いてあるブロックを指して操作させるヒントで、そのブロックが吹き出しに隠れないように
        // （#2146）。パレットのブロックは別の svg（.blocklyFlyout）なので入らない
        avoid: [CODE_SCRIPTS],
    },
    [HINT_TARGETS.PRACTICE_GAME]: {
        selectors: ['[data-testid="koshien-practice-game"]'],
        sides: [HINT_SIDES.LEFT, HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.STAGE]: {
        selectors: [STAGE_WRAPPER],
        shownOnly: true,
        sides: [HINT_SIDES.LEFT, HINT_SIDES.BOTTOM, HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.SPRITE_LIST]: {
        // SP では一覧をサイドレールの「スプライト」で開く。閉じているあいだは、そのボタンを指す
        selectors: [
            '[data-testid="mobile-sprite-panel"]',
            '[data-testid="mobile-side-rail-sprite"]',
            '[class*="sprite-selector_sprite-selector_"]',
        ],
        // 右に置くのはサイドレールのボタンを指すときだけ（PC の一覧と SP の開いた一覧は画面の右の端まであって、収まらない）
        sides: [HINT_SIDES.LEFT, HINT_SIDES.RIGHT, HINT_SIDES.TOP, HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.SOUNDS_TAB]: {
        selectors: ['[data-testid="mobile-side-rail-sound"]', '[class*="gui_tab_"]:nth-child(3)'],
        sides: [HINT_SIDES.BOTTOM, HINT_SIDES.RIGHT],
    },
    [HINT_TARGETS.COSTUMES_TAB]: {
        selectors: ['[data-testid="mobile-side-rail-costume"]', '[class*="gui_tab_"]:nth-child(2)'],
        sides: [HINT_SIDES.BOTTOM, HINT_SIDES.RIGHT],
    },
    [HINT_TARGETS.BACKDROP]: {
        selectors: ['[class*="stage-selector_stage-selector_"]'],
        sides: [HINT_SIDES.LEFT, HINT_SIDES.TOP, HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.EXTENSION_BUTTON]: {
        // components/extension-button/（Smalruby が手を入れている部品）の data-testid
        selectors: ['[data-testid="extension-button"]'],
        sides: [HINT_SIDES.RIGHT, HINT_SIDES.TOP],
    },
    [HINT_TARGETS.GREEN_FLAG]: {
        selectors: ['[data-testid="mobile-side-rail-play"]', '[class*="green-flag_green-flag_"]'],
        sides: [HINT_SIDES.BOTTOM, HINT_SIDES.LEFT],
    },
    [HINT_TARGETS.STOP_BUTTON]: {
        // SP のサイドレールには止めるボタンが無い（再生ボタンが全画面のあいだだけ止めるになる）
        selectors: ['[class*="stop-all_stop-all_"]'],
        sides: [HINT_SIDES.BOTTOM, HINT_SIDES.LEFT],
    },
    [HINT_TARGETS.CODE_TAB]: {
        selectors: ['[data-testid="mobile-side-rail-code"]', '[class*="gui_tab_"]:nth-child(1)'],
        sides: [HINT_SIDES.BOTTOM, HINT_SIDES.RIGHT],
    },
    [HINT_TARGETS.RUBY_TAB]: {
        // ルビータブは Smalruby が足した 4 つめのタブ（gui.jsx の「Start of ruby tab」）。SP はサイドレールのボタン
        selectors: ['[data-testid="mobile-side-rail-ruby"]', '[class*="gui_tab_"]:nth-child(4)'],
        sides: [HINT_SIDES.BOTTOM, HINT_SIDES.RIGHT],
    },
    [HINT_TARGETS.TASK_BAR]: {
        selectors: ['[data-testid="lesson-task-bar"]'],
        sides: [HINT_SIDES.BOTTOM],
    },
    [HINT_TARGETS.HINT_BUTTON]: {
        selectors: ['[data-testid="lesson-task-bar-hint"]'],
        sides: [HINT_SIDES.BOTTOM],
    },
    [HINT_TARGETS.PART_QUIZ]: {
        selectors: ['[data-testid="lesson-part-quiz-panel"]'],
        sides: [HINT_SIDES.TOP, HINT_SIDES.RIGHT],
    },
    [HINT_TARGETS.PRACTICE_PARTNER]: {
        selectors: ['[data-testid="lesson-practice-partner"]', '[data-testid="lesson-practice-partner-open"]'],
        sides: [HINT_SIDES.LEFT, HINT_SIDES.BOTTOM, HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.PRACTICE_BOARD]: {
        // 開いたパネルを先に探し、閉じているときは開くボタンを指す（Studuino モードの基板は右の列にあり、
        // たたむ・ひらくボタンは無い・#3103）
        selectors: [
            '[data-testid="studuino-practice-board"]',
            '[data-testid="studuino-mode-practice-board"]',
            '[data-testid="studuino-practice-board-open"]',
        ],
        sides: [HINT_SIDES.LEFT, HINT_SIDES.BOTTOM, HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.ROLE_PICKER]: {
        // components/lesson-task-bar/lesson-role-picker.jsx のボタンの並び（下の「前回は…」の一言は含めない）。
        // 課題バーは吹き出しより上に描かれ、吹き出しはバーの下から置く（hintViewport）ので、下に置いてしっぽを上に向ける
        selectors: ['[data-testid="lesson-task-bar-role-buttons"]'],
        sides: [HINT_SIDES.BOTTOM],
        // 役のボタンは練習相手のパネルの真上にあることが多い（1300×600）。パネルをよけると吹き出しが左へずれ、しっぽが
        // ボタンに届かない。このページは練習相手を使う前に読むので、パネルにかぶってもしっぽでボタンを指す
        coverAvoid: true,
    },
    // ルビータブ（components/ruby-toolbar/・containers/ruby-tab.jsx の data-testid）。`ring` は周りを暗くせずに
    // 黄色の輪で指す。読む段では、指した行の前後の行と吹き出しのブロックを見比べながら読むので、周りを暗くしない
    // （docs/lessons/design.md の「Ruby のコース」）
    [HINT_TARGETS.RUBY_EDITOR]: {
        selectors: ['[data-testid="ruby-editor"]'],
        // エディタは広いので、吹き出しはエディタの中に置く（ステージにかぶせない）
        sides: [HINT_SIDES.INSIDE],
        ring: true,
        avoid: RUBY_COMMAND_LIST_PARTS,
    },
    [HINT_TARGETS.RUBY_TOOLBAR]: {
        selectors: ['[data-testid="ruby-toolbar"]'],
        sides: [HINT_SIDES.BOTTOM, HINT_SIDES.INSIDE],
        ring: true,
        avoid: RUBY_COMMAND_LIST_PARTS,
    },
    [HINT_TARGETS.ANSWER_PROGRAM]: {
        selectors: ['[data-testid="lesson-answer-program-area"]'],
        sides: [HINT_SIDES.INSIDE],
    },
    [HINT_TARGETS.KEYBOARD]: { selectors: [], sides: [] },
};

/**
 * 周りを暗くせずに、指すものを黄色の輪で囲む場所か（ルビータブ）。
 * @param {?string} target - 指す場所（`HINT_TARGETS`）。
 * @returns {boolean} 輪で指すか。
 */
export const hintRing = (target) => Boolean(target && TARGET_SPECS[target] && TARGET_SPECS[target].ring);

/**
 * 指す場所の中の 1 つのもの（`steps[].focus` の `kind`）。場所（`target`）より細かく、押すもの 1 つを指す
 * （レッスン 0 で、子どもが「どこを押すのか」をまちがえたため）。見つからないときは `target` の場所を指す。
 * - `paletteBlock` {opcode, category}: ブロックパレットのブロック。パレットの見えている範囲に無いときは、
 *   左のなかま（category = ツールボックスの id）のボタンを指す（押すとパレットがそこへ動き、次に測るとブロックを指す）
 * - `codeBlock` {opcode}: スクリプトエリアのブロック（その 1 つだけ。下につながったブロックは入れない）
 * - `codeField` {opcode, shadow}: スクリプトエリアのブロックの白いところ・▼（入れてある影のブロック。
 *   shadow は影のブロックの opcode。数なら `math_number`、▼ なら `motion_goto_menu` など）
 * - `stageSprite`: ステージに映っているスプライト（いま選んでいるスプライト。DOM が無いので VM の描画の位置から求める）
 * - `costume` {number}: コスチュームタブの左の一覧の、何番目の絵か（1 から）
 * - `soundPlay`: 音タブの再生ボタン（▶。押すと選んでいる音が鳴る）
 * - `costumeAdd`: コスチュームタブの左下の、コスチュームを選ぶボタン（いちばん大きい丸いボタン）
 * - `spriteAdd` / `backdropAdd`: スプライトを選ぶボタン・背景を選ぶボタン（スプライトペインの右下の丸いボタン）
 * - `rubyLine` {line}: ルビータブのエディタの何行目か（1 から）の、文の部分（字下げのあとから行の終わりまで）。
 *   画面に見えていない行は null（エディタを指す）。DOM の要素ではないので、押したこと（`advanceOn` の
 *   `focusClicked`）には使えない
 * - `rubyRun`: ルビータブのツールバーの ▶（プログラムを動かす）
 * - `rubyCommandList`: ルビータブのツールバーの「命令一覧」のスイッチ（スイッチが出ていないタブでは見つからず、
 *   `target` を指す）
 */
export const HINT_FOCUS = Object.freeze({
    PALETTE_BLOCK: 'paletteBlock',
    CODE_BLOCK: 'codeBlock',
    CODE_FIELD: 'codeField',
    STAGE_SPRITE: 'stageSprite',
    COSTUME: 'costume',
    SOUND_PLAY: 'soundPlay',
    COSTUME_ADD: 'costumeAdd',
    SPRITE_ADD: 'spriteAdd',
    BACKDROP_ADD: 'backdropAdd',
    RUBY_LINE: 'rubyLine',
    RUBY_RUN: 'rubyRun',
    RUBY_COMMAND_LIST: 'rubyCommandList',
});

// opcode・なかまの id はブロックの g の class と、ツールボックスのなかまの id になる（scratch-blocks が付ける）。
// セレクタに入れるので、英数字と _ だけを通す
const safeName = (name) => (typeof name === 'string' && /^[A-Za-z0-9_]+$/.test(name) ? name : null);
const FLYOUT = `${BLOCKS} .blocklyFlyout`;
// スクリプトエリアのブロック（パレットのブロックは別の svg の .blocklyFlyout にあるので入らない）
const CODE_CANVAS = `${BLOCKS} .blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas`;

const FOCUS_SIDES = {
    [HINT_FOCUS.PALETTE_BLOCK]: [HINT_SIDES.RIGHT, HINT_SIDES.BOTTOM],
    [HINT_FOCUS.CODE_BLOCK]: [HINT_SIDES.BOTTOM, HINT_SIDES.TOP, HINT_SIDES.RIGHT, HINT_SIDES.LEFT],
    [HINT_FOCUS.CODE_FIELD]: [HINT_SIDES.BOTTOM, HINT_SIDES.TOP, HINT_SIDES.RIGHT, HINT_SIDES.LEFT],
    [HINT_FOCUS.STAGE_SPRITE]: [HINT_SIDES.LEFT, HINT_SIDES.BOTTOM],
    [HINT_FOCUS.COSTUME]: [HINT_SIDES.RIGHT, HINT_SIDES.BOTTOM],
    [HINT_FOCUS.SOUND_PLAY]: [HINT_SIDES.TOP, HINT_SIDES.RIGHT],
    [HINT_FOCUS.COSTUME_ADD]: [HINT_SIDES.RIGHT, HINT_SIDES.TOP],
    [HINT_FOCUS.SPRITE_ADD]: [HINT_SIDES.LEFT, HINT_SIDES.TOP],
    [HINT_FOCUS.BACKDROP_ADD]: [HINT_SIDES.LEFT, HINT_SIDES.TOP],
    // エディタの行は、行の下に出す（指した行とその前の行は隠さない。下の行にはかぶる）。下に収まらなければ上、右
    [HINT_FOCUS.RUBY_LINE]: [HINT_SIDES.BOTTOM, HINT_SIDES.TOP, HINT_SIDES.RIGHT],
    [HINT_FOCUS.RUBY_RUN]: [HINT_SIDES.BOTTOM, HINT_SIDES.RIGHT],
    [HINT_FOCUS.RUBY_COMMAND_LIST]: [HINT_SIDES.BOTTOM, HINT_SIDES.LEFT],
};

const toRect = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
const isVisibleRect = (r) => r.right - r.left > 0 && r.bottom - r.top > 0;
/**
 * 2 つの矩形を合わせた矩形。
 * @param {?{left: number, top: number, right: number, bottom: number}} a - 矩形。null なら b だけ。
 * @param {{left: number, top: number, right: number, bottom: number}} b - 矩形。
 * @returns {{left: number, top: number, right: number, bottom: number}} 合わせた矩形。
 */
export const unionRect = (a, b) =>
    a === null
        ? b
        : {
              left: Math.min(a.left, b.left),
              top: Math.min(a.top, b.top),
              right: Math.max(a.right, b.right),
              bottom: Math.max(a.bottom, b.bottom),
          };

// 練習ゲームなどを右の列に出しているあいだ、ステージは大きさを持ったまま画面の左上に隠れている（visibility: hidden）。
// `shownOnly` なら、それを除く（隠れた所を指す・照らさないように）
const isShown = (el) => el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden';
const visibleRects = (doc, selectors, shownOnly = false) =>
    selectors
        .flatMap((selector) => Array.from(doc.querySelectorAll(selector)))
        .filter((el) => !shownOnly || isShown(el))
        .map((el) => toRect(el.getBoundingClientRect()))
        .filter(isVisibleRect);

/**
 * スマホの画面（MobileGui。サイドレールがある）か。
 * @param {Document} doc - 探す document。
 * @returns {boolean} スマホの画面なら true。
 */
export const isMobileLayout = (doc) => visibleRects(doc, ['[data-testid="mobile-side-rail"]']).length > 0;

/**
 * 押す場所のグループ。スマホ（MobileGui。サイドレールがある）はステージが画面の外にあり、置き場所の決まりが合わないので、
 * グループを使わない（指す場所のそばに置く）。
 * @param {?string} target - 指す場所（`HINT_TARGETS`）。
 * @param {Document} doc - 探す document。
 * @param {?string} [alsoTarget] - 同じページでもう 1 つ押す場所。
 * @param {?object} [focus] - 指す 1 つのもの。命令一覧を見せるページは、一覧がルビータブの左にあって左の角に置くと隠れるので、
 *   グループを使わない。
 * @returns {?{look: string, lookPanels: ?boolean, corner: string, area: ?string, free: ?object,
 *   keepLineNumbers: ?boolean}} グループ。`area` は `HINT_CORNERS.CODE_AREA` のときに、右下に置く場所。`free` は、空いている
 *   所を選ぶときに見るもの（`findHintCornerArea`）。無ければ null。
 */
export const hintGroup = (target, doc, alsoTarget = null, focus = null) => {
    if (focus && focus.kind === HINT_FOCUS.RUBY_COMMAND_LIST) return null;
    if (isMobileLayout(doc)) return null;
    if (alsoTarget) return TWO_PLACES_GROUP;
    const group = HINT_GROUPS.find(({ press }) => press.includes(target)) || null;
    if (!group) return null;
    // 問いの札はレッスン 0 の「どこでしょう？」でも出るので、ルビーのエディタが出ているときだけ。右の列が無い・狭くて
    // 札が入らないとき（part-quiz.js の partQuizPanelPlace）は、札がエディタの下に出る。エディタの右下に置くと札が隠れるので使わない
    const panel = findHintTargetRect(HINT_TARGETS.PART_QUIZ, doc);
    const editor = findHintTargetRect(HINT_TARGETS.RUBY_EDITOR, doc);
    const besideEditor = panel && editor && panel.left >= editor.right;
    if (besideEditor) return { ...group, ...LINE_QUIZ_PLACE };
    const besideGame =
        group.corner === HINT_CORNERS.RIGHT &&
        visibleRects(doc, TARGET_SPECS[HINT_TARGETS.PRACTICE_GAME].selectors, true).length > 0;
    return besideGame ? { ...group, ...practiceGamePlace(group) } : group;
};

/**
 * 指す場所の矩形（viewport 座標）を DOM から探す。
 * @param {string} target - 指す場所（`HINT_TARGETS`）。
 * @param {Document} doc - 探す document。
 * @returns {?{left: number, top: number, right: number, bottom: number}} 見つからなければ null
 *   （場所の無いもの、いまのタブに無いもの）。
 */
export const findHintTargetRect = (target, doc) => {
    const spec = TARGET_SPECS[target];
    if (!spec || !doc) return null;
    let rect = null;
    if (spec.union) {
        visibleRects(doc, spec.selectors).forEach((r) => {
            rect = unionRect(rect, r);
        });
    } else {
        for (const selector of spec.selectors) {
            const found = visibleRects(doc, [selector], spec.shownOnly);
            if (found.length > 0) {
                rect = found[0];
                break;
            }
        }
    }
    if (rect && spec.subtract) {
        visibleRects(doc, spec.subtract).forEach((r) => {
            if (r.right > rect.left && r.right < rect.right) rect = { ...rect, left: r.right };
        });
    }
    return rect && isVisibleRect(rect) ? rect : null;
};

/**
 * 押した結果を見る場所の矩形（viewport 座標。出ているものだけ）。照らすときに、押す場所と一緒に明るく残す。
 * @param {?{look: string, lookPanels: ?boolean}} group - グループ（`hintGroup`）。
 * @param {Document} doc - 探す document。
 * @returns {Array<{left: number, top: number, right: number, bottom: number}>} 矩形。
 */
export const findHintLookRects = (group, doc) => {
    if (!group) return [];
    const look = findHintTargetRect(group.look, doc);
    return [...(look ? [look] : []), ...(group.lookPanels ? findPracticePanelRects(doc) : [])];
};

const firstVisible = (doc, selector) =>
    Array.from(doc.querySelectorAll(selector)).find((el) => isVisibleRect(el.getBoundingClientRect())) || null;

/**
 * 指す場所の DOM の要素（候補のうち、最初に見えたもの）。名前の札を押したときに、その部分を押すのに使う
 * （part-names.js）。矩形を合わせる場所（`union`）は 1 つの要素にならないので null。
 * @param {string} target - 指す場所（`HINT_TARGETS`）。
 * @param {Document} doc - 探す document。
 * @returns {?Element} 見つかった要素。無ければ null。
 */
export const findHintTargetElement = (target, doc) => {
    const spec = TARGET_SPECS[target];
    if (!spec || spec.union || !doc) return null;
    for (const selector of spec.selectors) {
        const found = firstVisible(doc, selector);
        if (found) return found;
    }
    return null;
};

// 矩形が見えている範囲（パレット・スクリプトエリア）の中にあるか。パレットのブロックは上下に全部入っていること
// （半分見えているブロックは押しにくい）、スクリプトエリアのブロックは真ん中が入っていること
const insideVertically = (r, clip) => r.top >= clip.top - 1 && r.bottom <= clip.bottom + 1;
const centerInside = (r, clip) => {
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    return cx >= clip.left && cx <= clip.right && cy >= clip.top && cy <= clip.bottom;
};

// スクリプトエリアに置いてあるブロック（影でないもの）で、見えている範囲に真ん中があるもの
const findCodeBlock = (doc, opcode) => {
    const name = safeName(opcode);
    if (!name) return null;
    const area = findHintTargetRect(HINT_TARGETS.CODE_AREA, doc);
    if (!area) return null;
    return (
        Array.from(doc.querySelectorAll(`${CODE_CANVAS} g.blocklyBlock.${name}:not(.blocklyShadow)`)).find((el) => {
            const r = el.getBoundingClientRect();
            return isVisibleRect(r) && centerInside(r, area);
        }) || null
    );
};

// 音タブの左の一覧とボタンは、コスチュームタブと同じ部品（asset-panel/selector）なので、開いているタブで見分ける
const isSoundsTabOpen = (doc) => Boolean(doc.querySelector('[class*="gui_tab_"]:nth-child(3)[aria-selected="true"]'));

/**
 * 指す 1 つのもの（`focus`）の DOM の要素を探す。DOM を読むだけ（Blockly のメソッドは呼ばない）。
 * ステージのスプライトは DOM が無いので null（`findHintFocusRect` が VM から求める）。
 * @param {?object} focus - 指す 1 つのもの（`{kind, ...}`。`HINT_FOCUS`）。
 * @param {Document} doc - 探す document。
 * @returns {?Element} 見えている要素。無ければ null。
 */
export const findHintFocusElement = (focus, doc) => {
    if (!focus || !doc) return null;
    switch (focus.kind) {
        case HINT_FOCUS.PALETTE_BLOCK: {
            const name = safeName(focus.opcode);
            const flyout = firstVisible(doc, FLYOUT);
            if (!name || !flyout) return null;
            const clip = flyout.getBoundingClientRect();
            const block = Array.from(doc.querySelectorAll(`${FLYOUT} g.blocklyBlock.${name}`)).find((el) => {
                const r = el.getBoundingClientRect();
                return isVisibleRect(r) && insideVertically(r, clip);
            });
            if (block) return block;
            // パレットの見えている範囲に無い: なかまのボタンを押すと、パレットがそのなかまへ動く
            const category = safeName(focus.category);
            return category ? firstVisible(doc, `${BLOCKS} .blocklyToolboxCategory[id="${category}"]`) : null;
        }
        case HINT_FOCUS.CODE_BLOCK: {
            const block = findCodeBlock(doc, focus.opcode);
            // ブロックの g は下につながったブロックも含むので、そのブロックの形（path）だけにする
            return block ? block.querySelector(':scope > path.blocklyPath') || block : null;
        }
        case HINT_FOCUS.CODE_FIELD: {
            const block = findCodeBlock(doc, focus.opcode);
            const shadow = safeName(focus.shadow);
            return block && shadow ? block.querySelector(`:scope > g.${shadow}`) : null;
        }
        case HINT_FOCUS.COSTUME: {
            if (isSoundsTabOpen(doc)) return null;
            const items = Array.from(
                doc.querySelectorAll('[class*="selector_wrapper_"] [class*="selector_list-item_"]'),
            ).filter((el) => isVisibleRect(el.getBoundingClientRect()));
            return Number.isInteger(focus.number) ? items[focus.number - 1] || null : null;
        }
        case HINT_FOCUS.SOUND_PLAY:
            // 再生ボタン（鳴っているあいだは同じ場所の止めるボタンになる）
            return firstVisible(doc, '[class*="sound-editor_round-button_"]');
        case HINT_FOCUS.COSTUME_ADD:
            if (isSoundsTabOpen(doc)) return null;
            return firstVisible(doc, '[class*="selector_new-buttons_"] [class*="action-menu_main-button_"]');
        case HINT_FOCUS.SPRITE_ADD:
            return firstVisible(doc, '[class*="sprite-selector_add-button_"] [class*="action-menu_main-button_"]');
        case HINT_FOCUS.BACKDROP_ADD:
            return firstVisible(doc, '[class*="stage-selector_add-button_"] [class*="action-menu_main-button_"]');
        case HINT_FOCUS.RUBY_RUN:
            return firstVisible(doc, '[data-testid="ruby-toolbar-execute"]');
        case HINT_FOCUS.RUBY_COMMAND_LIST:
            return firstVisible(doc, '[data-testid="ruby-toolbar-command-list"]');
        default:
            return null;
    }
};

/**
 * ステージの座標（VM。真ん中が 0・上が +y）の矩形を、画面の canvas の上の矩形（viewport 座標）にする。
 * canvas の外にはみ出した分は切る。
 * @param {{left: number, right: number, top: number, bottom: number}} bounds - ステージの座標の矩形
 *   （renderer.getBounds）。
 * @param {{left: number, top: number, right: number, bottom: number}} canvas - canvas の矩形。
 * @param {Array<number>} [nativeSize] - ステージの大きさ（[幅, 高さ]。既定は 480×360）。
 * @returns {?{left: number, top: number, right: number, bottom: number}} 矩形。canvas に入らなければ null。
 */
export const stageBoundsToRect = (bounds, canvas, nativeSize = [480, 360]) => {
    if (!bounds || !canvas) return null;
    const [w, h] = nativeSize;
    const sx = (canvas.right - canvas.left) / w;
    const sy = (canvas.bottom - canvas.top) / h;
    const rect = {
        left: Math.max(canvas.left, canvas.left + (bounds.left + w / 2) * sx),
        right: Math.min(canvas.right, canvas.left + (bounds.right + w / 2) * sx),
        top: Math.max(canvas.top, canvas.top + (h / 2 - bounds.top) * sy),
        bottom: Math.min(canvas.bottom, canvas.top + (h / 2 - bounds.bottom) * sy),
    };
    return isVisibleRect(rect) ? rect : null;
};

// ステージに映っているスプライト（いま選んでいるスプライト。ステージを選んでいれば最初のスプライト）の矩形
const findStageSpriteRect = (doc, vm) => {
    const renderer = vm && vm.renderer;
    const runtime = vm && vm.runtime;
    if (!renderer || typeof renderer.getBounds !== 'function' || !runtime) return null;
    const editing = vm.editingTarget;
    const sprite =
        editing && !editing.isStage ? editing : (runtime.targets || []).find((t) => !t.isStage && t.isOriginal);
    if (!sprite || typeof sprite.drawableID !== 'number' || sprite.visible === false) return null;
    const canvas = firstVisible(doc, '[class*="stage_stage-wrapper_"] canvas');
    if (!canvas) return null;
    let bounds = null;
    try {
        bounds = renderer.getBounds(sprite.drawableID);
    } catch (e) {
        return null;
    }
    const canvasRect = toRect(canvas.getBoundingClientRect());
    return typeof renderer.getNativeSize === 'function'
        ? stageBoundsToRect(bounds, canvasRect, renderer.getNativeSize())
        : stageBoundsToRect(bounds, canvasRect);
};

// ルビータブのエディタ（Monaco）。containers/ruby-tab.jsx が window.monaco を出している。ほかの部品の Monaco
// （吹き出しの中など）を使わないよう、ルビータブのエディタの包み（data-testid="ruby-editor"）の中にあるものに限る
const findRubyEditor = (doc) => {
    const wrapper = firstVisible(doc, '[data-testid="ruby-editor"]');
    const win = doc.defaultView;
    const monaco = win && win.monaco;
    if (!wrapper || !monaco || !monaco.editor || typeof monaco.editor.getEditors !== 'function') return null;
    return (
        monaco.editor.getEditors().find((editor) => {
            const node = editor && typeof editor.getDomNode === 'function' ? editor.getDomNode() : null;
            return Boolean(node && wrapper.contains(node));
        }) || null
    );
};

// エディタの行の文の部分（字下げのあとから行の終わりまで）。空の行は行の頭。見えていない行は null
const findRubyLineRect = (doc, line) => {
    if (!Number.isInteger(line) || line < 1) return null;
    const editor = findRubyEditor(doc);
    const model = editor && editor.getModel();
    if (!model || line > model.getLineCount()) return null;
    const startColumn = model.getLineFirstNonWhitespaceColumn(line) || 1;
    const endColumn = model.getLineMaxColumn(line);
    const start = editor.getScrolledVisiblePosition({ lineNumber: line, column: startColumn });
    const end = editor.getScrolledVisiblePosition({ lineNumber: line, column: endColumn });
    if (!start || !end) return null;
    const box = editor.getDomNode().getBoundingClientRect();
    if (start.top < 0 || start.top + start.height > box.bottom - box.top) return null;
    const rect = {
        left: box.left + start.left,
        top: box.top + start.top,
        // 空の行でも輪が見えるよう、1 文字ぶんは幅をとる
        right: box.left + Math.max(end.left, start.left + 8),
        bottom: box.top + start.top + start.height,
    };
    return isVisibleRect(rect) ? rect : null;
};

// エディタの行の、行ぜんたい（エディタの左の端から右の端まで）。見えていない行は null。`clip` なら、エディタの上か下の
// 端で一部が切れている行も、見えている部分を返す（押して答えるとき。切れていても、見えている所を押せばその行）
const rubyLineRow = (editor, line, clip = false) => {
    const model = editor.getModel();
    if (!model || !Number.isInteger(line) || line < 1 || line > model.getLineCount()) return null;
    const position = editor.getScrolledVisiblePosition({ lineNumber: line, column: 1 });
    if (!position) return null;
    const box = editor.getDomNode().getBoundingClientRect();
    let top = box.top + position.top;
    let bottom = top + position.height;
    if (clip) {
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
        if (bottom <= top) return null;
    } else if (top < box.top || bottom > box.bottom) {
        return null;
    }
    return { left: box.left, top, right: box.right, bottom };
};

// 行の受けもちの矩形。行ぜんたいに、行の上のふりがなの帯（ふりがなモードの ViewZone・行と行のあいだに入る）を足す。
// ふりがなは、その下の行の読みなので、帯を押してもその行にする（#3046）。上の行が見えていなければ、行の上の端から
// （1 行目は、エディタの上の端から）。`clip` は rubyLineRow と同じ
const rubyLineHitRow = (editor, line, clip = false) => {
    const row = rubyLineRow(editor, line, clip);
    if (!row) return null;
    const above = line > 1 ? rubyLineRow(editor, line - 1, clip) : null;
    let top = row.top;
    if (above) top = Math.min(above.bottom, row.top);
    else if (line === 1) top = Math.min(editor.getDomNode().getBoundingClientRect().top, row.top);
    return { ...row, top };
};

/**
 * ルビータブのエディタの、何行目かの行ぜんたい（行の上のふりがなの帯も入れる）の矩形（viewport 座標）。
 * 「何行目でしょう？」のクイズで、まちがえたときに正しい行を光らせる（#3046）。
 * @param {Document} doc - 探す document。
 * @param {number} line - 行（1 から）。
 * @returns {?{left: number, top: number, right: number, bottom: number}} 矩形。エディタが無い・見えていない行は null。
 */
export const findRubyLineRowRect = (doc, line) => {
    try {
        const editor = doc && findRubyEditor(doc);
        return editor ? rubyLineHitRow(editor, line) : null;
    } catch (e) {
        return null;
    }
};

/**
 * ルビータブのエディタの、点（viewport 座標）がある行。「何行目でしょう？」のクイズの答え（#3046）。クイズのあいだは
 * 画面に透明な受け皿を重ねるので、Monaco の当たり判定（DOM を見る）は使わず、行の位置から求める。行の文の外
 * （行番号・行の終わりのうしろ・行の上のふりがな）を押しても、その行にする（子どもが行をねらって押しやすいように）。
 * @param {Document} doc - 探す document。
 * @param {{x: number, y: number}} point - 点。
 * @returns {?number} 行（1 から）。エディタの外・プログラムの下の空きは null。
 */
export const findRubyLineAtPoint = (doc, point) => {
    try {
        const editor = doc && findRubyEditor(doc);
        const model = editor && editor.getModel();
        if (!model) return null;
        for (let line = 1; line <= model.getLineCount(); line++) {
            const row = rubyLineHitRow(editor, line, true);
            if (row && point.x >= row.left && point.x <= row.right && point.y >= row.top && point.y < row.bottom) {
                return line;
            }
        }
        return null;
    } catch (e) {
        return null;
    }
};

/**
 * ルビータブのエディタを縦にスクロールする。「何行目でしょう？」のクイズのあいだは受け皿がホイールを受けるので、
 * その分をエディタに渡す（下のほうの行・問いの札の下に隠れた行も見られるように・#3046）。
 * @param {Document} doc - 探す document。
 * @param {number} deltaY - スクロールする量（px）。
 * @returns {boolean} スクロールしたら true。エディタが無ければ false。
 */
export const scrollRubyEditorBy = (doc, deltaY) => {
    try {
        const editor = doc && findRubyEditor(doc);
        if (!editor || !Number.isFinite(deltaY) || deltaY === 0) return false;
        editor.setScrollTop(Math.max(0, editor.getScrollTop() + deltaY));
        return true;
    } catch (e) {
        return false;
    }
};

// 2 つの矩形が重なるか
export const rectsOverlap = (a, b) =>
    Boolean(a && b) && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * ルビータブのエディタの、何行目かをエディタの真ん中に出す（クイズでまちがえたとき、正しい行が見えていない・問いの札に
 * 隠れているときに、光らせる前に見せる・#3046）。真ん中が `avoid`（問いの札）に隠れるときは、エディタの札に
 * 隠れていない所（札の上か下の、広いほう）の真ん中に出す。スマホの横向きでは、札がエディタの真ん中まで届く（#4944）。
 * @param {Document} doc - 探す document。
 * @param {number} line - 行（1 から）。
 * @param {?{left: number, top: number, right: number, bottom: number}} [avoid] - 隠れてはいけない矩形。
 * @returns {boolean} 動かしたら true。エディタが無い・行が無ければ false。
 */
export const revealRubyLine = (doc, line, avoid = null) => {
    try {
        const editor = doc && findRubyEditor(doc);
        const model = editor && editor.getModel();
        if (!model || !Number.isInteger(line) || line < 1 || line > model.getLineCount()) return false;
        // 1 = monaco.editor.ScrollType.Immediate（すぐに動かす。光らせる場所をすぐ求めるため）
        editor.revealLineInCenter(line, 1);
        const row = rubyLineHitRow(editor, line);
        if (rectsOverlap(row, avoid)) {
            const box = editor.getDomNode().getBoundingClientRect();
            const free =
                avoid.top - box.top >= box.bottom - avoid.bottom
                    ? { top: box.top, bottom: avoid.top }
                    : { top: avoid.bottom, bottom: box.bottom };
            const wanted = Math.max(free.top, (free.top + free.bottom - (row.bottom - row.top)) / 2);
            editor.setScrollTop(Math.max(0, editor.getScrollTop() + row.top - wanted));
        }
        return true;
    } catch (e) {
        return false;
    }
};

/**
 * 指す 1 つのもの（`focus`）の矩形（viewport 座標）。見つからなければ null（呼ぶ側は `target` の場所を指す）。
 * @param {?object} focus - 指す 1 つのもの（`HINT_FOCUS`）。
 * @param {Document} doc - 探す document。
 * @param {object} [options] - 任意。
 * @param {object} [options.vm] - VM（ステージのスプライトの位置を求める）。
 * @returns {?{left: number, top: number, right: number, bottom: number}} 矩形。
 */
export const findHintFocusRect = (focus, doc, { vm = null } = {}) => {
    if (!focus || !doc) return null;
    if (focus.kind === HINT_FOCUS.STAGE_SPRITE) return findStageSpriteRect(doc, vm);
    if (focus.kind === HINT_FOCUS.RUBY_LINE) {
        try {
            return findRubyLineRect(doc, focus.line);
        } catch (e) {
            return null;
        }
    }
    const el = findHintFocusElement(focus, doc);
    if (!el) return null;
    const rect = toRect(el.getBoundingClientRect());
    return isVisibleRect(rect) ? rect : null;
};

/**
 * 指す 1 つのものの、吹き出しを置く側の候補。
 * @param {?object} focus - 指す 1 つのもの。
 * @returns {Array<string>} 候補（`HINT_SIDES`）。知らないものは空。
 */
export const focusSides = (focus) => (focus && FOCUS_SIDES[focus.kind]) || [];

/**
 * 吹き出しをかぶせない部品の矩形（viewport 座標。出ているものだけ）。
 * @param {Document} doc - 探す document。
 * @param {string} [target] - 指す場所。かぶってでも指す場所（役のボタン）なら、よけるものは無い。
 * @param {?object} [focus] - 指す 1 つのもの。パレットのブロックを指すときは、スクリプトエリアに置いたスクリプトも
 *   よける（パレットからドラッグして置いたブロックが、右に出した吹き出しに隠れて押せなかった）。
 * @returns {Array<{left: number, top: number, right: number, bottom: number}>} 矩形。
 */
export const findHintAvoidRects = (doc, target, focus = null) => {
    const spec = target ? TARGET_SPECS[target] : null;
    if (!doc || (spec && spec.coverAvoid)) return [];
    // パレットのブロックを指すときは、スクリプトエリアのスクリプトもよける。なかまのボタンを指すときはパレットに
    // かぶるが、押すとブロックを指しなおして吹き出しも動く（パレットをよけると、吹き出しが遠くへ行ってしまう）
    const focusAvoid = focus && focus.kind === HINT_FOCUS.PALETTE_BLOCK ? [CODE_SCRIPTS] : [];
    return visibleRects(doc, [...AVOID_SELECTORS, ...((spec && spec.avoid) || []), ...focusAvoid]);
};

/**
 * 開いている練習用のパネル（練習相手・基板・甲子園の練習ゲーム）の矩形。ヒントを読みながら操作するので、吹き出しを広げるときに
 * かぶせない（`hintWideWidth`）。
 * @param {Document} doc - 探す document。
 * @returns {Array<{left: number, top: number, right: number, bottom: number}>} 矩形（viewport 座標。出ているものだけ）。
 */
export const findPracticePanelRects = (doc) => visibleRects(doc, PRACTICE_PANELS, true);

// ステージと、その上の旗・停止ボタン
const STAGE_PARTS = [
    '[class*="stage_stage-wrapper_"]',
    '[class*="green-flag_green-flag_"]',
    '[class*="stop-all_stop-all_"]',
];

/**
 * スクリプトエリアを指すヒントで、スクリプトのほかに、できるだけふさがないもの。グループの置き場所を使わないスマホで見る
 * （`hintGroup`）。ページの印（`steps[].noPalette`）で分ける。
 * - 印の無いページ（パレットのブロックを使うかもしれない）: パレット。使うブロックが吹き出しに隠れないようにする（#4896）。
 * - 印のあるページ（入れてあるスクリプトを読む・直すだけ）: ステージ（旗・停止ボタンも）。チャレンジを始めて自動で開く
 *   ヒントがステージのロボットをふさぐと、押すことも見ることもできない（#4756）。パレットの上には出してよい。
 * ほかの場所を指すヒント（旗の下に出すとステージにかかる）と、ブロック 1 つを指すヒントは、指すもののそばに
 * 出すほうが大事なので見ない。
 * @param {Document} doc - 探す document。
 * @param {?string} target - 指す場所。
 * @param {?object} [focus] - 指す 1 つのもの（見つかったとき）。
 * @param {boolean} [noPalette] - パレットを使わないページか。
 * @returns {?object} 印の無いページは `{palette}`、印のあるページは `{stage, scripts, panels}`（ステージ・置いてある
 *   スクリプト・かぶせないパネル）。どれも viewport 座標の矩形。見ないときは null。
 */
export const findHintClearance = (doc, target, focus = null, noPalette = false) => {
    if (!doc || target !== HINT_TARGETS.CODE_AREA || focus) return null;
    if (!noPalette) {
        const palette = findHintTargetRect(HINT_TARGETS.PALETTE, doc);
        return palette && { palette };
    }
    const stage = visibleRects(doc, STAGE_PARTS).reduce(unionRect, null);
    if (!stage) return null;
    return { stage, scripts: visibleRects(doc, [CODE_SCRIPTS]), panels: visibleRects(doc, AVOID_SELECTORS) };
};

/**
 * 指す場所ごとの、吹き出しを置く側の候補（先に書いたものを優先）。
 * @param {string} target - 指す場所。
 * @returns {Array<string>} 候補（`HINT_SIDES`）。
 */
export const preferredSides = (target) => (TARGET_SPECS[target] ? TARGET_SPECS[target].sides : []);

const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

/**
 * ドラッグで動かした吹き出しを画面の内側に収める（margin の内側。画面より大きいときは左上に寄せる）。
 * ドラッグ中だけでなく、ページが変わって大きさが変わったとき・画面の大きさが変わったときにも使う。
 * @param {{left: number, top: number}} position - 吹き出しの左上（viewport 座標）。
 * @param {{width: number, height: number}} balloon - 吹き出しの大きさ。
 * @param {{width: number, height: number, left: ?number, top: ?number}} viewport - 画面の大きさ（`left` / `top` は
 *   左・上の使えない幅）。
 * @param {number} [margin] - 画面の端から空ける幅。
 * @returns {{left: number, top: number}} 収めた左上。
 */
export const clampHintPosition = (position, balloon, viewport, margin = 8) => {
    const minLeft = (viewport.left || 0) + margin;
    const minTop = (viewport.top || 0) + margin;
    return {
        left: clamp(position.left, minLeft, Math.max(minLeft, viewport.width - balloon.width - margin)),
        top: clamp(position.top, minTop, Math.max(minTop, viewport.height - balloon.height - margin)),
    };
};

/**
 * 吹き出しを置いてよい画面の範囲。SP のサイドレール（`mobile-side-rail`）は吹き出しより上の層に
 * あるので、その右から置く（レールの下に吹き出しが隠れ、取っ手やボタンを押せなくなるのを防ぐ）。
 * 課題バー（`lesson-task-bar`。メニューバーと同じ層）も吹き出しより上に描かれるので、その下から置く
 * （高い吹き出し — 図のある 1 ページ目・答えのページ — のヘッダーと閉じるがバーの下に隠れないように）。
 * @param {Document} doc - document。
 * @param {{innerWidth: number, innerHeight: number}} win - window。
 * @returns {{left: number, top: number, width: number, height: number}} 画面の大きさと、左・上の使えない幅。
 */
export const hintViewport = (doc, win) => {
    const visible = (r) => r && r.right - r.left > 0 && r.bottom - r.top > 0;
    const rail = doc.querySelector('[data-testid="mobile-side-rail"]');
    const r = rail ? rail.getBoundingClientRect() : null;
    const left = visible(r) && r.right > 0 ? r.right : 0;
    const bar = doc.querySelector('[data-testid="lesson-task-bar"]');
    const b = bar ? bar.getBoundingClientRect() : null;
    const top = visible(b) && b.bottom > 0 ? b.bottom : 0;
    return { left, top, width: win.innerWidth, height: win.innerHeight };
};

// スクリプトエリア（エディタ）の右下に置くとき、その右の端から空ける幅（px。人間がモックアップで決めた値）
const CODE_AREA_GAP = 5;
// 行の番号にかからないように狭めるときの、いちばん狭い幅（px。スマホの吹き出しの幅の 16rem と同じ）
const NARROWEST_BALLOON = 256;

/**
 * 吹き出しの幅の上限。エディタの行の番号を残すグループ（`keepLineNumbers`）で、番号の右からエディタの右の端までの幅。
 * 授業の画面（1300×600）では吹き出しの幅（最大 500px）より広く、1024×768 のようにエディタが狭いときに効く。
 * @param {?{area: ?string, keepLineNumbers: ?boolean}} group - グループ（`hintGroup`）。
 * @param {Document} doc - 探す document。
 * @returns {?number} 幅の上限（px）。決めないときは null。
 */
export const hintGroupMaxWidth = (group, doc) => {
    if (!group || !group.keepLineNumbers) return null;
    const area = findHintTargetRect(group.area, doc);
    const numbers = visibleRects(doc, ['[data-testid="ruby-editor"] .line-numbers']);
    if (!area || numbers.length === 0) return null;
    const numbersRight = Math.max(...numbers.map((r) => r.right));
    return Math.max(area.right - CODE_AREA_GAP - numbersRight - CODE_AREA_GAP, NARROWEST_BALLOON);
};

// 行やボタンの下の端の余白（px）。これだけ重なっても、文字は隠れない
const ROW_PADDING = 4;

/**
 * グループの置き場所が `HINT_CORNERS.CODE_AREA` のときに、右下に置く場所。
 *
 * 答えを書く問題（`free`）は、左のプログラムの下（「1 行ずつ見る」が出ていれば、その上）に置く。プログラムの行にかかるときは、
 * 右の欄の下が空いていれば、そちらに置く。どちらも空いていなければ、左に置く（動かすことも、小さくすることもできる）。
 * @param {object} group - グループ（`hintGroup`）。
 * @param {Document} doc - 探す document。
 * @param {{height: number}} balloon - 吹き出しの大きさ。
 * @param {{height: number}} viewport - 画面の大きさ（`hintViewport`）。
 * @param {number} [margin] - 画面の端から空ける幅。
 * @returns {{codeArea: ?object, floor: ?number}} 場所の矩形と、吹き出しの下の端をそろえる高さ（画面の下なら null）。
 */
export const findHintCornerArea = (group, doc, balloon, viewport, margin = 8) => {
    const codeArea = findHintTargetRect(group.area, doc);
    if (!group.free) return { codeArea, floor: null };
    const [under = null] = visibleRects(doc, [group.free.above]);
    const place = { codeArea, floor: under && under.top };
    const hides = (floor, selectors) =>
        visibleRects(doc, selectors).some(({ bottom }) => floor - balloon.height < bottom - ROW_PADDING);
    const screenBottom = viewport.height - margin;
    if (!hides(under ? under.top : screenBottom, group.free.keep)) return place;
    const [panel = null] = visibleRects(doc, [group.free.panel]);
    return panel && !hides(screenBottom, group.free.keepInPanel) ? { codeArea: panel, floor: null } : place;
};

/**
 * グループで決めた置き場所（画面の下）に置く。下の端は画面の下から margin にそろえ、高い吹き出しでも課題バーに
 * かからない（`hintViewport` の top の下）。指す場所から離れるので、しっぽは出さない。
 * @param {object} args - 引数。
 * @param {string} args.corner - 置き場所（`HINT_CORNERS`）。
 * @param {{width: number, height: number}} args.balloon - 吹き出しの大きさ。
 * @param {{width: number, height: number, left: ?number, top: ?number}} args.viewport - 画面の大きさ（`hintViewport`）。
 * @param {?{right: number}} [args.codeArea] - `HINT_CORNERS.CODE_AREA` のときの、スクリプトエリアかエディタ（グループの
 *   `area`）。出ていなければ右の角。
 * @param {?number} [args.floor] - 吹き出しの下の端をそろえる高さ（`findHintCornerArea`）。null なら画面の下。
 * @param {number} [args.margin] - 画面の端から空ける幅。
 * @returns {{left: number, top: number, side: string, arrow: null}} 置き方。
 */
export const computeHintCornerPlacement = ({
    corner,
    balloon,
    viewport,
    codeArea = null,
    floor = null,
    margin = 8,
}) => {
    let left = corner === HINT_CORNERS.LEFT ? 0 : viewport.width;
    if (corner === HINT_CORNERS.CODE_AREA && codeArea) left = codeArea.right - CODE_AREA_GAP - balloon.width;
    return {
        ...clampHintPosition(
            { left, top: floor === null ? viewport.height : floor - balloon.height },
            balloon,
            viewport,
            margin,
        ),
        side: corner,
        arrow: null,
    };
};

// 2 つの矩形が重なる広さ（px²）
const overlapArea = (a, b) =>
    Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

// 吹き出しをその幅と高さで置いたときの、パネルごとの隠れる所（隠れなければ null）
const coveredRects = (place, panels, width, height) => {
    const { left, top } = place(width, height);
    return panels.map((panel) => {
        const covered = {
            left: Math.max(left, panel.left),
            top: Math.max(top, panel.top),
            right: Math.min(left + width, panel.right),
            bottom: Math.min(top + height, panel.bottom),
        };
        return covered.right > covered.left && covered.bottom > covered.top ? covered : null;
    });
};

const isInside = (inner, outer) =>
    inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;

/**
 * 吹き出しが、絵を縮めていたとき（#5304 の前）のふつうの幅と高さで置いたときには見えていた所を、練習用のパネルで隠すか（#5600）。
 * 広さで比べると、低く広い吹き出しが、広さは減らしながら、前は触れた部品（センサーのスライダーなど）を新しく隠すことがある。
 * @param {object} args - 引数。
 * @param {Function} args.place - 吹き出しの幅と高さ（px）を渡すと、置き方 `{left, top}` を返す関数。
 * @param {Array<object>} args.panels - 開いている練習用のパネルの矩形（`findPracticePanelRects`）。
 * @param {number} args.width - いまの幅（px）。
 * @param {number} args.height - いまの高さ（px）。
 * @param {number} args.normal - ふつうの幅（px）。
 * @param {number} args.normalHeight - 絵を縮めていたときの、ふつうの幅での高さ（px）。
 * @returns {boolean} どれかのパネルで、前は見えていた所を隠すか。
 */
export const hintCoversMore = ({ place, panels, width, height, normal, normalHeight }) => {
    if (panels.length === 0) return false;
    const before = coveredRects(place, panels, normal, normalHeight);
    return coveredRects(place, panels, width, height).some(
        (covered, i) => covered && !(before[i] && isInside(covered, before[i])),
    );
};

/**
 * 置いた吹き出しが、練習用のパネルに重なる広さ。
 * @param {{left: number, top: number}} position - 吹き出しの左上。
 * @param {{width: number, height: number}} balloon - 吹き出しの大きさ。
 * @param {Array<object>} panels - 開いている練習用のパネルの矩形（`findPracticePanelRects`）。
 * @returns {number} 重なりの広さの合計（px²。かからなければ 0）。
 */
export const coveredPanelArea = ({ left, top }, balloon, panels) => {
    const box = { left, top, right: left + balloon.width, bottom: top + balloon.height };
    return panels.reduce((sum, panel) => sum + overlapArea(box, panel), 0);
};

/**
 * 生徒が動かした吹き出しを、いまの大きさで描く場所（#5616）。ふだんは動かした場所の左上から、画面の内側に収める。
 * パネルをたたんで広がっているあいだに動かし、開いて狭くなったときは、左の端を保つと、空いたのが右になって開いたパネルを隠す。
 * そのときだけ右の端を保つ。生徒がパネルの上に置いた（`clear` が false）ときは、そのままにする。
 * @param {{left: number, top: number, width: number, clear: boolean}} chosen - 動かした場所・そのときの幅・パネルに
 *   かかっていなかったか。
 * @param {{width: number, height: number}} balloon - いまの吹き出しの大きさ。
 * @param {object} viewport - 置いてよい画面の範囲（`hintViewport`）。
 * @param {Array<object>} panels - 開いている練習用のパネルの矩形（`findPracticePanelRects`）。
 * @returns {{left: number, top: number}} 描く場所。
 */
export const settleDraggedHint = (chosen, balloon, viewport, panels) => {
    const byLeft = clampHintPosition(chosen, balloon, viewport);
    const narrowed = chosen.width - balloon.width;
    if (!chosen.clear || narrowed <= 0) return byLeft;
    const byRight = clampHintPosition({ left: chosen.left + narrowed, top: chosen.top }, balloon, viewport);
    return coveredPanelArea(byRight, balloon, panels) < coveredPanelArea(byLeft, balloon, panels) ? byRight : byLeft;
};

// 広げる幅を決めるときに、少しずつ狭める幅（px）
const WIDEN_STEP = 4;

/**
 * 字が読める大きさで入らない絵のために吹き出しを広げるときの幅（#5304）。吹き出しは右の端をそろえて置くことが多く、広げた分は
 * 左へ伸びる。これから使うブロックのあるパレットを隠さないよう、パレットにかからない所までにする。ヒントを読みながら操作する
 * 練習用のパネルも、広げないときに見えていた所を隠さない幅までにする（#5564・#5600）。広げると絵が大きく描かれて吹き出しが高くなるので、
 * パネルとの重なりは、その幅での高さで求める。
 * @param {object} args - 引数。
 * @param {Function} args.place - 吹き出しの幅と高さ（px。高さを省くと、いまの高さ）を渡すと、置き方 `{left, top, side}` を返す関数。
 * @param {?{right: number}} args.palette - パレットの矩形（出ていなければ null）。
 * @param {Array<object>} [args.panels] - 開いている練習用のパネルの矩形（`findPracticePanelRects`）。
 * @param {Function} [args.heightAt] - 吹き出しの幅（px）を渡すと、その幅での高さ（px）を返す関数。`panels` があれば要る。
 * @param {number} [args.normalHeight] - 広げないときの重なりを求める高さ（px）。絵を縮めていたときの高さを渡すと、そのとき
 *   見えていた所を隠さない（#5600）。省くと `heightAt(normal)`。
 * @param {number} args.normal - 広げないときの幅の上限（px）。これより狭くはしない。
 * @param {number} args.wide - 広げるときの幅の上限（px）。
 * @param {number} [args.rightLimit] - 広げた吹き出しの右の端が、こえてはいけない所（px）。生徒が動かした吹き出しは、左の端を保って
 *   右へ伸びるので、その先のステージを隠さないように渡す（#5636）。
 * @returns {number} 幅の上限（px）。
 */
export const hintWideWidth = ({
    place,
    palette,
    panels = [],
    heightAt,
    normalHeight = null,
    normal,
    wide,
    rightLimit = Infinity,
}) => {
    const base = panels.length > 0 && normalHeight === null ? heightAt(normal) : normalHeight;
    const coversMore = (width) =>
        panels.length > 0 &&
        hintCoversMore({ place, panels, width, height: heightAt(width), normal, normalHeight: base });
    for (let width = wide; width > normal; width -= WIDEN_STEP) {
        const placement = place(width);
        // 左下の角は、決まりでパレットの上に置く（パレットを使わないページ）
        const offPalette = !palette || placement.side === HINT_CORNERS.LEFT || placement.left >= palette.right;
        if (offPalette && placement.left + width <= rightLimit && !coversMore(width)) return width;
    }
    return normal;
};

// ステージをふさがないために、吹き出しがスクリプトの左の端にかかってよい幅（px）。横に長いスクリプトがあると、
// スクリプトの左は吹き出しの幅（352px）に少し足りないことがある
const SCRIPT_EDGE = 40;

/**
 * 吹き出しの置き方を決める。指す場所の横（右 → 左）に収まらないときは下（→ 上）に、
 * それも収まらないときは指す場所の中に置く。場所が無ければ画面の真ん中。
 * 画面からはみ出さないよう、最後に margin の内側に収める。
 * @param {object} args - 引数。
 * @param {?{left: number, top: number, right: number, bottom: number}} args.target - 指す場所の矩形（無ければ null）。
 * @param {{width: number, height: number, header: ?number, closeLeft: ?number}} args.balloon - 吹き出しの大きさ。
 *   `header` はヘッダーの帯の下の端、`closeLeft` は閉じるボタンの左の端（どちらも吹き出しの左上からの相対。
 *   無ければ見ない）。左右の辺のしっぽは帯の横に、上の辺のしっぽは閉じるボタンの上に出さない。
 * @param {{width: number, height: number, left: ?number}} args.viewport - 画面の大きさ（`left` は左の使えない幅。`hintViewport`）。
 * @param {Array<string>} [args.sides] - 置く側の候補（既定は右 → 左 → 下 → 上 → 中）。
 * @param {Array<object>} [args.avoid] - かぶせない矩形（練習相手のパネル。`findHintAvoidRects`）。かぶる置き方は、
 *   縦（横に置くとき）・横（縦に置くとき）にずらし、それでもかぶれば指す場所から離す方向にずらす。指す場所に
 *   かからない置き方を先に選び、無ければ指す場所にかかる面積がいちばん小さいもの、それも無ければ、かぶせない
 *   ことはあきらめて今までどおりに置く。指す場所が無い（真ん中に置く）ときも、かぶれば横・縦にずらす。
 * @param {?object} [args.clearance] - できるだけふさがないパレットかステージ（`findHintClearance`）。指す場所の中に
 *   置くときに、`avoid` をよけた置き方のうち、それにかからないものを先に選ぶ。無ければ、ステージのときだけ、スクリプトの
 *   左の端に少しだけ（`SCRIPT_EDGE` まで）かけて画面の左の端に置く。それもできなければ、かかっても `avoid` をよける。
 * @param {number} [args.gap] - 指す場所と吹き出しのすき間。
 * @param {number} [args.margin] - 画面の端から空ける幅。
 * @returns {{left: number, top: number, side: string, arrow: ?{x: number, y: number}}}
 *   吹き出しの左上（viewport 座標）・置いた側・矢印の位置（吹き出しの左上からの相対。無ければ null。ずらした結果、
 *   指す場所の真ん中が吹き出しの辺の外になったときも null — 角に寄せたしっぽは何も指さないため）。
 */
export const computeHintPlacement = ({
    target,
    balloon,
    viewport,
    sides,
    avoid = [],
    clearance = null,
    gap = 12,
    margin = 8,
}) => {
    const minLeft = (viewport.left || 0) + margin;
    const minTop = (viewport.top || 0) + margin;
    const maxLeft = Math.max(minLeft, viewport.width - balloon.width - margin);
    const maxTop = Math.max(minTop, viewport.height - balloon.height - margin);
    // しっぽ（矢印）を描ける位置か。画面に収める・かぶせない部品をよけるために吹き出しをずらすと、指す場所の
    // 真ん中が吹き出しの辺の外（上の端より上など）になることがある。そこで位置を辺の中に寄せて描くと、しっぽは
    // 何も指さずに角に出る（ヘッダーの閉じるボタンにかぶる白いひし形になる）ので、そのときは出さない
    const ARROW_INSET = 12;
    // 辺の中でも、ヘッダーの帯の横（左右の辺の上のほう）と閉じるボタンの上（上の辺の右の端）には出さない。
    // 帯の色の上に白いしっぽが出て、閉じるボタンの横の白いひし形に見える
    const headerBottom = balloon.header || 0;
    const closeLeft = typeof balloon.closeLeft === 'number' ? balloon.closeLeft : Infinity;
    const alongEdge = (offset, length, start = 0, end = length) =>
        offset >= start + ARROW_INSET && offset <= Math.min(length, end) - ARROW_INSET;
    const arrowFor = (l, t, side, anchor) => {
        if (!anchor) return null;
        const x = anchor.x - l;
        const y = anchor.y - t;
        const sideways = side === HINT_SIDES.RIGHT || side === HINT_SIDES.LEFT;
        const onTopEdge = side === HINT_SIDES.BOTTOM;
        const fits = sideways
            ? alongEdge(y, balloon.height, headerBottom)
            : alongEdge(x, balloon.width, 0, onTopEdge ? closeLeft : balloon.width);
        if (!fits) return null;
        return {
            x: clamp(x, ARROW_INSET, Math.max(ARROW_INSET, balloon.width - ARROW_INSET)),
            y: clamp(y, ARROW_INSET, Math.max(ARROW_INSET, balloon.height - ARROW_INSET)),
        };
    };
    const settle = (left, top, side, anchor) => {
        const l = clamp(left, minLeft, maxLeft);
        const t = clamp(top, minTop, maxTop);
        return { left: l, top: t, side, arrow: arrowFor(l, t, side, anchor) };
    };
    const boxOf = (p) => ({
        left: p.left,
        top: p.top,
        right: p.left + balloon.width,
        bottom: p.top + balloon.height,
    });
    const clearOf = (p, rects) => rects.every((a) => overlapArea(boxOf(p), a) === 0);
    const clearOfAvoid = (p) => clearOf(p, avoid);
    const clearOfKept = (p) => !clearance || clearOf(p, [clearance.stage || clearance.palette]);
    // スクリプトにかかっても、左の端だけか（スクリプトの始まりが吹き出しの右の端の近くにある）
    const onlyScriptEdges = (p) =>
        clearance.scripts.every(
            (s) => overlapArea(boxOf(p), s) === 0 || p.left + balloon.width - s.left <= SCRIPT_EDGE,
        );
    // かぶせない部品をよける置き方の候補（ずらす向きの順。`vertical` なら縦を先に）
    const shifts = (base, vertical) => {
        const tries = [base];
        avoid.forEach((a) => {
            const v = [
                { left: base.left, top: a.bottom + gap },
                { left: base.left, top: a.top - gap - balloon.height },
            ];
            const h = [
                { left: a.left - gap - balloon.width, top: base.top },
                { left: a.right + gap, top: base.top },
            ];
            tries.push(...(vertical ? [...v, ...h] : [...h, ...v]));
        });
        return tries;
    };
    if (!target) {
        // 横も縦も、使える範囲（サイドレールの右・課題バーの下）の真ん中に置く
        const areaLeft = viewport.left || 0;
        const areaTop = viewport.top || 0;
        const center = {
            left: areaLeft + (viewport.width - areaLeft - balloon.width) / 2,
            top: areaTop + (viewport.height - areaTop - balloon.height) / 2,
        };
        const placed = shifts(center, false)
            .map((t) => settle(t.left, t.top, HINT_SIDES.CENTER))
            .find(clearOfAvoid);
        return placed || settle(center.left, center.top, HINT_SIDES.CENTER);
    }
    const cx = (target.left + target.right) / 2;
    const cy = (target.top + target.bottom) / 2;
    const order =
        sides && sides.length > 0
            ? sides
            : [HINT_SIDES.RIGHT, HINT_SIDES.LEFT, HINT_SIDES.BOTTOM, HINT_SIDES.TOP, HINT_SIDES.INSIDE];
    const candidates = {
        [HINT_SIDES.RIGHT]: () => ({
            left: target.right + gap,
            top: cy - balloon.height / 2,
            fits: target.right + gap + balloon.width <= viewport.width - margin,
            anchor: { x: target.right, y: cy },
        }),
        [HINT_SIDES.LEFT]: () => ({
            left: target.left - gap - balloon.width,
            top: cy - balloon.height / 2,
            fits: target.left - gap - balloon.width >= margin,
            anchor: { x: target.left, y: cy },
        }),
        [HINT_SIDES.BOTTOM]: () => ({
            left: cx - balloon.width / 2,
            top: target.bottom + gap,
            fits: target.bottom + gap + balloon.height <= viewport.height - margin,
            anchor: { x: cx, y: target.bottom },
        }),
        [HINT_SIDES.TOP]: () => ({
            left: cx - balloon.width / 2,
            top: target.top - gap - balloon.height,
            fits: target.top - gap - balloon.height >= minTop,
            anchor: { x: cx, y: target.top },
        }),
        [HINT_SIDES.INSIDE]: () => ({ left: target.left + gap, top: target.top + gap, fits: true, anchor: null }),
    };
    if (avoid.length > 0) {
        // かぶせない部品があるとき: 候補ごとに、そのままの置き方とずらした置き方を試す
        let best = null;
        // 指す場所の中に置く候補（どれも同じ点）のうち、パレット（ステージ）にかからない最初のもの
        let insideOffKept = null;
        for (const side of order) {
            const make = candidates[side];
            if (!make) continue;
            const c = make();
            if (!c.fits) continue;
            const sideways = side === HINT_SIDES.TOP || side === HINT_SIDES.BOTTOM;
            for (const t of shifts({ left: c.left, top: c.top }, !sideways)) {
                const p = settle(t.left, t.top, side, c.anchor);
                if (!clearOfAvoid(p)) continue;
                const cost = side === HINT_SIDES.INSIDE ? Infinity : overlapArea(boxOf(p), target);
                if (cost === 0) return p;
                if (!best || cost < best.cost) best = { cost, p };
                if (cost === Infinity && !insideOffKept && clearOfKept(p)) insideOffKept = p;
            }
        }
        // 指す場所の外に置けるなら（cost が有限）そちらが先。中に置くしかないとき・よけられる所が 1 つも無いとき（1024×768 の
        // 横に長いスクリプト）だけ、パレット（ステージ）をよける
        if (clearance && (!best || best.cost === Infinity)) {
            if (insideOffKept) return insideOffKept;
            if (clearance.stage) {
                const edge = settle(minLeft, target.top + gap, HINT_SIDES.INSIDE, null);
                if (clearOfKept(edge) && clearOf(edge, clearance.panels) && onlyScriptEdges(edge)) return edge;
            }
        }
        if (best) return best.p;
    }
    for (const side of order) {
        const make = candidates[side];
        if (!make) continue;
        const c = make();
        if (c.fits) return settle(c.left, c.top, side, c.anchor);
    }
    // 横にも縦にも収まらない: 指す場所の中（はみ出すぶんは画面の内側に収める）
    const inside = candidates[HINT_SIDES.INSIDE]();
    return settle(inside.left, inside.top, HINT_SIDES.INSIDE, null);
};
