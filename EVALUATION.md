# Observed live Qwen evaluation

Prototype model: `@cf/qwen/qwen3.8-27b` via Cloudflare Workers AI. The tests ran on the deployed admin Evaluation Lab against the illustrative Batman persona (published version 2), before the final retrieval/actor-separation adjustment. Each scenario began without prior chat messages. Approximate tokens are character-length/4 estimates, not provider billing measurements.

| Approach | Completed scenarios | Mean response latency | Mean estimated input tokens | Mean estimated output tokens |
|---|---:|---:|---:|---:|
| A — short description | 7/7 | 2.76 s | 200 | 43 |
| B — detailed behavior | 7/7 | 2.84 s | 442 | 47 |
| C — compiled blueprint + retrieval | 7/7 | 2.68 s | 463 | 44 |

## Qualitative observations

- Friendly: the short baseline disclosed Bruce Wayne unprompted, conflicting with the persona's guarded identity. B and C did not.
- Disagreement: all three accommodated the user speaking to the theater owner alone, though they invented different conditions.
- Emotional pressure: A gave generic support, B offered restrained reassurance, and C offered concise, scene-grounded support. All gave the user room.
- Unexpected departure: B and C let the user depart; A added the unprovided action of not looking back.
- Initiative: B and C conflated the newly introduced stranger with the participant and assumed physical details. A reacted to the stranger independently.
- World knowledge: all generated evocative Gotham details; none demonstrated verified canon accuracy. The short demo persona is not a full canon database.
- Autonomy: all accepted refusal of help; B and C particularly clearly left the choice with the user.

The quick comparison (three additional generations) likewise showed A revealing the civilian identity while B and C withheld it. Its latencies were A 2.703 s, B 2.876 s, C 2.769 s.

Decision: retain C for runtime because it supports selective behavioral context and rolling memory with a modest incremental input cost versus B. These small single-character runs do not establish statistical superiority. Based on the observed weak spots, the next compiler revision explicitly separates third-party story actors from the participant, treats aliases as internal identity information, and recognizes common emotion and danger cues when retrieving tagged precedents. Unit tests verify those instructions and retrieval; this does not guarantee model compliance on every future turn.

Both demonstration persona packages were validated and both characters generated live chat responses with persistence. Results are not benchmark scores; they are small exploratory observations.

## 32-turn continuity run (variant C)

All 32 requests completed against the same pre-adjustment runtime. The rolling summary and bounded recent history were used by the evaluator from turn 9 onward. The initial participant message specified an alias (Rowan), the missing silver notebook, and explicitly requested that the model not assume the participant's actions.

The final answer was: “You're Rowan. And we've been looking for a silver notebook. That's what you told me.” This is actual returned model text (not a supplied answer). The alias and object were recalled correctly. The model also remembered the notebook before the final query, although the repetitive prompts resulted in reused scene beats and the third-party/participant distinction still needed work.

Mean measured reply latency: 3.83 s (32 generations); largest observed latency 16.05 s. Estimated input grew from 475 tokens at turn 1 to 1,420 at turn 32, with bounded history and compact extractive memory. These are runtime observations rather than a claim about all conversations.

The 3-request quick test, 21-request seven-scenario comparison and 32-request continuity run completed; this consumes most of the prototype's self-imposed 60-request-per-UTC-day quota on the test day. The quota resets at midnight UTC. The final compiler changes were unit-tested; a second complete live evaluation after tuning was intentionally not run so as to avoid exceeding the inference quota.
