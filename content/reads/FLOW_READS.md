# Brief: architecture diagrams for deep reads

Some deep reads (`content/reads/long/*.txt`) have an ASCII `diagram:` that shows parts and messages: a publisher, a
topic and its subscribers; a client, a resolver and DNS servers; a driver, a scheduler and executors. These
diagrams become step-by-step architecture diagrams, the same as the system designs. Write a `flow:` for each one.

Read first: `content/design/FLOW.md` (the syntax, the kinds and the rules) and the pilot
`content/reads/flows/pilot.txt` (Amazon SNS).

## Decide first: convert or skip

Convert when the diagram shows **3 or more parts that send messages or data to each other** (services, queues,
stores, clients, machines, processes, nodes in a cluster).

Skip, and keep the ASCII, when the diagram is mainly:
- a memory or byte layout, a packet or file format, a bit field, a table;
- a tree, a graph of data, a linked structure, a matrix, a curve or a plot;
- a timeline, a state machine of one thing, a formula, a stack of layers with no messages;
- or anything where boxes and arrows would lose the point.

When in doubt, skip. A good ASCII diagram is better than a forced flow.

## Rules for read flows

- 3–10 steps (fewer than designs) and 3–10 nodes; at most 6 columns.
- Use the facts and numbers of the read itself (the `how:` and `diagram:` text). Do not invent numbers.
- A failure step (`-x>`) or a state change (`* Node: ...`) is welcome but not required.
- Captions: one or two plain sentences, 10–25 words. Message labels at most 26 characters.
- No commas inside `[kind: sub]`.
- Plain, easy English: short sentences, common words, no idioms, no marketing words.

## Output and check

Write one file, `content/reads/flows/<batch>.txt`:

```
@@ <read id>
flow:
  ...
```

For every read you skip, write one comment line in the same file: `# skip <id>: <reason in a few words>`.

Check: `python3 tools/checkflow.py content/reads/flows/<batch>.txt --show --reads` until it prints
"0 errors, 0 warnings". Read the `--show` output: each part must sit in the right row.
