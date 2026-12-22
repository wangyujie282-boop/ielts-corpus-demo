"""Render the static practice page or export its published practice data for a rebuild."""
import argparse
import base64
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
        if key in edits['meaningChoices']:
            question = row['meaning_question']
            ids = iter(edits['meaningChoices'][key])
            for choice in question['options']:
                if choice['id'] != question['correct_id']:
                    other = entries[next(ids)]
                    if other['pos'] != entries[key]['pos']:
                        raise ValueError(f'Check distractor part of speech: {key}')
                    choice.update(id=other['id'], text=other['zh'])
            if len({o['text'] for o in question['options']}) != 4:
                raise ValueError(f'Overlapping reading choices: {key}')
        if key == 'R-T0631':
            # Reuse the recorded contrast example and its existing translation.
            row['context_questions'][0]['prompt'] = entries[key]['ex']
        for option in row['meaning_question']['options']:
            if option['id'] in ('R-T1087', 'R-T0037'):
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
        if key == 'R-T0037':
            entry.update(zh='有意识的；意识到的', en='有意识的；意识到的')
        if key == 'R-T0631':
            entry['ctx'][0]['s'] = entry['ex']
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




def review_verbs(corpus, src):
    """Keep sentence context visible and test lexical choice, not can + infinitive."""
    prompts = json.loads((src / 'topic-verbs.json').read_text())
    items = {row['id']: row for row in corpus['W'] if row.get('k') == 'topic'}
    for key, (phrase, cue, *choices) in prompts.items():
        row = items[key]
        verb, _, rest = phrase.partition(' ')
        if len(choices) != 3 or len({verb, *choices}) != 4 or verb in cue.lower().split():
            raise ValueError(f'Check verb options for {key}')
        if key == 'W-H0512':
            if row['cs'] not in ('Shared meals can [give relatives quality time] together.',
                                  'Even on busy days, parents can [spend] quality time with their children over dinner.'):
                raise ValueError('Check the revised quality time example')
            row['cs'] = 'Even on busy days, parents can [spend] quality time with their children over dinner.'
            row['col'] = 'spend quality time'
        target = f'[{verb}]' + (' ' + rest if rest else '')
        sentence = row['cs'].replace(f'[{phrase}]', target)
        if target not in sentence or sentence.count('[') != 1:
            raise ValueError(f'Check revised collocation for {key}')
        if key == 'W-H0505':
            sentence = sentence.replace('Quiet students can', 'A quiet student can')
        row.update(cs=sentence, verbCue=cue, cd=choices,
                   cw=f'这里用 {phrase}。句中的 {verb} 对应提示“{cue}”。')


def review_writing(corpus, src):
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

    # Keep source forms, IDs, spelling slots and completed sets intact. Repeated
    # topics teach a distinct collocation at the second and subsequent occurrences.
    variants = json.loads((src / 'writing-topic-variants.json').read_text())
    contexts = json.loads((src / 'writing-contexts.json').read_text())
    for key, fields in variants.items():
        original = fields.pop('original')
        target = contexts[key][0]
        row = entries[key]
        if row['w'] not in (original, target) or f'[{target}]' not in fields['ex']:
            raise ValueError(f'Unexpected topic expression for {key}')
        row.update(w=target, pos='phr.', **fields)
    topics = [row['w'].casefold() for row in entries.values() if row['k'] == 'topic']
    if len(topics) != len(set(topics)):
        raise ValueError('Repeated writing topic headword')

    entries['W-H0781']['zh'] = '经济援助'
    entries['W-P010-COL1']['zh'] = '更为突出'
    paragraph = next(p for p in corpus['wp'] if p['id'] == 'W-P010')
    paragraph['cols']['was more prominent'][0] = entries['W-P010-COL1']['zh']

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
        16: ['steady growth', 'a steady rise', 'a steady increase'],
        34: ['small fluctuations', 'modest fluctuations', 'slight variations', 'minor variations', 'small variations'],
        35: ['significant fluctuations', 'marked fluctuations', 'large fluctuations', 'considerable variations', 'substantial variations'],
        38: ['plateau', 'leveling off', 'leveling-off'],
        47: ['no obvious trend', 'no discernible trend', 'no identifiable trend', 'no clear upward or downward trend'],
        48: ['no net change', 'no change overall'],
    }
    for number, answers in extra.items():
        tr = entries[f'W-T{number:04d}']['tr']
        tr.setdefault('examples', tr['a'])
        tr['a'] = list(dict.fromkeys(tr['a'] + answers))



def apply_contexts(corpus, src):
    """Keep the scored cloze independent from both the study card and the word-form task."""
    contexts = json.loads((src / 'writing-contexts.json').read_text())
    entries = {x['id']: x for x in corpus['W'] if x['k'] == 'topic'}
    if entries.keys() != contexts.keys():
        raise ValueError('Writing context inventory does not match the imported topics')
    seen = set()
    for key, row in entries.items():
        target, prompt, *options = contexts[key]
        if target != row['w'] or prompt.count('___') != 1 or prompt in seen:
            raise ValueError(f'Check cloze for {key}')
        seen.add(prompt)
        row['testContext'] = prompt.replace('___', '[' + target + ']')
        if options:
            row['meaningOptions'] = options
        if len(row['meaningOptions']) != 3 or len({target.casefold(), *(s.casefold() for s in row['meaningOptions'])}) != 4:
            raise ValueError(f'Check options for {key}')


def review_speaking(corpus):
    """Apply student-facing copy to the workbook and to re-exported pages."""
    entries = {r['id']: r for r in corpus.get('speaking', [])}
    if not entries:
        return
    feedback = corpus['speakingFeedbackAudio']
    # Spelling changes do not change the pronunciation of these headwords.
    for number, old, uk in [
        (1255, 'cozy', 'cosy'), (1303, 'flavor', 'flavour'), (1485, 'woolen', 'woollen'),
        (459, 'marvelous', 'marvellous'), (551, 'center', 'centre'),
    ]:
        row = entries[f'S-W{number:04d}']
        if row['w'] != old:
            continue
        row['w'] = uk
        audio = row.setdefault('audio', {})
        if audio.get('word'):
            feedback.setdefault(uk, audio['word'])
        elif feedback.get(uk) in corpus['listening']['tracks']:
            audio['word'] = feedback[uk]
        if not audio:
            row.pop('audio')

    # Keep set membership stable. Only replace the reviewed version of each prompt.
    # New recordings attached to an already revised prompt survive subsequent builds.
    def replace(number, previous, word, ipa, pos, meaning, phrase, gloss, sentence, translation, annotation):
        row = entries[f'S-W{number:04d}']
        if (row.get('col') or [[]])[0][:1] != [previous]:
            return
        assert f'[[{phrase}]]' in sentence
        assert re.sub(r'[\[\]]', '', sentence) == re.sub(r'[+\[\]]|(?<!\w)-', '', annotation.replace('_', ' '))
        audio = row.pop('audio', {})
        if row['w'] == word and audio.get('word'):
            row['audio'] = {'word': audio['word']}
        elif audio.get('word') and feedback.get(row['w']) == audio['word']:
            feedback.pop(row['w'])
        corpus.get('speakingFeedbackContexts', {}).pop(row['id'], None)
        row.update(w=word, ph=ipa, pos=pos, zh=meaning, col=[[phrase, gloss]], sen=sentence,
                   zhs=translation, ann=annotation + ' \\', promptVersion='20261214')

    replace(365, 'paintbrush', 'brush', 'brʌʃ', 'n.', '画笔', 'a fine brush', '一支细画笔',
            'I use [[a fine brush]] to paint the leaves on the trees.', '我用一支细画笔画树上的叶子。',
            'I +use_-a +fine +brush -to +paint -the +leaves -on -the [trees].')
    replace(472, 'obscene language', 'witty', 'ˈwɪti', 'adj.', '诙谐的', 'witty dialogue', '诙谐的对白',
            'I love this comedy for its [[witty dialogue]].', '我喜欢这部喜剧，因为它的对白很诙谐。',
            'I +love this +comedy -for_its +witty [dialogue].')
    replace(485, 'online pornography', 'headline', 'ˈhedlaɪn', 'n.', '新闻标题', 'a catchy headline', '吸引眼球的标题',
            'I sometimes click on an article just because it has [[a catchy headline]].',
            '有时我点开一篇文章，只是因为它的标题很吸引人。',
            'I +sometimes +click_on_-an +article just +because_it has_-a +catchy [headline].')
    replace(754, 'been kidnapped', 'precaution', 'prɪˈkɔːʃən', 'n.', '预防措施', 'as a precaution', '以防万一',
            'I always carry a spare key [[as a precaution]].', '我总会带一把备用钥匙，以防万一。',
            'I +always +carry_-a +spare +key_as_-a [precaution].')
    replace(768, 'accidental overdose', 'dosage', 'ˈdəʊsɪdʒ', 'n.', '用量，剂量', 'the recommended dosage', '建议用量',
            'The label shows [[the recommended dosage]] in large print.', '标签上用大号字标出了建议用量。',
            'The +label +shows -the +recommended +dosage_in +large [print].')
    replace(908, 'retarded progress', 'hinder', 'ˈhɪndə', 'v.', '阻碍', 'hinder progress', '阻碍进展',
            'I find that frequent changes to a plan can [[hinder progress]].', '我发现频繁改动计划会阻碍进展。',
            'I +find that +frequent +changes -to_-a +plan -can +hinder [progress].')
    replace(1080, 'combating terrorism', 'safety', 'ˈseɪfti', 'n.', '安全', 'public safety', '公共安全',
            'Better street lighting can improve [[public safety]] at night.', '改善街道照明能提高夜间公共安全水平。',
            '+Better +street +lighting -can_improve +public +safety_at [night].')
    replace(1081, 'drug traffic', 'traffic', 'ˈtræfɪk', 'n.', '交通，车流', 'heavy traffic', '繁忙的交通',
            'I cycle to work to avoid [[heavy traffic]] in the morning.', '我骑车上班，避开早高峰的拥堵。',
            'I +cycle -to +work -to_avoid +heavy +traffic_in -the [morning].')



def render(template, corpus, src, key_points=None):
    assert template.count(INSERT) == 1
    review_reading(corpus, src)
    review_writing(corpus, src)
    # Isolated cheque retains both regional spellings. Beech is a surname
    # in a reference form and remains excluded from isolated spelling.
    listening = {row['id']: row for row in corpus['listening']['words']}
    listening['core-L-W1238'].update(spellingCue='支票', isolatedSpellingForms=['cheque', 'check'],
                                    senseHint='词义提示 · 用于付款的支票')
    listening['adv-L-W5005'].update(spellingCue='比奇（姓氏）', senseHint='词义提示 · 推荐人的姓氏，比奇')
    review_verbs(corpus, src)
    review_speaking(corpus)
    # Two spellings of cosy converged in core set 8. Keep both examples and recording IDs.
    spoken = {x['id']: x for x in corpus.get('speaking', [])}
    if 'S-W1255' in spoken and spoken['S-W1255']['w'] == spoken['S-W1251']['w']:
        spoken['S-W1255']['sharedWord'] = 'S-W1251'
    apply_contexts(corpus, src)
    # The workbook still has pre-revision prompts. Bind only after the final copy is applied.
    refs = src.parent / 'data/speaking/reference-1214.json'
    if refs.exists():
        from speaking_refs import apply as apply_speaking_refs
        apply_speaking_refs(corpus, json.loads(refs.read_text()))
    # Public exports carry the same reviewed drills inline without the source directory.
    ref = src.parent / 'data/listening/ref-original.json'
    if ref.exists():
        questions = json.loads(ref.read_text())
        groups = {r['group'] for r in questions}
        if not groups or len({r['sourceRef'] for r in questions}) != len(questions):
            raise ValueError('Missing or duplicate reference prompts')
        for group in groups:
            rows = [q for q in questions if q['group'] == group]
            if (len(rows) != 6 or sum(q['source'] == '机经' for q in rows) != 3 or
                    {q['sortOrder'] for q in rows} != set(range(1, 7))):
                raise ValueError(f'Invalid reference group {group}')
        corpus['strategy']['ref'] = questions
    turn = src.parent / 'data/listening/turn-original.json'
    if turn.exists():
        questions = json.loads(turn.read_text())
        if len(questions) != 96 or len({q['originalId'] for q in questions}) != 96 or len({q['audio'] for q in questions}) != 96:
            raise ValueError('Invalid original turn bank')
        for group in range(1, 25):
            rows = [q for q in questions if q['group'] == group]
            if len(rows) != 4 or sum(q['source'] == '机经' for q in rows) != 2:
                raise ValueError(f'Invalid turn group {group}')
        corpus['strategy']['turn'] = questions
    pred = src.parent / 'data/listening/prediction-original.json'
    if pred.exists():
        questions = json.loads(pred.read_text())
        if len(questions) != 96 or len({q['originalId'] for q in questions}) != 96:
            raise ValueError('Invalid original prediction bank')
        for group in range(1, 25):
            rows = [q for q in questions if q['group'] == group]
            if len(rows) != 4 or sum(q['source'] == '机经' for q in rows) != 2:
                raise ValueError(f'Invalid prediction group {group}')
        corpus['strategy']['pred'] = questions
    mixed = src.parent / 'data/listening/mixed1214.json'
    plural = src.parent / 'data/listening/plural-original.json'
    if plural.exists():
        corpus['listening']['pluralOriginal'] = json.loads(plural.read_text())
    if mixed.exists():
        corpus['listening']['mixed1214'] = json.loads(mixed.read_text())
    elif not corpus['listening'].get('mixed1214'):
        raise ValueError('Missing original-audio listening drills')
    # Match only mixed quotation pairs in transcripts, never apostrophes in words
    # or the identifiers used to look up recordings. Keep cloze markers intact.
    def paired_quotes(text):
        return re.sub(r"‘([^‘’'\n]+)'(?![A-Za-z])", r"‘\1’", text)

    for bank in ('fine', 'newFine', 'extraFine', 'cambridge'):
        for row in corpus['listening'].get(bank, []):
            for line in row.get('lines', []):
                line[1] = paired_quotes(line[1])
    for row in corpus['listening']['mixed1214']['letter']:
        row['s'] = paired_quotes(row['s'])
        prefix = '[Teaching adaptation] '
        if row['p'].startswith(prefix):
            row['adapted'] = True
            row['p'] = row['p'][len(prefix):]
    if key_points is not None:
        _, start, end = json_at(template, KEY_POINTS)
        template = template[:start] + embedded(key_points) + template[end:]
    template = template.replace('const KEY="ielts-proto-v24"', 'const KEY="ielts-corpus-github-20261202-v1"')
    template = template.replace('<title>雅思语料训练 · v2.2 原型</title>', '<title>IELTS语料练习 · 听说读写</title>')
    block = ("\n/* Full corpus import: 2026-12-02. Original workbook IDs retained. */\n"
             + map_art(src) + CORPUS + embedded(corpus) + ";\n" + (src / "adapter.js").read_text()
             + "\n" + (src / "listening.js").read_text() + "\n"
             + (src / "listening_source_02599.js").read_text() + "\n")
    if "__REPORT_ARIMO_WOFF2__" in template:
        font = src.parent / "fonts/arimo-latin-wght-normal.woff2"
        template = template.replace("__REPORT_ARIMO_WOFF2__", base64.b64encode(font.read_bytes()).decode("ascii"))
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
