"""Architecture diagrams: lay out a `flow:` (the pattern format, content/patterns/README.md) as a tiered diagram.

Why this layout (content/patterns/DIAGRAMS.md has the research):
  * Columns follow the story: a node's column is its longest path from the start, so a request reads left to right.
  * Rows are tiers, the same in every diagram: Clients on top, then Edge, Services, Messaging, Data, Outside systems.
    A reader who has seen ten diagrams knows where to look for the database in the eleventh (one consistent notation).
  * Each kind of component has one icon and one colour (the renderer, web/arch.js), and arrows run at right angles
    around the boxes, so lines never cross a component.
  * The steps are kept: the reader moves through them at their own pace (segmenting), and each step lights up only
    the parts it uses (signalling).

compile(nodes, order, steps, where, errs) -> compact JSON for web/arch.js:
  {v:1, w, h, nw, nh,
   bands: [[tier, label, y, h], ...],
   nodes: [[label, sub, kind, x, y], ...],
   edges: [[from, to, dashed, [x0,y0, x1,y1, ...], both], ...]    orthogonal polyline from 'from' to 'to'
   steps: [{say, m: [[edge, dir, label, tone], ...], set: {node: sub}}]}     dir 1 = from->to, -1 = to->from
"""
import re

NW, NH = 150, 62          # node box
CG = 80                   # gap between columns (vertical edge runs live here)
VG = 12                   # gap between stacked nodes in one band cell
BP = 12                   # band padding above and below its nodes
BL = 18                   # room for the band label at the top of a band
BG = 30                   # corridor between bands (horizontal edge runs)
MX, MY = 20, 16           # outer margins
LANE = 9                  # distance between parallel edge runs in one channel

TIERS = [("client", "Clients"), ("edge", "Edge"), ("svc", "Services"), ("async", "Messaging"),
         ("data", "Data"), ("ext", "Outside systems")]
TIER_I = {t: i for i, (t, _) in enumerate(TIERS)}

# component kinds (the icon and colour in web/arch.js) and their tier
KIND_TIER = {
    "client": "client", "user": "client", "browser": "client", "phone": "client", "device": "client",
    "lb": "edge", "gateway": "edge", "cdn": "edge", "proxy": "edge", "edge": "edge", "dns": "edge",
    "svc": "svc", "service": "svc", "worker": "svc", "job": "svc", "model": "svc", "note": "svc", "agent": "svc",
    "box": "svc", "round": "svc", "circle": "svc", "cell": "async",
    "queue": "async", "topic": "async", "log": "async", "stream": "async",
    "db": "data", "store": "data", "cache": "data", "lake": "data", "search": "data", "index": "data",
    "ext": "ext",
}
# the icon each kind draws (kinds that share an icon map to it)
ICON = {"client": "client", "browser": "client", "device": "client", "phone": "phone", "user": "user",
        "lb": "lb", "gateway": "gateway", "proxy": "gateway", "edge": "gateway", "cdn": "cdn", "dns": "dns",
        "svc": "svc", "service": "svc", "box": "svc", "round": "svc", "circle": "svc", "note": "note",
        "worker": "worker", "job": "worker", "model": "model", "agent": "model",
        "queue": "queue", "topic": "log", "log": "log", "stream": "log", "cell": "log",
        "db": "db", "store": "store", "cache": "cache", "lake": "lake", "search": "search", "index": "search",
        "ext": "ext"}

# a node written as plain [svc] whose name says what it is: the name decides its tier and icon
_W = lambda s: re.compile(r"(?<![a-z0-9])(" + s + r")(?![a-z0-9])", re.I)
GUESS = [
    ("cdn", _W(r"cdn|cloudfront|akamai|fastly|edge cache|edge pop")),
    ("dns", _W(r"dns|resolver|route 53|route53")),
    ("lb", _W(r"load balancer|lb|alb|nlb|elb|l4 lb|l7 lb|haproxy")),
    ("gateway", _W(r"api gateway|gateway|ingress|reverse proxy|proxy|nginx|envoy|waf|firewall|edge|sidecar proxy")),
    ("queue", _W(r"queue|sqs|rabbitmq|dead.letter|dlq")),
    ("log", _W(r"topic|kafka|kinesis|pub/sub|pubsub|event bus|eventbridge|sns|stream|changelog|wal|binlog|oplog|log")),
    ("cache", _W(r"cache|redis|memcached|valkey")),
    ("lake", _W(r"data lake|lake|lakehouse|warehouse|bigquery|snowflake|redshift|iceberg|delta table|hdfs")),
    ("search", _W(r"elasticsearch|opensearch|search index|inverted index|vector index|vector db|vector store|index")),
    ("store", _W(r"s3|bucket|object store|blob store|gcs|blob storage|file store")),
    ("db", _W(r"database|db|postgres|postgresql|mysql|dynamodb|cassandra|mongodb|spanner|sqlite|table|rows|primary|replica|store")),
    ("ext", _W(r"third.party|partner|vendor|stripe|twilio|external|bank|payment network|apns|fcm")),
]
NOT_INFRA = _W(r"service|svc|app|application|server|worker|consumer|producer|processor|job|client|loader|writer|reader|"
               r"indexer|builder|scheduler|controller|manager|handler|agent|api|backend|frontend|function|lambda|engine")


def kind_of(label, kind):
    """The kind a node is drawn as: its own [kind], or for a plain service, the kind its name names."""
    if kind not in ("svc", "service", "box", "round", None, ""):
        return kind
    low = label.lower()
    for k, rx in GUESS:
        if rx.search(low):
            # "Kafka consumer", "Cache warmer job", "Search service": a program that uses the thing, not the thing
            if k not in ("lb", "gateway", "cdn", "dns") and NOT_INFRA.search(low): return "svc"
            return k
    return "svc"


def _ranks(order, edges):
    """Columns: longest path from the first-appearing nodes along forward edges (replies do not add columns)."""
    out = {lab: [] for lab in order}
    for a, b, _ in edges: out[a].append(b)
    state, fwd = {}, []
    def dfs(u):
        state[u] = 1
        for v in out[u]:
            if state.get(v) == 1: continue
            fwd.append((u, v))
            if v not in state: dfs(v)
        state[u] = 2
    for lab in order:
        if lab not in state: dfs(lab)
    rank = {lab: 0 for lab in order}
    for _ in range(len(order)):
        ch = False
        for u, v in fwd:
            if rank[v] < rank[u] + 1: rank[v] = rank[u] + 1; ch = True
        if not ch: break
    has_in = {v for _, v in fwd}
    for lab in order:       # a pure source sits just left of the first node it feeds
        tg = [v for u, v in fwd if u == lab]
        if lab not in has_in and tg: rank[lab] = max(rank[lab], min(rank[v] for v in tg) - 1)
    used = sorted(set(rank.values())); remap = {r: i for i, r in enumerate(used)}
    return {k: remap[v] for k, v in rank.items()}


def _hits(x1, y1, x2, y2, boxes, pad=6):
    """Does the axis-parallel segment touch any box (grown by pad)?"""
    lo_x, hi_x, lo_y, hi_y = min(x1, x2), max(x1, x2), min(y1, y2), max(y1, y2)
    for (bx, by, bw, bh) in boxes:
        if lo_x < bx + bw + pad and hi_x > bx - pad and lo_y < by + bh + pad and hi_y > by - pad:
            return True
    return False


def compile(nodes, order, steps, where, errs):
    idx = {lab: i for i, lab in enumerate(order)}
    # unique node pairs in the order they first talk; the first direction is the arrow's direction
    pairs, edges = {}, []
    for st in steps:
        for a, b, _, arrow in st["msgs"]:
            k = frozenset((a, b))
            if k not in pairs:
                pairs[k] = len(edges); edges.append([a, b, arrow == "~>", False])
            elif edges[pairs[k]][0] != a:
                edges[pairs[k]][3] = True          # traffic both ways
            if arrow != "~>": edges[pairs[k]][2] = False
    rank = _ranks(order, [(a, b, d) for a, b, d, _ in edges])
    kinds = {lab: kind_of(lab, nodes[lab].get("kind") or nodes[lab].get("shape")) for lab in order}
    tier = {lab: KIND_TIER.get(kinds[lab], "svc") for lab in order}
    ncol = max(rank.values()) + 1 if rank else 1
    used_t = sorted({TIER_I[tier[l]] for l in order})
    # cells (column, tier) hold a stack of nodes; order each stack by the mean position of its neighbours
    cell = {}
    for lab in order: cell.setdefault((rank[lab], tier[lab]), []).append(lab)
    nb = {lab: set() for lab in order}
    for a, b, _, _ in edges: nb[a].add(b); nb[b].add(a)
    def key_y(lab):           # a rough vertical position: tier first, then place in the stack
        st_ = cell[(rank[lab], tier[lab])]
        return TIER_I[tier[lab]] * 10 + st_.index(lab)
    for _ in range(4):
        for k in cell:
            cell[k].sort(key=lambda lab: (sum(key_y(x) for x in nb[lab]) / len(nb[lab]) if nb[lab] else 0, idx[lab]))
    # geometry: band heights from their tallest stack
    band_n = {t: max(len(v) for (c, tt), v in cell.items() if TIER_I[tt] == t) for t in used_t}
    bands, y = [], MY
    band_y = {}
    for t in used_t:
        h = BL + BP * 2 + band_n[t] * NH + (band_n[t] - 1) * VG
        bands.append([TIERS[t][0], TIERS[t][1], y, h]); band_y[t] = (y, h); y += h + BG
    H = y - BG + MY
    W = MX * 2 + ncol * NW + (ncol - 1) * CG
    pos = {}
    for (c, tt), stack in cell.items():
        by, bh = band_y[TIER_I[tt]]
        inner = bh - BL - BP * 2
        span = len(stack) * NH + (len(stack) - 1) * VG
        y0 = by + BL + BP + (inner - span) / 2
        for i, lab in enumerate(stack):
            pos[lab] = (MX + c * (NW + CG), y0 + i * (NH + VG))
    boxes = {lab: (pos[lab][0], pos[lab][1], NW, NH) for lab in order}
    # corridors: the gaps between bands, and the margins above and below
    corr = [MY / 2 + 0.0] + [b[2] + b[3] + BG / 2 for b in bands[:-1]] + [H - MY / 2]
    col_gap_x = lambda c, side: MX + c * (NW + CG) + (NW + CG / 2 if side > 0 else -CG / 2)
    # ports: which side each edge leaves and enters by
    side = {}
    for i, (a, b, _, _) in enumerate(edges):
        ca, cb = rank[a], rank[b]
        if ca < cb: side[i] = (1, -1)
        elif ca > cb: side[i] = (-1, 1)
        else:
            ya, yb = pos[a][1], pos[b][1]
            between = [l for l in order if rank[l] == ca and min(ya, yb) < pos[l][1] < max(ya, yb)]
            side[i] = ("v", "v") if not between else (1, 1)
    # spread the ports of one side along it, ordered by where the other end is
    slots = {}
    for i, (a, b, _, _) in enumerate(edges):
        sa, sb = side[i]
        slots.setdefault((a, sa), []).append((pos[b][1], i, 0)); slots.setdefault((b, sb), []).append((pos[a][1], i, 1))
    port = {}
    for (lab, s), lst in slots.items():
        lst.sort()
        x, y0 = pos[lab]
        for j, (_, i, end) in enumerate(lst):
            f = (j + 1) / (len(lst) + 1)
            if s == "v":
                other = edges[i][1 - end] if end == 0 else edges[i][0]
                down = pos[other][1] > y0
                port[(i, end)] = (x + NW * f, y0 + NH if down else y0, "v")
            else:
                # one port in the middle of the side: several arrows share a trunk and branch (a bus), easier to read
                port[(i, end)] = (x + (NW if s > 0 else 0), y0 + NH / 2, s)
    lanes = {}
    def lane(key):
        # one lane per owner in a channel: arrows of the same owner overlap on purpose (a shared trunk)
        gap, owner = key[:-1], key[-1]
        own = lanes.setdefault(gap, {})
        if owner not in own: own[owner] = (0, 1, -1, 2, -2, 3, -3)[len(own) % 7] * LANE
        return own[owner]
    # who owns an arrow's run in a gap: the source if it fans out there, else the target if it gathers there
    gap_of = lambda c, sd: c if sd > 0 else c - 1
    fan = {}
    for i, (a, b, _, _) in enumerate(edges):
        sa, sb = side[i]
        if sa == "v": continue
        fan[("o", gap_of(rank[a], sa), a)] = fan.get(("o", gap_of(rank[a], sa), a), 0) + 1
        fan[("i", gap_of(rank[b], sb), b)] = fan.get(("i", gap_of(rank[b], sb), b), 0) + 1
    out_edges = []
    bad = 0
    for i, (a, b, dashed, both) in enumerate(edges):
        x0, y0, s0 = port[(i, 0)]; x1, y1, s1 = port[(i, 1)]
        others = [boxes[l] for l in order if l not in (a, b)]
        if s0 == "v":
            pts = [x0, y0, x0, y1] if abs(x0 - x1) < 1 else [x0, y0, x0, (y0 + y1) / 2, x1, (y0 + y1) / 2, x1, y1]
        else:
            ca, cb = rank[a], rank[b]
            g0 = gap_of(ca, s0)
            owner0 = b if abs(cb - ca) == 1 and fan.get(("o", g0, a), 0) < 2 and fan.get(("i", g0, b), 0) > 1 else a
            gx0 = col_gap_x(ca, s0) + lane(("x", g0, owner0))
            if ca == cb:                               # same column, nodes between: a C-shaped loop in the gap
                pts = [x0, y0, gx0, y0, gx0, y1, x1, y1]
            else:
                gx1 = col_gap_x(cb, s1) + (lane(("x", gap_of(cb, s1), b)) if abs(cb - ca) > 1 else 0)
                if abs(cb - ca) == 1 or not _hits(gx0, y0, gx1, y0, others) and not _hits(gx1, y0, gx1, y1, others):
                    # adjacent columns (one shared gap), or a clear straight run at the source's height
                    if abs(cb - ca) == 1: gx1 = gx0
                    pts = [x0, y0, gx0, y0] + ([gx1, y0] if gx1 != gx0 else []) + [gx1, y1, x1, y1]
                    if abs(y0 - y1) < 0.5: pts = [x0, y0, x1, y1] if not _hits(x0, y0, x1, y1, others) else pts
                else:
                    # through a corridor between bands: the one nearest the two ends that is clear
                    best = None
                    for cy in sorted(corr, key=lambda c: abs(c - y0) + abs(c - y1)):
                        cy2 = cy + lane(("y", round(cy))) * 0.7
                        segs = [(gx0, y0, gx0, cy2), (gx0, cy2, gx1, cy2), (gx1, cy2, gx1, y1)]
                        if not any(_hits(*s, others) for s in segs):
                            best = cy2; break
                    if best is None: best = corr[-1]; bad += 1
                    pts = [x0, y0, gx0, y0, gx0, best, gx1, best, gx1, y1, x1, y1]
        # drop repeated and collinear points
        p = [(pts[k], pts[k + 1]) for k in range(0, len(pts), 2)]
        q = [p[0]]
        for pt in p[1:]:
            if abs(pt[0] - q[-1][0]) < .5 and abs(pt[1] - q[-1][1]) < .5: continue
            if len(q) >= 2 and ((abs(q[-2][0] - q[-1][0]) < .5 and abs(q[-1][0] - pt[0]) < .5) or (abs(q[-2][1] - q[-1][1]) < .5 and abs(q[-1][1] - pt[1]) < .5)):
                q[-1] = pt; continue
            q.append(pt)
        out_edges.append([idx[a], idx[b], 1 if dashed else 0, [round(v, 1) for xy in q for v in xy], 1 if both else 0])
    if bad: errs.append(f"{where} {bad} arrow(s) could not avoid a box (warning)")
    out_steps = []
    for st in steps:
        s = {"say": st["say"]}
        if st["msgs"]:
            s["m"] = [[pairs[frozenset((a, b))], 1 if edges[pairs[frozenset((a, b))]][0] == a else -1, lab,
                       "bad" if arrow == "-x>" else "muted" if arrow == "~>" else "accent"] for a, b, lab, arrow in st["msgs"]]
        if st["set"]:
            s["set"] = {str(idx[lab]): sub for lab, sub in st["set"].items()}
        out_steps.append(s)
    return dict(v=1, w=round(W), h=round(H), nw=NW, nh=NH, bands=[[t, l, round(y_), round(h)] for t, l, y_, h in bands],
                nodes=[[lab, "" if (nodes[lab]["sub"] or "").strip().lower() == lab.strip().lower() else nodes[lab]["sub"], ICON.get(kinds[lab], "svc"), round(pos[lab][0]), round(pos[lab][1])] for lab in order],
                edges=out_edges, steps=out_steps)
