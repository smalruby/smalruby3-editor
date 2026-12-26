// 練習ゲームと本番の違いの一覧（docs/extension-koshien/README.md の「練習ゲームと本番の違い」・#3632）の文言。
// lessons.locale.js と同じく src/locales/{en,ja,ja-Hira}.js に spread する。
// 一覧の中身は docs の表と同じにする（ja の文と docs の表が同じかを、unit テストが確かめる）。
// 文の中の `…` は、画面ではコード（<code>）で出す。

const P = 'gui.koshienPracticeDifferences.';

/**
 * The groups of the list and the items in each, in the order they are shown.
 * `note` marks the groups with a short note after the heading.
 */
export const DIFFERENCE_GROUPS = [
    { key: 'notReproduced', items: ['turnTimeLimit'] },
    { key: 'stopsOnlyInMatch', note: true, items: ['emptyJoin', 'listItemInVariable', 'paletteListItem'] },
    { key: 'differentResult', items: ['routeFromUnseen', 'commandAfterEnd'] },
    { key: 'stopsOnlyInPractice', items: ['numericTextCompare'] },
    { key: 'blockValue', items: ['textTimesNumber', 'joinNumberVariables', 'outsideCoordinate'] },
];

/**
 * The id of a message of the list.
 * @param {string} name - The name after the prefix (`title`, `group.<key>`, `item.<key>.title` ...).
 * @returns {string} The id of the message.
 */
export const differenceMessageId = (name) => `${P}${name}`;

export const en = {
    [`${P}open`]: 'See the differences between the practice game and the real match',
    [`${P}title`]: 'Practice game and the real match',
    [`${P}intro`]:
        'The practice game is almost the same as the real match, but it differs in the points below. ' +
        'A program that runs in the practice game may stop in the real match.',
    [`${P}group.notReproduced`]: 'What the practice game does not reproduce',
    [`${P}group.stopsOnlyInMatch`]: 'Code the practice game does not stop, but the real match may stop',
    [`${P}group.stopsOnlyInMatch.note`]: '(the practice game cannot tell them apart)',
    [`${P}group.differentResult`]: 'Results that differ between the practice game and the real match',
    [`${P}group.stopsOnlyInPractice`]: 'Code only the practice game stops',
    [`${P}group.blockValue`]: 'Values that differ between the blocks and the real match (Ruby)',
    [`${P}item.turnTimeLimit.title`]: 'The time limit of a turn',
    [`${P}item.turnTimeLimit.text`]:
        'The real match limits the time to think in a turn. The practice game does not count the time, ' +
        'so you can run the commands one by one while you think.',
    [`${P}item.emptyJoin.title`]: '"join" with one empty side',
    [`${P}item.emptyJoin.text`]:
        '"join (rival coordinate) ()" written in Ruby without `.to_s` (`koshien.other_player + ""`) stops ' +
        'the real match with `NoMethodError` while the rival has not been seen. The practice game cannot ' +
        'tell it from `.to_s`, so it does not stop.',
    [`${P}item.listItemInVariable.title`]: 'An item out of the list put in a variable',
    [`${P}item.listItemInVariable.text`]:
        'If you put an item out of the range of a list in a variable and then calculate with it, the real ' +
        'match stops, but the practice game does not.',
    [`${P}item.paletteListItem.title`]: 'An item out of the list in a block clicked in the palette',
    [`${P}item.paletteListItem.text`]:
        'A block clicked without putting it in a script does not tell items out of the range of a list ' +
        '(this usually makes no difference).',
    [`${P}item.routeFromUnseen.title`]: 'A route from a coordinate not seen yet',
    [`${P}item.routeFromUnseen.text`]:
        'When the start of the route is a coordinate not seen yet (no value), the real match returns a list ' +
        'with one item. The practice game returns the route to the goal.',
    [`${P}item.commandAfterEnd.title`]: 'Commands after the goal or the time is up',
    [`${P}item.commandAfterEnd.text`]:
        'If the program keeps giving commands after the goal or after the time is up, the real match gives ' +
        'the error "このラウンドではもう行動できません" (you cannot act any more in this round) for each command. ' +
        'The practice game does not send the commands to the game and writes "The game is over" ' +
        'in the log only once.',
    [`${P}item.numericTextCompare.title`]: '< > with text that looks like a number',
    [`${P}item.numericTextCompare.text`]:
        'Comparing text that looks like a number (such as "answer") with text that does not by < or > ' +
        'stops only the practice game (the real match compares them as text).',
    [`${P}item.textTimesNumber.title`]: '(text) × (number)',
    [`${P}item.textTimesNumber.text`]: '"abc × 3" is 0 in the blocks and `"abcabcabc"` in the real match.',
    [`${P}item.joinNumberVariables.title`]: '"join" variables with 3 in them',
    [`${P}item.joinNumberVariables.text`]:
        'Joining two variables with 3 in them gives `"33"` in the blocks and `6` by addition in the real match.',
    [`${P}item.outsideCoordinate.title`]: 'The coordinate text "-1:0"',
    [`${P}item.outsideCoordinate.text`]:
        'A coordinate outside the map written as text (such as `"-1:0"`) reaches the real match as `[0, nil]`.',
};

export const ja = {
    [`${P}open`]: '練習ゲームと本番の違いを見る',
    [`${P}title`]: '練習ゲームと本番の違い',
    [`${P}intro`]:
        '練習ゲームは本番のゲームとほとんど同じですが、次のところが違います。' +
        '練習ゲームで動いても、本番で止まることがあります。',
    [`${P}group.notReproduced`]: '練習ゲームで再現しないこと',
    [`${P}group.stopsOnlyInMatch`]: '練習ゲームでは止まらないが、本番では止まることがある書き方',
    [`${P}group.stopsOnlyInMatch.note`]: '（練習ゲームでは見分けられないもの）',
    [`${P}group.differentResult`]: '練習ゲームと本番で結果が違うもの',
    [`${P}group.stopsOnlyInPractice`]: '練習ゲームだけが止まる書き方',
    [`${P}group.blockValue`]: 'ブロックと本番（Ruby）で値が違うもの',
    [`${P}item.turnTimeLimit.title`]: '1 ターンの制限時間',
    [`${P}item.turnTimeLimit.text`]:
        '本番には 1 ターンに考えてよい時間の上限があります。' +
        '練習ゲームでは時間を数えないので、1 命令ずつ考えながら動かせます。',
    [`${P}item.emptyJoin.title`]: '片側が空の「つなぐ」',
    [`${P}item.emptyJoin.text`]:
        '「(相手の座標) と () をつなぐ」を、ルビーで `.to_s` を使わずに書くと（`koshien.other_player + ""`）、' +
        'まだ相手を見ていないときに、本番では `NoMethodError` で止まります。' +
        '練習ゲームでは `.to_s` と見分けられないので止めません。',
    [`${P}item.listItemInVariable.title`]: '変数に入れたリストの範囲の外の項目',
    [`${P}item.listItemInVariable.text`]:
        '範囲の外の項目をいったん変数に入れてから計算に使うと、本番では止まりますが、練習ゲームでは止めません。',
    [`${P}item.paletteListItem.title`]: 'パレットで押したブロックのリストの範囲の外',
    [`${P}item.paletteListItem.text`]:
        'スクリプトに置かずに押したブロックでは、範囲の外の項目を見分けません（ふつうはこの違いは出ません）。',
    [`${P}item.routeFromUnseen.title`]: 'まだ見ていない座標から経路を計算する',
    [`${P}item.routeFromUnseen.text`]:
        '経路の計算の出発が、まだ見ていない座標（値が無い）のとき、本番は項目が 1 つのリストを返します。' +
        '練習ゲームはゴールまでの経路を返します。',
    [`${P}item.commandAfterEnd.title`]: 'ゴール・時間切れのあとの命令',
    [`${P}item.commandAfterEnd.text`]:
        'ゴールや時間切れのあとも命令を出し続けると、本番では命令のたびに「このラウンドではもう行動できません」になります。' +
        '練習ゲームでは命令をゲームに送らず、ログに「ゲームは終わりました」を 1 回だけ出します。',
    [`${P}item.numericTextCompare.title`]: '数に見える文字の ＜ ＞',
    [`${P}item.numericTextCompare.text`]:
        '「答え」のように数に見える文字を、数に見えない文字と ＜ ＞ で比べると、' +
        '練習ゲームだけが止まります（本番では文字どうしで比べます）。',
    [`${P}item.textTimesNumber.title`]: '(文字) × (数)',
    [`${P}item.textTimesNumber.text`]: '「abc × 3」は、ブロックでは 0、本番では `"abcabcabc"` になります。',
    [`${P}item.joinNumberVariables.title`]: '3 を入れた変数を「つなぐ」',
    [`${P}item.joinNumberVariables.text`]:
        '3 を入れた変数どうしをつなぐと、ブロックでは `"33"`、本番では足し算で `6` になります。',
    [`${P}item.outsideCoordinate.title`]: '座標の文字 "-1:0"',
    [`${P}item.outsideCoordinate.text`]:
        'マップの外の座標を文字で書くと（例: `"-1:0"`）、本番には `[0, nil]` として届きます。',
};

export const jaHira = {
    [`${P}open`]: 'れんしゅうゲームとほんばんのちがいをみる',
    [`${P}title`]: 'れんしゅうゲームとほんばんのちがい',
    [`${P}intro`]:
        'れんしゅうゲームはほんばんのゲームとほとんどおなじですが、つぎのところがちがいます。' +
        'れんしゅうゲームでうごいても、ほんばんでとまることがあります。',
    [`${P}group.notReproduced`]: 'れんしゅうゲームでさいげんしないこと',
    [`${P}group.stopsOnlyInMatch`]: 'れんしゅうゲームではとまらないが、ほんばんではとまることがあるかきかた',
    [`${P}group.stopsOnlyInMatch.note`]: '（れんしゅうゲームではみわけられないもの）',
    [`${P}group.differentResult`]: 'れんしゅうゲームとほんばんでけっかがちがうもの',
    [`${P}group.stopsOnlyInPractice`]: 'れんしゅうゲームだけがとまるかきかた',
    [`${P}group.blockValue`]: 'ブロックとほんばん（Ruby）であたいがちがうもの',
    [`${P}item.turnTimeLimit.title`]: '1 ターンのせいげんじかん',
    [`${P}item.turnTimeLimit.text`]:
        'ほんばんには 1 ターンにかんがえてよいじかんのじょうげんがあります。' +
        'れんしゅうゲームではじかんをかぞえないので、1 めいれいずつかんがえながらうごかせます。',
    [`${P}item.emptyJoin.title`]: 'かたがわがからの「つなぐ」',
    [`${P}item.emptyJoin.text`]:
        '「(あいてのざひょう) と () をつなぐ」を、ルビーで `.to_s` をつかわずにかくと（`koshien.other_player + ""`）、' +
        'まだあいてをみていないときに、ほんばんでは `NoMethodError` でとまります。' +
        'れんしゅうゲームでは `.to_s` とみわけられないのでとめません。',
    [`${P}item.listItemInVariable.title`]: 'へんすうにいれたリストのはんいのそとのこうもく',
    [`${P}item.listItemInVariable.text`]:
        'はんいのそとのこうもくをいったんへんすうにいれてからけいさんにつかうと、ほんばんではとまりますが、' +
        'れんしゅうゲームではとめません。',
    [`${P}item.paletteListItem.title`]: 'パレットでおしたブロックのリストのはんいのそと',
    [`${P}item.paletteListItem.text`]:
        'スクリプトにおかずにおしたブロックでは、はんいのそとのこうもくをみわけません（ふつうはこのちがいはでません）。',
    [`${P}item.routeFromUnseen.title`]: 'まだみていないざひょうからけいろをけいさんする',
    [`${P}item.routeFromUnseen.text`]:
        'けいろのけいさんのしゅっぱつが、まだみていないざひょう（あたいがない）のとき、' +
        'ほんばんはこうもくが 1 つのリストをかえします。れんしゅうゲームはゴールまでのけいろをかえします。',
    [`${P}item.commandAfterEnd.title`]: 'ゴール・じかんぎれのあとのめいれい',
    [`${P}item.commandAfterEnd.text`]:
        // 本番のエラーは、ひらがなの画面でも漢字で出るので、画面と同じ字で引き、読みをかっこで添える（#4127）。
        // 練習ゲームのログは言語の設定に合わせてひらがなで出るので、ひらがなのまま引く（#4209）。
        'ゴールやじかんぎれのあともめいれいをだしつづけると、ほんばんではめいれいのたびに' +
        '「このラウンドではもう行動できません」（このラウンドではもうこうどうできません）になります。' +
        'れんしゅうゲームではめいれいをゲームにおくらず、ログに「ゲームはおわりました」を 1 かいだけだします。',
    [`${P}item.numericTextCompare.title`]: 'かずにみえるもじの ＜ ＞',
    [`${P}item.numericTextCompare.text`]:
        '「こたえ」のようにかずにみえるもじを、かずにみえないもじと ＜ ＞ でくらべると、' +
        'れんしゅうゲームだけがとまります（ほんばんではもじどうしでくらべます）。',
    [`${P}item.textTimesNumber.title`]: '(もじ) × (かず)',
    [`${P}item.textTimesNumber.text`]: '「abc × 3」は、ブロックでは 0、ほんばんでは `"abcabcabc"` になります。',
    [`${P}item.joinNumberVariables.title`]: '3 をいれたへんすうを「つなぐ」',
    [`${P}item.joinNumberVariables.text`]:
        '3 をいれたへんすうどうしをつなぐと、ブロックでは `"33"`、ほんばんではたしざんで `6` になります。',
    [`${P}item.outsideCoordinate.title`]: 'ざひょうのもじ "-1:0"',
    [`${P}item.outsideCoordinate.text`]:
        'マップのそとのざひょうをもじでかくと（れい: `"-1:0"`）、ほんばんには `[0, nil]` としてとどきます。',
};
