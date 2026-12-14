"""Check architecture flows for system designs before they are merged.

  python3 tools/checkflow.py <file> [--show]
  python3 tools/checkflow.py --merge <file>       insert each flow into its design in content/design/*.txt
  add --reads to either form for deep-read flows (content/reads/long/*.txt; brief: content/reads/FLOW_READS.md)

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


READS = "--reads" in sys.argv     # deep-read flows instead of design flows


def design_ids():
    """id -> (file, header line). For deep reads a read can be split over '@@ id' and '@@+ id' blocks; the flow goes
    into the block that holds the read's diagram: (else the first block)."""
    ids = {}
    for f in sorted(glob.glob(os.path.join(ROOT, "content/reads/long/*.txt" if READS else "content/design/*.txt"))):
        cur = None
        for line in open(f, encoding="utf-8"):
            line = line.rstrip("\n")
            if line.startswith(("@@ ", "@@+ ")):
                cur = (line.split(None, 1)[1].strip(), line)
                if cur[0] not in ids: ids[cur[0]] = (f, line, False)
            elif cur and line.startswith("diagram:") and not ids[cur[0]][2]:
                ids[cur[0]] = (f, cur[1], True)
    return ids


def check(path, show=False):
    ids, errs, n = design_ids(), [], 0
    for did, lines in blocks(path).items():
        e = []
        if did not in ids: e.append(f"{did}: unknown {'deep read' if READS else 'design'} id")
        nodes, order, steps = patterns.parse_flow(lines, did, e)
        lo = 3 if READS else 4
        if not lo <= len(steps) <= 12: e.append(f"{did}: {len(steps)} steps (need {lo}-12)")
        if not lo <= len(order) <= 14: e.append(f"{did}: {len(order)} nodes (need {lo}-14)")
        if not READS and not any(m[3] in ("-x>",) for s in steps for m in s["msgs"]) and not any(s["set"] for s in steps):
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
        f, head, _ = ids[did]; src = open(f, encoding="utf-8").read().split("\n")
        start = next(i for i, l in enumerate(src) if l == head)
        end = next((i for i in range(start + 1, len(src)) if src[i].startswith(("@@ ", "@@+ "))), len(src))
        part = src[start:end]
        # drop an old flow block
        if "flow:" in part:
            i = part.index("flow:"); j = i + 1
            while j < len(part) and (part[j].startswith((" ", "\t")) or not part[j].strip()): j += 1
            part = part[:i] + part[j:]
        key = "animation:" if "animation:" in part else "diagram:" if "diagram:" in part else None
        if key is None: k = len(part)
        else:
            k = part.index(key) + 1
            # a drawing may have lines at column 0 ("+---+"): it ends only at the next "section:" line
            while k < len(part) and not re.match(r"^[a-z]+:(\s|$)", part[k]): k += 1
            while k > 0 and not part[k - 1].strip(): k -= 1
        part = part[:k] + ["flow:"] + ["  " + t for _, t in lines] + part[k:]
        open(f, "w", encoding="utf-8").write("\n".join(src[:start] + part + src[end:]))
        print(f"merged {did} into {os.path.relpath(f, ROOT)}")


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a: print(__doc__); sys.exit(1)
    a = [x for x in a if x != "--reads"]
    if a[0] == "--merge": merge(a[1])
    else: sys.exit(0 if check(a[0], "--show" in a) else 1)
