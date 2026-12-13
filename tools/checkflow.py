"""Check architecture flows for system designs before they are merged.

  python3 tools/checkflow.py <file> [--show]
  python3 tools/checkflow.py --merge <file>       insert each flow into its design in content/design/*.txt

File format: one block per design:
  @@ design-id
  flow:
    Client [client: mobile app] -> API gateway [gateway] : POST /v1/orders | Caption for step 1.
    ...
The flow syntax is the pattern flow (content/patterns/README.md); content/design/FLOW.md has the rules for designs.
--show prints each diagram as tiers and columns, so you can see the layout without a browser.
"""
import glob, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arch, patterns

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def blocks(path):
    out, cur, where = {}, None, None
    for ln, raw in enumerate(open(path, encoding="utf-8"), 1):
        line = raw.rstrip("\n")
        if not line.strip() or line.startswith("# "): continue
        if line.startswith("@@ "):
            cur = line[3:].strip(); out[cur] = []; continue
        if cur is None: raise SystemExit(f"{path}:{ln} text before any '@@ design-id'")
        if line.strip() == "flow:": continue
        out[cur].append((f"{path}:{ln}", line.strip()))
    return out


def design_ids():
    ids = {}
    for f in sorted(glob.glob(os.path.join(ROOT, "content/design/*.txt"))):
        for line in open(f, encoding="utf-8"):
            if line.startswith("@@ "): ids[line[3:].strip()] = f
    return ids


def check(path, show=False):
    ids, errs, n = design_ids(), [], 0
    for did, lines in blocks(path).items():
        e = []
        if did not in ids: e.append(f"{did}: unknown design id")
        nodes, order, steps = patterns.parse_flow(lines, did, e)
        if not 4 <= len(steps) <= 12: e.append(f"{did}: {len(steps)} steps (need 4-12)")
        if not 4 <= len(order) <= 14: e.append(f"{did}: {len(order)} nodes (need 4-14)")
        if not any(m[3] in ("-x>",) for s in steps for m in s["msgs"]) and not any(s["set"] for s in steps):
            e.append(f"{did}: no failure step (-x>) and no state change (* Node: ...): show at least one")
        warn = []
        if not e:
            dg = arch.compile(nodes, order, steps, did, warn)
            cols = 1 + max(n_[3] for n_ in dg["nodes"]) // (arch.NW + arch.CG)
            if cols > 6: e.append(f"{did}: {cols} columns deep (max 6): shorten the chain or put replies on '->' back")
            per = {}
            for n_ in dg["nodes"]: per[(n_[3], n_[4] // 1)] = per.get((n_[3], n_[4]), 0) + 1
            if show:
                print(f"\n== {did}: {len(order)} nodes, {len(steps)} steps, {cols} columns, {dg['w']}x{dg['h']}")
                for t, lab, y, h in dg["bands"]:
                    row = sorted((n_[3], n_[0], n_[2]) for n_ in dg["nodes"] if y <= n_[4] < y + h)
                    print(f"  {lab:16s} " + "   ".join(f"[c{x // (arch.NW + arch.CG)}] {name} ({icon})" for x, name, icon in row))
        errs += e + [f"{did}: warning: {w}" for w in warn]
        n += 1
    for x in errs: print(x)
    print(f"{n} flows checked, {sum(1 for x in errs if 'warning' not in x)} errors, {sum(1 for x in errs if 'warning' in x)} warnings")
    return not any("warning" not in x for x in errs)


def merge(path):
    """Put each flow after its design's 'animation:' block (or 'diagram:' block); replace an existing 'flow:' block."""
    if not check(path): raise SystemExit("fix the errors first")
    ids = design_ids()
    for did, lines in blocks(path).items():
        f = ids[did]; src = open(f, encoding="utf-8").read().split("\n")
        start = next(i for i, l in enumerate(src) if l == "@@ " + did)
        end = next((i for i in range(start + 1, len(src)) if src[i].startswith("@@ ")), len(src))
        part = src[start:end]
        # drop an old flow block
        if "flow:" in part:
            i = part.index("flow:"); j = i + 1
            while j < len(part) and (part[j].startswith((" ", "\t")) or not part[j].strip()): j += 1
            part = part[:i] + part[j:]
        key = "animation:" if "animation:" in part else "diagram:"
        k = part.index(key) + 1
        while k < len(part) and (part[k].startswith((" ", "\t", "== ")) or not part[k].strip()): k += 1
        part = part[:k] + ["flow:"] + ["  " + t for _, t in lines] + part[k:]
        open(f, "w", encoding="utf-8").write("\n".join(src[:start] + part + src[end:]))
        print(f"merged {did} into {os.path.relpath(f, ROOT)}")


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a: print(__doc__); sys.exit(1)
    if a[0] == "--merge": merge(a[1])
    else: sys.exit(0 if check(a[0], "--show" in a) else 1)
