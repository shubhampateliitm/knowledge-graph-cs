# Architecture diagrams: how they are drawn and why

Every architecture pattern (`content/patterns/*.txt`, the `flow:` field) and every system design question
(`content/design/*.txt`, the `flow:` section) is drawn by the same two pieces:

- `tools/arch.py` — at build time, turns a `flow:` into a laid-out diagram (boxes, tier bands, routed arrows,
  steps) and stores it as compact JSON. No layout runs in the browser, so a diagram appears at once.
- `web/arch.js` — the player in the page: an SVG drawing, an overview with numbered steps, and a walkthrough.

The goal is learning: the reader should understand the system, and still remember it a week later.

## What the research says, and what we do about it

| Finding | Source | What the diagram does |
|---|---|---|
| Readers learn faster when every diagram uses the same notation, labels every arrow, and names the technology. | C4 model (Simon Brown) | Fixed tier rows; one icon and colour per kind; every arrow in a step has a label; the sub line names the product ("Redis", "Envoy"). |
| People learn better when a complex process comes in learner-paced pieces. | Mayer, *segmenting* principle | The walkthrough moves one step per click (Back, Next, step dots, arrow keys). Play is optional. |
| Highlighting the important parts helps; extra detail hurts. | Mayer, *signalling* and *coherence* | A step lights only its parts and dims the rest. A dot travels along the active arrow. |
| Seeing the whole first makes the parts easier to learn. | Mayer, *pretraining* | The diagram opens in an overview: the whole system, a number badge by each step's target, and the step list. |
| Words belong next to the picture they describe. | Mayer, *spatial contiguity* | Labels sit on the arrows as pills; the caption sits right under the drawing. |
| A stable place for each kind of thing helps memory (a "map" you can recall). | Method of loci; consistent layouts | The database is always in the Data row, the client always on top, in every diagram. |

## Layout rules (tools/arch.py)

- **Columns follow the story.** A node's column is its longest path from the start, so a request reads left to
  right. Replies that go back do not add columns.
- **Rows are tiers**, top to bottom: Clients, Edge, Services, Messaging, Data, Outside systems. Empty rows are
  left out.
- **Arrows run at right angles** with rounded corners and never cross a box. Arrows that fan out from one node,
  or fan in to one node, share one trunk ("bus routing"), so ten consumers do not draw ten tangled lines.
- **Deterministic**: the same flow always gives the same picture. We tried ELK (a layout library) and did not use it:
  it cannot keep story-order columns and fixed tier rows together, and it would add weight to the page.

## Writing a good flow

- 4–12 steps and 4–14 nodes; at most 6 columns. Fewer is easier to read.
- Each step teaches one thing: a request, a write, a failure (`-x>`), or a state change (`* Node : new sub`).
- Use the real numbers from the text ("p99 5 ms", "3 replicas"), not adjectives.
- Captions are one or two plain sentences, 10–25 words.
- Check a design flow: `python3 tools/checkflow.py <file> --show`. Patterns are checked by the build.
- The brief for helper agents is `content/design/FLOW.md`; the gold example is `content/design/flows/gold.txt`.

## Deep reads

A deep read may have a `flow:` section next to its `diagram:`. The page then shows the architecture diagram
("How the parts connect") in place of the ASCII drawing; the ASCII stays in the file. Only diagrams of 3 or more
parts that send messages are converted. Brief: `content/reads/FLOW_READS.md`; batch files: `content/reads/flows/`;
check and merge with `python3 tools/checkflow.py [--merge] <file> --reads`.

## What stays as text

- Object-oriented design questions keep their ASCII class diagrams (a class diagram is not a request flow).
- Deep-read diagrams that are memory layouts, formats, trees, curves, timelines or formulas stay ASCII: boxes and
  arrows would lose their point. Each batch file lists those skips with a reason.
