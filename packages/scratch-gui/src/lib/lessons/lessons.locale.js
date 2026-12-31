// Locale strings for the lessons (コース › レッスン › チャレンジ).
// Kept next to the course data (like the tutorial category modules, #932) and
// spread into src/locales/{en,ja,ja-Hira}.js. Keys: `gui.lessons.<course|lesson|challenge>.<field>`.
// The strings of the course "チャットをつくろう" are in chat.locale.js (spread at the end of each locale).
import { en as catchEn, ja as catchJa, jaHira as catchJaHira } from './catch.locale';
import { en as chatEn, ja as chatJa, jaHira as chatJaHira } from './chat.locale';
import { en as controlEn, ja as controlJa, jaHira as controlJaHira } from './control.locale';
import { en as info1H1En, ja as info1H1Ja, jaHira as info1H1JaHira } from './info1-h1.locale';
import { en as info1H2En, ja as info1H2Ja, jaHira as info1H2JaHira } from './info1-h2.locale';
import { en as info1H4En, ja as info1H4Ja, jaHira as info1H4JaHira } from './info1-h4.locale';
import { en as info1H6En, ja as info1H6Ja, jaHira as info1H6JaHira } from './info1-h6.locale';
import { en as info1H7En, ja as info1H7Ja, jaHira as info1H7JaHira } from './info1-h7.locale';
import { en as info1H8En, ja as info1H8Ja, jaHira as info1H8JaHira } from './info1-h8.locale';
import { en as info1H9En, ja as info1H9Ja, jaHira as info1H9JaHira } from './info1-h9.locale';
import { en as info1H10En, ja as info1H10Ja, jaHira as info1H10JaHira } from './info1-h10.locale';
import { en as info1En, ja as info1Ja, jaHira as info1JaHira } from './info1.locale';
import { en as koshienRubyEn, ja as koshienRubyJa, jaHira as koshienRubyJaHira } from './koshien-ruby.locale';
import { en as koshienEn, ja as koshienJa, jaHira as koshienJaHira } from './koshien.locale';
import { en as microbitEn, ja as microbitJa, jaHira as microbitJaHira } from './microbit.locale';
import { en as polygonEn, ja as polygonJa, jaHira as polygonJaHira } from './polygon.locale';
import { en as regionEn, ja as regionJa, jaHira as regionJaHira } from './region.locale';
import { en as rhythmEn, ja as rhythmJa, jaHira as rhythmJaHira } from './rhythm.locale';
import { en as ruby2En, ja as ruby2Ja, jaHira as ruby2JaHira } from './ruby2.locale';
import { en as ruby3En, ja as ruby3Ja, jaHira as ruby3JaHira } from './ruby3.locale';
import { en as ruby4En, ja as ruby4Ja, jaHira as ruby4JaHira } from './ruby4.locale';
import { en as ruby5En, ja as ruby5Ja, jaHira as ruby5JaHira } from './ruby5.locale';
import { en as rubyEn, ja as rubyJa, jaHira as rubyJaHira } from './ruby.locale';

export const ja = {
    // 関連する教材（レッスン表と「できた！」の 1 行のカルーセル）。#2795
    'gui.lessons.materials.label': '関連する教材',
    'gui.lessons.materials.prev': '前の教材',
    'gui.lessons.materials.next': '次の教材',
    'gui.lessons.materials.count': '{index} / {total}',
    'gui.lessons.materials.note': '・ {note}',
    'gui.lessons.materials.titleAndNote': '{title} ・ {note}',
    'gui.lessons.materials.openLink': '新しいタブで開く',
    // レッスン表のいちばん下の「お知らせ」のカード（lib/lessons/announcements.js）。#3386
    'gui.lessons.announcement.kirakira-ruby.title': '『小学生から楽しむ きらきら Ruby プログラミング』',
    'gui.lessons.announcement.kirakira-ruby.note': 'Ruby のコースの続きを、本で学べるよ',
    'gui.lessons.announcement.standard-assignments.title': 'スモウルビーの標準課題（ワークシート）',
    'gui.lessons.announcement.standard-assignments.note': '授業でそのまま使えるワークシート',
    'gui.lessons.announcement.kairyudo-twoway-web.title': 'やってみよう！プログラミング',
    'gui.lessons.announcement.kairyudo-twoway-web.note': 'チャットアプリづくりを、ブラウザでためせるよ',
    'gui.lessons.announcement.kairyudo-twoway-web.from': '開隆堂出版',
    'gui.lessons.announcement.takao.title': 'スモウルビー開発者のたかおさんから',
    'gui.lessons.announcement.takao.note': 'プログラミングを楽しんでほしいな',
    'gui.lessons.announcement.takao.body':
        'こんにちは、スモウルビー開発者のたかおさんです。私はプログラミングが大好きです。ゲーム、文章、画像、動画。仕事で使うものから趣味のものまで、プログラミングでいろいろなものを作れます。もっと多くの人に知って、好きになってほしくて、スモウルビーを開発しています。慣れるまでには少し時間がかかるけど、できるようになると、いいことがたくさんあります。ぜひスモウルビーで、プログラミングを楽しんでください。',
    'gui.lessons.announcement.takao.from': 'スモウルビー開発者のたかおさん',
    'gui.lessons.material.kirakira-ruby-ch1.title': '『小学生から楽しむ きらきら Ruby プログラミング』第 1 章',
    'gui.lessons.material.kirakira-ruby-ch1.note': 'このコースで学ぶことが、本の第 1 章にまとまっているよ',
    'gui.lessons.material.kirakira-ruby-ch1.shortTitle': '『きらきらRuby』第1章',
    'gui.lessons.material.kirakira-ruby-ch1.shortNote': '学んだことのまとめが読めるよ',
    'gui.lessons.material.kairyudo-twoway-web.title': '開隆堂「やってみよう！プログラミング」',
    'gui.lessons.material.kairyudo-twoway-web.note': '教科書会社のページで、双方向性のあるコンテンツを作ってみよう',
    'gui.lessons.material.worksheet-d2-chat.title': 'ワークシート「双方向性のあるコンテンツ」',
    'gui.lessons.material.worksheet-d2-chat.note': 'スモウルビーのワークシートで、チャットの作り方をふりかえろう',
    'gui.lessons.material.worksheet-d3-control.title': 'ワークシート「計測・制御」',
    'gui.lessons.material.worksheet-d3-control.note': 'スモウルビーのワークシートで、計測と制御をふりかえろう',
    'gui.lessons.material.worksheet-hs-koshien.title': 'ワークシート「スモウルビー甲子園にちょうせん」',
    'gui.lessons.material.worksheet-hs-koshien.note':
        '命令の一覧・座標の方眼・作戦シート・練習マップを印刷して、画面の横に置こう',
    // コースのカテゴリ（レッスン表の見出し）と、コース名の横の対象の印（教科・学年）。#2792
    'gui.lessons.courseCategory.basics': 'きほん',
    'gui.lessons.courseCategory.sound-and-shapes': '音と図形',
    'gui.lessons.courseCategory.apps-and-games': 'アプリ・ゲーム',
    'gui.lessons.courseCategory.hardware': 'ハードウェア',
    'gui.lessons.subject.general': '各教科',
    'gui.lessons.subject.math': '算数',
    'gui.lessons.subject.music': '音楽',
    'gui.lessons.subject.social-studies': '社会',
    'gui.lessons.subject.science': '理科',
    'gui.lessons.subject.class-activities': '学級活動',
    'gui.lessons.subject.technology': '技術',
    'gui.lessons.subject.informatics': '情報',
    'gui.lessons.audience.elementary': '小学 {grade} 年生',
    'gui.lessons.audience.juniorHigh': '中学 {grade} 年生',
    'gui.lessons.audience.highSchool': '高校 {grade} 年生',
    'gui.lessons.audience.from': '{grade}〜',
    'gui.lessons.audience.label': '{subject}・{grades}',
    'gui.lessons.course.kyou-kara-programmer.name': 'きょうからプログラマー',
    'gui.lessons.course.kyou-kara-programmer.description':
        'キーやクリックでネコを動かしたり、音を鳴らしたり、質問したりしながら、くり返し・もし〜なら・変数・メッセージ・リストといったプログラムの基本を学べるよ。',
    'gui.lessons.lesson.blocks-l0.name': 'スモウルビーをたんけんしよう',
    'gui.lessons.challenge.blocks-l0-drag-cat.name': 'ネコをつかんで動かそう',
    'gui.lessons.challenge.blocks-l0-drag-cat.task': 'ステージのネコを、マウスでつかんで\n好きなところへ動かそう',
    'gui.lessons.challenge.blocks-l0-drag-cat.step1':
        'ここがステージ。ネコのようなキャラクターをスプライトというよ。\nステージのネコを、マウスでつかんで動かそう。好きなところへ動けば OK。',
    'gui.lessons.challenge.blocks-l0-drag-cat.debug1': 'ネコの上でマウスのボタンを押したまま動かして、はなそう。',
    'gui.lessons.challenge.blocks-l0-click-block.name': 'ブロックを押してみよう',
    'gui.lessons.challenge.blocks-l0-click-block.task':
        'ブロックパレット（左の、ブロックがならんでいるところ）の「10 歩動かす」を押してみよう。\nネコが動くよ',
    'gui.lessons.challenge.blocks-l0-click-block.step1':
        'ここがブロックパレット。\n青い「動き」の「10 歩動かす」を、ブロックパレットの中で 1 回押そう。',
    'gui.lessons.challenge.blocks-l0-click-block.step2': 'ステージのネコを見よう。右へ少し動いていれば OK。',
    'gui.lessons.challenge.blocks-l0-click-block.wrongPlace':
        'それはスクリプトエリアのブロックだよ。ブロックパレットの中の「10 歩動かす」を押そう。',
    'gui.lessons.challenge.blocks-l0-click-block.debug1': 'ドラッグしないで、ブロックパレットの中で 1 回押そう。',
    'gui.lessons.challenge.blocks-l0-snap.name': '置いて、くっつけよう',
    'gui.lessons.challenge.blocks-l0-snap.task':
        '「10 歩動かす」と「15 度回す」をスクリプトエリアに置いて、\nくっつけて押そう',
    'gui.lessons.challenge.blocks-l0-snap.step1':
        '右の広いところが、スクリプトエリアだよ。\nブロックパレットの青い「10 歩動かす」を、スクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l0-snap.step2':
        '青い「15 度回す」（矢印が右まわりのほう）を、「10 歩動かす」の下にくっつけよう。\nカチッとはまれば OK。まちがえてくっつけたら、下のブロックをドラッグすると外れるよ。',
    'gui.lessons.challenge.blocks-l0-snap.step3':
        'スクリプトエリアのブロックを 1 回押そう。\nネコが動いて、向きも少しかわれば OK。',
    'gui.lessons.challenge.blocks-l0-snap.debug1': 'はなれていると、1 つしか動かないよ。',
    'gui.lessons.challenge.blocks-l0-snap.debug2': 'ブロックパレットではなく、スクリプトエリアのブロックを押そう。',
    'gui.lessons.challenge.blocks-l0-flag.name': '緑の旗で動かそう・止めよう',
    'gui.lessons.challenge.blocks-l0-flag.task':
        '「旗が押されたとき」をいちばん上にくっつけて、緑の旗（ステージの左上の旗）を押そう。\n止めるときは停止ボタン（緑の旗の右の赤い ●）',
    'gui.lessons.challenge.blocks-l0-flag.step1':
        '黄色い「イベント」の「旗が押されたとき」を、「10 歩動かす」に重ねてはなそう。\nいちばん上にくっつけば OK。\n見つからないときは、左の黄色い「イベント」を押そう。',
    'gui.lessons.challenge.blocks-l0-flag.step2':
        '動いているプログラムを止めるときは、停止ボタン（赤い ●）を押すよ。\nいまは、押さなくていいよ。',
    'gui.lessons.challenge.blocks-l0-flag.step3': 'ステージの上の緑の旗を押そう。ネコが動けば OK。',
    'gui.lessons.challenge.blocks-l0-flag.debug1': '「旗が押されたとき」は、ブロックの上にくっつけよう。',
    'gui.lessons.challenge.blocks-l0-change-number.name': '数と ▼ を変えよう',
    'gui.lessons.challenge.blocks-l0-change-number.task':
        '「15 度回す」の「15」を「90」に変えて、「マウスのポインターへ行く」の ▼ で「どこかの場所」をえらぼう。\n緑の旗を押そう。いらないブロックは、ブロックパレットへもどすと消える',
    'gui.lessons.challenge.blocks-l0-change-number.step1':
        '「15 度回す」の白いところの「15」を押して、「90」に書きかえよう。',
    'gui.lessons.challenge.blocks-l0-change-number.step2':
        '「マウスのポインターへ行く」の ▼ を押して、「どこかの場所」をえらぼう。',
    'gui.lessons.challenge.blocks-l0-change-number.step3':
        'いらないブロックは、ブロックパレットへドラッグしてもどすと消えるよ。\nいまは、消さなくていいよ。',
    'gui.lessons.challenge.blocks-l0-change-number.step4':
        '緑の旗を押そう。ネコが大きく回って、ちがう場所へ動けば OK。',
    'gui.lessons.challenge.blocks-l0-change-number.debug1': '数と ▼ を変えたら、もう一度緑の旗を押そう。',
    'gui.lessons.challenge.blocks-l0-change-number.debug2':
        'いらないブロックは、右クリックして「ブロックを削除」をえらんでも消せるよ。',
    'gui.lessons.challenge.blocks-l0-tabs.name': 'タブをめぐろう',
    'gui.lessons.challenge.blocks-l0-tabs.task':
        'シマラビには絵が 2 つあり、旗で動くブロックもあるよ。コスチュームタブ（左上の「コスチューム」と書いてあるところ）で、2 つめの絵をえらぼう。\n音タブ（左上の「音」と書いてあるところ）で ▶ を押して「Chirp」という名前の音を聞こう。コードタブ（左上の「コード」と書いてあるところ）にもどったら、さいごにルビータブ（左上の「ルビー」と書いてあるところ）を開こう。コードタブのブロックが、ルビータブでは Ruby（ルビー）という文字で書かれているよ',
    'gui.lessons.challenge.blocks-l0-tabs.step1':
        'コスチュームタブ（左上の「コスチューム」と書いてあるところ）を押そう。',
    'gui.lessons.challenge.blocks-l0-tabs.step2':
        '左にならんだ絵の 2 つめを押そう。ステージのシマラビの絵がかわれば OK。',
    'gui.lessons.challenge.blocks-l0-tabs.step3': '音タブ（左上の「音」と書いてあるところ）を押そう。',
    'gui.lessons.challenge.blocks-l0-tabs.step4': '▶（再生ボタン）を押そう。「Chirp」という名前の音が聞こえれば OK。',
    'gui.lessons.challenge.blocks-l0-tabs.step5':
        'コードタブ（左上の「コード」と書いてあるところ）を押して、もどろう。\n旗を押すと、ブロックのとおりにシマラビが動くよ。',
    'gui.lessons.challenge.blocks-l0-tabs.step6':
        'さいごに、ルビータブ（左上の「ルビー」と書いてあるところ）を押そう。\nコードタブのブロックが、Ruby（ルビー）の文で書かれていれば OK。\nプログラムは、ブロックのほかに Ruby という文字でも書けるよ。\n文の上の小さな字（ふりがな）で、何をするのかが読めるよ。',
    'gui.lessons.challenge.blocks-l0-tabs.debug1': 'ステージのシマラビが、2 つめの絵になっているか見よう。',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.name': 'なかまと背景をふやそう',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.task':
        'スプライトを選ぶボタン（右下の、ネコの顔の丸いボタン）から、好きなスプライトを 1 つ足そう。\n背景（ステージのうしろの絵）も、背景を選ぶボタン（いちばん右下の丸いボタン）で 1 つえらぼう',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.step1':
        'スプライトを選ぶボタン（ネコの顔の丸いボタン）を押して、好きなスプライトをえらぼう。\nステージのスプライトがふえたら OK。',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.step2':
        '背景を選ぶボタン（いちばん右下の丸いボタン）を押して、好きな背景をえらぼう。\nステージのうしろの絵がかわれば OK。',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.debug1':
        'ボタンを押すと、えらぶページが開くよ。好きなものを押そう。',
    'gui.lessons.challenge.blocks-l0-where.name': 'どこでしょう？',
    'gui.lessons.challenge.blocks-l0-where.task':
        'まず、画面の場所の名前を覚えよう。「ブロックパレットはどこ？」のように聞かれたら、\nその場所をクリックしよう。まちがえると、答えの場所が光るよ。5 問あるよ',
    'gui.lessons.challenge.blocks-l0-where.step1':
        'ここに問題が出るよ。ここかなと思う場所をクリックしよう。「せいかい！」と出れば OK。\n知らなくても大丈夫。まちがえると、答えの場所が光るよ。',
    'gui.lessons.lesson.blocks-l1.name': 'うごかしてみよう',
    'gui.lessons.lesson.blocks-l2.name': 'えらんで たずねよう',
    'gui.lessons.lesson.blocks-l3.name': 'おぼえて つたえよう',
    'gui.lessons.challenge.blocks-l1-key-sound.name': 'キーで音を鳴らそう',
    'gui.lessons.challenge.blocks-l1-key-sound.task': 'スペースキーを押したら、\nネコが「ニャー」と鳴くようにしよう',
    'gui.lessons.challenge.blocks-l1-key-sound.step1':
        '黄色い「イベント」の「スペースキーが押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-key-sound.step2':
        'その下に、ピンクの「音」の「終わるまでニャーの音を鳴らす」をくっつけよう。カチッとはまれば OK。',
    'gui.lessons.challenge.blocks-l1-key-sound.step3':
        'ステージを 1 回押してから、スペースキーを押そう。ネコが「ニャー」と鳴けば OK。',
    'gui.lessons.challenge.blocks-l1-key-sound.debug1': '鳴らないときは、パソコンの音量を見よう。',
    'gui.lessons.challenge.blocks-l1-key-sound.debug2': 'ブロックがはなれていると、下のブロックは動かないよ。',
    'gui.lessons.challenge.blocks-l1-arrow-move.name': '矢印キーで動かそう',
    'gui.lessons.challenge.blocks-l1-arrow-move.task': '上向き矢印キーで上へ、下向き矢印キーで下へ、ネコを動かそう',
    'gui.lessons.challenge.blocks-l1-arrow-move.image': '上向き矢印キーでネコが上へ、下向き矢印キーで下へ動く',
    'gui.lessons.challenge.blocks-l1-arrow-move.step1':
        '黄色い「イベント」の「上向き矢印キーが押されたとき」をスクリプトエリアへドラッグしよう。\n▼ が「上向き矢印」になっていれば OK。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step2':
        'その下に、青い「動き」の「y座標を 10 ずつ変える」をくっつけよう。\ny は上下、x は左右のことだよ。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step3':
        '「上向き矢印キーが押されたとき」を右クリックして、「複製」をえらぼう。\n同じかたまりが 2 つになれば OK。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step4': '2 つめのかたまりの ▼ を押して、「下向き矢印」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step5':
        '2 つめのかたまりの「10」を押して、「-10」に書きかえよう。\n「-」（マイナス）を付けると、下へ動くよ。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step6':
        'ステージを 1 回押してから、上向き矢印キーと下向き矢印キーを押そう。\nネコが上と下に動けば OK。',
    'gui.lessons.challenge.blocks-l1-arrow-move.debug1':
        '動かないときは、ステージを 1 回クリックしてからキーを押そう。',
    'gui.lessons.challenge.blocks-l1-arrow-move.debug2':
        '下に動かないときは、数が「-10」（マイナス）になっているか見よう。',
    'gui.lessons.challenge.blocks-l1-click-say.name': '押したら話そう',
    'gui.lessons.challenge.blocks-l1-click-say.task':
        'ネコに好きなコスチュームを足して、\n押したら「こんにちは！」と言って、見た目がかわるようにしよう',
    'gui.lessons.challenge.blocks-l1-click-say.step1': '左上の「コスチューム」タブを押そう。',
    'gui.lessons.challenge.blocks-l1-click-say.step2':
        '左下のボタンを押して、好きなコスチュームを 1 つえらぼう。左の絵が 1 つふえたら OK。',
    'gui.lessons.challenge.blocks-l1-click-say.step3': '左上の「コード」タブを押して、もどろう。',
    'gui.lessons.challenge.blocks-l1-click-say.step4':
        '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-click-say.step5':
        'その下に、紫の「見た目」の「こんにちは！と 2 秒言う」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-click-say.step6':
        'その下に、紫の「見た目」の「次のコスチュームにする」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-click-say.step7':
        'まちがえて置いたブロックは、ブロックパレットへドラッグしてもどすと消えるよ。',
    'gui.lessons.challenge.blocks-l1-click-say.step8': 'ステージのスプライトを押そう。話して、見た目がかわれば OK。',
    'gui.lessons.challenge.blocks-l1-click-say.debug1':
        '何も起きないときは、ステージのスプライトそのものを押しているか見よう。',
    'gui.lessons.challenge.blocks-l1-click-say.debug2':
        'プログラムを入れたスプライトと、押したスプライトが同じか、スプライトペインで確かめよう。',
    'gui.lessons.challenge.blocks-l1-repeat.name': 'くり返そう',
    'gui.lessons.challenge.blocks-l1-repeat.task':
        '1 のキーを押したら、\n「Canyon」という名前の背景と「Arctic」という名前の背景に、3 回かわるようにしよう',
    'gui.lessons.challenge.blocks-l1-repeat.step1':
        'いちばん右下の、背景を選ぶボタンを押して、「Canyon」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-repeat.step2': '同じボタンで、「Arctic」も足そう。',
    'gui.lessons.challenge.blocks-l1-repeat.step3':
        '右下の「背景」と書いてあるところ（ステージ）を押そう。\n背景を変えるプログラムは、ステージに書くよ。',
    'gui.lessons.challenge.blocks-l1-repeat.step4':
        '黄色い「イベント」の「1 キーが押されたとき」を置こう。▼ が「1」になっていれば OK。',
    'gui.lessons.challenge.blocks-l1-repeat.step5':
        'その下に、オレンジの「制御」の「繰り返す」をくっつけよう。数が 3 になっていれば OK。',
    'gui.lessons.challenge.blocks-l1-repeat.step6':
        '「繰り返す」の口の中に、紫の「背景を Canyon にする」と、オレンジの「1 秒待つ」を入れよう。',
    'gui.lessons.challenge.blocks-l1-repeat.step7':
        '同じ 2 つを、「繰り返す」の口の中の、いちばん下にもう 1 組入れよう。',
    'gui.lessons.challenge.blocks-l1-repeat.step8':
        'いま入れた「背景を Canyon にする」の ▼ で、「Arctic」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-repeat.step9':
        'ステージを 1 回押してから、1 のキーを押そう。2 つの背景が、3 回くり返してかわれば OK。',
    'gui.lessons.challenge.blocks-l1-repeat.debug1':
        '1 回しかかわらないときは、ブロックが「繰り返す」の口の中に入っているか見よう。',
    'gui.lessons.challenge.blocks-l1-repeat.debug2': 'すぐ終わるときは「1 秒待つ」が入っているか見よう。',
    // おいかけよう・つかまえよう（書籍の第 1 章の「ネコがマウスを追いかけ、つかまえる」・#2805）
    'gui.lessons.challenge.blocks-l2-chase.name': 'おいかけよう',
    'gui.lessons.challenge.blocks-l2-chase.task':
        '緑の旗を押したら、ネコがマウスのポインターを\nずっと追いかけるようにしよう',
    'gui.lessons.challenge.blocks-l2-chase.step1':
        '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l2-chase.step2': 'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l2-chase.step3':
        '「ずっと」の口の中に、青い「動き」の「マウスのポインターへ向ける」を入れよう。\nネコがマウスのほうを向くよ。',
    'gui.lessons.challenge.blocks-l2-chase.step4':
        '「マウスのポインターへ向ける」の下に、青い「10 歩動かす」をくっつけよう。\n向いて進むのをずっとくり返すから、追いかけるよ。',
    'gui.lessons.challenge.blocks-l2-chase.step5':
        '緑の旗を押して、マウスをステージの上で動かそう。ネコがマウスを追いかければ OK。\n止めるときは、赤い●の停止ボタンを押そう。',
    'gui.lessons.challenge.blocks-l2-chase.debug1':
        '1 回しか向かないときは、「向ける」と「動かす」が「ずっと」の中に入っているか見よう。',
    'gui.lessons.challenge.blocks-l2-chase.debug2':
        'マウスの場所へとんでいくときは、「へ行く」ではなく「へ向ける」を使おう。',
    'gui.lessons.challenge.blocks-l1-if.name': 'もし〜なら',
    'gui.lessons.challenge.blocks-l1-if.task':
        'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言うようにしよう',
    'gui.lessons.challenge.blocks-l1-if.step1':
        '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-if.step2': 'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-if.step3':
        '「ずっと」の口の中に、オレンジの「制御」の「もし〜なら でなければ」を入れよう。\n口が 2 つあるほうだよ。',
    'gui.lessons.challenge.blocks-l1-if.step4':
        '「もし」と「なら」のあいだに、水色の「調べる」の六角形の「マウスのポインターに触れた」を入れよう。',
    'gui.lessons.challenge.blocks-l1-if.step5': '上の口の中に、紫の「見た目」の「くすぐったい！と言う」を入れよう。',
    'gui.lessons.challenge.blocks-l1-if.step6':
        '「でなければ」の下の口の中に、「くすぐったい！と言う」をもう 1 つ入れよう。',
    'gui.lessons.challenge.blocks-l1-if.step7':
        'いま入れた「言う」の「くすぐったい！」を、「さわってみて」に書きかえよう。',
    'gui.lessons.challenge.blocks-l1-if.step8':
        '緑の旗を押して、マウスをネコに重ねたり、はなしたりしよう。言うことがかわれば OK。\n止めるときは、赤い●の停止ボタンを押そう。',
    'gui.lessons.challenge.blocks-l1-if.debug1':
        'セリフがかわらないときは、「言う」が「もし」の中と「でなければ」の中に 1 つずつ入っているか見よう。',
    'gui.lessons.challenge.blocks-l1-if.debug2': '1 回しか調べないときは、「ずっと」の中に入っているか見よう。',
    'gui.lessons.challenge.blocks-l1-if.debug3':
        '日本語は、キーボードの「半角／全角」のキーで切りかえて入力しよう。ローマ字がむずかしければ、ちがう文字でもいいよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.name': '聞いて答えよう',
    'gui.lessons.challenge.blocks-l1-ask-answer.task':
        'ネコを押したら名前を聞いて、\n答えた名前と、答えるまでにかかった秒数を言うようにしよう',
    'gui.lessons.challenge.blocks-l1-ask-answer.step1':
        '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step2':
        '水色の「調べる」の「タイマーをリセット」を、下にくっつけよう。タイマーは 0 から数えはじめるよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step3':
        'その下に、水色の「聞いて待つ」をくっつけよう。「なまえは？」と聞くよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step4': 'その下に、紫の「見た目」の「2 秒言う」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step5':
        '緑の「演算」の「（ ）と（ ）」を、「2 秒言う」の言葉の白いところに入れよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step6': '「と」の左に、水色の丸い「タイマー」を入れよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step7': '「と」の右に、「秒でした」と書こう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step8': '「2 秒言う」をもう 1 つ、いちばん下にくっつけよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step9':
        '水色の丸い「答え」を、いま置いた「2 秒言う」の言葉の白いところに入れよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step10':
        'ネコを押して、出てきたらんに名前を書いて ✓ を押そう。ネコが秒数と名前を言えば OK。',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug1':
        '「答え」という文字を言ってしまうときは、文字を書いたのではなく、丸い「答え」のブロックを入れたか見よう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug2':
        '秒数がとても大きいときは、「タイマーをリセット」が「聞いて待つ」の前にあるか見よう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug3':
        '日本語は、キーボードの「半角／全角」のキーで切りかえて入力しよう。ローマ字がむずかしければ、ちがう文字でもいいよ。',
    'gui.lessons.challenge.blocks-l1-quiz.name': 'クイズを作ろう',
    'gui.lessons.challenge.blocks-l1-quiz.task':
        'ネコを押したら「4＋3＝？」と聞いて、\n7 なら「正解です」、ちがえば「ちがいます」と言うようにしよう',
    'gui.lessons.challenge.blocks-l1-quiz.step1':
        '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step2':
        'その下に、水色の「調べる」の「4+3=? と聞いて待つ」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step3':
        'その下に、オレンジの「制御」の「もし〜なら でなければ」をくっつけよう。\n口が 2 つあるほうだよ。',
    'gui.lessons.challenge.blocks-l1-quiz.step4': '上の口の中に、紫の「見た目」の「正解ですと 2 秒言う」を入れよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step5':
        '「でなければ」の下の口の中に、「正解ですと 2 秒言う」をもう 1 つ入れよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step6':
        'いま入れた「2 秒言う」の「正解です」を、「ちがいます」に書きかえよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step7':
        '「もし」と「なら」のあいだに、緑の「演算」の六角形の「=」を入れよう。右は 7 のままでいいよ。',
    'gui.lessons.challenge.blocks-l1-quiz.step8': '「=」の左の白いところに、水色の丸い「答え」を入れよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step9':
        'ネコを押して、出てきたらんに 7 と書いて ✓ を押そう。ネコが「正解です」と言えば OK。\nもう 1 回押して、7 じゃない数も試そう。「ちがいます」と言えば OK。',
    'gui.lessons.challenge.blocks-l1-quiz.debug1':
        'いつも「ちがいます」になるときは、「=」の左に「答え」、右に 7 が入っているか見よう。数は半角の 7 で入れよう。',
    'gui.lessons.challenge.blocks-l1-count.name': '数えよう',
    'gui.lessons.challenge.blocks-l1-count.task':
        'ネコを押した回数を数えて、その数を言うようにしよう。\n3 回押してみよう',
    'gui.lessons.challenge.blocks-l1-count.step1':
        'オレンジの「変数」の「変数を作る」を押して、「回数」という名前で作ろう。ステージの左上に出たら OK。',
    'gui.lessons.challenge.blocks-l1-count.step2':
        '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-count.step3':
        'その下に、「変数」の「回数を 0 にする」をくっつけよう。旗を押すたびに、0 にもどるよ。',
    'gui.lessons.challenge.blocks-l1-count.step4':
        '2 つめのプログラムを作ろう。黄色い「このスプライトが押されたとき」を、はなれた場所に置こう。',
    'gui.lessons.challenge.blocks-l1-count.step5': 'その下に、「変数」の「回数を 1 ずつ変える」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-count.step6': 'その下に、紫の「見た目」の「言う」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-count.step7': 'オレンジの丸い「回数」を、「言う」の白いところに入れよう。',
    'gui.lessons.challenge.blocks-l1-count.step8': '緑の旗を押してから、ネコを 3 回押そう。ネコが「3」と言えば OK。',
    'gui.lessons.challenge.blocks-l1-count.debug1':
        '押すたびに 1 にもどるときは、「0 にする」が「このスプライトが押されたとき」のほうに入っていないか見よう。',
    'gui.lessons.challenge.blocks-l1-broadcast.name': 'なかまに合図しよう',
    'gui.lessons.challenge.blocks-l1-speak.name': 'しゃべらせよう',
    'gui.lessons.challenge.blocks-l1-message-list.name': 'メッセージをためよう',
    // チャレンジ 9〜11
    'gui.lessons.challenge.blocks-l1-broadcast.task':
        'ペンギンを足して、\nネコを押したらペンギンが「やあ！」と言うようにしよう',
    'gui.lessons.challenge.blocks-l1-broadcast.step1':
        '右下のスプライトペインの「スプライトを選ぶ」を押して、「Penguin」という名前のペンギンをえらぼう。\nスプライトペインに、ペンギンがふえたら OK。',
    'gui.lessons.challenge.blocks-l1-broadcast.step2':
        'スプライトペインで**ネコをえらぼう**。はじめに、ネコのプログラムを作るよ。',
    'gui.lessons.challenge.blocks-l1-broadcast.step3':
        '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step4':
        'その下に、黄色い「（ ）を送る」をくっつけよう。\n**▼ の「新しいメッセージ」**を押して、「あいさつ」を作ろう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step5':
        'スプライトペインで**ペンギンをえらぼう**。スクリプトエリアが空になるよ。\nプログラムは、スプライトごとにあるんだ。',
    'gui.lessons.challenge.blocks-l1-broadcast.step6':
        '黄色い「（ ）を受け取ったとき」をスクリプトエリアへドラッグしよう。\n▼ が「あいさつ」になっていれば OK。ちがうときは、▼ でえらぼう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step7':
        'その下に、紫の「見た目」の「やあ！と 2 秒言う」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step8':
        'ステージのネコを押そう。ペンギンが「やあ！」と言えば OK。\nネコがかくれているときは、ペンギンをドラッグして動かそう。',
    'gui.lessons.challenge.blocks-l1-broadcast.debug1':
        'ペンギンが言わないときは、「送る」と「受け取ったとき」のメッセージの名前が同じか見よう。',
    'gui.lessons.challenge.blocks-l1-broadcast.debug2': 'ペンギンのプログラムを、ネコに書いていないかも見よう。',
    'gui.lessons.challenge.blocks-l3-catch.name': 'つかまえよう',
    'gui.lessons.challenge.blocks-l3-catch.task':
        'ネズミを足して、ネズミがマウスのポインターについていくようにしよう。\nネコはネズミを追いかけて、つかまえたら「つかまえた！」と言うようにしよう',
    'gui.lessons.challenge.blocks-l3-catch.step1':
        '右下のスプライトペインの「スプライトを選ぶ」を押して、「Mouse1」という名前のネズミをえらぼう。\nスプライトペインに、ネズミがふえたら OK。',
    'gui.lessons.challenge.blocks-l3-catch.step2':
        'はじめに、ネズミのプログラムを作ろう。スプライトペインで「Mouse1」がえらばれていれば OK。\n黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l3-catch.step3': 'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l3-catch.step4':
        '「ずっと」の口の中に、青い「動き」の「（ ）へ行く」を入れよう。\n▼ で「マウスのポインター」をえらぼう。',
    'gui.lessons.challenge.blocks-l3-catch.step5':
        'スプライトペインで**ネコをえらぼう**。スクリプトエリアが空になるよ。\nネコのプログラムは、ネコをえらんでから作るよ。',
    'gui.lessons.challenge.blocks-l3-catch.step6':
        '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l3-catch.step7': 'その下に、オレンジの「制御」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l3-catch.step8':
        '「ずっと」の口の中に、青い「動き」の「（ ）へ向ける」を入れよう。\n▼ で「Mouse1」をえらぼう。',
    'gui.lessons.challenge.blocks-l3-catch.step9': '「Mouse1 へ向ける」の下に、青い「10 歩動かす」をくっつけよう。',
    'gui.lessons.challenge.blocks-l3-catch.step10':
        '「10 歩動かす」の下に、オレンジの「制御」の「もし〜なら」をくっつけよう。\n「ずっと」の口の中に入っていれば OK。',
    'gui.lessons.challenge.blocks-l3-catch.step11':
        '「もし」と「なら」のあいだに、水色の「調べる」の六角形の「（ ）に触れた」を入れよう。\n▼ で「Mouse1」をえらぼう。',
    'gui.lessons.challenge.blocks-l3-catch.step12':
        '「もし」の口の中に、紫の「見た目」の「つかまえた！と言う」を入れよう。',
    'gui.lessons.challenge.blocks-l3-catch.step13':
        '緑の旗を押して、マウスでネズミをにがそう。ネコがつかまえて「つかまえた！」と言えば OK。\nできたら、ファイルメニューの「コンピューターに保存する」で、名前を付けて保存しよう。',
    'gui.lessons.challenge.blocks-l3-catch.debug1':
        'ネコがマウスのほうへ行くときは、「へ向ける」と「に触れた」の ▼ が「Mouse1」になっているか見よう。',
    'gui.lessons.challenge.blocks-l3-catch.debug2':
        'ネズミのプログラムを、ネコに書いていないかも見よう。言う文字は、ちがう文字でもいいよ。',
    'gui.lessons.challenge.blocks-l1-speak.task':
        '拡張機能「音声合成」を足して、\nネコを押したら「ボタンが押されました」としゃべるようにしよう',
    'gui.lessons.challenge.blocks-l1-speak.step1':
        '左下の拡張機能のボタンを押して、「音声合成」をえらぼう。\nブロックパレットに「音声合成」のなかまがふえたら OK。',
    'gui.lessons.challenge.blocks-l1-speak.step2':
        '黄色い「イベント」の「このスプライトが押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-speak.step3':
        'その下に、緑の「音声合成」の「ボタンが押されましたとしゃべる」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-speak.step4':
        'ステージのネコを押そう。「ボタンが押されました」と声が聞こえれば OK。',
    'gui.lessons.challenge.blocks-l1-speak.debug1':
        '声が出ないときは、パソコンの音量を見よう。音声合成はインターネットにつながっていないと使えないよ。',
    'gui.lessons.challenge.blocks-l1-message-list.task':
        'ネコを押したら「メッセージは？」と聞いて、\n答えをリスト「トーク」にためよう。\n3 つためてみよう',
    'gui.lessons.challenge.blocks-l1-message-list.step1':
        'オレンジの「変数」の「リストを作る」を押して、「トーク」という名前で作ろう。ステージに空の箱が出たら OK。',
    'gui.lessons.challenge.blocks-l1-message-list.step2':
        '黄色い「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step3':
        'その下に、「変数」の「トークのすべてを削除する」をくっつけよう。旗を押すたびに、箱が空になるよ。',
    'gui.lessons.challenge.blocks-l1-message-list.step4':
        '2 つめのプログラムを作ろう。黄色い「このスプライトが押されたとき」を、はなれた場所に置こう。',
    'gui.lessons.challenge.blocks-l1-message-list.step5':
        'その下に、水色の「調べる」の「メッセージは？と聞いて待つ」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step6':
        'その下に、「変数」の「（ ）をトークに追加する」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step7':
        '水色の丸い「答え」を、いま置いたブロックの白いところに入れよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step8':
        '緑の旗を 1 回押そう。\nネコを押して、出てきたらんにメッセージを書いて ✓ を押そう。\nネコを押すところから 3 回くり返して、ステージの箱に 3 つならべば OK。',
    'gui.lessons.challenge.blocks-l1-message-list.debug1':
        '1 つしかたまらないときは、メッセージを書いて ✓ を押してから、もう 1 回ネコを押そう。',
    'gui.lessons.challenge.blocks-l1-message-list.debug2':
        'それでも 1 つのときは、「すべてを削除する」が「このスプライトが押されたとき」のほうに入っていないか見よう。',
    'gui.lessons.challenge.blocks-l1-message-list.debug3':
        '「答え」という文字がたまるときは、丸い「答え」のブロックを入れたか見よう。',
    // ふりかえりのクイズ（「できた！」の中に出す。courses.js の challengeQuiz）
    'gui.lessons.challenge.blocks-l0-flag.quiz.question':
        '旗を押したら、ブロックが上から順に動いたね。プログラムとは何かな？',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice1': 'コンピューターにしてほしいことを、順番にならべた命令',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice2': 'コンピューターの中に入っている絵',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice3': 'ネコを動かすための電池',
    'gui.lessons.challenge.blocks-l0-flag.quiz.explanation':
        'プログラムは、コンピューターへの命令のならび。料理の作り方の手順のように、書いた順にコンピューターが動かすよ。',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.question':
        'スペースキーで鳴らせたね。今回できるようになったことは？',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice1': 'キーを押したら、プログラムを動かす',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice2': 'ネコの声を自分で録音する',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice3': 'ブロックを好きな色にかえる',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.explanation':
        '黄色い「〜キーが押されたとき」は、プログラムが動きはじめるきっかけ（イベント）。下にくっつけたブロックが動くよ。',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.question': '背景が 3 回かわったね。今回できるようになったことは？',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice1': 'ステージに絵を描く',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice2': '同じブロックを 3 組ならべて書く',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice3': '同じことを、決めた回数くり返す',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.explanation':
        '「繰り返す」の口の中のブロックが、書いた回数だけくり返される（反復）。ならべて書くより短く、回数もすぐかえられる。',
    'gui.lessons.challenge.blocks-l1-if.quiz.question':
        'さわると言うことがかわったね。今回できるようになったことは？',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice1': 'ずっと同じことを言いつづける',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice2': 'ようすを調べて、することを分ける',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice3': 'マウスの形をかえる',
    'gui.lessons.challenge.blocks-l1-if.quiz.explanation':
        '「もし〜なら でなければ」は、六角形の条件に合うかどうかで、上と下のどちらを動かすか分ける（分岐）。「ずっと」で何度も調べているよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.question':
        '名前を聞いて、答えた名前を言えたね。今回できるようになったことは？',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice1': '入力してもらったことばを使う',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice2': '名前をネコが自分で考える',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice3': '「答え」という文字を言う',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.explanation':
        '「聞いて待つ」で入力してもらったことばは、丸い「答え」に入る。「答え」を使えば、人によってちがうことばをネコが言える。',
    'gui.lessons.challenge.blocks-l1-count.quiz.question': '押した回数を数えられたね。今回できるようになったことは？',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice1': '押すたびに 1 から数えなおす',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice2': '変数に数を覚えて、ふやす',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice3': 'ネコを 3 びきにふやす',
    'gui.lessons.challenge.blocks-l1-count.quiz.explanation':
        '変数は、数やことばを入れておく名前つきの箱。「1 ずつ変える」でふえ、旗で 0 にもどす。覚えた数は「言う」で使える。',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.question':
        'ネコを押したら、ペンギンが言ったね。今回できるようになったことは？',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice1': 'ネコのプログラムでペンギンを動かす',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice2': 'ペンギンをネコにかえる',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice3': 'メッセージで、ほかのスプライトに合図する',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.explanation':
        'プログラムはスプライトごとにある。「送る」と同じ名前の「受け取ったとき」が動くので、スプライトどうしがメッセージで合図し合える。',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.question':
        'メッセージを 3 つためたね。今回できるようになったことは？',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice1': '最後の 1 つだけを覚える',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice2': 'いくつものデータを順にためる',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice3': 'メッセージを送って合図する',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.explanation':
        'リストは、いくつものデータを順にためられる入れもの。変数は 1 つだけ覚えるが、リストは「追加する」たびに後ろにふえる。',
    'gui.lessons.completed.title': 'できた！',
    'gui.lessons.completed.remaining': 'このレッスンは、あと {count} こ',
    'gui.lessons.completed.lessonTitle': 'レッスン {number} ぜんぶできた！',
    'gui.lessons.completed.lessonDetail': '「{name}」の {count} こ、全部できました',
    'gui.lessons.completed.lessonTitleSome': 'レッスン {number} クリア！',
    'gui.lessons.completed.lessonDetailSome': '「{name}」は {count} こできました。このレッスンはこれでクリア',
    'gui.lessons.completed.courseDetail': '「{course}」のレッスンは、これで全部です',
    'gui.lessons.completed.lessonTitleAdvanced': 'レッスン {number} 発展まで ぜんぶできた！',
    'gui.lessons.completed.advancedInvite': '☆ 発展の {count} こにも挑戦できます',
    'gui.lessons.completed.advancedDone': '☆ 発展の {count} こもできました。すごい！',
    'gui.lessons.completed.next': '次のチャレンジへ',
    'gui.lessons.completed.nextLesson': '次のレッスンへ',
    'gui.lessons.completed.library': 'レッスン表へ',
    'gui.lessons.completed.close': 'もう少し見る',
    'gui.lessons.completed.skipDetail':
        '1 回もまちがえずに全問正解！ 画面のことをもう知っているなら、レッスン {number} へ進んでもいいよ。',
    'gui.lessons.completed.skipLesson': 'レッスン {number} へ進む',
    'gui.lessons.completed.continueLesson': '続けてレッスン {number} をやる',
    'gui.lessons.completed.assignmentTitle': '課題クリア！',
    'gui.lessons.completed.assignmentDetail': '「{name}」の条件を満たしました',
    'gui.lessons.completed.assignmentDetailNoName': '課題の条件を満たしました',
    'gui.lessons.completed.quizLabel': 'ふりかえりクイズ',
    'gui.lessons.completed.quizCorrect': '正解！',
    'gui.lessons.completed.quizWrong': 'はずれ。もう一度選んでみよう',
    'gui.lessons.completed.quizWrongOneTry': 'はずれ。正しい答えは {number}',
    'gui.lessons.readiness.title': 'じゅんびチェック {number} / {count}',
    'gui.lessons.readiness.next': '次の問いへ',
    'gui.lessons.readiness.finish': '結果を見る',
    'gui.lessons.readiness.ok': 'じゅんび OK！',
    'gui.lessons.readiness.okDetail': '{count} 問とも 1 回で正解。このコースの土台はばっちりだね。',
    'gui.lessons.readiness.doneTitle': 'じゅんびチェック おわり',
    'gui.lessons.readiness.score': '{correct} / {count} 問 正解',
    'gui.lessons.readiness.recommended': 'おすすめ',
    'gui.lessons.readiness.recommendedDetail':
        'まちがえた問いのことは、このチャレンジで練習できるよ。やるかどうかは自分で決めてね。',
    'gui.lessons.readiness.offerTitle': '先にじゅんびチェックをする？',
    'gui.lessons.readiness.offerDetail':
        'このコースで使うことを {count} 問で確かめるよ。まちがえたところは、おすすめのチャレンジを教えるよ。',
    'gui.lessons.readiness.offerYes': 'じゅんびチェックをする',
    'gui.lessons.readiness.offerSkip': 'このまま始める',
    'gui.lessons.assignment.label': '課題',
    'gui.lessons.assignment.conditionAll': '条件: 全部（{count} こ）',
    'gui.lessons.assignment.conditionCount': '条件: {count} こ（★ をふくむ）',
    'gui.lessons.assignment.conditionCountNoRequired': '条件: {count} こ',
    'gui.lessons.assignment.remaining': 'あと {count} こで課題クリア',
    'gui.lessons.assignment.requiredRemaining': '★ あと {count}',
    'gui.lessons.assignment.bandRemaining': 'あと {total} こ（★ {required} こ）で課題クリア',
    'gui.lessons.assignment.bandRemainingShort': 'あと {total} こ（★ {required} こ）',
    'gui.lessons.assignment.bandRemainingShortNoRequired': 'あと {total} こ',
    'gui.lessons.assignment.cleared': '課題クリア',
    'gui.lessons.assignment.done': '{done} / {total} できた',
    'gui.lessons.assignment.required': '必須',
    'gui.lessons.assignment.dotDone': 'できた',
    'gui.lessons.assignment.dotNotDone': 'まだ',
    'gui.lessons.assignment.submitGuide':
        'レッスンで学んだことをつかって、自由にプログラムをつくろう。できたら作品を提出しよう',
    'gui.lessons.assignment.submit': '課題を提出する',
    'gui.lessons.assignment.unknownChallenges': '新しいレッスンがあります。ページを読み込み直してね',
    'gui.lessons.review.title': 'おさらい（課題の外）',
    'gui.lessons.review.note': 'じゅんびチェックと、そのおすすめ。課題の数には入らないよ',
    'gui.lessons.review.band': 'おさらい中 — 課題の数には入らない',
    'gui.lessons.review.back': '課題にもどる',
    'gui.lessons.progressConfirm.title': 'このパソコンのレッスンの記録',
    'gui.lessons.progressConfirm.question': 'あなたがやった記録ですか？',
    'gui.lessons.progressConfirm.found':
        'このパソコンには、この課題のチャレンジのうち {count} こが「できた」と記録されています。',
    'gui.lessons.progressConfirm.mine': 'わたしの記録です',
    'gui.lessons.progressConfirm.notMine': 'ちがう（記録を消す）',
    'gui.lessons.progressConfirm.clearQuestion': 'レッスンの記録を消しますか？',
    'gui.lessons.progressConfirm.clearHint':
        '自分のパソコンなら、消さずに戻って「わたしの記録です」を選ぼう。みんなで使うパソコンなら、消そう。',
    'gui.lessons.progressConfirm.clearNote': '消した記録は、もとにもどせません。',
    'gui.lessons.progressConfirm.back': '戻る',
    'gui.lessons.progressConfirm.clear': '消す',
    ...chatJa,
    ...controlJa,
    ...polygonJa,
    ...microbitJa,
    ...rhythmJa,
    ...regionJa,
    ...catchJa,
    ...koshienJa,
    ...koshienRubyJa,
    ...rubyJa,
    ...info1Ja,
    ...ruby2Ja,
    ...ruby3Ja,
    ...ruby4Ja,
    ...ruby5Ja,
    ...info1H1Ja,
    ...info1H2Ja,
    ...info1H4Ja,
    ...info1H6Ja,
    ...info1H7Ja,
    ...info1H8Ja,
    ...info1H9Ja,
    ...info1H10Ja,
};

export const jaHira = {
    // 関連する教材（レッスン表と「できた！」の 1 行のカルーセル）。#2795
    'gui.lessons.materials.label': 'かんれんする きょうざい',
    'gui.lessons.materials.prev': 'まえの きょうざい',
    'gui.lessons.materials.next': 'つぎの きょうざい',
    'gui.lessons.materials.count': '{index} / {total}',
    'gui.lessons.materials.note': '・ {note}',
    'gui.lessons.materials.titleAndNote': '{title} ・ {note}',
    'gui.lessons.materials.openLink': 'あたらしい タブで ひらく',
    // レッスン表のいちばん下の「お知らせ」のカード（lib/lessons/announcements.js）。#3386
    'gui.lessons.announcement.kirakira-ruby.title': '『しょうがくせいから たのしむ きらきら Ruby プログラミング』',
    'gui.lessons.announcement.kirakira-ruby.note': 'Ruby の コースの つづきを、ほんで まなべるよ',
    'gui.lessons.announcement.standard-assignments.title': 'スモウルビーの ひょうじゅん かだい（ワークシート）',
    'gui.lessons.announcement.standard-assignments.note': 'じゅぎょうで そのまま つかえる ワークシート',
    'gui.lessons.announcement.kairyudo-twoway-web.title': 'やってみよう！プログラミング',
    'gui.lessons.announcement.kairyudo-twoway-web.note': 'チャットアプリづくりを、ブラウザで ためせるよ',
    'gui.lessons.announcement.kairyudo-twoway-web.from': 'かいりゅうどう しゅっぱん',
    'gui.lessons.announcement.takao.title': 'スモウルビー かいはつしゃの たかおさんから',
    'gui.lessons.announcement.takao.note': 'プログラミングを たのしんで ほしいな',
    'gui.lessons.announcement.takao.body':
        'こんにちは、スモウルビー かいはつしゃの たかおさんです。わたしは プログラミングが だいすきです。ゲーム、ぶんしょう、がぞう、どうが。しごとで つかう ものから しゅみの ものまで、プログラミングで いろいろな ものを つくれます。もっと おおくの ひとに しって、すきに なって ほしくて、スモウルビーを かいはつ しています。なれるまでには すこし じかんが かかるけど、できるように なると、いい ことが たくさん あります。ぜひ スモウルビーで、プログラミングを たのしんで ください。',
    'gui.lessons.announcement.takao.from': 'スモウルビー かいはつしゃの たかおさん',
    'gui.lessons.material.kirakira-ruby-ch1.title':
        '『しょうがくせいから たのしむ きらきら Ruby プログラミング』だい 1 しょう',
    'gui.lessons.material.kirakira-ruby-ch1.note':
        'この コースで まなぶ ことが、ほんの だい 1 しょうに まとまって いるよ',
    'gui.lessons.material.kirakira-ruby-ch1.shortTitle': '『きらきらRuby』だい1しょう',
    'gui.lessons.material.kirakira-ruby-ch1.shortNote': 'まなんだ ことの まとめが よめるよ',
    'gui.lessons.material.kairyudo-twoway-web.title': 'かいりゅうどう「やってみよう！プログラミング」',
    'gui.lessons.material.kairyudo-twoway-web.note':
        'きょうかしょ がいしゃの ページで、そうほうこうせいの ある コンテンツを つくって みよう',
    'gui.lessons.material.worksheet-d2-chat.title': 'ワークシート「そうほうこうせいの ある コンテンツ」',
    'gui.lessons.material.worksheet-d2-chat.note':
        'スモウルビーの ワークシートで、チャットの つくりかたを ふりかえろう',
    'gui.lessons.material.worksheet-d3-control.title': 'ワークシート「けいそく・せいぎょ」',
    'gui.lessons.material.worksheet-d3-control.note':
        'スモウルビーの ワークシートで、けいそくと せいぎょを ふりかえろう',
    'gui.lessons.material.worksheet-hs-koshien.title': 'ワークシート「スモウルビーこうしえんに ちょうせん」',
    'gui.lessons.material.worksheet-hs-koshien.note':
        'めいれいの いちらん・ざひょうの ほうがん・さくせんシート・れんしゅうマップを いんさつして、がめんの よこに おこう',
    // コースのカテゴリ（レッスン表の見出し）と、コース名の横の対象の印（教科・学年）。#2792
    'gui.lessons.courseCategory.basics': 'きほん',
    'gui.lessons.courseCategory.sound-and-shapes': 'おと と ずけい',
    'gui.lessons.courseCategory.apps-and-games': 'アプリ・ゲーム',
    'gui.lessons.courseCategory.hardware': 'ハードウェア',
    'gui.lessons.subject.general': 'かくきょうか',
    'gui.lessons.subject.math': 'さんすう',
    'gui.lessons.subject.music': 'おんがく',
    'gui.lessons.subject.social-studies': 'しゃかい',
    'gui.lessons.subject.science': 'りか',
    'gui.lessons.subject.class-activities': 'がっきゅうかつどう',
    'gui.lessons.subject.technology': 'ぎじゅつ',
    'gui.lessons.subject.informatics': 'じょうほう',
    'gui.lessons.audience.elementary': 'しょうがく {grade} ねんせい',
    'gui.lessons.audience.juniorHigh': 'ちゅうがく {grade} ねんせい',
    'gui.lessons.audience.highSchool': 'こうこう {grade} ねんせい',
    'gui.lessons.audience.from': '{grade}〜',
    'gui.lessons.audience.label': '{subject}・{grades}',
    'gui.lessons.course.kyou-kara-programmer.name': 'きょうからプログラマー',
    'gui.lessons.course.kyou-kara-programmer.description':
        'キーや クリックで ネコを うごかしたり、おとを ならしたり、しつもんしたり しながら、くりかえし・もし〜なら・へんすう・メッセージ・リストといった プログラムの きほんを まなべるよ。',
    'gui.lessons.lesson.blocks-l0.name': 'スモウルビーを たんけんしよう',
    'gui.lessons.challenge.blocks-l0-drag-cat.name': 'ネコを つかんで うごかそう',
    'gui.lessons.challenge.blocks-l0-drag-cat.task':
        'ステージの ネコを、マウスで つかんで\nすきな ところへ うごかそう',
    'gui.lessons.challenge.blocks-l0-drag-cat.step1':
        'ここが ステージ。ネコのような キャラクターを スプライトと いうよ。\nステージの ネコを、マウスで つかんで うごかそう。すきな ところへ うごけば OK。',
    'gui.lessons.challenge.blocks-l0-drag-cat.debug1':
        'ネコの うえで マウスの ボタンを おしたまま うごかして、はなそう。',
    'gui.lessons.challenge.blocks-l0-click-block.name': 'ブロックを おしてみよう',
    'gui.lessons.challenge.blocks-l0-click-block.task':
        'ブロックパレット（ひだりの、ブロックが ならんでいる ところ）の「10 ほうごかす」を おしてみよう。\nネコが うごくよ',
    'gui.lessons.challenge.blocks-l0-click-block.step1':
        'ここが ブロックパレット。\nあおい「うごき」の「10 ほうごかす」を、ブロックパレットの なかで 1 かい おそう。',
    'gui.lessons.challenge.blocks-l0-click-block.step2':
        'ステージの ネコを みよう。みぎへ すこし うごいて いれば OK。',
    'gui.lessons.challenge.blocks-l0-click-block.wrongPlace':
        'それは スクリプトエリアの ブロックだよ。ブロックパレットの なかの「10 ほうごかす」を おそう。',
    'gui.lessons.challenge.blocks-l0-click-block.debug1':
        'ドラッグしないで、ブロックパレットの なかで 1 かい おそう。',
    'gui.lessons.challenge.blocks-l0-snap.name': 'おいて、くっつけよう',
    'gui.lessons.challenge.blocks-l0-snap.task':
        '「10 ほうごかす」と「15 どまわす」を スクリプトエリアに おいて、\nくっつけて おそう',
    'gui.lessons.challenge.blocks-l0-snap.step1':
        'みぎの ひろい ところが、スクリプトエリアだよ。\nブロックパレットの あおい「10 ほうごかす」を、スクリプトエリアへ ドラッグしよう。',
    'gui.lessons.challenge.blocks-l0-snap.step2':
        'あおい「15 どまわす」（やじるしが みぎまわりの ほう）を、「10 ほうごかす」の したに くっつけよう。\nカチッと はまれば OK。まちがえて くっつけたら、したの ブロックを ドラッグすると はずれるよ。',
    'gui.lessons.challenge.blocks-l0-snap.step3':
        'スクリプトエリアの ブロックを 1 かい おそう。\nネコが うごいて、むきも すこし かわれば OK。',
    'gui.lessons.challenge.blocks-l0-snap.debug1': 'はなれていると、1 つしか うごかないよ。',
    'gui.lessons.challenge.blocks-l0-snap.debug2': 'ブロックパレットではなく、スクリプトエリアの ブロックを おそう。',
    'gui.lessons.challenge.blocks-l0-flag.name': 'みどりのはたで うごかそう・とめよう',
    'gui.lessons.challenge.blocks-l0-flag.task':
        '「はたが おされたとき」を いちばん うえに くっつけて、みどりのはた（ステージの ひだりうえの はた）を おそう。\nとめるときは ていしボタン（みどりのはたの みぎの あかい ●）',
    'gui.lessons.challenge.blocks-l0-flag.step1':
        'きいろい「イベント」の「はたが おされたとき」を、「10 ほうごかす」に かさねて はなそう。\nいちばん うえに くっつけば OK。\nみつからないときは、ひだりの きいろい「イベント」を おそう。',
    'gui.lessons.challenge.blocks-l0-flag.step2':
        'うごいている プログラムを とめるときは、ていしボタン（あかい ●）を おすよ。\nいまは、おさなくて いいよ。',
    'gui.lessons.challenge.blocks-l0-flag.step3': 'ステージの うえの みどりのはたを おそう。ネコが うごけば OK。',
    'gui.lessons.challenge.blocks-l0-flag.debug1': '「はたが おされたとき」は、ブロックの うえに くっつけよう。',
    'gui.lessons.challenge.blocks-l0-change-number.name': 'かずと ▼ を かえよう',
    'gui.lessons.challenge.blocks-l0-change-number.task':
        '「15 どまわす」の「15」を「90」に かえて、「マウスのポインター へいく」の ▼ で「どこかのばしょ」を えらぼう。\nみどりのはたを おそう。いらない ブロックは、ブロックパレットへ もどすと きえる',
    'gui.lessons.challenge.blocks-l0-change-number.step1':
        '「15 どまわす」の しろい ところの「15」を おして、「90」に かきかえよう。',
    'gui.lessons.challenge.blocks-l0-change-number.step2':
        '「マウスのポインター へいく」の ▼ を おして、「どこかのばしょ」を えらぼう。',
    'gui.lessons.challenge.blocks-l0-change-number.step3':
        'いらない ブロックは、ブロックパレットへ ドラッグして もどすと きえるよ。\nいまは、けさなくて いいよ。',
    'gui.lessons.challenge.blocks-l0-change-number.step4':
        'みどりのはたを おそう。ネコが おおきく まわって、ちがう ばしょへ うごけば OK。',
    'gui.lessons.challenge.blocks-l0-change-number.debug1':
        'かずと ▼ を かえたら、もう いちど みどりのはたを おそう。',
    'gui.lessons.challenge.blocks-l0-change-number.debug2':
        'いらない ブロックは、みぎクリックして「ブロックを さくじょ」を えらんでも けせるよ。',
    'gui.lessons.challenge.blocks-l0-tabs.name': 'タブを めぐろう',
    'gui.lessons.challenge.blocks-l0-tabs.task':
        'シマラビには えが 2 つ あり、はたで うごく ブロックも あるよ。コスチュームタブ（ひだりうえの「コスチューム」と かいてある ところ）で、2 つめの えを えらぼう。\nおとタブ（ひだりうえの「おと」と かいてある ところ）で ▶ を おして「Chirp」という なまえの おとを きこう。コードタブ（ひだりうえの「コード」と かいてある ところ）に もどったら、さいごに ルビータブ（ひだりうえの「ルビー」と かいてある ところ）を ひらこう。コードタブの ブロックが、ルビータブでは Ruby（ルビー）という もじで かかれているよ',
    'gui.lessons.challenge.blocks-l0-tabs.step1':
        'コスチュームタブ（ひだりうえの「コスチューム」と かいてある ところ）を おそう。',
    'gui.lessons.challenge.blocks-l0-tabs.step2':
        'ひだりに ならんだ えの 2 つめを おそう。ステージの シマラビの えが かわれば OK。',
    'gui.lessons.challenge.blocks-l0-tabs.step3': 'おとタブ（ひだりうえの「おと」と かいてある ところ）を おそう。',
    'gui.lessons.challenge.blocks-l0-tabs.step4':
        '▶（さいせいボタン）を おそう。「Chirp」という なまえの おとが きこえれば OK。',
    'gui.lessons.challenge.blocks-l0-tabs.step5':
        'コードタブ（ひだりうえの「コード」と かいてある ところ）を おして、もどろう。\nはたを おすと、ブロックの とおりに シマラビが うごくよ。',
    'gui.lessons.challenge.blocks-l0-tabs.step6':
        'さいごに、ルビータブ（ひだりうえの「ルビー」と かいてある ところ）を おそう。\nコードタブの ブロックが、Ruby（ルビー）の ぶんで かかれて いれば OK。\nプログラムは、ブロックの ほかに Ruby という もじでも かけるよ。\nぶんの うえの ちいさな じ（ふりがな）で、なにを するのかが よめるよ。',
    'gui.lessons.challenge.blocks-l0-tabs.debug1': 'ステージの シマラビが、2 つめの えに なっているか みよう。',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.name': 'なかまと はいけいを ふやそう',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.task':
        'スプライトを えらぶ ボタン（みぎしたの、ネコの かおの まるい ボタン）から、すきな スプライトを 1 つ たそう。\nはいけい（ステージの うしろの え）も、はいけいを えらぶ ボタン（いちばん みぎしたの まるい ボタン）で 1 つ えらぼう',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.step1':
        'スプライトを えらぶ ボタン（ネコの かおの まるい ボタン）を おして、すきな スプライトを えらぼう。\nステージの スプライトが ふえたら OK。',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.step2':
        'はいけいを えらぶ ボタン（いちばん みぎしたの まるい ボタン）を おして、すきな はいけいを えらぼう。\nステージの うしろの えが かわれば OK。',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.debug1':
        'ボタンを おすと、えらぶ ページが ひらくよ。すきな ものを おそう。',
    'gui.lessons.challenge.blocks-l0-where.name': 'どこでしょう？',
    'gui.lessons.challenge.blocks-l0-where.task':
        'まず、がめんの ばしょの なまえを おぼえよう。「ブロックパレットは どこ？」のように きかれたら、\nその ばしょを クリックしよう。まちがえると、こたえの ばしょが ひかるよ。5 もん あるよ',
    'gui.lessons.challenge.blocks-l0-where.step1':
        'ここに もんだいが でるよ。ここかなと おもう ばしょを クリックしよう。「せいかい！」と でれば OK。\nしらなくても だいじょうぶ。まちがえると、こたえの ばしょが ひかるよ。',
    'gui.lessons.lesson.blocks-l1.name': 'うごかしてみよう',
    'gui.lessons.lesson.blocks-l2.name': 'えらんで たずねよう',
    'gui.lessons.lesson.blocks-l3.name': 'おぼえて つたえよう',
    'gui.lessons.challenge.blocks-l1-key-sound.name': 'キーでおとをならそう',
    'gui.lessons.challenge.blocks-l1-key-sound.task':
        'スペースキーをおしたら、\nネコが「Meow」（ニャー）となくようにしよう',
    'gui.lessons.challenge.blocks-l1-key-sound.step1':
        'きいろい「イベント」の「スペースキーがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-key-sound.step2':
        'そのしたに、ピンクの「おと」の「おわるまで Meow のおとをならす」をくっつけよう。カチッとはまれば OK。\n「Meow」というなまえのおとが、ネコの「ニャー」だよ。',
    'gui.lessons.challenge.blocks-l1-key-sound.step3':
        'ステージを 1 かいおしてから、スペースキーをおそう。ネコが「ニャー」となけば OK。',
    'gui.lessons.challenge.blocks-l1-key-sound.debug1': 'ならないときは、パソコンのおんりょうをみよう。',
    'gui.lessons.challenge.blocks-l1-key-sound.debug2': 'ブロックがはなれていると、したのブロックはうごかないよ。',
    'gui.lessons.challenge.blocks-l1-arrow-move.name': 'やじるしキーでうごかそう',
    'gui.lessons.challenge.blocks-l1-arrow-move.task':
        'うえむきやじるしキーでうえへ、\nしたむきやじるしキーでしたへ、ネコをうごかそう',
    'gui.lessons.challenge.blocks-l1-arrow-move.image':
        'うえむきやじるしキーでネコがうえへ、したむきやじるしキーでしたへうごく',
    'gui.lessons.challenge.blocks-l1-arrow-move.step1':
        'きいろい「イベント」の「うわむきやじるしキーがおされたとき」をスクリプトエリアへドラッグしよう。\n▼ が「うわむきやじるし」になっていれば OK。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step2':
        'そのしたに、あおい「うごき」の「yざひょうを 10 ずつかえる」をくっつけよう。\ny はじょうげ、x はさゆうのことだよ。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step3':
        '「うわむきやじるしキーがおされたとき」をみぎクリックして、「ふくせい」をえらぼう。\nおなじかたまりが 2 つになれば OK。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step4':
        '2 つめのかたまりの ▼ をおして、「したむきやじるし」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step5':
        '2 つめのかたまりの「10」をおして、「-10」にかきかえよう。\n「-」（マイナス）をつけると、したへうごくよ。',
    'gui.lessons.challenge.blocks-l1-arrow-move.step6':
        'ステージを 1 かいおしてから、うわむきやじるしキーとしたむきやじるしキーをおそう。\nネコがうえとしたにうごけば OK。',
    'gui.lessons.challenge.blocks-l1-arrow-move.debug1':
        'うごかないときは、ステージを 1 かいクリックしてからキーをおそう。',
    'gui.lessons.challenge.blocks-l1-arrow-move.debug2':
        'したにうごかないときは、かずが「-10」（マイナス）になっているかみよう。',
    'gui.lessons.challenge.blocks-l1-click-say.name': 'おしたらはなそう',
    'gui.lessons.challenge.blocks-l1-click-say.task':
        'ネコにすきなコスチュームをたして、\nおしたら「こんにちは！」といって、みためがかわるようにしよう',
    'gui.lessons.challenge.blocks-l1-click-say.step1': 'ひだりうえの「コスチューム」タブをおそう。',
    'gui.lessons.challenge.blocks-l1-click-say.step2':
        'ひだりしたのボタンをおして、すきなコスチュームを 1 つえらぼう。ひだりのえが 1 つふえたら OK。',
    'gui.lessons.challenge.blocks-l1-click-say.step3': 'ひだりうえの「コード」タブをおして、もどろう。',
    'gui.lessons.challenge.blocks-l1-click-say.step4':
        'きいろい「イベント」の「このスプライトがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-click-say.step5':
        'そのしたに、むらさきの「みため」の「こんにちは！と 2 びょういう」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-click-say.step6':
        'そのしたに、むらさきの「みため」の「つぎのコスチュームにする」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-click-say.step7':
        'まちがえておいたブロックは、ブロックパレットへドラッグしてもどすときえるよ。',
    'gui.lessons.challenge.blocks-l1-click-say.step8':
        'ステージのスプライトをおそう。「こんにちは！」といって、みためがかわれば OK。',
    'gui.lessons.challenge.blocks-l1-click-say.debug1':
        'なにもおきないときは、ステージのスプライトそのものをおしているかみよう。',
    'gui.lessons.challenge.blocks-l1-click-say.debug2':
        'プログラムをいれたスプライトと、おしたスプライトがおなじか、スプライトペインでたしかめよう。',
    'gui.lessons.challenge.blocks-l1-repeat.name': 'くりかえそう',
    'gui.lessons.challenge.blocks-l1-repeat.task':
        '1 のキーをおしたら、\n「Canyon」というなまえのはいけいと「Arctic」というなまえのはいけいに、3 かいかわるようにしよう',
    'gui.lessons.challenge.blocks-l1-repeat.step1':
        'いちばんみぎしたの、はいけいをえらぶボタンをおして、「Canyon」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-repeat.step2': 'おなじボタンで、「Arctic」もたそう。',
    'gui.lessons.challenge.blocks-l1-repeat.step3':
        'みぎしたの「はいけい」とかいてあるところ（ステージ）をおそう。\nはいけいをかえるプログラムは、ステージにかくよ。',
    'gui.lessons.challenge.blocks-l1-repeat.step4':
        'きいろい「イベント」の「1 キーがおされたとき」をおこう。▼ が「1」になっていれば OK。',
    'gui.lessons.challenge.blocks-l1-repeat.step5':
        'そのしたに、オレンジの「せいぎょ」の「くりかえす」をくっつけよう。かずが 3 になっていれば OK。',
    'gui.lessons.challenge.blocks-l1-repeat.step6':
        '「くりかえす」のくちのなかに、むらさきの「はいけいを Canyon にする」と、オレンジの「1 びょうまつ」をいれよう。',
    'gui.lessons.challenge.blocks-l1-repeat.step7':
        'おなじ 2 つを、「くりかえす」のくちのなかの、いちばんしたにもう 1 くみいれよう。',
    'gui.lessons.challenge.blocks-l1-repeat.step8':
        'いまいれた「はいけいを Canyon にする」の ▼ で、「Arctic」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-repeat.step9':
        'ステージを 1 かいおしてから、1 のキーをおそう。2 つのはいけいが、3 かいくりかえしてかわれば OK。',
    'gui.lessons.challenge.blocks-l1-repeat.debug1':
        '1 かいしかかわらないときは、ブロックが「くりかえす」のくちのなかにはいっているかみよう。',
    'gui.lessons.challenge.blocks-l1-repeat.debug2': 'すぐおわるときは「1 びょうまつ」がはいっているかみよう。',
    // おいかけよう・つかまえよう（#2805）
    'gui.lessons.challenge.blocks-l2-chase.name': 'おいかけよう',
    'gui.lessons.challenge.blocks-l2-chase.task':
        'みどりのはたをおしたら、ネコがマウスのポインターを\nずっとおいかけるようにしよう',
    'gui.lessons.challenge.blocks-l2-chase.step1':
        'きいろい「イベント」の「はたがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l2-chase.step2': 'そのしたに、オレンジの「せいぎょ」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l2-chase.step3':
        '「ずっと」のくちのなかに、あおい「うごき」の「マウスのポインターへむける」をいれよう。\nネコがマウスのほうをむくよ。',
    'gui.lessons.challenge.blocks-l2-chase.step4':
        '「マウスのポインターへむける」のしたに、あおい「10 ほうごかす」をくっつけよう。\nむいてすすむのをずっとくりかえすから、おいかけるよ。',
    'gui.lessons.challenge.blocks-l2-chase.step5':
        'みどりのはたをおして、マウスをステージのうえでうごかそう。ネコがマウスをおいかければ OK。\nとめるときは、あかい●のていしボタンをおそう。',
    'gui.lessons.challenge.blocks-l2-chase.debug1':
        '1 かいしかむかないときは、「むける」と「うごかす」が「ずっと」のなかにはいっているかみよう。',
    'gui.lessons.challenge.blocks-l2-chase.debug2':
        'マウスのばしょへとんでいくときは、「へいく」ではなく「へむける」をつかおう。',
    'gui.lessons.challenge.blocks-l1-if.name': 'もし〜なら',
    'gui.lessons.challenge.blocks-l1-if.task':
        'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」というようにしよう',
    'gui.lessons.challenge.blocks-l1-if.step1':
        'きいろい「イベント」の「はたがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-if.step2': 'そのしたに、オレンジの「せいぎょ」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-if.step3':
        '「ずっと」のくちのなかに、オレンジの「せいぎょ」の「もし〜なら でなければ」をいれよう。\nくちが 2 つあるほうだよ。',
    'gui.lessons.challenge.blocks-l1-if.step4':
        '「もし」と「なら」のあいだに、みずいろの「しらべる」のろっかくけいの「マウスのポインターにふれた」をいれよう。',
    'gui.lessons.challenge.blocks-l1-if.step5':
        'うえのくちのなかに、むらさきの「みため」の「くすぐったい！という」をいれよう。',
    'gui.lessons.challenge.blocks-l1-if.step6':
        '「でなければ」のしたのくちのなかに、「くすぐったい！という」をもう 1 つ いれよう。',
    'gui.lessons.challenge.blocks-l1-if.step7':
        'いまいれた「いう」の「くすぐったい！」を、「さわってみて」にかきかえよう。',
    'gui.lessons.challenge.blocks-l1-if.step8':
        'みどりのはたをおして、マウスをネコにかさねたり、はなしたりしよう。いうことがかわれば OK。\nとめるときは、あかい●のていしボタンをおそう。',
    'gui.lessons.challenge.blocks-l1-if.debug1':
        'セリフがかわらないときは、「いう」が「もし」のなかと「でなければ」のなかに 1 つずつはいっているかみよう。',
    'gui.lessons.challenge.blocks-l1-if.debug2':
        '1 かいしかしらべないときは、「ずっと」のなかにはいっているかみよう。',
    'gui.lessons.challenge.blocks-l1-if.debug3':
        'にほんごは、キーボードの「はんかく／ぜんかく」のキーできりかえてにゅうりょくしよう。ローマじがむずかしければ、ちがうもじでもいいよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.name': 'きいてこたえよう',
    'gui.lessons.challenge.blocks-l1-ask-answer.task':
        'ネコをおしたらなまえをきいて、\nこたえたなまえと、こたえるまでにかかったびょうすうをいうようにしよう',
    'gui.lessons.challenge.blocks-l1-ask-answer.step1':
        'きいろい「イベント」の「このスプライトがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step2':
        'みずいろの「しらべる」の「タイマーをリセット」を、したにくっつけよう。タイマーは 0 からかぞえはじめるよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step3':
        'そのしたに、みずいろの「きいてまつ」をくっつけよう。「なまえは？」ときくよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step4':
        'そのしたに、むらさきの「みため」の「2 びょういう」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step5':
        'みどりの「えんざん」の「（ ）と（ ）」を、「2 びょういう」のことばのしろいところにいれよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step6': '「と」のひだりに、みずいろのまるい「タイマー」をいれよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step7': '「と」のみぎに、「びょうでした」とかこう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step8': '「2 びょういう」をもう 1 つ、いちばんしたにくっつけよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step9':
        'みずいろのまるい「こたえ」を、いまおいた「2 びょういう」のことばのしろいところにいれよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.step10':
        'ネコをおして、でてきたらんになまえをかいて ✓ をおそう。ネコがびょうすうとなまえをいえば OK。',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug1':
        '「こたえ」というもじをいってしまうときは、もじをかいたのではなく、まるい「こたえ」のブロックをいれたかみよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug2':
        'びょうすうがとてもおおきいときは、「タイマーをリセット」が「きいてまつ」のまえにあるかみよう。',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug3':
        'にほんごは、キーボードの「はんかく／ぜんかく」のキーできりかえてにゅうりょくしよう。ローマじがむずかしければ、ちがうもじでもいいよ。',
    'gui.lessons.challenge.blocks-l1-quiz.name': 'クイズをつくろう',
    'gui.lessons.challenge.blocks-l1-quiz.task':
        'ネコをおしたら「4＋3＝？」ときいて、\n7 なら「せいかいです」、ちがえば「ちがいます」というようにしよう',
    'gui.lessons.challenge.blocks-l1-quiz.step1':
        'きいろい「イベント」の「このスプライトがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step2':
        'そのしたに、みずいろの「しらべる」の「4+3=? ときいてまつ」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step3':
        'そのしたに、オレンジの「せいぎょ」の「もし〜なら でなければ」をくっつけよう。\nくちが 2 つあるほうだよ。',
    'gui.lessons.challenge.blocks-l1-quiz.step4':
        'うえのくちのなかに、むらさきの「みため」の「せいかいですと 2 びょういう」をいれよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step5':
        '「でなければ」のしたのくちのなかに、「せいかいですと 2 びょういう」をもう 1 つ いれよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step6':
        'いまいれた「2 びょういう」の「せいかいです」を、「ちがいます」にかきかえよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step7':
        '「もし」と「なら」のあいだに、みどりの「えんざん」のろっかくけいの「=」をいれよう。みぎは 7 のままでいいよ。',
    'gui.lessons.challenge.blocks-l1-quiz.step8':
        '「=」のひだりのしろいところに、みずいろのまるい「こたえ」をいれよう。',
    'gui.lessons.challenge.blocks-l1-quiz.step9':
        'ネコをおして、でてきたらんに 7 とかいて ✓ をおそう。ネコが「せいかいです」といえば OK。\nもう 1 かいおして、7 じゃないかずもためそう。「ちがいます」といえば OK。',
    'gui.lessons.challenge.blocks-l1-quiz.debug1':
        'いつも「ちがいます」になるときは、「=」のひだりに「こたえ」、みぎに 7 がはいっているかみよう。かずははんかくの 7 でいれよう。',
    'gui.lessons.challenge.blocks-l1-count.name': 'かぞえよう',
    'gui.lessons.challenge.blocks-l1-count.task':
        'ネコをおしたかいすうをかぞえて、そのかずをいうようにしよう。\n3 かいおしてみよう',
    'gui.lessons.challenge.blocks-l1-count.step1':
        'オレンジの「へんすう」の「へんすうをつくる」をおして、「かいすう」というなまえでつくろう。ステージのひだりうえにでたら OK。',
    'gui.lessons.challenge.blocks-l1-count.step2':
        'きいろい「イベント」の「はたがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-count.step3':
        'そのしたに、「へんすう」の「かいすうを 0 にする」をくっつけよう。はたをおすたびに、0 にもどるよ。\nちがうなまえがでていたら、▼ で「かいすう」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-count.step4':
        '2 つめのプログラムをつくろう。きいろい「このスプライトがおされたとき」を、はなれたばしょにおこう。',
    'gui.lessons.challenge.blocks-l1-count.step5':
        'そのしたに、「へんすう」の「かいすうを 1 ずつかえる」をくっつけよう。\nちがうなまえがでていたら、▼ で「かいすう」をえらぼう。',
    'gui.lessons.challenge.blocks-l1-count.step6': 'そのしたに、むらさきの「みため」の「いう」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-count.step7':
        'オレンジのまるい「かいすう」を、「いう」のしろいところにいれよう。',
    'gui.lessons.challenge.blocks-l1-count.step8':
        'みどりのはたをおしてから、ネコを 3 かいおそう。ネコが「3」といえば OK。',
    'gui.lessons.challenge.blocks-l1-count.debug1':
        'おすたびに 1 にもどるときは、「0 にする」が「このスプライトがおされたとき」のほうにはいっていないかみよう。',
    'gui.lessons.challenge.blocks-l1-broadcast.name': 'なかまにあいずしよう',
    'gui.lessons.challenge.blocks-l1-speak.name': 'しゃべらせよう',
    'gui.lessons.challenge.blocks-l1-message-list.name': 'メッセージをためよう',
    // チャレンジ 9〜11
    'gui.lessons.challenge.blocks-l1-broadcast.task':
        'ペンギンをたして、\nネコをおしたらペンギンが「やあ！」というようにしよう',
    'gui.lessons.challenge.blocks-l1-broadcast.step1':
        'みぎしたのスプライトペインの「スプライトをえらぶ」をおして、「Penguin」というなまえのペンギンをえらぼう。\nスプライトペインに、ペンギンがふえたら OK。',
    'gui.lessons.challenge.blocks-l1-broadcast.step2':
        'スプライトペインで**ネコをえらぼう**。はじめに、ネコのプログラムをつくるよ。',
    'gui.lessons.challenge.blocks-l1-broadcast.step3':
        'きいろい「イベント」の「このスプライトがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step4':
        'そのしたに、きいろい「（ ）をおくる」をくっつけよう。\n**▼ の「あたらしいメッセージ」**をおして、「あいさつ」をつくろう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step5':
        'スプライトペインで**ペンギンをえらぼう**。スクリプトエリアがからになるよ。\nプログラムは、スプライトごとにあるんだ。',
    'gui.lessons.challenge.blocks-l1-broadcast.step6':
        'きいろい「（ ）をうけとったとき」をスクリプトエリアへドラッグしよう。\n▼ が「あいさつ」になっていれば OK。ちがうときは、▼ でえらぼう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step7':
        'そのしたに、むらさきの「みため」の「やあ！と 2 びょういう」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-broadcast.step8':
        'ステージのネコをおそう。ペンギンが「やあ！」といえば OK。\nネコがかくれているときは、ペンギンをドラッグしてうごかそう。',
    'gui.lessons.challenge.blocks-l1-broadcast.debug1':
        'ペンギンがいわないときは、「おくる」と「うけとったとき」のメッセージのなまえがおなじかみよう。',
    'gui.lessons.challenge.blocks-l1-broadcast.debug2': 'ペンギンのプログラムを、ネコにかいていないかもみよう。',
    'gui.lessons.challenge.blocks-l3-catch.name': 'つかまえよう',
    'gui.lessons.challenge.blocks-l3-catch.task':
        'ネズミをたして、ネズミがマウスのポインターについていくようにしよう。\nネコはネズミをおいかけて、つかまえたら「つかまえた！」というようにしよう',
    'gui.lessons.challenge.blocks-l3-catch.step1':
        'みぎしたのスプライトペインの「スプライトをえらぶ」をおして、「Mouse1」というなまえのネズミをえらぼう。\nスプライトペインに、ネズミがふえたら OK。',
    'gui.lessons.challenge.blocks-l3-catch.step2':
        'はじめに、ネズミのプログラムをつくろう。スプライトペインで「Mouse1」がえらばれていれば OK。\nきいろい「イベント」の「はたがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l3-catch.step3': 'そのしたに、オレンジの「せいぎょ」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l3-catch.step4':
        '「ずっと」のくちのなかに、あおい「うごき」の「（ ）へいく」をいれよう。\n▼ で「マウスのポインター」をえらぼう。',
    'gui.lessons.challenge.blocks-l3-catch.step5':
        'スプライトペインで**ネコをえらぼう**。スクリプトエリアがからになるよ。\nネコのプログラムは、ネコをえらんでからつくるよ。',
    'gui.lessons.challenge.blocks-l3-catch.step6':
        'きいろい「イベント」の「はたがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l3-catch.step7': 'そのしたに、オレンジの「せいぎょ」の「ずっと」をくっつけよう。',
    'gui.lessons.challenge.blocks-l3-catch.step8':
        '「ずっと」のくちのなかに、あおい「うごき」の「（ ）へむける」をいれよう。\n▼ で「Mouse1」をえらぼう。',
    'gui.lessons.challenge.blocks-l3-catch.step9':
        '「Mouse1 へむける」のしたに、あおい「10 ほうごかす」をくっつけよう。',
    'gui.lessons.challenge.blocks-l3-catch.step10':
        '「10 ほうごかす」のしたに、オレンジの「せいぎょ」の「もし〜なら」をくっつけよう。\n「ずっと」のくちのなかにはいっていれば OK。',
    'gui.lessons.challenge.blocks-l3-catch.step11':
        '「もし」と「なら」のあいだに、みずいろの「しらべる」のろっかくけいの「（ ）にふれた」をいれよう。\n▼ で「Mouse1」をえらぼう。',
    'gui.lessons.challenge.blocks-l3-catch.step12':
        '「もし」のくちのなかに、むらさきの「みため」の「つかまえた！という」をいれよう。',
    'gui.lessons.challenge.blocks-l3-catch.step13':
        'みどりのはたをおして、マウスでネズミをにがそう。ネコがつかまえて「つかまえた！」といえば OK。\nできたら、ファイルメニューの「コンピューターにほぞんする」で、なまえをつけてほぞんしよう。',
    'gui.lessons.challenge.blocks-l3-catch.debug1':
        'ネコがマウスのほうへいくときは、「へむける」と「にふれた」の ▼ が「Mouse1」になっているかみよう。',
    'gui.lessons.challenge.blocks-l3-catch.debug2':
        'ネズミのプログラムを、ネコにかいていないかもみよう。いうもじは、ちがうもじでもいいよ。',
    'gui.lessons.challenge.blocks-l1-speak.task':
        'かくちょうきのう「おんせいごうせい」をたして、\nネコをおしたら「ボタンがおされました」としゃべるようにしよう',
    'gui.lessons.challenge.blocks-l1-speak.step1':
        'ひだりしたのかくちょうきのうのボタンをおして、「おんせいごうせい」をえらぼう。\nブロックパレットに「おんせいごうせい」のなかまがふえたら OK。',
    'gui.lessons.challenge.blocks-l1-speak.step2':
        'きいろい「イベント」の「このスプライトがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-speak.step3':
        'そのしたに、みどりの「おんせいごうせい」の「ボタンがおされましたとしゃべる」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-speak.step4':
        'ステージのネコをおそう。「ボタンがおされました」とこえがきこえれば OK。',
    'gui.lessons.challenge.blocks-l1-speak.debug1':
        'こえがでないときは、パソコンのおんりょうをみよう。おんせいごうせいはインターネットにつながっていないとつかえないよ。',
    'gui.lessons.challenge.blocks-l1-message-list.task':
        'ネコをおしたら「メッセージは？」ときいて、\nこたえをリスト「トーク」にためよう。\n3 つためてみよう',
    'gui.lessons.challenge.blocks-l1-message-list.step1':
        'オレンジの「へんすう」の「リストをつくる」をおして、「トーク」というなまえでつくろう。ステージにからのはこがでたら OK。',
    'gui.lessons.challenge.blocks-l1-message-list.step2':
        'きいろい「イベント」の「はたがおされたとき」をスクリプトエリアへドラッグしよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step3':
        'そのしたに、「へんすう」の「トークのすべてをさくじょする」をくっつけよう。はたをおすたびに、はこがからになるよ。',
    'gui.lessons.challenge.blocks-l1-message-list.step4':
        '2 つめのプログラムをつくろう。きいろい「このスプライトがおされたとき」を、はなれたばしょにおこう。',
    'gui.lessons.challenge.blocks-l1-message-list.step5':
        'そのしたに、みずいろの「しらべる」の「メッセージは？ときいてまつ」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step6':
        'そのしたに、「へんすう」の「（ ）をトークについかする」をくっつけよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step7':
        'みずいろのまるい「こたえ」を、いまおいたブロックのしろいところにいれよう。',
    'gui.lessons.challenge.blocks-l1-message-list.step8':
        'みどりのはたを 1 かいおそう。\nネコをおして、でてきたらんにメッセージをかいて ✓ をおそう。\nネコをおすところから 3 かいくりかえして、ステージのはこに 3 つならべば OK。',
    'gui.lessons.challenge.blocks-l1-message-list.debug1':
        '1 つしかたまらないときは、メッセージをかいて ✓ をおしてから、もう 1 かいネコをおそう。',
    'gui.lessons.challenge.blocks-l1-message-list.debug2':
        'それでも 1 つのときは、「すべてをさくじょする」が「このスプライトがおされたとき」のほうにはいっていないかみよう。',
    'gui.lessons.challenge.blocks-l1-message-list.debug3':
        '「こたえ」というもじがたまるときは、まるい「こたえ」のブロックをいれたかみよう。',
    // ふりかえりのクイズ（「できた！」の中に出す。courses.js の challengeQuiz）
    'gui.lessons.challenge.blocks-l0-flag.quiz.question':
        'はたを おしたら、ブロックが うえから じゅんに うごいたね。プログラムとは なにかな？',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice1':
        'コンピューターに してほしい ことを、じゅんばんに ならべた めいれい',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice2': 'コンピューターの なかに はいっている え',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice3': 'ネコを うごかす ための でんち',
    'gui.lessons.challenge.blocks-l0-flag.quiz.explanation':
        'プログラムは、コンピューターへの めいれいの ならび。りょうりの つくりかたの てじゅんの ように、かいた じゅんに コンピューターが うごかすよ。',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.question':
        'スペースキーでならせたね。こんかいできるようになったことは？',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice1': 'キーをおしたら、プログラムをうごかす',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice2': 'ネコのこえをじぶんでろくおんする',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice3': 'ブロックをすきないろにかえる',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.explanation':
        'きいろい「〜キーがおされたとき」は、プログラムがうごきはじめるきっかけ（イベント）。したにくっつけたブロックがうごくよ。',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.question':
        'はいけいが 3 かいかわったね。こんかいできるようになったことは？',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice1': 'ステージにえをかく',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice2': 'おなじブロックを 3 くみならべてかく',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice3': 'おなじことを、きめたかいすうくりかえす',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.explanation':
        '「くりかえす」のくちのなかのブロックが、かいたかいすうだけくりかえされる（はんぷく）。ならべてかくよりみじかく、かいすうもすぐかえられる。',
    'gui.lessons.challenge.blocks-l1-if.quiz.question':
        'さわるということがかわったね。こんかいできるようになったことは？',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice1': 'ずっとおなじことをいいつづける',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice2': 'ようすをしらべて、することをわける',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice3': 'マウスのかたちをかえる',
    'gui.lessons.challenge.blocks-l1-if.quiz.explanation':
        '「もし〜なら でなければ」は、ろっかくけいのじょうけんにあうかどうかで、うえとしたのどちらをうごかすかわける（ぶんき）。「ずっと」でなんどもしらべているよ。',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.question':
        'なまえをきいて、こたえたなまえをいえたね。こんかいできるようになったことは？',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice1': 'にゅうりょくしてもらったことばをつかう',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice2': 'なまえをネコがじぶんでかんがえる',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice3': '「こたえ」というもじをいう',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.explanation':
        '「きいてまつ」でにゅうりょくしてもらったことばは、まるい「こたえ」にはいる。「こたえ」をつかえば、ひとによってちがうことばをネコがいえる。',
    'gui.lessons.challenge.blocks-l1-count.quiz.question':
        'おしたかいすうをかぞえられたね。こんかいできるようになったことは？',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice1': 'おすたびに 1 からかぞえなおす',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice2': 'へんすうにかずをおぼえて、ふやす',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice3': 'ネコを 3 びきにふやす',
    'gui.lessons.challenge.blocks-l1-count.quiz.explanation':
        'へんすうは、かずやことばをいれておく、なまえのついたはこ。「1 ずつかえる」でふえ、はたで 0 にもどす。おぼえたかずは「いう」でつかえる。',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.question':
        'ネコをおしたら、ペンギンがいったね。こんかいできるようになったことは？',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice1': 'ネコのプログラムでペンギンをうごかす',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice2': 'ペンギンをネコにかえる',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice3': 'メッセージで、ほかのスプライトにあいずする',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.explanation':
        'プログラムはスプライトごとにある。「おくる」とおなじなまえの「うけとったとき」がうごくので、スプライトどうしがメッセージであいずしあえる。',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.question':
        'メッセージを 3 つためたね。こんかいできるようになったことは？',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice1': 'さいごの 1 つだけをおぼえる',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice2': 'いくつものデータをじゅんにためる',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice3': 'メッセージをおくってあいずする',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.explanation':
        'リストは、いくつものデータをじゅんにためられるいれもの。へんすうは 1 つだけおぼえるが、リストは「ついかする」たびにうしろにふえる。',
    'gui.lessons.completed.title': 'できた！',
    'gui.lessons.completed.remaining': 'このレッスンは、あと {count} こ',
    'gui.lessons.completed.lessonTitle': 'レッスン {number} ぜんぶできた！',
    'gui.lessons.completed.lessonDetail': '「{name}」の {count} こ、ぜんぶできました',
    'gui.lessons.completed.lessonTitleSome': 'レッスン {number} クリア！',
    'gui.lessons.completed.lessonDetailSome': '「{name}」は {count} こ できました。この レッスンは これで クリア',
    'gui.lessons.completed.courseDetail': '「{course}」のレッスンは、これでぜんぶです',
    'gui.lessons.completed.lessonTitleAdvanced': 'レッスン {number} はってんまで ぜんぶできた！',
    'gui.lessons.completed.advancedInvite': '☆ はってんの {count} こにも ちょうせんできます',
    'gui.lessons.completed.advancedDone': '☆ はってんの {count} こも できました。すごい！',
    'gui.lessons.completed.next': 'つぎのチャレンジへ',
    'gui.lessons.completed.nextLesson': 'つぎのレッスンへ',
    'gui.lessons.completed.library': 'レッスンひょうへ',
    'gui.lessons.completed.close': 'もうすこしみる',
    'gui.lessons.completed.skipDetail':
        '1 かいも まちがえずに ぜんもん せいかい！ がめんの ことを もう しっているなら、レッスン {number} へ すすんでも いいよ。',
    'gui.lessons.completed.skipLesson': 'レッスン {number} へ すすむ',
    'gui.lessons.completed.continueLesson': 'つづけて レッスン {number} を やる',
    'gui.lessons.completed.assignmentTitle': 'かだいクリア！',
    'gui.lessons.completed.assignmentDetail': '「{name}」の じょうけんを みたしました',
    'gui.lessons.completed.assignmentDetailNoName': 'かだいの じょうけんを みたしました',
    'gui.lessons.completed.quizLabel': 'ふりかえりクイズ',
    'gui.lessons.completed.quizCorrect': 'せいかい！',
    'gui.lessons.completed.quizWrong': 'はずれ。もういちど えらんでみよう',
    'gui.lessons.completed.quizWrongOneTry': 'はずれ。ただしい こたえは {number}',
    'gui.lessons.readiness.title': 'じゅんびチェック {number} / {count}',
    'gui.lessons.readiness.next': 'つぎの といへ',
    'gui.lessons.readiness.finish': 'けっかを みる',
    'gui.lessons.readiness.ok': 'じゅんび OK！',
    'gui.lessons.readiness.okDetail': '{count} もんとも 1 かいで せいかい。この コースの どだいは ばっちりだね。',
    'gui.lessons.readiness.doneTitle': 'じゅんびチェック おわり',
    'gui.lessons.readiness.score': '{correct} / {count} もん せいかい',
    'gui.lessons.readiness.recommended': 'おすすめ',
    'gui.lessons.readiness.recommendedDetail':
        'まちがえた といの ことは、この チャレンジで れんしゅうできるよ。やるか どうかは じぶんで きめてね。',
    'gui.lessons.readiness.offerTitle': 'さきに じゅんびチェックを する？',
    'gui.lessons.readiness.offerDetail':
        'この コースで つかうことを {count} もんで たしかめるよ。まちがえた ところは、おすすめの チャレンジを おしえるよ。',
    'gui.lessons.readiness.offerYes': 'じゅんびチェックを する',
    'gui.lessons.readiness.offerSkip': 'このまま はじめる',
    'gui.lessons.assignment.label': 'かだい',
    'gui.lessons.assignment.conditionAll': 'じょうけん: ぜんぶ（{count} こ）',
    'gui.lessons.assignment.conditionCount': 'じょうけん: {count} こ（★ をふくむ）',
    'gui.lessons.assignment.conditionCountNoRequired': 'じょうけん: {count} こ',
    'gui.lessons.assignment.remaining': 'あと {count} こで かだいクリア',
    'gui.lessons.assignment.requiredRemaining': '★ あと {count}',
    'gui.lessons.assignment.bandRemaining': 'あと {total} こ（★ {required} こ）で かだいクリア',
    'gui.lessons.assignment.bandRemainingShort': 'あと {total} こ（★ {required} こ）',
    'gui.lessons.assignment.bandRemainingShortNoRequired': 'あと {total} こ',
    'gui.lessons.assignment.cleared': 'かだいクリア',
    'gui.lessons.assignment.done': '{done} / {total} できた',
    'gui.lessons.assignment.required': 'ひっす',
    'gui.lessons.assignment.dotDone': 'できた',
    'gui.lessons.assignment.dotNotDone': 'まだ',
    'gui.lessons.assignment.submitGuide':
        'レッスンで まなんだことを つかって、じゆうに プログラムを つくろう。できたら さくひんを ていしゅつしよう',
    'gui.lessons.assignment.submit': 'かだいを ていしゅつする',
    'gui.lessons.assignment.unknownChallenges': 'あたらしい レッスンが あります。ページを よみこみなおしてね',
    'gui.lessons.review.title': 'おさらい（かだいの そと）',
    'gui.lessons.review.note': 'じゅんびチェックと、その おすすめ。かだいの かずには はいらないよ',
    'gui.lessons.review.band': 'おさらいちゅう — かだいの かずには はいらない',
    'gui.lessons.review.back': 'かだいに もどる',
    'gui.lessons.progressConfirm.title': 'このパソコンの レッスンの きろく',
    'gui.lessons.progressConfirm.question': 'あなたが やった きろくですか？',
    'gui.lessons.progressConfirm.found':
        'このパソコンには、この かだいの チャレンジのうち {count} こが「できた」と きろくされています。',
    'gui.lessons.progressConfirm.mine': 'わたしの きろくです',
    'gui.lessons.progressConfirm.notMine': 'ちがう（きろくを けす）',
    'gui.lessons.progressConfirm.clearQuestion': 'レッスンの きろくを けしますか？',
    'gui.lessons.progressConfirm.clearHint':
        'じぶんの パソコンなら、けさずに もどって「わたしの きろくです」を えらぼう。みんなで つかう パソコンなら、けそう。',
    'gui.lessons.progressConfirm.clearNote': 'けした きろくは、もとに もどせません。',
    'gui.lessons.progressConfirm.back': 'もどる',
    'gui.lessons.progressConfirm.clear': 'けす',
    ...chatJaHira,
    ...controlJaHira,
    ...polygonJaHira,
    ...microbitJaHira,
    ...rhythmJaHira,
    ...regionJaHira,
    ...catchJaHira,
    ...koshienJaHira,
    ...koshienRubyJaHira,
    ...rubyJaHira,
    ...info1JaHira,
    ...ruby2JaHira,
    ...ruby3JaHira,
    ...ruby4JaHira,
    ...ruby5JaHira,
    ...info1H1JaHira,
    ...info1H2JaHira,
    ...info1H4JaHira,
    ...info1H6JaHira,
    ...info1H7JaHira,
    ...info1H8JaHira,
    ...info1H9JaHira,
    ...info1H10JaHira,
};

export const en = {
    // 関連する教材（レッスン表と「できた！」の 1 行のカルーセル）。#2795
    'gui.lessons.materials.label': 'Related materials',
    'gui.lessons.materials.prev': 'Previous material',
    'gui.lessons.materials.next': 'Next material',
    'gui.lessons.materials.count': '{index} / {total}',
    'gui.lessons.materials.note': '· {note}',
    'gui.lessons.materials.titleAndNote': '{title} · {note}',
    'gui.lessons.materials.openLink': 'Open in a new tab',
    // レッスン表のいちばん下の「お知らせ」のカード（lib/lessons/announcements.js）。#3386
    'gui.lessons.announcement.kirakira-ruby.title': 'The book "Kirakira Ruby Programming"',
    'gui.lessons.announcement.kirakira-ruby.note': 'Keep learning Ruby with the book',
    'gui.lessons.announcement.standard-assignments.title': 'Smalruby standard assignments (worksheets)',
    'gui.lessons.announcement.standard-assignments.note': 'Worksheets you can use in class as they are',
    'gui.lessons.announcement.kairyudo-twoway-web.title': "Let's Try Programming!",
    'gui.lessons.announcement.kairyudo-twoway-web.note': 'Try making a chat app in your browser',
    'gui.lessons.announcement.kairyudo-twoway-web.from': 'Kairyudo (textbook publisher)',
    'gui.lessons.announcement.takao.title': 'From Takao-san, the developer of Smalruby',
    'gui.lessons.announcement.takao.note': 'I hope you enjoy programming',
    'gui.lessons.announcement.takao.body':
        "Hello, I'm Takao-san, the developer of Smalruby. I love programming. Games, writing, pictures, videos: from things for work to things for fun, you can make all kinds of things with programming. I develop Smalruby because I want more people to get to know programming and come to love it. It takes a little time to get used to, but once you can do it, lots of good things happen. I hope you enjoy programming with Smalruby.",
    'gui.lessons.announcement.takao.from': 'Takao-san, the developer of Smalruby',
    'gui.lessons.material.kirakira-ruby-ch1.title': 'The book "Kirakira Ruby Programming", Chapter 1',
    'gui.lessons.material.kirakira-ruby-ch1.note': 'What you learn in this course is in Chapter 1 of the book',
    'gui.lessons.material.kirakira-ruby-ch1.shortTitle': '"Kirakira Ruby", Ch. 1',
    'gui.lessons.material.kirakira-ruby-ch1.shortNote': 'Read a summary of what you learned',
    'gui.lessons.material.kairyudo-twoway-web.title': 'Kairyudo "Let\'s Try Programming!"',
    'gui.lessons.material.kairyudo-twoway-web.note': "Make interactive content on the textbook publisher's page",
    'gui.lessons.material.worksheet-d2-chat.title': 'Worksheet "Interactive Content"',
    'gui.lessons.material.worksheet-d2-chat.note': 'Look back on how to make a chat with the Smalruby worksheet',
    'gui.lessons.material.worksheet-d3-control.title': 'Worksheet "Measurement and Control"',
    'gui.lessons.material.worksheet-d3-control.note':
        'Look back on measurement and control with the Smalruby worksheet',
    'gui.lessons.material.worksheet-hs-koshien.title': 'Worksheet "Take on Smalruby Koshien"',
    'gui.lessons.material.worksheet-hs-koshien.note':
        'Print the command list, coordinate grid, strategy sheet and practice maps, and keep them beside your screen',
    // コースのカテゴリ（レッスン表の見出し）と、コース名の横の対象の印（教科・学年）。#2792
    'gui.lessons.courseCategory.basics': 'Basics',
    'gui.lessons.courseCategory.sound-and-shapes': 'Sound and Shapes',
    'gui.lessons.courseCategory.apps-and-games': 'Apps and Games',
    'gui.lessons.courseCategory.hardware': 'Hardware',
    'gui.lessons.subject.general': 'All subjects',
    'gui.lessons.subject.math': 'Math',
    'gui.lessons.subject.music': 'Music',
    'gui.lessons.subject.social-studies': 'Social Studies',
    'gui.lessons.subject.science': 'Science',
    'gui.lessons.subject.class-activities': 'Class Activities',
    'gui.lessons.subject.technology': 'Technology',
    'gui.lessons.subject.informatics': 'Informatics',
    'gui.lessons.audience.elementary': 'Grade {number}',
    'gui.lessons.audience.juniorHigh': 'Grade {number}',
    'gui.lessons.audience.highSchool': 'Grade {number}',
    'gui.lessons.audience.from': '{grade}+',
    'gui.lessons.audience.label': '{subject} · {grades}',
    'gui.lessons.course.kyou-kara-programmer.name': 'Programmer from Today',
    'gui.lessons.course.kyou-kara-programmer.description':
        'Move the cat with keys and clicks, play sounds and ask questions while you learn the basics of programming: repeat, if, variables, messages and lists.',
    'gui.lessons.lesson.blocks-l0.name': 'Explore Smalruby',
    'gui.lessons.challenge.blocks-l0-drag-cat.name': 'Drag the cat',
    'gui.lessons.challenge.blocks-l0-drag-cat.task':
        'Drag the cat on the stage with the mouse\nto any place you like',
    'gui.lessons.challenge.blocks-l0-drag-cat.step1':
        'This is the stage. A character like the cat is called a sprite.\nDrag the cat on the stage with the mouse. If it moves to the place you like, it works.',
    'gui.lessons.challenge.blocks-l0-drag-cat.debug1':
        'Hold the mouse button down on the cat, move the mouse, and let go.',
    'gui.lessons.challenge.blocks-l0-click-block.name': 'Click a block',
    'gui.lessons.challenge.blocks-l0-click-block.task':
        'Click "move 10 steps" in the Block Palette (the list of blocks on the left).\nThe cat moves',
    'gui.lessons.challenge.blocks-l0-click-block.step1':
        'This is the Block Palette.\nClick the blue "Motion" block "move 10 steps" once, right here in the Block Palette.',
    'gui.lessons.challenge.blocks-l0-click-block.step2':
        'Look at the cat on the stage. If it moved a little to the right, it works.',
    'gui.lessons.challenge.blocks-l0-click-block.wrongPlace':
        'That is a block in the Code Area. Click "move 10 steps" in the Block Palette.',
    'gui.lessons.challenge.blocks-l0-click-block.debug1': 'Do not drag it. Click it once in the Block Palette.',
    'gui.lessons.challenge.blocks-l0-snap.name': 'Place and snap',
    'gui.lessons.challenge.blocks-l0-snap.task':
        'Put "move 10 steps" and "turn 15 degrees" in the Code Area,\nsnap them together and click them',
    'gui.lessons.challenge.blocks-l0-snap.step1':
        'The big space on the right is the Code Area.\nDrag the blue "move 10 steps" from the Block Palette to the Code Area.',
    'gui.lessons.challenge.blocks-l0-snap.step2':
        'Snap the blue "turn 15 degrees" (the one whose arrow turns clockwise) under "move 10 steps".\nIf it clicks into place, it is right. If you snapped a wrong block, drag the lower block away to take it off.',
    'gui.lessons.challenge.blocks-l0-snap.step3':
        'Click the blocks in the Code Area once.\nIf the cat moves and turns a little, it works.',
    'gui.lessons.challenge.blocks-l0-snap.debug1': 'If the blocks are apart, only one runs.',
    'gui.lessons.challenge.blocks-l0-snap.debug2': 'Click the blocks in the Code Area, not in the Block Palette.',
    'gui.lessons.challenge.blocks-l0-flag.name': 'Start with the Green Flag, then stop',
    'gui.lessons.challenge.blocks-l0-flag.task':
        'Snap "when flag clicked" on top and click the Green Flag (the flag at the top left of the stage).\nThe Stop Button (the red ● right of the Green Flag) stops it',
    'gui.lessons.challenge.blocks-l0-flag.step1':
        'Drag the yellow "Events" block "when flag clicked" onto "move 10 steps" and let go.\nIf it snaps on at the very top, it is right.\nIf you cannot find it, click the yellow "Events" on the left.',
    'gui.lessons.challenge.blocks-l0-flag.step2':
        'To stop a running program, click the Stop Button (red ●).\nYou do not need to click it now.',
    'gui.lessons.challenge.blocks-l0-flag.step3': 'Click the Green Flag above the stage. If the cat moves, it works.',
    'gui.lessons.challenge.blocks-l0-flag.debug1': 'Snap "when flag clicked" on top of the blocks.',
    'gui.lessons.challenge.blocks-l0-change-number.name': 'Change the number and ▼',
    'gui.lessons.challenge.blocks-l0-change-number.task':
        'Change "15" in "turn 15 degrees" to "90". Pick "random position" with the ▼ of "go to mouse-pointer".\nClick the Green Flag. Drag blocks you do not need back to the Block Palette to delete them',
    'gui.lessons.challenge.blocks-l0-change-number.step1':
        'Click the "15" in the white space of "turn 15 degrees" and change it to "90".',
    'gui.lessons.challenge.blocks-l0-change-number.step2':
        'Click the ▼ of "go to mouse-pointer" and pick "random position".',
    'gui.lessons.challenge.blocks-l0-change-number.step3':
        'To delete a block you do not need, drag it back to the Block Palette.\nYou do not need to delete anything now.',
    'gui.lessons.challenge.blocks-l0-change-number.step4':
        'Click the Green Flag. If the cat makes a big turn and goes to another place, it works.',
    'gui.lessons.challenge.blocks-l0-change-number.debug1':
        'After you change the number and the ▼, click the Green Flag again.',
    'gui.lessons.challenge.blocks-l0-change-number.debug2':
        'You can also right-click a block you do not need and choose "Delete Block".',
    'gui.lessons.challenge.blocks-l0-tabs.name': 'Visit the tabs',
    'gui.lessons.challenge.blocks-l0-tabs.task':
        'Shimaraby has 2 costumes and blocks that move it with the green flag. In the Costumes tab (the word "Costumes" at the top left), choose the 2nd costume.\nIn the Sounds tab (the word "Sounds" at the top left), click ▶ to hear the sound named "Chirp". Go back to the Code tab (the word "Code" at the top left), and at the end open the Ruby tab (the word "Ruby" at the top left). In the Ruby tab, the blocks in the Code tab are written in text called Ruby',
    'gui.lessons.challenge.blocks-l0-tabs.step1': 'Click the Costumes tab (the word "Costumes" at the top left).',
    'gui.lessons.challenge.blocks-l0-tabs.step2':
        'Click the 2nd costume in the list on the left. If Shimaraby on the stage changes, it works.',
    'gui.lessons.challenge.blocks-l0-tabs.step3': 'Click the Sounds tab (the word "Sounds" at the top left).',
    'gui.lessons.challenge.blocks-l0-tabs.step4':
        'Click ▶ (the play button). If you hear the sound named "Chirp", it works.',
    'gui.lessons.challenge.blocks-l0-tabs.step5':
        'Click the Code tab (the word "Code" at the top left) to go back.\nClick the green flag, and Shimaraby moves as the blocks say.',
    'gui.lessons.challenge.blocks-l0-tabs.step6':
        'At the end, click the Ruby tab (the word "Ruby" at the top left).\nIf the blocks in the Code tab are written as lines of Ruby, it works.\nYou can write a program not only with blocks but also in text called Ruby.',
    'gui.lessons.challenge.blocks-l0-tabs.debug1': 'Look at the stage. Is Shimaraby showing the 2nd costume?',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.name': 'Add a friend and a backdrop',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.task':
        'Add a sprite you like with the Choose a Sprite button (the round cat-face button at the bottom right).\nAlso choose a backdrop (the picture behind the stage) with the Choose a Backdrop button (the round button at the very bottom right)',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.step1':
        'Click the Choose a Sprite button (the round cat-face button) and choose a sprite you like.\nIf there is one more sprite on the stage, it works.',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.step2':
        'Click the Choose a Backdrop button (the round button at the very bottom right) and choose a backdrop you like.\nIf the picture behind the stage changes, it works.',
    'gui.lessons.challenge.blocks-l0-sprite-backdrop.debug1':
        'The button opens a page to choose from. Click the one you like.',
    'gui.lessons.challenge.blocks-l0-where.name': 'Where is it?',
    'gui.lessons.challenge.blocks-l0-where.task':
        'First, learn the names of the parts of the screen. When asked "Where is the Block Palette?",\nclick that part. If you are wrong, the right part glows. There are 5 questions',
    'gui.lessons.challenge.blocks-l0-where.step1':
        'The question shows here. Click where you think it is. If you see "Correct!", it works.\nIt is OK if you do not know yet. If you are wrong, the right part glows.',
    'gui.lessons.lesson.blocks-l1.name': "Let's Move",
    'gui.lessons.lesson.blocks-l2.name': 'Choose and Ask',
    'gui.lessons.lesson.blocks-l3.name': 'Remember and Tell',
    'gui.lessons.challenge.blocks-l1-key-sound.name': 'Play a sound with a key',
    'gui.lessons.challenge.blocks-l1-key-sound.task': 'Make the cat meow\nwhen the space key is pressed',
    'gui.lessons.challenge.blocks-l1-key-sound.step1':
        'Drag "when space key pressed" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-key-sound.step2':
        'Snap "play sound Meow until done" from the pink "Sound" under it. It is in when it clicks into place.',
    'gui.lessons.challenge.blocks-l1-key-sound.step3':
        'Click the stage once, then press the space key. If the cat meows, it works.',
    'gui.lessons.challenge.blocks-l1-key-sound.debug1': 'If you hear nothing, check the volume of the computer.',
    'gui.lessons.challenge.blocks-l1-key-sound.debug2': 'If the blocks are apart, the lower block does not run.',
    'gui.lessons.challenge.blocks-l1-arrow-move.name': 'Move with the arrow keys',
    'gui.lessons.challenge.blocks-l1-arrow-move.task':
        'Move the cat up with the up arrow key and down with the down arrow key',
    'gui.lessons.challenge.blocks-l1-arrow-move.image':
        'The up arrow key moves the cat up, and the down arrow key moves it down',
    'gui.lessons.challenge.blocks-l1-arrow-move.step1':
        'Drag "when up arrow key pressed" from the yellow "Events" to the Code Area.\nCheck that the ▼ shows "up arrow".',
    'gui.lessons.challenge.blocks-l1-arrow-move.step2':
        'Snap "change y by 10" from the blue "Motion" under it.\nUp and down is y, left and right is x.',
    'gui.lessons.challenge.blocks-l1-arrow-move.step3':
        'Right-click "when up arrow key pressed" and choose "Duplicate".\nIf there are 2 of the same script, it is right.',
    'gui.lessons.challenge.blocks-l1-arrow-move.step4': 'Click the ▼ of the 2nd script and choose "down arrow".',
    'gui.lessons.challenge.blocks-l1-arrow-move.step5':
        'Click the "10" of the 2nd script and change it to "-10".\nWith "-" (minus), the cat moves down.',
    'gui.lessons.challenge.blocks-l1-arrow-move.step6':
        'Click the stage once, then press the up arrow key and the down arrow key.\nIf the cat moves up and down, it works.',
    'gui.lessons.challenge.blocks-l1-arrow-move.debug1':
        'If it does not move, click the stage once and then press the key.',
    'gui.lessons.challenge.blocks-l1-arrow-move.debug2':
        'If it does not move down, check that the number is "-10" (minus).',
    'gui.lessons.challenge.blocks-l1-click-say.name': 'Talk when clicked',
    'gui.lessons.challenge.blocks-l1-click-say.task':
        'Add a costume you like to the cat,\nand make it say "Hello!" and change its look when it is clicked',
    'gui.lessons.challenge.blocks-l1-click-say.step1': 'Click the "Costumes" tab at the top left.',
    'gui.lessons.challenge.blocks-l1-click-say.step2':
        'Click the button at the bottom left and choose a costume you like. If there is one more picture on the left, it is right.',
    'gui.lessons.challenge.blocks-l1-click-say.step3': 'Click the "Code" tab at the top left to go back.',
    'gui.lessons.challenge.blocks-l1-click-say.step4':
        'Drag "when this sprite clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-click-say.step5':
        'Snap "say Hello! for 2 seconds" from the purple "Looks" under it.',
    'gui.lessons.challenge.blocks-l1-click-say.step6': 'Snap "next costume" from the purple "Looks" under it.',
    'gui.lessons.challenge.blocks-l1-click-say.step7':
        'If you put a block by mistake, drag it back to the Block Palette to remove it.',
    'gui.lessons.challenge.blocks-l1-click-say.step8':
        'Click the sprite on the stage. If it talks and its look changes, it works.',
    'gui.lessons.challenge.blocks-l1-click-say.debug1':
        'If nothing happens, check that you are clicking the sprite itself on the stage.',
    'gui.lessons.challenge.blocks-l1-click-say.debug2':
        'Check in the Sprite Pane that the sprite with the program is the one you clicked.',
    'gui.lessons.challenge.blocks-l1-repeat.name': 'Repeat',
    'gui.lessons.challenge.blocks-l1-repeat.task':
        'Make the backdrop switch between the backdrops named "Canyon" and "Arctic" 3 times\nwhen the 1 key is pressed',
    'gui.lessons.challenge.blocks-l1-repeat.step1':
        'Click the Choose a Backdrop button at the very bottom right and choose "Canyon".',
    'gui.lessons.challenge.blocks-l1-repeat.step2': 'Add "Arctic" with the same button.',
    'gui.lessons.challenge.blocks-l1-repeat.step3':
        'Click the word "Backdrops" at the bottom right (the stage).\nThe program that changes the backdrop goes in the stage.',
    'gui.lessons.challenge.blocks-l1-repeat.step4':
        'Drag "when 1 key pressed" from the yellow "Events" to the Code Area. Check that the ▼ shows "1".',
    'gui.lessons.challenge.blocks-l1-repeat.step5':
        'Snap "repeat" from the orange "Control" under it. Check that the number is 3.',
    'gui.lessons.challenge.blocks-l1-repeat.step6':
        'Put the purple "switch backdrop to Canyon" and the orange "wait 1 seconds" in the mouth of "repeat".',
    'gui.lessons.challenge.blocks-l1-repeat.step7':
        'Put the same 2 blocks in the mouth of "repeat" once more, at the very bottom.',
    'gui.lessons.challenge.blocks-l1-repeat.step8':
        'In the "switch backdrop to Canyon" you just put in, choose "Arctic" with the ▼.',
    'gui.lessons.challenge.blocks-l1-repeat.step9':
        'Click the stage once, then press the 1 key. If the 2 backdrops switch 3 times, it works.',
    'gui.lessons.challenge.blocks-l1-repeat.debug1':
        'If it switches only once, check that the blocks are inside the mouth of "repeat".',
    'gui.lessons.challenge.blocks-l1-repeat.debug2':
        'If it ends right away, check that "wait 1 seconds" is in there.',
    // Chase / Catch (#2805)
    'gui.lessons.challenge.blocks-l2-chase.name': 'Chase the mouse pointer',
    'gui.lessons.challenge.blocks-l2-chase.task':
        'When the green flag is clicked, make the cat\nchase the mouse pointer forever',
    'gui.lessons.challenge.blocks-l2-chase.step1':
        'Drag "when green flag clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l2-chase.step2': 'Snap "forever" from the orange "Control" under it.',
    'gui.lessons.challenge.blocks-l2-chase.step3':
        'Put "point towards mouse-pointer" from the blue "Motion" inside "forever".\nThe cat turns to the mouse.',
    'gui.lessons.challenge.blocks-l2-chase.step4':
        'Snap the blue "move 10 steps" under "point towards mouse-pointer".\nThe cat turns and moves, forever. That makes it chase.',
    'gui.lessons.challenge.blocks-l2-chase.step5':
        'Click the green flag and move the mouse over the stage. If the cat chases the mouse, it works.\nTo stop, click the red ● Stop Button.',
    'gui.lessons.challenge.blocks-l2-chase.debug1':
        'If the cat turns only once, check that "point towards" and "move" are inside "forever".',
    'gui.lessons.challenge.blocks-l2-chase.debug2':
        'If the cat jumps to the mouse, use "point towards", not "go to".',
    'gui.lessons.challenge.blocks-l1-if.name': 'If ...',
    'gui.lessons.challenge.blocks-l1-if.task':
        'Make the cat say "That tickles!" when the mouse touches it,\nand "Touch me" when it does not',
    'gui.lessons.challenge.blocks-l1-if.step1':
        'Drag "when green flag clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-if.step2': 'Snap "forever" from the orange "Control" under it.',
    'gui.lessons.challenge.blocks-l1-if.step3':
        'Put "if ... then ... else" from the orange "Control" inside "forever".\nIt is the one with 2 mouths.',
    'gui.lessons.challenge.blocks-l1-if.step4':
        'Put the hexagon "touching mouse-pointer?" from the light blue "Sensing" between "if" and "then".',
    'gui.lessons.challenge.blocks-l1-if.step5': 'Put "say That tickles!" from the purple "Looks" in the top mouth.',
    'gui.lessons.challenge.blocks-l1-if.step6': 'Put another "say That tickles!" in the mouth under "else".',
    'gui.lessons.challenge.blocks-l1-if.step7': 'In the "say" you just put in, change "That tickles!" to "Touch me".',
    'gui.lessons.challenge.blocks-l1-if.step8':
        'Click the green flag, then move the mouse onto the cat and away again. If the cat says different things, it works.\nTo stop, click the red ● Stop Button.',
    'gui.lessons.challenge.blocks-l1-if.debug1':
        'If the line does not change, check that there is one "say" inside "if" and one inside "else".',
    'gui.lessons.challenge.blocks-l1-if.debug2':
        'If it checks only once, check that the blocks are inside "forever".',
    'gui.lessons.challenge.blocks-l1-if.debug3': 'If typing the words is hard, you can type other words.',
    'gui.lessons.challenge.blocks-l1-ask-answer.name': 'Ask and answer',
    'gui.lessons.challenge.blocks-l1-ask-answer.task':
        'Make the cat ask your name when it is clicked,\nthen say the name and how many seconds you took to answer',
    'gui.lessons.challenge.blocks-l1-ask-answer.step1':
        'Drag "when this sprite clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-ask-answer.step2':
        'Snap "reset timer" from the light blue "Sensing" under it. The timer starts counting from 0.',
    'gui.lessons.challenge.blocks-l1-ask-answer.step3':
        'Snap the light blue "ask and wait" under it. It asks "What\'s your name?".',
    'gui.lessons.challenge.blocks-l1-ask-answer.step4': 'Snap "say for 2 seconds" from the purple "Looks" under it.',
    'gui.lessons.challenge.blocks-l1-ask-answer.step5':
        'Put "join ( ) ( )" from the green "Operators" into the white part for the words of "say for 2 seconds".',
    'gui.lessons.challenge.blocks-l1-ask-answer.step6':
        'Put the light blue round "timer" into the left part of "join".',
    'gui.lessons.challenge.blocks-l1-ask-answer.step7': 'In the right part of "join", type a space and "seconds".',
    'gui.lessons.challenge.blocks-l1-ask-answer.step8': 'Snap another "say for 2 seconds" at the very bottom.',
    'gui.lessons.challenge.blocks-l1-ask-answer.step9':
        'Put the light blue round "answer" into the white part for the words of the "say for 2 seconds" you just put.',
    'gui.lessons.challenge.blocks-l1-ask-answer.step10':
        'Click the cat, type your name in the box that appears, and click ✓. If the cat says the seconds and the name, it works.',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug1':
        'If the cat says the word "answer", check that you put in the round "answer" block instead of typing the word.',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug2':
        'If the seconds are very large, check that "reset timer" comes before "ask and wait".',
    'gui.lessons.challenge.blocks-l1-ask-answer.debug3': 'If typing your name is hard, you can type other letters.',
    'gui.lessons.challenge.blocks-l1-quiz.name': 'Make a quiz',
    'gui.lessons.challenge.blocks-l1-quiz.task':
        'Make the cat ask "4+3=?" when it is clicked,\nand say "Correct" for 7 and "Wrong" for anything else',
    'gui.lessons.challenge.blocks-l1-quiz.step1':
        'Drag "when this sprite clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-quiz.step2': 'Snap "ask 4+3=? and wait" from the light blue "Sensing" under it.',
    'gui.lessons.challenge.blocks-l1-quiz.step3':
        'Snap "if ... then ... else" from the orange "Control" under it.\nIt is the one with 2 mouths.',
    'gui.lessons.challenge.blocks-l1-quiz.step4':
        'Put "say Correct for 2 seconds" from the purple "Looks" in the top mouth.',
    'gui.lessons.challenge.blocks-l1-quiz.step5':
        'Put another "say Correct for 2 seconds" in the mouth under "else".',
    'gui.lessons.challenge.blocks-l1-quiz.step6': 'In the "say" you just put in, change "Correct" to "Wrong".',
    'gui.lessons.challenge.blocks-l1-quiz.step7':
        'Put the hexagon "=" from the green "Operators" between "if" and "then". Keep 7 on the right.',
    'gui.lessons.challenge.blocks-l1-quiz.step8':
        'Put the light blue round "answer" into the white part on the left of "=".',
    'gui.lessons.challenge.blocks-l1-quiz.step9':
        'Click the cat, type 7 in the box that appears, and click ✓. If the cat says "Correct", it works.\nClick the cat again and try a number that is not 7. If the cat says "Wrong", it works.',
    'gui.lessons.challenge.blocks-l1-quiz.debug1':
        'If it always says "Wrong", check that "answer" is on the left of "=" and 7 is on the right. Type 7 as a half-width number.',
    'gui.lessons.challenge.blocks-l1-count.name': 'Count',
    'gui.lessons.challenge.blocks-l1-count.task':
        'Count how many times the cat is clicked, and make it say the number.\nTry clicking it 3 times',
    'gui.lessons.challenge.blocks-l1-count.step1':
        'Click "Make a Variable" in the orange "Variables" and name it "count". If it appears at the top left of the stage, it works.',
    'gui.lessons.challenge.blocks-l1-count.step2':
        'Drag "when green flag clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-count.step3':
        'Snap "set count to 0" from "Variables" under it. It goes back to 0 every time you click the flag.',
    'gui.lessons.challenge.blocks-l1-count.step4':
        'Make program 2. Put the yellow "when this sprite clicked" in a separate place.',
    'gui.lessons.challenge.blocks-l1-count.step5': 'Snap "change count by 1" from "Variables" under it.',
    'gui.lessons.challenge.blocks-l1-count.step6': 'Snap "say" from the purple "Looks" under it.',
    'gui.lessons.challenge.blocks-l1-count.step7': 'Put the orange round "count" into the white part of "say".',
    'gui.lessons.challenge.blocks-l1-count.step8':
        'Click the green flag, then click the cat 3 times. If the cat says "3", it works.',
    'gui.lessons.challenge.blocks-l1-count.debug1':
        'If it goes back to 1 every time, check that "set to 0" is not under "when this sprite clicked".',
    'gui.lessons.challenge.blocks-l1-broadcast.name': 'Signal a friend',
    'gui.lessons.challenge.blocks-l1-speak.name': 'Make it speak',
    'gui.lessons.challenge.blocks-l1-message-list.name': 'Collect messages',
    // チャレンジ 9〜11
    'gui.lessons.challenge.blocks-l1-broadcast.task':
        'Add a penguin,\nand make the penguin say "Hi!" when the cat is clicked',
    'gui.lessons.challenge.blocks-l1-broadcast.step1':
        'Click "Choose a Sprite" in the Sprite Pane at the bottom right, and choose the penguin named "Penguin".\nIf the penguin joins the Sprite Pane, it works.',
    'gui.lessons.challenge.blocks-l1-broadcast.step2':
        "**Select the cat** in the Sprite Pane. You make the cat's program first.",
    'gui.lessons.challenge.blocks-l1-broadcast.step3':
        'Drag "when this sprite clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-broadcast.step4':
        'Snap the yellow "broadcast ( )" under it.\nChoose **"New message" from ▼** and make "hello".',
    'gui.lessons.challenge.blocks-l1-broadcast.step5':
        '**Select the penguin** in the Sprite Pane. The Code Area becomes empty.\nEach sprite has its own program.',
    'gui.lessons.challenge.blocks-l1-broadcast.step6':
        'Drag the yellow "when I receive ( )" to the Code Area.\nIf the ▼ shows "hello", it works. If not, choose it from ▼.',
    'gui.lessons.challenge.blocks-l1-broadcast.step7':
        'Snap "say Hi! for 2 seconds" from the purple "Looks" under it.',
    'gui.lessons.challenge.blocks-l1-broadcast.step8':
        'Click the cat on the stage. If the penguin says "Hi!", it works.\nIf the cat is hidden, drag the penguin out of the way.',
    'gui.lessons.challenge.blocks-l1-broadcast.debug1':
        'If the penguin does not speak, check that the message in "broadcast" and in "when I receive" has the same name.',
    'gui.lessons.challenge.blocks-l1-broadcast.debug2':
        "Also check that you did not put the penguin's program on the cat.",
    'gui.lessons.challenge.blocks-l3-catch.name': 'Catch the mouse',
    'gui.lessons.challenge.blocks-l3-catch.task':
        'Add a mouse that follows the mouse pointer.\nMake the cat chase the mouse and say "Caught you!" when it catches it',
    'gui.lessons.challenge.blocks-l3-catch.step1':
        'Click "Choose a Sprite" in the Sprite Pane at the bottom right, and choose the mouse named "Mouse1".\nIf the mouse joins the Sprite Pane, it works.',
    'gui.lessons.challenge.blocks-l3-catch.step2':
        'Make the mouse\'s program first. If "Mouse1" is selected in the Sprite Pane, it works.\nDrag "when green flag clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l3-catch.step3': 'Snap "forever" from the orange "Control" under it.',
    'gui.lessons.challenge.blocks-l3-catch.step4':
        'Put "go to ( )" from the blue "Motion" inside "forever".\nChoose "mouse-pointer" from its ▼.',
    'gui.lessons.challenge.blocks-l3-catch.step5':
        "**Select the cat** in the Sprite Pane. The Code Area becomes empty.\nYou make the cat's program after selecting the cat.",
    'gui.lessons.challenge.blocks-l3-catch.step6':
        'Drag "when green flag clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l3-catch.step7': 'Snap "forever" from the orange "Control" under it.',
    'gui.lessons.challenge.blocks-l3-catch.step8':
        'Put "point towards ( )" from the blue "Motion" inside "forever".\nChoose "Mouse1" from its ▼.',
    'gui.lessons.challenge.blocks-l3-catch.step9': 'Snap the blue "move 10 steps" under "point towards Mouse1".',
    'gui.lessons.challenge.blocks-l3-catch.step10':
        'Snap "if ... then" from the orange "Control" under "move 10 steps".\nIf it is inside "forever", it works.',
    'gui.lessons.challenge.blocks-l3-catch.step11':
        'Put the hexagon "touching ( )?" from the light blue "Sensing" between "if" and "then".\nChoose "Mouse1" from its ▼.',
    'gui.lessons.challenge.blocks-l3-catch.step12': 'Put "say Caught you!" from the purple "Looks" inside "if".',
    'gui.lessons.challenge.blocks-l3-catch.step13':
        'Click the green flag, and move the mouse pointer to let the mouse run. If the cat catches it and says "Caught you!", it works.\nThen save it with a name with "Save to your computer" in the File menu.',
    'gui.lessons.challenge.blocks-l3-catch.debug1':
        'If the cat goes to the mouse pointer, check that the ▼ of "point towards" and "touching?" is "Mouse1".',
    'gui.lessons.challenge.blocks-l3-catch.debug2':
        "Also check that you did not put the mouse's program on the cat. The cat can say other words.",
    'gui.lessons.challenge.blocks-l1-speak.task':
        'Add the "Text to Speech" extension,\nand make the cat speak "The button was clicked"\nwhen it is clicked',
    'gui.lessons.challenge.blocks-l1-speak.step1':
        'Click the extension button at the bottom left and choose "Text to Speech".\nIf "Text to Speech" joins the Block Palette, it works.',
    'gui.lessons.challenge.blocks-l1-speak.step2':
        'Drag "when this sprite clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-speak.step3':
        'Snap "speak The button was clicked" from the green "Text to Speech" under it.',
    'gui.lessons.challenge.blocks-l1-speak.step4':
        'Click the cat on the stage. If you hear "The button was clicked", it works.',
    'gui.lessons.challenge.blocks-l1-speak.debug1':
        'If you hear nothing, check the volume of the computer. Text to Speech works only when it is connected to the Internet.',
    'gui.lessons.challenge.blocks-l1-message-list.task':
        'When the cat is clicked, ask "Message?"\nand keep the answers in the list "talk".\nTry keeping 3',
    'gui.lessons.challenge.blocks-l1-message-list.step1':
        'Click "Make a List" in the orange "Variables" and name it "talk". If an empty box appears on the stage, it works.',
    'gui.lessons.challenge.blocks-l1-message-list.step2':
        'Drag "when green flag clicked" from the yellow "Events" to the Code Area.',
    'gui.lessons.challenge.blocks-l1-message-list.step3':
        'Snap "delete all of talk" from "Variables" under it. The box becomes empty every time you click the flag.',
    'gui.lessons.challenge.blocks-l1-message-list.step4':
        'Make program 2. Put the yellow "when this sprite clicked" in a separate place.',
    'gui.lessons.challenge.blocks-l1-message-list.step5':
        'Snap "ask Message? and wait" from the light blue "Sensing" under it.',
    'gui.lessons.challenge.blocks-l1-message-list.step6': 'Snap "add ( ) to talk" from "Variables" under it.',
    'gui.lessons.challenge.blocks-l1-message-list.step7':
        'Put the light blue round "answer" into the white part of the block you just put.',
    'gui.lessons.challenge.blocks-l1-message-list.step8':
        'Click the green flag once.\nClick the cat, type a message in the box that appears, and click ✓.\nRepeat from clicking the cat, 3 times in all. If 3 messages line up in the box on the stage, it works.',
    'gui.lessons.challenge.blocks-l1-message-list.debug1':
        'If only one is kept, type a message and click ✓ before you click the cat again.',
    'gui.lessons.challenge.blocks-l1-message-list.debug2':
        'If there is still only one, check that "delete all of" is not under "when this sprite clicked".',
    'gui.lessons.challenge.blocks-l1-message-list.debug3':
        'If the word "answer" is kept, check that you put in the round "answer" block.',
    // ふりかえりのクイズ（「できた！」の中に出す。courses.js の challengeQuiz）
    'gui.lessons.challenge.blocks-l0-flag.quiz.question':
        'When you clicked the flag, the blocks ran from the top. What is a program?',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice1': 'Instructions for the computer, lined up in order',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice2': 'A picture inside the computer',
    'gui.lessons.challenge.blocks-l0-flag.quiz.choice3': 'A battery that moves the cat',
    'gui.lessons.challenge.blocks-l0-flag.quiz.explanation':
        'A program is a list of instructions for the computer. Like the steps of a recipe, the computer runs them in the order you wrote.',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.question':
        'You played a sound with the space key. What can you do now?',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice1': 'Start a program with a key press',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice2': "Record the cat's voice yourself",
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.choice3': 'Change the color of a block',
    'gui.lessons.challenge.blocks-l1-key-sound.quiz.explanation':
        'The yellow "when key pressed" block is the trigger (an event) that starts a program. The blocks snapped under it run.',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.question': 'The backdrop changed 3 times. What can you do now?',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice1': 'Draw a picture on the stage',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice2': 'Line up 3 sets of the same blocks',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.choice3': 'Repeat something a set number of times',
    'gui.lessons.challenge.blocks-l1-repeat.quiz.explanation':
        'The blocks inside "repeat" run as many times as you write (repetition). It is shorter than lining them up, and easy to change.',
    'gui.lessons.challenge.blocks-l1-if.quiz.question':
        'What the cat says changes when you touch it. What can you do now?',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice1': 'Keep saying the same thing',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice2': 'Check how things are and choose what to do',
    'gui.lessons.challenge.blocks-l1-if.quiz.choice3': 'Change the shape of the mouse pointer',
    'gui.lessons.challenge.blocks-l1-if.quiz.explanation':
        '"if ... then ... else" runs the top or the bottom part, depending on the hexagon condition (branching). "forever" keeps checking it.',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.question':
        'The cat asked your name and said it. What can you do now?',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice1': 'Use the words someone typed in',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice2': 'Let the cat think of a name',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.choice3': 'Say the word "answer"',
    'gui.lessons.challenge.blocks-l1-ask-answer.quiz.explanation':
        'The words typed in after "ask and wait" go into the round "answer". With "answer", the cat can say different words to different people.',
    'gui.lessons.challenge.blocks-l1-count.quiz.question': 'You counted the clicks. What can you do now?',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice1': 'Count from 1 again on every click',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice2': 'Keep a number in a variable and add to it',
    'gui.lessons.challenge.blocks-l1-count.quiz.choice3': 'Make 3 cats',
    'gui.lessons.challenge.blocks-l1-count.quiz.explanation':
        'A variable is a named box for a number or words. "change by 1" adds to it, and the green flag sets it back to 0. You can "say" it.',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.question':
        'The penguin spoke when you clicked the cat. What can you do now?',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice1': "Move the penguin with the cat's program",
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice2': 'Turn the penguin into a cat',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.choice3': 'Signal another sprite with a message',
    'gui.lessons.challenge.blocks-l1-broadcast.quiz.explanation':
        'Each sprite has its own program. "when I receive" with the same name as "broadcast" runs, so sprites can signal each other.',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.question': 'You saved 3 messages. What can you do now?',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice1': 'Remember only the last one',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice2': 'Store many items in order',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.choice3': 'Send a message as a signal',
    'gui.lessons.challenge.blocks-l1-message-list.quiz.explanation':
        'A list stores many items in order. A variable holds just one, but a list grows at the end each time you "add" to it.',
    'gui.lessons.completed.title': 'You did it!',
    'gui.lessons.completed.remaining': '{count} more in this lesson',
    'gui.lessons.completed.lessonTitle': 'Lesson {number} complete!',
    'gui.lessons.completed.lessonDetail':
        '{count, plural, one {You finished the challenge of "{name}".} other {You finished all # challenges of "{name}".}}',
    'gui.lessons.completed.lessonTitleSome': 'Lesson {number} cleared!',
    'gui.lessons.completed.lessonDetailSome':
        'You finished {count} of the challenges of "{name}". That is enough for this lesson.',
    'gui.lessons.completed.courseDetail': 'That was every lesson in "{course}".',
    'gui.lessons.completed.lessonTitleAdvanced': 'Lesson {number}: advanced ones done too!',
    'gui.lessons.completed.advancedInvite':
        '☆ You can also try {count, plural, one {# advanced challenge} other {the # advanced challenges}}.',
    'gui.lessons.completed.advancedDone':
        '☆ You did the {count, plural, one {advanced challenge} other {# advanced challenges}} too. Amazing!',
    'gui.lessons.completed.next': 'Next challenge',
    'gui.lessons.completed.nextLesson': 'Next lesson',
    'gui.lessons.completed.library': 'Go to the lessons',
    'gui.lessons.completed.close': 'Keep looking',
    'gui.lessons.completed.skipDetail':
        'All correct without a single mistake! If you already know the screen, you can go on to lesson {number}.',
    'gui.lessons.completed.skipLesson': 'Go to lesson {number}',
    'gui.lessons.completed.continueLesson': 'Keep going with lesson {number}',
    'gui.lessons.completed.assignmentTitle': 'Assignment cleared!',
    'gui.lessons.completed.assignmentDetail': 'You met the goal of "{name}".',
    'gui.lessons.completed.assignmentDetailNoName': 'You met the goal of the assignment.',
    'gui.lessons.completed.quizLabel': 'Quick quiz',
    'gui.lessons.completed.quizCorrect': 'Correct!',
    'gui.lessons.completed.quizWrong': 'Not quite. Try another one.',
    'gui.lessons.completed.quizWrongOneTry': 'Not quite. The right answer is {number}.',
    'gui.lessons.readiness.title': 'Readiness check {number} / {count}',
    'gui.lessons.readiness.next': 'Next question',
    'gui.lessons.readiness.finish': 'See the result',
    'gui.lessons.readiness.ok': 'Ready to go!',
    'gui.lessons.readiness.okDetail': 'All {count} right on the first try. You know the basics of this course.',
    'gui.lessons.readiness.doneTitle': 'Readiness check done',
    'gui.lessons.readiness.score': '{correct} of {count} right',
    'gui.lessons.readiness.recommended': 'Recommended',
    'gui.lessons.readiness.recommendedDetail':
        'You can practice what you missed in these challenges. It is up to you to do them.',
    'gui.lessons.readiness.offerTitle': 'Take the readiness check first?',
    'gui.lessons.readiness.offerDetail':
        'It checks what this course uses with {count, plural, one {# question} other {# questions}}. If you miss one, it recommends a challenge.',
    'gui.lessons.readiness.offerYes': 'Take the check',
    'gui.lessons.readiness.offerSkip': 'Start this challenge',
    'gui.lessons.assignment.label': 'Assignment',
    'gui.lessons.assignment.conditionAll': 'Goal: {count, plural, one {# challenge} other {all #}}',
    'gui.lessons.assignment.conditionCount': 'Goal: {count, plural, one {# challenge (★)} other {#, including ★}}',
    'gui.lessons.assignment.conditionCountNoRequired': 'Goal: {count, plural, one {# challenge} other {#}}',
    'gui.lessons.assignment.remaining': '{count} more to clear the assignment',
    'gui.lessons.assignment.requiredRemaining': '★ {count} left',
    'gui.lessons.assignment.bandRemaining': '{total} more (★ {required}) to clear the assignment',
    'gui.lessons.assignment.bandRemainingShort': '{total} more (★ {required})',
    'gui.lessons.assignment.bandRemainingShortNoRequired': '{total} more',
    'gui.lessons.assignment.cleared': 'Assignment cleared',
    'gui.lessons.assignment.done': '{done} / {total} done',
    'gui.lessons.assignment.required': 'Required',
    'gui.lessons.assignment.dotDone': 'Done',
    'gui.lessons.assignment.dotNotDone': 'Not yet',
    'gui.lessons.assignment.submitGuide':
        'Use what you learned in the lessons to make your own program. When it is ready, submit it.',
    'gui.lessons.assignment.submit': 'Submit assignment',
    'gui.lessons.assignment.unknownChallenges': 'There are new lessons. Please reload the page.',
    'gui.lessons.review.title': 'Review (outside the assignment)',
    'gui.lessons.review.note':
        'The readiness check and what it recommends. These do not count toward the assignment.',
    'gui.lessons.review.band': 'Reviewing — does not count toward the assignment',
    'gui.lessons.review.back': 'Back to the assignment',
    'gui.lessons.progressConfirm.title': 'Lesson records on this computer',
    'gui.lessons.progressConfirm.question': 'Are these your records?',
    'gui.lessons.progressConfirm.found':
        'This computer has {count, plural, one {# challenge} other {# challenges}} of this assignment recorded as done.',
    'gui.lessons.progressConfirm.mine': 'These are my records',
    'gui.lessons.progressConfirm.notMine': 'Not mine (clear the records)',
    'gui.lessons.progressConfirm.clearQuestion': 'Clear the lesson records?',
    'gui.lessons.progressConfirm.clearHint':
        "If this is your own computer, don't clear them: go back and choose “These are my records”. If everyone uses this computer, clear them.",
    'gui.lessons.progressConfirm.clearNote': 'Cleared records cannot be brought back.',
    'gui.lessons.progressConfirm.back': 'Back',
    'gui.lessons.progressConfirm.clear': 'Clear',
    ...chatEn,
    ...controlEn,
    ...polygonEn,
    ...microbitEn,
    ...rhythmEn,
    ...regionEn,
    ...catchEn,
    ...koshienEn,
    ...koshienRubyEn,
    ...rubyEn,
    ...info1En,
    ...ruby2En,
    ...ruby3En,
    ...ruby4En,
    ...ruby5En,
    ...info1H1En,
    ...info1H2En,
    ...info1H4En,
    ...info1H6En,
    ...info1H7En,
    ...info1H8En,
    ...info1H9En,
    ...info1H10En,
};
