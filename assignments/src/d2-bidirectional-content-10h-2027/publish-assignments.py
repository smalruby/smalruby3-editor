# -*- coding: utf-8 -*-
"""render-assignments.mjs が作った PDF を、smalruby3-editor の assignments/chat-2027/ へ置く。

    python3 assignments/src/d2-bidirectional-content-10h-2027/publish-assignments.py assignments <版> [--replace-unreleased]

- assignments/chat-2027/v<版>/ に版を固定して置き、assignments/chat-2027/ （最新）を同じ中身にする。
  版は単元で 1 つ。1 時間だけ直しても単元の版を上げる。既にある版のディレクトリは上書きしない。
- --replace-unreleased: その版がまだ公開されていない（origin/develop に無い＝PR がマージされていない）ときだけ置き直す。
- 単元と時間の説明（unit.json・assignment.json）と目録（index.json）の項目はここで作る。置き方は ../publish_unit.py。
- 8 時間の 2026年度版（単元 `chat`）は ../d2-bidirectional-content-8h/ が置く。ここからは触らない。
"""
import os, sys

sys.dont_write_bytecode = True  # publish_unit の __pycache__ を原本の置き場に残さない
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import publish_unit  # noqa: E402

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments', 'chat-2027')

# ワークシートは PDF と、同じページの PowerPoint（Google スライドに直せる。先生のページだけに出す）
FILES = [
    {
        'file': 'student/worksheet.pdf',
        'kind': 'worksheet',
        'audience': 'student',
        'alternates': [{'file': 'student/worksheet.pptx', 'format': 'pptx'}],
    },
    {
        'file': 'teacher/worksheet.pdf',
        'kind': 'worksheet',
        'audience': 'teacher',
        'alternates': [{'file': 'teacher/worksheet.pptx', 'format': 'pptx'}],
    },
]

KYOU = 'kyou-kara-programmer'
CHAT = 'chat-wo-tsukurou'

# worksheetPages は紙面の位置（0〜13）。「困りごとカード」が 2 なので、印刷した番号 2〜12 は 1 つずつずれる（render-assignments.mjs の HOURS）。
# lessons は、ワークシートの各ページに書いてあるもの。「早く終わったら」のものも challenges に入れ、必ずやるものだけを required に書く。
# レッスン 5 は「課題の文が書けたら参考にしてよい」もの。付けると、1 つできるまで作品を提出できなくなるので付けない。
TIMES = [
    {
        'name': 'find-someone',
        'title': '困っている人を見つけよう',
        'goal': '自分ではないだれかの困りごとから問題を発見し、なぜ困ったのかを考える。見つからないときは、授業で紹介された人を選ぶ。',
        'files': FILES,
        'worksheetPages': [0, 1, 2],
        'lessons': [],
        'submit': {'project': None, 'worksheet': True},
    },
    {
        'name': 'first-lessons',
        'title': 'スモウルビーで、できることを増やそう',
        'goal': 'スモウルビーの画面の名前を知り、レッスンの「必ずやる 5 つ」（★）で、できることを増やす。早く終わったら、好きなものをやる。',
        'files': FILES,
        'worksheetPages': [3],
        'lessons': [
            {
                'course': KYOU,
                'lessons': ['blocks-l1', 'blocks-l2', 'blocks-l3'],
                'challenges': [
                    'blocks-l1-click-say',
                    'blocks-l1-repeat',
                    'blocks-l1-if',
                    'blocks-l1-ask-answer',
                    'blocks-l1-quiz',
                    'blocks-l1-count',
                    'blocks-l1-broadcast',
                    'blocks-l3-catch',
                    'blocks-l1-speak',
                    'blocks-l1-message-list',
                ],
                'required': [
                    'blocks-l1-click-say',
                    'blocks-l1-if',
                    'blocks-l1-ask-answer',
                    'blocks-l1-count',
                    'blocks-l1-broadcast',
                ],
            }
        ],
        'submit': {'project': None, 'worksheet': False},
    },
    {
        'name': 'input-message',
        'title': '働きかけと応答／メッセージでやりとりする',
        'goal': '働きかけ（入力）を受け取って応答（出力）を返すプログラムと、2 つのスプライトがメッセージでやりとりするプログラムを作る。',
        'files': FILES,
        'worksheetPages': [4, 5],
        'lessons': [
            {
                'course': CHAT,
                'lessons': ['chat-l1', 'chat-l3'],
                'challenges': ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch', 'chat-l3-local-message'],
                'required': ['chat-l1-sequence', 'chat-l3-local-message'],
            }
        ],
        'submit': {'project': '03_メッセージ', 'worksheet': True},
    },
    {
        'name': 'mesh-connect',
        'title': 'メッシュで別のコンピューターとつながる',
        'goal': 'メッシュ拡張機能を使って、別のコンピューターとつながり、合図と文字を届ける。',
        'files': FILES,
        'worksheetPages': [6],
        'lessons': [
            {
                'course': CHAT,
                'lessons': ['chat-l3', 'chat-l4'],
                'challenges': ['chat-l3-mesh-signal', 'chat-l3-mesh-variable', 'chat-l4-send-once'],
            }
        ],
        'submit': {'project': None, 'worksheet': False},
    },
    {
        'name': 'mesh-chat',
        'title': 'おたがいに送れるチャットを作る／用語と図',
        'goal': '2 台のコンピューターで文字をやりとりするチャットを作り、用語と図を、自分のチャットで説明する。',
        'files': FILES,
        'worksheetPages': [6, 7],
        # 生徒の入口の［やってみる］は最初のレッスンを開く。前の時間の続き（4-2）から始める
        'lessons': [
            {
                'course': CHAT,
                'lessons': ['chat-l4', 'chat-l1'],
                'challenges': ['chat-l4-send-repeat', 'chat-l4-both-ways', 'chat-l1-read-diagram'],
            }
        ],
        'submit': {'project': '04_チャット基本', 'worksheet': True},
    },
    {
        'name': 'design',
        'title': '課題を設定して、チャットを設計しよう',
        'goal': '解決したい問題を決め、「だれが、どんなときに、何をできるようにするか」を考えて課題を設定し、手順を図にする（設計シート）。',
        'files': FILES,
        'worksheetPages': [8, 9],
        'lessons': [],
        'submit': {'project': None, 'worksheet': True},
    },
    {
        'name': 'build',
        'title': 'チャットを作ろう（小さく作る）',
        'goal': (
            '設計シートのとおりに、いちばん小さい形から作り、少し作るたびに動かして確かめる。とちゅうでも提出する。'
            '作品の名前の◯◯には、だれの・何のためかが分かる言葉を入れる（人の名前は書かない）。'
        ),
        'files': FILES,
        'worksheetPages': [10],
        'lessons': [],
        'submit': {'project': '05_◯◯チャット', 'worksheet': False},
    },
    {
        'name': 'debug',
        'title': '隣の人に使ってもらい、直そう（デバッグ）',
        'goal': '隣の人に使ってもらい、思ったとおりに動かないところの原因を探して直す（デバッグ）。',
        'files': FILES,
        'worksheetPages': [10],
        'lessons': [],
        'submit': {'project': '05_◯◯チャット', 'worksheet': True},
    },
    {
        'name': 'evaluate',
        'title': '困っている人の役になって評価しよう',
        'goal': '困っている人の役でほかの班のチャットを使い、困りごとが減ったかを評価して、改善するところを決める。',
        'files': FILES,
        'worksheetPages': [11, 12],
        'lessons': [],
        'submit': {'project': '06_◯◯チャット改良版', 'worksheet': True},
    },
    {
        'name': 'improve',
        'title': '改善・修正して発表しよう／まとめ',
        'goal': '評価をもとに改善・修正し、だれが、どう変わったかを発表して、単元をまとめる。',
        'files': FILES,
        'worksheetPages': [12, 13],
        'lessons': [],
        'submit': {'project': '06_◯◯チャット改良版', 'worksheet': True},
    },
]


UNIT = {
    'name': 'chat-2027',
    # はじめの 50 文字がクラスのトピックの名前になる。8 時間の単元の題と必ず変える
    'title': '双方向性のあるコンテンツ（だれかのためのチャット・2027年度版）',
    'schoolYear': 2027,
    'replaces': {'unit': 'chat', 'from': '2027-04-01'},
    'description': (
        '中学校 技術・家庭科〈技術分野〉D(2) の 10 時間の単元。メッセージアプリで困っている人を見つけるところから始め、'
        '入力と応答・メッセージ・ネットワーク（メッシュ）を学んで、その人のためのチャットを設計・制作し、使ってもらって直す。'
        '1 時間が 1 つの課題。'
    ),
    'schoolType': 'jhs',
    'grade': 2,
    'subject': '技術・家庭科〈技術分野〉',
    'curriculum': [
        {'edition': '2017', 'item': 'D(2)', 'title': '双方向性のあるコンテンツのプログラミングによる問題解決'},
    ],
    'order': 1,
    'files': [{'file': 'teacher/rubric.pdf', 'kind': 'rubric', 'audience': 'teacher'}],
    'times': TIMES,
}

if __name__ == '__main__':
    publish_unit.main(UNIT, OUT, sys.argv[1:])
