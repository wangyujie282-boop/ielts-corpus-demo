"""Render the static practice page or export its published practice data for a rebuild."""
import argparse
import json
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


def render(template, corpus, src, key_points=None):
    assert template.count(INSERT) == 1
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
