# -*- coding: utf-8 -*-
"""単元の公開スクリプト（*/publish*.py）が共有する、assignments/ への置き方。

置き場の形（docs/standard-assignments/README.md）:

    assignments/index.json                      目録（全単元）
    assignments/<単元>/                          最新
      unit.json
      teacher/rubric.pdf                        単元の資料（files にあるもの）
      <時間>/
        assignment.json
        student/worksheet.pdf  teacher/worksheet.pdf
        student/worksheet.pptx teacher/worksheet.pptx  （files の alternates。Google スライドに直せる形）
    assignments/<単元>/v<版>/...                 版を固定（中身は最新と同じ形。変えない・消さない）

- 版は単元で 1 つ。1 時間だけ直しても単元の版を上げる。
- 描画スクリプトは out/assignments/<単元>/ に同じ形で PDF を作る。ここではそれを写し、JSON を書く。
- v<版>/ が既にあれば上書きしない。--replace-unreleased のときだけ、まだ develop に無い版を置き直す。
- 最新（<単元>/ の v<版>/ 以外）は、置いた版と同じ中身に置きかえる。
- 名前を変えた単元・時間（目録の moved）は、古い名前の置き場にある版のフォルダを、新しい名前の置き場の同じ版へ写す
  （carry_moved_versions）。クラス管理は課題に残した id を moved でたどり、新しい名前の置き場の残した版を読むため。
  写しは名前（id・unit・name）だけを新しくし、ほかは古い版のまま。古い名前の置き場は変えない・消さない。
  写す版が公開する版と同じか新しいとき・写す先に別の中身があるとき（版の番号がぶつかる）は、何も置く前に止まる。
- 目録（index.json）の、その単元の項目を書きかえる（ほかの単元・upcoming・moved はそのまま）。
  時間ごとに、中身が最後に変わった単元の版（contentVersion）を書く。版のフォルダを古いほうへたどり、中身（assignment.json の
  版を除いたものと資料のファイル）が同じあいだの最も古い版にする（クラス管理が「新しい版」の知らせを出すかに使う）。
- 年度（UNIT の schoolYear。必ず書く）と、どの単元の代わりにいつから前に出るか（replaces。新しい年度版だけ）は、
  目録にだけ書く。unit.json・assignment.json には書かない（公開した版のフォルダを変えないため）。
- 生徒向けの単元の入口（<単元>/index.html。最新だけに置く）を、目録から作り直す（unit-page.mjs）。
- 最後に、先生向けのページ（入口・学校の種類・<単元>/teacher/）を目録から作り直す（pages/build.mjs）。
"""
import hashlib, json, os, re, shutil, subprocess

SCHEMA_VERSION = 2
LICENSE = 'CC0-1.0'
RELEASED_REF = 'origin/develop'
SCHOOL_TYPES = ['es', 'jhs', 'hs']
VERSION_RE = re.compile(r'^\d+\.\d+\.\d+$')
NAME_RE = re.compile(r'^[a-z0-9]+(-[a-z0-9]+)*$')
# 単元・時間に使えない名前（URL の決まり。packages/scratch-gui/test/unit/standard-assignments.test.js と同じ）
RESERVED = {'student', 'teacher', 'index', 'src', *SCHOOL_TYPES}
VERSION_DIR_RE = re.compile(r'^v\d')


def check_name(name):
    if not NAME_RE.match(name) or name in RESERVED or VERSION_DIR_RE.match(name):
        raise SystemExit(f'cannot use the name: {name}')


def check_school_year(unit):
    year = unit.get('schoolYear')
    if not isinstance(year, int) or isinstance(year, bool):
        raise SystemExit(f"write schoolYear (such as 2026) in UNIT: {unit['name']}")


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=4)
        f.write('\n')


def read_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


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


def copy(src, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copyfile(src, dest)


def unit_meta(unit, version):
    return {
        'schemaVersion': SCHEMA_VERSION,
        'name': unit['name'],
        'version': version,
        'title': unit['title'],
        'description': unit['description'],
        'schoolType': unit['schoolType'],
        'grade': unit['grade'],
        'subject': unit['subject'],
        'curriculum': unit['curriculum'],
        'order': unit['order'],
        'hours': sum(t.get('hours', 1) for t in unit['times']),
        'license': LICENSE,
        'times': [t['name'] for t in unit['times']],
        'files': unit['files'],
    }


def assignment_meta(unit, time, number, version):
    meta = {
        'schemaVersion': SCHEMA_VERSION,
        'id': f"{unit['name']}-{time['name']}",
        'unit': unit['name'],
        'name': time['name'],
        'version': version,
        'number': number,
        'title': time['title'],
        'goal': time['goal'],
        'schoolType': unit['schoolType'],
        'grade': unit['grade'],
        'subject': unit['subject'],
        'curriculum': unit['curriculum'],
        'hours': time.get('hours', 1),
    }
    if 'schedule' in time:
        meta['schedule'] = time['schedule']
    meta['starter'] = None
    meta['license'] = LICENSE
    if 'worksheetPages' in time:
        meta['worksheetPages'] = time['worksheetPages']
    meta['lessons'] = time['lessons']
    meta['submit'] = time['submit']
    meta['files'] = time['files']
    return meta


def time_digest(time_dir):
    """時間の中身のハッシュ。assignment.json は版（version）を除いて比べる。無ければ None。"""
    if not os.path.isdir(time_dir):
        return None
    digest = hashlib.sha256()
    for root, _dirs, files in sorted(os.walk(time_dir)):
        for name in sorted(files):
            path = os.path.join(root, name)
            rel = os.path.relpath(path, time_dir).replace(os.sep, '/')
            if rel == 'assignment.json':
                meta = read_json(path, {})
                meta.pop('version', None)
                data = json.dumps(meta, ensure_ascii=False, sort_keys=True).encode('utf-8')
            else:
                with open(path, 'rb') as f:
                    data = f.read()
            digest.update(rel.encode('utf-8') + b'\0' + hashlib.sha256(data).digest())
    return digest.hexdigest()


def version_key(version):
    return tuple(int(x) for x in version.split('.'))


def content_versions(unit_dir, unit, version):
    """時間の名前 → 中身が最後に変わった単元の版。

    置いてある版のフォルダ（v<版>/）を、この版から古いほうへたどり、中身が同じあいだの最も古い版にする。
    目録の前の項目ではなく版のフォルダで比べるので、同じ版を置き直しても（--replace-unreleased・再実行）変わらない。
    """
    older = sorted(
        (n[1:] for n in (os.listdir(unit_dir) if os.path.isdir(unit_dir) else [])
         if n.startswith('v') and VERSION_RE.match(n[1:]) and version_key(n[1:]) < version_key(version)),
        key=version_key, reverse=True,
    )
    result = {}
    for t in unit['times']:
        name = t['name']
        current = time_digest(os.path.join(unit_dir, f'v{version}', name))
        content = version
        for old in older:
            if current is None or time_digest(os.path.join(unit_dir, f'v{old}', name)) != current:
                break
            content = old
        result[name] = content
    return result


MAX_MOVED_HOPS = 8


def follow_moved(moved, time_id, current):
    """時間の id を目録の moved でたどり、current（いまの id）の中の id を返す。たどれなければ None。

    クラス管理の findStandardTime（packages/scratch-gui/src/lib/classroom-standard-assignments.js）と同じ順でたどる。
    """
    now = time_id
    for _ in range(MAX_MOVED_HOPS + 1):
        if not now:
            return None
        if now in current:
            return now
        time_move = next((m for m in moved if m.get('kind') == 'time' and m.get('from') == now), None)
        unit_move = next((m for m in moved if m.get('kind') == 'unit' and now.startswith(f"{m.get('from')}-")), None)
        if time_move:
            now = time_move['to']
        elif unit_move:
            now = unit_move['to'] + now[len(unit_move['from']):]
        else:
            now = None
    return None


def plan_moved_versions(dest_root, unit, version):
    """名前を変えた時間の古い版のうち、新しい名前の置き場（<単元>/v<版>/<時間>/）へ写すものを並べる。

    assignments/ の下の版のフォルダの時間（assignment.json の id）を moved でたどり、この単元の時間に着くものを選ぶ。
    返すのは (古い版のフォルダ, 版のフォルダの名前, {古い時間: (assignment.json, 新しい時間)}) の一覧。
    写せないときは、何も置く前に止まる:
    - 写す版が、公開する版と同じか新しい（最新の版より新しい版のフォルダができ、次の公開で最新が壊れる）。
    - 写す先にもう別の中身の時間がある（版の番号がぶつかっている。黙って飛ばすと、古い課題が別の中身を読む）。
    """
    moved = read_json(os.path.join(dest_root, 'index.json'), {}).get('moved', [])
    if not moved:
        return []
    current = {f"{unit['name']}-{t['name']}": t['name'] for t in unit['times']}
    skip = {'src', *SCHOOL_TYPES}
    plan = []
    for old_unit in sorted(os.listdir(dest_root)):
        old_unit_dir = os.path.join(dest_root, old_unit)
        if old_unit in skip or not os.path.isdir(old_unit_dir):
            continue
        for vname in sorted(os.listdir(old_unit_dir)):
            vdir = os.path.join(old_unit_dir, vname)
            if not (vname.startswith('v') and VERSION_RE.match(vname[1:]) and os.path.isdir(vdir)):
                continue
            renamed = {}
            for old_time in sorted(os.listdir(vdir)):
                meta = read_json(os.path.join(vdir, old_time, 'assignment.json'), None)
                if not meta or meta.get('id') in current:
                    continue
                new_id = follow_moved(moved, meta.get('id'), current)
                if new_id:
                    renamed[old_time] = (meta, current[new_id])
            if not renamed:
                continue
            if version_key(vname[1:]) >= version_key(version):
                raise SystemExit(f"cannot carry {vdir} to {unit['name']}: "
                                 f"publish {unit['name']} with a version newer than {vname[1:]}")
            for old_time, (meta, new_time) in renamed.items():
                dest = read_json(os.path.join(dest_root, unit['name'], vname, new_time, 'assignment.json'), None)
                if dest is not None and without_names(dest) != without_names(meta):
                    raise SystemExit(f"cannot carry {os.path.join(vdir, old_time)}: "
                                     f"{unit['name']}/{vname}/{new_time} already has other contents")
            plan.append((vdir, vname, renamed))
    return plan


def without_names(meta):
    """assignment.json から名前（id・unit・name）を除いたもの。写しと古い版の中身が同じかを比べるのに使う。"""
    return {k: v for k, v in meta.items() if k not in ('id', 'unit', 'name')}


def carry_moved_versions(dest_root, unit, plan):
    """plan_moved_versions で選んだ古い版を、新しい名前の置き場へ写す。

    写しの assignment.json は id・unit・name だけを新しくする。その版のフォルダが新しい単元に無ければ、
    単元の資料と unit.json（name と times を新しくする）も写す。もう置いてある写しは変えない。
    """
    for vdir, vname, renamed in plan:
        new_vdir = os.path.join(dest_root, unit['name'], vname)
        if not os.path.exists(new_vdir):
            carry_unit_files(vdir, new_vdir, unit['name'], renamed)
        for old_time, (meta, new_time) in renamed.items():
            dest = os.path.join(new_vdir, new_time)
            if os.path.exists(dest):
                continue
            shutil.copytree(os.path.join(vdir, old_time), dest)
            meta = dict(meta, id=f"{unit['name']}-{new_time}", unit=unit['name'], name=new_time)
            write_json(os.path.join(dest, 'assignment.json'), meta)
            print(f'carry (renamed): {os.path.join(vdir, old_time)} -> {dest}')


def carry_unit_files(vdir, new_vdir, unit_name, renamed):
    """古い単元の版の、単元の資料と unit.json を、新しい単元の同じ版へ写す。"""
    unit_json = read_json(os.path.join(vdir, 'unit.json'), None)
    if unit_json is None:
        return
    for p in file_paths(unit_json.get('files', [])):
        copy(os.path.join(vdir, p), os.path.join(new_vdir, p))
    unit_json['name'] = unit_name
    unit_json['times'] = [renamed[t][1] for t in unit_json.get('times', []) if t in renamed]
    write_json(os.path.join(new_vdir, 'unit.json'), unit_json)


def index_entry(unit, version, content=None):
    meta = unit_meta(unit, version)
    content = content or {}
    edition = {'schoolYear': unit['schoolYear']}
    if unit.get('replaces'):
        edition['replaces'] = unit['replaces']
    return {
        'name': meta['name'],
        'version': version,
        'title': meta['title'],
        **edition,
        'schoolType': meta['schoolType'],
        'grade': meta['grade'],
        'subject': meta['subject'],
        'curriculum': meta['curriculum'],
        'order': meta['order'],
        'hours': meta['hours'],
        'files': meta['files'],
        'times': [
            {
                'id': f"{unit['name']}-{t['name']}",
                'name': t['name'],
                'number': n,
                'title': t['title'],
                'hours': t.get('hours', 1),
                'files': t['files'],
                'contentVersion': content.get(t['name'], version),
            }
            for n, t in enumerate(unit['times'], start=1)
        ],
    }


def update_index(dest_root, unit, version):
    path = os.path.join(dest_root, 'index.json')
    index = read_json(path, {})
    content = content_versions(os.path.join(dest_root, unit['name']), unit, version)
    units = [u for u in index.get('units', []) if u['name'] != unit['name']]
    units.append(index_entry(unit, version, content))
    # 年度版どうしは order が同じ。どちらを後に公開しても、古い年度から並べる
    units.sort(key=lambda u: (SCHOOL_TYPES.index(u['schoolType']), u['order'], u.get('schoolYear', 0)))
    write_json(path, {
        'schemaVersion': SCHEMA_VERSION,
        'license': LICENSE,
        'units': units,
        'upcoming': index.get('upcoming', []),
        'moved': index.get('moved', []),
    })


def file_paths(files):
    """資料のパス（別の形 alternates の .pptx なども含む）。"""
    return [p for f in files for p in [f['file'], *(a['file'] for a in f.get('alternates', []))]]


def build(fixed, unit, version, out_dir):
    """v<版>/ を作る。"""
    for p in file_paths(unit['files']):
        copy(os.path.join(out_dir, p), os.path.join(fixed, p))
    write_json(os.path.join(fixed, 'unit.json'), unit_meta(unit, version))
    for n, t in enumerate(unit['times'], start=1):
        for p in file_paths(t['files']):
            copy(os.path.join(out_dir, t['name'], p), os.path.join(fixed, t['name'], p))
        write_json(os.path.join(fixed, t['name'], 'assignment.json'), assignment_meta(unit, t, n, version))


def replace_latest(unit_dir, fixed):
    """<単元>/ の v<版>/ 以外を、置いた版と同じ中身にする。"""
    for name in os.listdir(unit_dir):
        if VERSION_DIR_RE.match(name):
            continue
        p = os.path.join(unit_dir, name)
        shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    shutil.copytree(fixed, unit_dir, dirs_exist_ok=True)


def write_unit_pages(dest_root):
    """目録から、生徒向けの単元の入口（<単元>/index.html）を作り直す。"""
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'unit-page.mjs')
    subprocess.run(['node', script, dest_root], check=True)


def publish(dest_root, unit, version, out_dir, replace_unreleased=False):
    if not VERSION_RE.match(version):
        raise SystemExit(f'version must be x.y.z: {version}')
    check_name(unit['name'])
    check_school_year(unit)
    for t in unit['times']:
        check_name(t['name'])
    # 名前を変えた時間の古い版を写せるかは、何も置く前に確かめる
    carry = plan_moved_versions(dest_root, unit, version)
    unit_dir = os.path.join(dest_root, unit['name'])
    fixed = os.path.join(unit_dir, f'v{version}')
    if os.path.exists(fixed) and replace_unreleased and not is_released(fixed):
        print(f'replace (not released yet): {fixed}')
        shutil.rmtree(fixed)
    if os.path.exists(fixed):
        print(f'skip (fixed version exists): {fixed}')
    else:
        build(fixed, unit, version, out_dir)
    replace_latest(unit_dir, fixed)
    carry_moved_versions(dest_root, unit, carry)
    update_index(dest_root, unit, version)
    write_unit_pages(dest_root)
    build_pages()
    print('done')


def build_pages():
    """先生向けのページを目録から作り直す（最新の <単元>/ を置きかえると teacher/index.html も消えるため）。"""
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pages', 'build.mjs')
    subprocess.run(['node', script], check=True)


def main(unit, out_dir, argv):
    """python3 <publish>.py assignments <版> [--replace-unreleased]"""
    args = [a for a in argv if not a.startswith('--')]
    if len(args) != 2:
        raise SystemExit('usage: publish.py <assignments dir> <version> [--replace-unreleased]')
    publish(args[0], unit, args[1], out_dir, replace_unreleased='--replace-unreleased' in argv)
