#!/usr/bin/env python3
"""Style audit for Down the Stack prose (see content/STYLE.md).

Finds sentences that read like slogans, hype or teasers instead of teaching.
Read-only. Usage:
  python3 tools/check_style.py                 # summary over all content
  python3 tools/check_style.py --rule closer   # list hits for one rule
  python3 tools/check_style.py --tsv out.tsv   # write every hit: file:line<TAB>rule<TAB>sentence
  python3 tools/check_style.py path/to/file.txt ...
"""
import glob, re, sys, collections, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = ('/drafts/', '/problemmap/', '/anim/', '/practice/')
SKIP_KEYS = ('ref:', 'case:', 'diagram', '@@', '#', '- ', 'terms:')
SENT = re.compile(r'(?<=[.!?])\s+(?=[A-Z"\(`])')

HYPE = re.compile(
    r"\b(powerful(ly)?|seamless(ly)?|elegant(ly)?|beautiful(ly)?|magic(al)?(ally)?|game.chang\w+|revolution\w+|"
    r"cutting.edge|blazing\w*|incredibl[ey]|truly|just works|crucial(ly)?|vital(ly)?|essential(ly)?|"
    r"key insight|heart of|cornerstone|foundation of everything|whole point|big wins?|"
    r"unlock(s|ed|ing)?|supercharg\w+|clever(ly|ness)?|neat(ly)?|remarkabl[ey]|dramatic(ally)?|"
    r"world.class|best.in.class|killer feature|painless(ly)?|effortless(ly)?|miracle|holy grail|"
    r"silver bullet|low.hanging fruit|under the hood|out of the box)\b", re.I)
FILLER = re.compile(
    r"\b(simply|easily|obviously|of course|clearly|trivial(ly)?|merely|basically|actually|"
    r"it turns out|interestingly|surprisingly|importantly|notably|needless to say|"
    r"as we all know|everyone knows|note that|notice that|remember that|keep in mind)\b", re.I)
TEASER = re.compile(
    r"(\b(Here is|Here's|This is) (the|a) (catch|trick|twist|rub|surprise|secret|kicker|key|crux)\b|"
    r"\bThe (catch|twist|trick|result|answer|kicker|surprise)\?|\bAnd that is (all|it)\b|"
    r"\bThat('s| is) (it|all)\b|\bNo (magic|trick|secret)s?\b|\bSimple as that\b)", re.I)
CONTRAST = re.compile(
    r"(\bnot (just|only|merely|simply) [^,;.]{2,50}[,;]? but\b|"
    r"\b(is|are) not [^,;.]{2,50}; (it|they) (is|are)\b)")
CLOSER_START = re.compile(
    r"^(This is|That is|That's|These are|Those are|Together|In short|In other words|In effect|"
    r"Nothing|Everything|Never|Always|No one|Nobody|None|Only|Hence|Thus|So |And so|That is why|"
    r"That alone|This alone|The rest is)\b")
ABSTRACT = re.compile(
    r"\b(idea|point|key|trick|magic|bridge|essence|heart|core|lesson|whole|secret|reason|story|"
    r"beauty|power|price|cost of|difference|answer)\b", re.I)


def paragraphs(path):
    for i, line in enumerate(open(path, encoding='utf8'), 1):
        s = line.strip()
        if not s or s.startswith(SKIP_KEYS) or '||' in s:
            continue
        s = re.sub(r'^[a-z]+: ', '', s)
        yield i, s


def sentences(par):
    return [x for x in SENT.split(par) if x]


def check(path):
    hits = []
    for i, par in paragraphs(path):
        S = sentences(par)
        for k, s in enumerate(S):
            w = len(s.split())
            if HYPE.search(s):
                hits.append((i, 'hype', s))
            if FILLER.search(s):
                hits.append((i, 'filler', s))
            if TEASER.search(s):
                hits.append((i, 'teaser', s))
            if CONTRAST.search(s):
                hits.append((i, 'contrast', s))
            if w > 32:
                hits.append((i, 'long', s))
            if k == len(S) - 1 and len(S) >= 3 and w <= 9:
                if CLOSER_START.search(s) or ABSTRACT.search(s):
                    hits.append((i, 'closer', s))
    return hits


def targets(args):
    if args:
        return args
    fs = [f for f in glob.glob(os.path.join(ROOT, 'content', '**', '*.txt'), recursive=True)
          if not any(d in f for d in SKIP_DIRS)]
    return sorted(fs)


def main():
    a = sys.argv[1:]
    rule = tsv = None
    if '--rule' in a:
        j = a.index('--rule'); rule = a[j + 1]; del a[j:j + 2]
    if '--tsv' in a:
        j = a.index('--tsv'); tsv = a[j + 1]; del a[j:j + 2]
    cnt = collections.Counter(); out = []
    for f in targets(a):
        for i, r, s in check(f):
            cnt[r] += 1
            rel = os.path.relpath(f, ROOT)
            out.append((rel, i, r, s))
    if tsv:
        with open(tsv, 'w', encoding='utf8') as fh:
            for rel, i, r, s in out:
                fh.write(f'{rel}:{i}\t{r}\t{s}\n')
    if rule:
        for rel, i, r, s in out:
            if r == rule:
                print(f'{rel}:{i}  {s[:220]}')
    else:
        print(dict(cnt.most_common()), 'total', sum(cnt.values()))


if __name__ == '__main__':
    main()
