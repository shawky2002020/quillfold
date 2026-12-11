import { defaults, type StudyDocument, type Workspace } from './model';

const distributed = `# Distributed Systems

A distributed system is a collection of independent computers that work together and appear to the user as a **single coherent system**. The computers coordinate by passing messages over a network.

> [!NOTE] The central trade-off
> Distribution lets us scale beyond one machine, but adds network latency, partial failures, and the challenge of keeping shared state consistent.

## The big picture

A request can pass through several services before it completes. Every extra hop introduces another place where the system can slow down or fail.

\`\`\`mermaid
flowchart LR
    accTitle: How a request moves through a distributed system
    accDescr: A client sends a request to a load balancer, which sends it to one of two API servers. Both servers use the same database.
    client["Client"] --> lb["Load balancer"]
    lb --> a["API server A"]
    lb --> b["API server B"]
    a --> db[("Database")]
    b --> db
\`\`\`
*One request, multiple independent components.*

## Why distribute?

| Goal | What it means | Example |
| --- | --- | --- |
| Scalability | Add capacity by adding machines | Route requests to multiple replicas |
| Availability | Keep serving when a component fails | Fail over to a healthy replica |
| Geographic reach | Serve traffic closer to the user | Read from a regional cache |

With $n$ independent replicas, each available with probability $p$, the probability that at least one is available is:

$$
P(\\text{available}) = 1 - (1-p)^n
$$

Real replicas can share failure modes, such as a network or power outage, so the independence assumption matters.

## Partial failures

A client timeout tells us the response did not arrive in time. The server may still have committed the operation. Retrying a payment, for example, requires an idempotency key.

\`\`\`typescript {3}
async function createOrder(order: Order, key: string) {
  return fetch('/api/orders', {
    headers: { 'Idempotency-Key': key },
    method: 'POST',
    body: JSON.stringify(order),
  });
}
\`\`\`

## Consistency and availability

When a network partition prevents replicas from coordinating, a system must choose how to answer a request. It can reject the request to preserve consistency, or accept it and potentially return stale data. A single system can make different choices for different operations.

See [Replication & consistency](./02-replication.md#quorums) for a quorum example, or [[API Design|API Design]] for the client-facing implications.

## Review questions

1. Why is a timeout ambiguous?
2. What assumption lets us multiply the probabilities of replica failure?
3. When would you prefer a stale read to a failed read?

<details>
<summary>Reveal a reference answer</summary>
A timeout only tells the client that it did not receive a response before its deadline. The operation may have succeeded on the server.
</details>
`;

const items = [
  [
    'distributed',
    'System Design/01-distributed-systems.md',
    'Distributed Systems',
    ['architecture', 'fundamentals'],
    distributed,
  ],
  [
    'replication',
    'System Design/02-replication.md',
    'Replication & Consistency',
    ['architecture'],
    `# Replication & Consistency

Replication keeps a copy of the same logical data on more than one machine. A leader-based system can serialize writes at the leader and send changes to its followers.

## Replication lag

An asynchronous follower can serve an older value. Route a user's reads to the leader immediately after their write when you need read-your-writes behavior.

## Quorums

In a replica set of size $N$, read and write quorums of sizes $R$ and $W$ intersect when $R + W > N$. An intersecting replica helps the system find the latest acknowledged value under the protocol's assumptions.

## Failure handling

A new leader needs a way to prevent a displaced leader from continuing to accept writes. Epochs and fencing tokens commonly serve this purpose.
`,
  ],
  [
    'cache',
    'System Design/03-caching.md',
    'Caching Strategies',
    ['architecture', 'performance'],
    `# Caching Strategies

A cache stores reusable results closer to callers. Its value depends on the cost of a miss, the hit rate, and the acceptable age of cached data.

## Cache-aside

On a miss, the service reads the database and populates the cache. On writes, it updates the database and invalidates the cache key.

## Cache stampedes

If a popular key expires, many requests may try to refresh it simultaneously. Coalesce refreshes per key and add jitter to expiration times.

## Measure the trade-off

Use hit rate together with tail latency and origin load. A cache that helps most requests can still make cold requests slow.
`,
  ],
  [
    'api',
    'Backend Engineering/01-api-design.md',
    'API Design',
    ['backend', 'interview'],
    `# API Design

An API gives callers a stable contract for accessing a system. REST is often resource-oriented, while RPC is typically operation-oriented.

## REST and RPC

| Question | REST example | RPC example |
| --- | --- | --- |
| Get an order | \`GET /orders/42\` | \`GetOrder(42)\` |
| Cancel an order | \`POST /orders/42/cancellations\` | \`CancelOrder(42)\` |

## Retries and idempotency

A method is idempotent when repeating the same request has the same intended effect as sending it once. Design retry behavior around the operation's effect, the deadline, and what a client can observe.

## ملاحظات عربية

عند انقطاع الاتصال، لا يعرف العميل دائماً هل تم تنفيذ الطلب. يمكن استخدام مفتاح \`Idempotency-Key\` لمنع تنفيذ العملية نفسها مرتين.

> [!TIP] Interview practice
> Explain how a client can retry a timed-out mutation without accidentally creating a second order.
`,
  ],
  [
    'database',
    'Databases/01-indexes.md',
    'Indexes & Query Plans',
    ['database', 'performance'],
    `# Indexes & Query Plans

An index stores an alternate ordering of data that can reduce the work needed to find matching rows. It uses storage and adds work to writes.

## Reading a plan

Use EXPLAIN to inspect the planner's chosen operations and estimates. Compare estimated and actual row counts when an execution plan is available.

\`\`\`sql
SELECT id, created_at
FROM orders
WHERE account_id = 42
ORDER BY created_at DESC
LIMIT 20;
\`\`\`

## Composite indexes

An index on \`(account_id, created_at)\` can help find recent orders for one account. Measure the plan and read cost with data representative of production.
`,
  ],
] as const;

const docs: StudyDocument[] = items.map(([id, path, title, tags, source]) => ({
  id,
  path,
  title,
  tags: [...tags],
  source,
  updatedAt: 0,
  sample: true,
}));

export const starter: Workspace = {
  version: 2,
  docs,
  assets: [],
  annotations: [],
  cards: [],
  reviewLog: [],
  progress: {},
  sessions: [],
  prefs: defaults,
  selected: 'distributed',
  searches: [],
  scratchpad: '',
  checklist: [],
  collections: [],
  folderNames: {},
};
