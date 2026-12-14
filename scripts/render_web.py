"""Render the static practice page or export its published practice data for a rebuild."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CORPUS = "const CORPUS="
PAIRS = "const XPRAW="
KEY_POINTS = "const CAMKP="
INSERT = "if(synth&&synth.onvoiceschanged!==undefined)"


def embedded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def json_at(html, marker):
    start = html.index(marker) + len(marker)
    value, length = json.JSONDecoder().raw_decode(html[start:])
    return value, start, start + length


def map_art(source):
    """Reuse the trail map artwork without loading practice data or starting a game."""
    trail = (source.parent / "xxl/index.html").read_text()

    def section(start, stop):
        a = trail.index(start)
        return trail[a:trail.index(stop, a)]

    return ("\nconst MapArt=(()=>{\n"
            + section("function shade(hex,f)", "const BUILDS=")
            + section("function atlasLandscape(", "function atlasStop(")
            + "return {...AtlasArt,atlasLandscape,atlasLayout,atlasPaths};\n})();\n")


def review_reading(corpus, src):
    """Apply reviewed choices by stable ID and answer, including batch/review copies."""
    edits = json.loads((src / 'reading-review.json').read_text())
    entries = {x['id']: x for x in corpus['R']}
    for key, word in edits['headwords'].items():
        entries[key]['w'] = word
    entries['R-T1087'].update(zh='高抗药性病毒', en='高抗药性病毒')
    for key in ('R-T0202', 'R-T0688'):
        entries[key]['syn'] = ['applying to every member of a group']
        entries[key]['synNote'] = 'universal 表示适用于所有成员，没有例外。'
    entries['R-T1274']['syn'] = ['an organism such as a mushroom or yeast']

    def update(row):
        key = row['id']
        if key in edits['headwords']:
            row['meaning_question']['prompt'] = entries[key]['w']
        for option in row['meaning_question']['options']:
            if option['id'] == 'R-T1087':
                option['text'] = entries[option['id']]['zh']
        for q in row['context_questions']:
            if key in edits['notes']:
                q['explanation'] = edits['notes'][key]
            if key in edits['distractors']:
                answer = q['correct_text']
                options = iter(edits['distractors'][key][answer])
                q['options'] = [v if v == answer else next(options) for v in q['options']]
                if len(set(q['options'])) != 4 or answer not in q['options']:
                    raise ValueError(f'Invalid reading choices: {key}')

    for key, entry in entries.items():
        if not key.startswith('R-T'):
            continue
        update(entry['questions'])
        if key in edits['notes']:
            entry['synNote'] = edits['notes'][key]
        for ctx, q in zip(entry['ctx'], entry['questions']['context_questions']):
            if ctx['s'] != q['prompt']:
                raise ValueError(f'Mismatched reading context: {key}')
            if key in edits['notes']:
                ctx['why'] = q['explanation']
            if key in edits['distractors']:
                correct = q['correct_text']
                ctx['o'] = [correct] + edits['distractors'][key][correct]
    for batch in corpus['tb']:
        for row in batch['items']:
            update(row)

    for card in corpus['syn']:
        if card['id'] in edits['pairs']:
            left, right = edits['pairs'][card['id']]
            card.update(a=left, w=left, b=right, zh=right, syn=[right])
    for batch in corpus['sb']:
        for group in batch['rounds']:
            for i, side in enumerate(('left', 'right')):
                for tile in group[side]:
                    if tile['id'] in edits['pairs']:
                        tile['text'] = edits['pairs'][tile['id']][i]

    for para in corpus['paras']:
        for q in para['qs']:
            for field in ('q', 'why'):
                q[field] = (q[field].replace('找出描述部件当初如何装配的那一句。', '')
                            .replace('定位进口物件数量的变化，后面讨论的经济繁荣是另一回事。', '')
                            .replace('accurate to within millimetres', edits['pairs']['R-S1781'][1]))
            # Accept only the exact same token span without its initial article.
            words = q['a'].split()
            if len(words) != 2 or words[0].lower() not in ('a', 'an', 'the') or q['accepted']:
                continue
            start = q['end'] - len(words[1])
            if para['text'][start:q['end']] != words[1]:
                raise ValueError(f"Invalid reading offsets in {para['id']}")
            q['accepted'] = [dict(text=words[1], start=start, end=q['end'])]
            q['core'] = words[1]
            q['q'] = q['q'].replace('选 2 个词。', '选 1 或 2 个词，开头的冠词可一并选入。')




def review_writing(corpus):
    """Keep student-facing text in sync across lessons and reviews without changing source records."""
    entries = {x['id']: x for x in corpus['W']}
    british = {
        'behavior': 'behaviour', 'aging': 'ageing', 'flavor': 'flavour', 'labor': 'labour',
        'center': 'centre', 'neighborhood': 'neighbourhood', 'program': 'programme',
        'organized': 'organised', 'marginalization': 'marginalisation',
        'revitalization': 'revitalisation', 'commercialization': 'commercialisation',
        'homogenization': 'homogenisation', 'militarization': 'militarisation',
        'polarization': 'polarisation', 'sensationalized': 'sensationalised',
        'specialize': 'specialise', 'specializing': 'specialising', 'specializes': 'specialises',
        'publicize': 'publicise', 'publicizing': 'publicising', 'publicizes': 'publicises',
    }

    def display(text):
        def convert(match):
            token = match.group()
            word = british.get(token.lower())
            if word is None:
                return token
            return word.capitalize() if token.istitle() else word
        return re.sub(r'\b[A-Za-z]+\b', convert, text)

    for entry in entries.values():
        if entry['k'] == 'core' and '（本句' in entry['zh']:
            entry['zh'] = entry['zh'].split('（本句')[0]
            entry['questions']['meaning_zh'] = entry['zh']
        if entry['k'] != 'topic':
            continue
        for field in ('w', 'ex', 'cs', 'cw', 'col', 'usageNote'):
            if entry.get(field):
                entry[field] = display(entry[field])
        for field in ('meaningOptions', 'cd'):
            entry[field] = [display(s) for s in entry[field]]
        if '[cultural]' in entry['cs'] and 'cultivate' in entry['cd']:
            entry['cd'] = ['culture', 'culturally', 'cultures']

    # These two non-spelling slots share a subtopic. Keep both example sentences and stable IDs.
    rounds = {r['round_id']: r for group in corpus['wh'] for r in group['rounds']}
    first, second = rounds['WH-R012'], rounds['WH-R013']
    if 'W-H0455' in first['items'] and 'W-H0458' in second['items']:
        a, b = first['items'], second['items']
        i, j = a.index('W-H0455'), b.index('W-H0458')
        a[i], b[j] = b[j], a[i]
    for group in corpus['wh']:
        words = [entries[key]['w'].casefold() for r in group['rounds'] for key in r['items']]
        if len(set(words)) != len(words) or any(not set(r['spelling']) <= set(r['items']) for r in group['rounds']):
            raise ValueError(f"Check writing set {group['set_id']}")

    # Keep short teaching examples distinct from the wider list of accepted noun phrases.
    up = ('rise', 'increase')
    down = ('fall', 'decline', 'decrease', 'drop')
    slight = ('slight', 'small', 'marginal')
    sharp = ('sharp', 'steep', 'dramatic', 'sudden', 'rapid', 'sudden sharp', 'sudden large')

    def phrases(adjectives, nouns):
        return [f'{adj} {noun}' for adj in adjectives for noun in nouns]

    def percent(nouns, amount):
        return [s for n in nouns for s in (f'{amount}% {n}', f'{n} of {amount}%')]

    extra = {
        4: phrases(slight, up), 8: phrases(slight, up),
        9: percent(up, 100) + ['twofold rise', 'two-fold rise', 'two-fold increase'],
        10: ['surge'] + phrases(sharp, up),
        11: ['surge'] + phrases(sharp, up),
        12: phrases(slight, up), 13: percent(up, 20),
        14: ['rise to 40%', 'climb to 40%'],
        15: ['increase from 10% to 20%'],
        18: phrases(['steady'], down), 19: phrases(['gradual'], down),
        20: phrases(slight, down), 21: ['plunge'] + phrases(sharp, down),
        22: ['halving'] + percent(down + ('reduction',), 50),
        23: percent(down + ('reduction',), 20),
        24: [n + ' to 15%' for n in down],
        25: [n + ' from 60% to 40%' for n in down],
        26: phrases(['continuous'], down), 27: phrases(['rapid'], down),
        28: phrases(['moderate'], down), 29: phrases(slight, down + ('reduction',)),
        30: phrases(slight, down + ('reduction',)), 31: phrases(['consistent'], down),
        32: ['plunge'] + phrases(sharp, down),
    }
    for number, answers in extra.items():
        tr = entries[f'W-T{number:04d}']['tr']
        tr.setdefault('examples', tr['a'])
        tr['a'] = list(dict.fromkeys(tr['a'] + answers))



def render(template, corpus, src, key_points=None):
    assert template.count(INSERT) == 1
    review_reading(corpus, src)
    review_writing(corpus)
    # Public exports carry the same reviewed drills inline without the source directory.
    mixed = src.parent / 'data/listening/mixed1214.json'
    if mixed.exists():
        corpus['listening']['mixed1214'] = json.loads(mixed.read_text())
    elif not corpus['listening'].get('mixed1214'):
        raise ValueError('Missing original-audio listening drills')
    if key_points is not None:
        _, start, end = json_at(template, KEY_POINTS)
        template = template[:start] + embedded(key_points) + template[end:]
    template = template.replace('const KEY="ielts-proto-v24"', 'const KEY="ielts-corpus-github-20261202-v1"')
    template = template.replace('<title>雅思语料训练 · v2.2 原型</title>', '<title>IELTS语料练习 · 听说读写</title>')
    block = ("\n/* Full corpus import: 2026-12-02. Original workbook IDs retained. */\n"
             + map_art(src) + CORPUS + embedded(corpus) + ";\n" + (src / "adapter.js").read_text()
             + "\n" + (src / "listening.js").read_text() + "\n"
             + (src / "listening_source_02599.js").read_text() + "\n")
    return template.replace(INSERT, block + INSERT)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["export", "build"])
    parser.add_argument("data", type=Path, help="JSON snapshot of the published exercise data")
    args = parser.parse_args()
    site = ROOT / "index.html"
    if args.command == "export":
        html = site.read_text()
        data = {"corpus": json_at(html, CORPUS)[0], "pairs": json_at(html, PAIRS)[0]}
        if KEY_POINTS in html:
            data["keyPoints"] = json_at(html, KEY_POINTS)[0]
        args.data.write_text(embedded(data))
        return
    data = json.loads(args.data.read_text())
    source = ROOT / "src"
    template = (source / "prototype-base.html").read_text()
    _, start, end = json_at(template, PAIRS)
    template = template[:start] + embedded(data["pairs"]) + template[end:]
    site.write_text(render(template, data["corpus"], source, data.get("keyPoints")))


if __name__ == "__main__":
    main()
