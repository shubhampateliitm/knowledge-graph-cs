# Architecture flows for system designs (`flow:` in content/design/*.txt)

A design's `flow:` section is drawn as an interactive architecture diagram (tools/arch.py lays it out, web/arch.js
draws it). It replaces the ASCII `diagram:` and text `animation:` in the read; keep those sections as they are.

The reader is a senior engineer whose first language is not English. The diagram must be **easy to understand at a
glance, fast to read, and good-looking**. It teaches the request path of the design, step by step.

## How the diagram looks (so you can write for it)

- Rows are **tiers**, always in this order: Clients, Edge, Services, Messaging, Data, Outside systems. The tier comes
  from the node's kind (table below). Columns follow the story: a node's column is its longest path from the start.
- The diagram opens as an overview: every step's number sits on its arrow, with the full numbered list below. Then
  the reader walks through the steps; each step lights up only the nodes and arrows it uses.
- Each message label is shown in the caption and, when it fits, on the arrow.

## Syntax (the same as architecture patterns, content/patterns/README.md)

```
@@ design-id
flow:
  Source [kind: sub text] -> Target [kind: sub text] : message label | Caption for this step.
  Target -> A, B : message | One line can fan out to several targets (or in, with "A, B -> C").
  + A -> C : message                     "+" adds a message to the previous step (no caption)
  A ~> B : message | Caption.            dashed: asynchronous, background or optional path
  A -x> B : message | Caption.           the message is lost or rejected (a failure)
  * B: new sub text | Caption.           a node's state changes (for example "lag 29", "leader, term 2")
```

- Give a node's `[kind: sub text]` on first use only; later lines use the plain name. Names are case-sensitive.
- **No commas inside `[...]`** (a comma means "several nodes"). Write `[db: users and orders]`, not `[db: users, orders]`.
- Name at most 22 characters. Sub text at most 24 characters. Message label at most 26 characters.
- A reply goes back on the same pair: `Order service -> Client : 201 Created | ...`. It does not add a column.

## Kinds (pick the most specific one)

| Tier | Kinds |
|---|---|
| Clients | `client` (app, browser, SDK), `phone`, `user` (a person) |
| Edge | `lb` (load balancer), `gateway` (API gateway, proxy, ingress), `cdn`, `dns` |
| Services | `svc` (a service), `worker` (job, consumer, cron), `model` (ML model, LLM, ranker), `note` |
| Messaging | `queue` (SQS, work queue), `topic` / `log` / `stream` (Kafka topic, WAL, CDC stream) |
| Data | `db` (SQL or NoSQL database), `cache` (Redis, Memcached), `store` (S3, blob store), `lake` (warehouse, lakehouse), `search` (Elasticsearch, vector index) |
| Outside systems | `ext` (a third party: payment network, APNs, partner API) |

A node written as plain `[svc]` is placed by its name ("Redis" becomes a cache), but write the kind yourself.

## Rules for a good flow

- 5-12 steps and 5-12 nodes; at most 6 columns. One step = one thing that happens. No filler steps.
- Tell **one request end to end** (the main path from the design's `design:` section), then the most important
  background path (`~>`), then **one failure or one state change** (`-x>` or `* Node:`) that the design discusses
  in `failures:` or `deepdive:`. The checker requires at least one of these.
- Use the design's own components, names and numbers. Do not invent numbers that are not in the design text.
  A concrete id or value in a message label helps memory: `GET /v1/items`, `EVAL take 1 token`, `offset 42`.
- Captions: one or two plain sentences, 10-25 words, that say what happens and why it matters. Short common words, no
  idioms, no marketing words. Present tense.
- Prefer a diagram that a reader can redraw from memory: 5-9 nodes is the sweet spot. Merge minor parts.

## Check

```
python3 tools/checkflow.py <your file> --show
```
It must say `0 errors, 0 warnings`. `--show` prints every diagram as tier rows and columns: check that each node is
in the tier you expect (the database in Data, the app in Clients) and that the chain is not deeper than 6 columns.

The gold example is `content/design/flows/gold.txt` (the rate limiter).
