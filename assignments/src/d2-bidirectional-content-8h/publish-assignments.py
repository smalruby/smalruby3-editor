# -*- coding: utf-8 -*-
"""render-assignments.mjs が作った PDF を、smalruby3-editor の assignments/chat/ へ置く。

    python3 assignments/src/d2-bidirectional-content-8h/publish-assignments.py assignments <版> [--replace-unreleased]

- assignments/chat/v<版>/ に版を固定して置き、assignments/chat/ （最新）を同じ中身にする。
  版は単元で 1 つ。1 時間だけ直しても単元の版を上げる。既にある版のディレクトリは上書きしない。
- --replace-unreleased: その版がまだ公開されていない（origin/develop に無い＝PR がマージされていない）ときだけ置き直す。
- 単元と時間の説明（unit.json・assignment.json）と目録（index.json）の項目はここで作る。置き方は ../publish_unit.py。
"""
import os, sys

sys.dont_write_bytecode = True  # publish_unit の __pycache__ を原本の置き場に残さない
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import publish_unit  # noqa: E402

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments', 'chat')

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

KYOU = {'course': 'kyou-kara-programmer'}
CHAT = 'chat-wo-tsukurou'

TIMES = [
    {
        'name': 'intro',
        'title': '双方向性のあるコンテンツとスモウルビー',
        'goal': '単元の見通しをもち、双方向性のあるコンテンツの言葉と、スモウルビーの画面を知る。',
        'files': FILES,
        'worksheetPages': [0, 1, 2],
        'lessons': [dict(KYOU, lessons=['blocks-l1', 'blocks-l2', 'blocks-l3'])],
        'submit': {'project': '01_れんしゅう', 'worksheet': False},
    },
    {
        'name': 'input-output',
        'title': '使用者の働きかけと応答',
        'goal': '使用者の働きかけ（入力）を受け取って、応答（出力）を返すプログラムを作る。',
        'files': FILES,
        'worksheetPages': [3],
        'lessons': [{'course': CHAT, 'lessons': ['chat-l1', 'chat-l2']}],
        'submit': {'project': '02_あいさつ', 'worksheet': True},
    },
    {
        'name': 'message',
        'title': 'メッセージで 2 人がやりとりする',
        'goal': 'メッセージを使って、2 つのスプライトがやりとりするプログラムを作る。',
        'files': FILES,
        'worksheetPages': [4],
        'lessons': [{'course': CHAT, 'lessons': ['chat-l3'], 'challenges': ['chat-l3-local-message']}],
        'submit': {'project': '03_メッセージ', 'worksheet': False},
    },
    {
        'name': 'mesh',
        'title': 'ネットワークを利用したプログラム（メッシュ）',
        'goal': 'メッシュ拡張機能を使って、別のコンピューターと文字をやりとりする。',
        'files': FILES,
        'worksheetPages': [5],
        'lessons': [
            {
                'course': CHAT,
                'lessons': ['chat-l3', 'chat-l4'],
                'challenges': ['chat-l3-mesh-signal', 'chat-l3-mesh-variable'],
            }
        ],
        'submit': {'project': '04_チャット基本', 'worksheet': False},
    },
    {
        'name': 'find-problems',
        'title': 'チャットを便利・快適・安全にする',
        'goal': 'チャットの問題を見つけ、それを直す機能にはどんなものがあるかを知る。',
        'files': FILES,
        'worksheetPages': [6],
        'lessons': [{'course': CHAT, 'lessons': ['chat-l5']}],
        'submit': {'project': None, 'worksheet': True},
    },
    {
        'name': 'design',
        'title': '便利・快適・安全なチャットを設計しよう',
        'goal': '見つけた問題から課題を決め、解決のしかたを考えて、手順をアクティビティ図にする（設計シート）。',
        'files': FILES,
        'worksheetPages': [7],
        'lessons': [],
        'submit': {'project': None, 'worksheet': True},
    },
    {
        'name': 'build-debug',
        'title': 'チャットを作ろう（制作とデバッグ）',
        'goal': '設計シートのとおりに作り、少し作るたびに動かして確かめ、思ったとおりに動かないところを直す（デバッグ）。',
        'files': FILES,
        'worksheetPages': [8],
        'lessons': [],
        'submit': {'project': '05_◯◯チャット', 'worksheet': True},
    },
    {
        'name': 'evaluate-improve',
        'title': '評価・改善とまとめ',
        'goal': 'おたがいのチャットを使って評価し、直すところを決めて改善し、単元をふりかえる。',
        'files': FILES,
        'worksheetPages': [9, 10, 11],
        'lessons': [],
        'submit': {'project': '06_◯◯チャット改良版', 'worksheet': True},
    },
]


UNIT = {
    'name': 'chat',
    'title': '双方向性のあるコンテンツ（チャットを作ろう）',
    'schoolYear': 2026,
    'description': (
        '中学校 技術・家庭科〈技術分野〉D(2) の 8 時間の単元。チャットを題材に、'
        '入力と応答・メッセージ・ネットワーク（メッシュ）を学び、問題の発見・設計・制作・評価・改善を一巡する。'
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
