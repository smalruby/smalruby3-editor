# -*- coding: utf-8 -*-
"""render-assignments.mjs が作った PDF を、smalruby3-editor の assignments/ へ置く。

    python3 assignments/src/d2-bidirectional-content-8h/publish-assignments.py assignments <版> [--replace-unreleased] [--only=<id>,...]

- assignments/<id>/<版>/ に固定の版を置き、assignments/<id>/ （最新）にも同じものを置く。
  既にある版のディレクトリは上書きしない（固定の版は変えない。直したら版を上げる）。
- --replace-unreleased: その版がまだ公開されていない（リポジトリの origin/develop に無い＝PR が
  マージされていない）ときだけ、置き直す。origin/develop にある版は、この指定があっても変えない。
- --only=<id>,...: 直した課題（シリーズの id も書ける）だけを置く。ほかの課題の版は上げない。
- 課題の説明（assignment.json）はここで作る。
"""
import json, os, shutil, subprocess, sys

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments')
SERIES = 'jhs-tech-d2-chat'

COMMON = {
    'schoolType': 'jhs',
    'subject': '技術・家庭科〈技術分野〉',
    'curriculum': 'D(2) 双方向性のあるコンテンツのプログラミングによる問題解決',
    'grade': 2,
    'hours': 1,
    'starter': None,
    'license': 'CC0-1.0',
}

KYOU = {'course': 'kyou-kara-programmer'}
CHAT = 'chat-wo-tsukurou'

HOURS = [
    {
        'id': 'jhs-tech-d2-chat-01-intro',
        'title': '双方向性のあるコンテンツとスモウルビー',
        'goal': '単元の見通しをもち、双方向性のあるコンテンツの言葉と、スモウルビーの画面を知る。',
        'worksheetPages': [0, 1, 2],
        'lessons': [dict(KYOU, lessons=['blocks-l1', 'blocks-l2', 'blocks-l3'])],
        'submit': {'project': '01_れんしゅう', 'worksheet': False},
    },
    {
        'id': 'jhs-tech-d2-chat-02-input-output',
        'title': '使用者の働きかけと応答',
        'goal': '使用者の働きかけ（入力）を受け取って、応答（出力）を返すプログラムを作る。',
        'worksheetPages': [3],
        'lessons': [{'course': CHAT, 'lessons': ['chat-l1', 'chat-l2']}],
        'submit': {'project': '02_あいさつ', 'worksheet': True},
    },
    {
        'id': 'jhs-tech-d2-chat-03-message',
        'title': 'メッセージで 2 人がやりとりする',
        'goal': 'メッセージを使って、2 つのスプライトがやりとりするプログラムを作る。',
        'worksheetPages': [4],
        'lessons': [{'course': CHAT, 'lessons': ['chat-l3'], 'challenges': ['chat-l3-local-message']}],
        'submit': {'project': '03_メッセージ', 'worksheet': False},
    },
    {
        'id': 'jhs-tech-d2-chat-04-mesh',
        'title': 'ネットワークを利用したプログラム（メッシュ）',
        'goal': 'メッシュ拡張機能を使って、別のコンピューターと文字をやりとりする。',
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
        'id': 'jhs-tech-d2-chat-05-find-problems',
        'title': 'チャットを便利・快適・安全にする',
        'goal': 'チャットの問題を見つけ、それを直す機能にはどんなものがあるかを知る。',
        'worksheetPages': [6],
        'lessons': [{'course': CHAT, 'lessons': ['chat-l5']}],
        'submit': {'project': None, 'worksheet': True},
    },
    {
        'id': 'jhs-tech-d2-chat-06-design',
        'title': '便利・快適・安全なチャットを設計しよう',
        'goal': '見つけた問題から課題を決め、解決のしかたを考えて、手順をアクティビティ図にする（設計シート）。',
        'worksheetPages': [7],
        'lessons': [],
        'submit': {'project': None, 'worksheet': True},
    },
    {
        'id': 'jhs-tech-d2-chat-07-build-debug',
        'title': 'チャットを作ろう（制作とデバッグ）',
        'goal': '設計シートのとおりに作り、少し作るたびに動かして確かめ、思ったとおりに動かないところを直す（デバッグ）。',
        'worksheetPages': [8],
        'lessons': [],
        'submit': {'project': '05_◯◯チャット', 'worksheet': True},
    },
    {
        'id': 'jhs-tech-d2-chat-08-evaluate-improve',
        'title': '評価・改善とまとめ',
        'goal': 'おたがいのチャットを使って評価し、直すところを決めて改善し、単元をふりかえる。',
        'worksheetPages': [9, 10, 11],
        'lessons': [],
        'submit': {'project': '06_◯◯チャット改良版', 'worksheet': True},
    },
]

FILES = [
    {'file': 'worksheet.pdf', 'kind': 'worksheet', 'audience': 'student'},
    {'file': 'worksheet-teacher.pdf', 'kind': 'worksheet', 'audience': 'teacher'},
]


def write_json(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=4)
        f.write('\n')


RELEASED_REF = 'origin/develop'


def is_released(path):
    """その版のディレクトリが公開済み（RELEASED_REF にある）か。確かめられないときは公開済みとみなす。"""
    try:
        top = subprocess.run(['git', '-C', path, 'rev-parse', '--show-toplevel'],
                             capture_output=True, text=True, check=True).stdout.strip()
        rel = os.path.relpath(os.path.realpath(path), os.path.realpath(top))
        out = subprocess.run(['git', '-C', top, 'ls-tree', '-d', RELEASED_REF, '--', rel],
                             capture_output=True, text=True, check=True).stdout.strip()
        return bool(out)
    except (subprocess.CalledProcessError, OSError):
        return True


REPLACE_UNRELEASED = False


def put(dest_root, item_id, version, files, meta_name, meta):
    """<id>/<版>/ と <id>/ に同じものを置く。"""
    fixed = os.path.join(dest_root, item_id, version)
    if os.path.exists(fixed) and REPLACE_UNRELEASED and not is_released(fixed):
        print(f'replace (not released yet): {fixed}')
        shutil.rmtree(fixed)
    if os.path.exists(fixed):
        print(f'skip (fixed version exists): {fixed}')
    else:
        os.makedirs(fixed)
        for src, name in files:
            shutil.copyfile(src, os.path.join(fixed, name))
        write_json(os.path.join(fixed, meta_name), meta)
    latest = os.path.join(dest_root, item_id)
    for src, name in files:
        shutil.copyfile(os.path.join(fixed, name), os.path.join(latest, name))
    shutil.copyfile(os.path.join(fixed, meta_name), os.path.join(latest, meta_name))


def parse_only(argv):
    """--only=<id>[,<id>...]: 直した課題（とシリーズ）だけを新しい版で置く。指定が無ければ全部。"""
    for a in argv:
        if a.startswith('--only='):
            return set(x for x in a[len('--only='):].split(',') if x)
    return set()


def main():
    global REPLACE_UNRELEASED
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    REPLACE_UNRELEASED = '--replace-unreleased' in sys.argv[1:]
    dest, version = args[0], args[1]
    only = parse_only(sys.argv[1:])
    ids = []
    for n, h in enumerate(HOURS, start=1):
        meta = {
            'schemaVersion': 1,
            'id': h['id'],
            'version': version,
            'series': SERIES,
            'number': n,
            'title': h['title'],
            'goal': h['goal'],
            **COMMON,
            'worksheetPages': h['worksheetPages'],
            'lessons': h['lessons'],
            'submit': h['submit'],
            'files': FILES,
        }
        ids.append(h['id'])
        if only and h['id'] not in only:
            continue
        src = [(os.path.join(OUT, h['id'], f['file']), f['file']) for f in FILES]
        put(dest, h['id'], version, src, 'assignment.json', meta)

    series = {
        'schemaVersion': 1,
        'id': SERIES,
        'version': version,
        'title': '双方向性のあるコンテンツ（チャットを作ろう）',
        'description': (
            '中学校 技術・家庭科〈技術分野〉D(2) の 8 時間の単元。チャットを題材に、'
            '入力と応答・メッセージ・ネットワーク（メッシュ）を学び、問題の発見・設計・制作・評価・改善を一巡する。'
            '1 時間が 1 つの課題。'
        ),
        **{k: COMMON[k] for k in ('schoolType', 'subject', 'curriculum', 'grade', 'license')},
        'hours': len(HOURS),
        'assignments': ids,
        'files': [{'file': 'rubric.pdf', 'kind': 'rubric', 'audience': 'teacher'}],
    }
    if not only or SERIES in only:
        put(dest, SERIES, version, [(os.path.join(OUT, f'{SERIES}-rubric.pdf'), 'rubric.pdf')], 'series.json', series)
    print('done')


if __name__ == '__main__':
    main()
