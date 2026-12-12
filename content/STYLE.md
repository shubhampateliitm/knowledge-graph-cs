# Style guide: writing for clarity and learning

This guide adds to `content/WRITING.md`. WRITING.md says what each section must contain. This file says how each
sentence should read. The goal is simple: every sentence either teaches something or helps the reader find the
next thing to learn. A line that only sounds good has no place here.

The reader is a senior engineer whose first language is not English. He reads slowly and carefully, often with a
translator in his head. Slogans, jokes and clever turns of phrase cost him effort and give him nothing.

## Why these rules (research)

- **Cut what does not teach.** Mayer's coherence principle: people learn better when extra material is left out. His
  signaling principle: people learn better when cues show how the essential material is organised. Plain headings,
  numbered steps and "Choose X when" patterns are signals. Dramatic lines are extra material.
  Source: Mayer, research-based principles for multimedia instruction
  (<https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf>).
- **Interesting but irrelevant lines hurt.** In Harp and Mayer's 1998 lightning study, vivid anecdotes added to a
  lesson lowered recall and understanding. The harm was larger when the anecdotes came early. A punchy aside is a
  small version of the same thing: it is memorable, but it pulls attention from the mechanism.
- **Write for the reader who lacks your knowledge.** Pinker calls it the curse of knowledge: experts forget what
  others do not know, and they compress ideas into shorthand. A slogan is shorthand. Say the mechanism in full.
  Source: <https://www.psychologicalscience.org/observer/the-curse-of-knowledge-pinker-describes-a-key-cause-of-bad-writing>.
- **Plain words help translation and understanding.** The Google developer documentation guide for a global
  audience asks for short sentences, plain words ("use", not "leverage"), active voice, no idioms, no humour, and
  no "simply" or "easily" in explanations. Source: <https://developers.google.com/style/translation>.

## The rules

1. **One idea per sentence, 10 to 18 words.** Never more than 25. Long sentences hide the relation between ideas.
   If a sentence has a semicolon, ask if two sentences are clearer.
2. **State the fact, then stop.** Do not add a closing line that repeats the point in a more dramatic way.
3. **No teaser sentences.** A short sentence that only builds tension carries no information.
   "The timing was right." says nothing. Say why: who needed it, and what changed.
4. **No hype words without a mechanism.** "Powerful", "elegant", "clever", "seamless", "unlocks", "game-changing",
   "the heart of", "the key insight". Replace them with what the thing does, or with a number.
5. **No idioms or slang.** "Under the hood", "out of the box", "silver bullet", "low-hanging fruit", "not magic".
6. **Do not use "simply", "just", "easily", "obviously", "of course".** They hide effort the reader may not find easy.
7. **No aphorisms as conclusions.** "Each removes a guess." "All the cleverness serves one promise." If the
   sentence summarises something, say what it summarises: "In each case a known fact replaces a guess."
8. **Contrast only when the reader holds the wrong belief.** "X, not Y" is good in `mistakes:` (it corrects a real
   misunderstanding). It is decoration elsewhere.
9. **Analogies have a job.** Keep the one-sentence analogy at the start of `intuition:`. Keep it concrete, and
   follow it with the reason the design is natural. Do not add more analogies in other sections.
10. **Signposts are fine, if they carry content.** "Two lower concepts matter:" followed by the two concepts is a
    signal. "The answer is subtle." followed by nothing new is a teaser.
11. **Numbers beat adjectives.** "Much faster" becomes "about 100 times faster". "Dramatically cheaper" becomes
    "8 microseconds instead of 800".
12. **Name the actor.** "The broker rejects the write", not "the write is rejected".

## Before and after

| Before | After | Rule |
|---|---|---|
| The timing was right. Hadoop, HBase and Kafka needed such a service, and ZooKeeper was the one they used. | Hadoop, HBase and Kafka all needed such a service, and they used ZooKeeper. | 3 |
| Every one of these contracts is a beautiful illusion. | Every one of these contracts is an illusion that the system maintains. | 4 |
| The algorithm is the heart of a balancer. | The algorithm decides which backend gets each request. | 4 |
| A watermark is the system's answer. | A watermark tells the system when a window can close. | 3 |
| Gates, adders and flip-flops built from switches; every computer is made of them. | Gates, adders and flip-flops built from switches; all computer hardware is built from them. | 5 |
| Jinja is powerful but blurs the line between code and template. | Jinja is flexible but blurs the line between code and template. | 4 |
| Each removes a guess. | In each case a known fact replaces a guess. | 7 |

## What is allowed on purpose

These look like punchlines but do work. Keep them.

- The one-sentence analogy that opens `intuition:` (required by WRITING.md).
- "People often think X. In fact Y." in `mistakes:`. The app turns it into a myth and fact card.
- "You give up X for Y." in `tradeoffs:`. It names the cost, which is the point of the section.
- A short sentence that states a result with a number or a name: "Cloudflare stated that it was not an attack."
- Questions that the next sentence answers, in `value:` and `example:`, when the question is the exact problem.
- Technical uses of ordinary words: "magic byte", "unlock a mutex", "root of a Merkle tree", "backbone network".

## Checking

`python3 tools/check_style.py` prints counts by rule. `--rule <name>` lists the hits and `--tsv file` writes all hits.

| Rule | Finds | Expect |
|---|---|---|
| `hype` | promotional words | many technical false positives (lock/unlock, magic byte); read each one |
| `filler` | simply, easily, obviously, actually... | most are precise uses; remove "simply" and "easily" in explanations |
| `teaser` | "Here is the catch", "That is it" | fix every real hit |
| `contrast` | "not just X but Y" | keep when it corrects a belief |
| `closer` | a very short last sentence that sums up | keep if it adds a fact; cut if it only repeats |
| `long` | sentences over 32 words | split; the target is 25 or fewer |

The checker only finds candidates. A person decides. Run it on any new draft before merging.

## Audit of October 2026 (v11 content)

Scope: all prose in `content/` (reads, designs, patterns, graph one-liners, tours, journeys), the animation text,
practice statements and the app strings. About 4.5 million words.

- Punchline-style writing is rare. Most of the text is already plain and technical. It is concentrated in four
  places: the last sentence of `intuition:` and `value:`, the short reads (`l*.txt`, `layers*.txt`, `deep*.txt`),
  one-line node, edge and tour captions, and `history:` paragraphs, where a short sentence is used for drama.
- Fixed in this pass: 86 hand edits (teasers, hype words, idioms, vague closers, slogan captions) and 992
  paragraphs where a sentence over 32 words was split at a semicolon into two sentences. Every number, code span and
  formula was checked to be unchanged.
- Not fixed: about 17,000 sentences still run past 32 words. Most are 32 to 39 words and joined by commas, not
  semicolons, so they need a real rewrite. Use the existing plain-English pass (`AGENT_TASK_PLAIN.md`), a batch at a
  time, starting with `tools/check_style.py --rule long`.
