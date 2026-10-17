# Public API and webhooks

Clubs can build their own website, bot or dashboard on Mesh. There are three
pieces:

- **Open endpoints** for what anyone could see on Mesh: published public events
  and clubs. No key needed.
- **Club API keys** for a club's own records: all its events, registrations and
  members. A lead creates keys under *Club settings → Developers* and picks what
  each key may read.
- **Webhooks** that tell a club's server when something happens: an event is
  published, someone registers, someone applies to join.

Everything is read-only. Responses use the same envelope as the rest of the API:

```json
{ "success": true, "statusCode": 200, "data": ..., "timestamp": "2026-10-14T09:00:00.000Z" }
```

The base URL is your deployment's API, for example
`https://mesh.example.edu/api/v1`. Requests are rate limited to 120 a minute.

## Open endpoints

| Method and path | Returns |
| --- | --- |
| `GET /public/events` | Upcoming published public events across clubs and colleges. Query: `from`, `to` (ISO dates), `club_id`, `college` (a college's slug, e.g. `nitc`), `limit` (1–200, default 50). Each event says which `college` it's at. |
| `GET /public/events/:id` | One published event, public or unlisted. |
| `GET /public/clubs` | Every club, with its tagline, links, verified badge and college. Query: `college` (slug). |
| `GET /public/clubs/:id` | One club and its upcoming public events. |
| `GET /colleges` | Colleges on this Mesh (`q` searches names). `GET /colleges/:slug` for one. |
| `GET /fests` | Upcoming published fests (`college` slug, `past=true` for past ones). `GET /fests/:id` for one, with its clubs and events. |
| `GET /clubs/:id/page` | A club's page: its blocks in order (`about`, `text`, `stats`, `events`, `achievements`, `team`, `gallery`, `sponsors`, `links`), with its team and achievements filled in. Hidden blocks are left out. |
| `GET /clubs/:id/achievements` | What a club and its people have won, newest first: award, where, when, who, and a proof link. |
| `GET /colleges/:slug/achievements` | A college's achievements: its clubs', and its students' wins anywhere on Mesh. |
| `GET /events/:id/tournament` | A sports tournament: format, rounds of matches with live scores and status (`scheduled`, `live`, `finished`), the league table, and the winners once declared. |
| `GET /events/:id/results` | A competition's published winners: each award's title, rank, entry and the people credited. `published: false` until the organisers publish. |

An event looks like this:

```json
{
  "id": "4db4efa5-…",
  "title": "Weekend Hackathon",
  "description": "…",
  "start_time": "2026-11-01T04:30:00.000Z",
  "end_time": "2026-11-01T07:30:00.000Z",
  "is_online": false,
  "venue": "Main Auditorium",
  "price": 100,
  "capacity": 60,
  "registered": 12,
  "poster_url": "https://…",
  "status": "published",
  "visibility": "public",
  "category": "Workshop",
  "club": { "id": "…", "name": "Robotics Club" },
  "url": "https://mesh.example.edu/events/4db4efa5-…"
}
```

Meeting links, emails and phone numbers never appear in the open endpoints.

## Club API keys

Send the key as `Authorization: Bearer msh_…` or `X-Api-Key: msh_…`. Keys are
shown once, when they are made; Mesh keeps only a hash. A lead can revoke a key
at any time.

| Method and path | Scope | Returns |
| --- | --- | --- |
| `GET /public/club` | any | The club the key belongs to and the key's scopes. |
| `GET /public/club/events` | `events:read` | All the club's events except drafts, members-only and unlisted included. |
| `GET /public/club/events/:id/registrations` | `registrations:read` | Registrations for one of the club's events: status, check-in time, team, form answers and the attendee's name, email, roll number and department. |
| `GET /public/club/members` | `members:read` | The roster: name, role, position, department, batch. |

A key without the scope a route needs gets `403`. A missing, wrong or revoked
key gets `401`. Registrations carry personal data; give that scope only to tools
your club controls, and keep keys out of browser code and public repositories.

## Webhooks

A lead adds a webhook URL under *Club settings → Developers* and chooses which
events it receives. Mesh shows the signing secret once.

| Event | Sent when | `data` |
| --- | --- | --- |
| `event.published` | One of the club's events goes live | `event`: id, title, times, place, price, visibility, url |
| `registration.created` | Someone registers for one of the club's events | `registration` (id, status, answers, team), `event` (id, title), `attendee` (name, email, roll number) |
| `recruitment.application` | Someone applies in a recruitment round | `application` (id, status, answers), `round` (id, title), `applicant` (name, email, roll number) |
| `ping` | A lead presses *Send a ping* | `message` |

Co-hosted events go to the host club's webhooks.

Each delivery is a `POST` with a JSON body:

```json
{
  "id": "6c1f…",
  "type": "registration.created",
  "created_at": "2026-10-14T09:00:00.000Z",
  "data": { ... }
}
```

and these headers:

| Header | Value |
| --- | --- |
| `X-Mesh-Event` | The event type |
| `X-Mesh-Delivery` | The delivery id; the same across retries, so you can ignore repeats |
| `X-Mesh-Timestamp` | Unix seconds when this attempt was sent |
| `X-Mesh-Signature` | `t=<timestamp>,v1=<hex HMAC-SHA256 of "<timestamp>.<raw body>" with your secret>` |

**Check every delivery.** Recompute the signature over the raw request body
(before parsing it), compare in constant time, and reject timestamps more than
five minutes old:

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

function verifyMesh(rawBody, signatureHeader, secret) {
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(signatureHeader ?? '');
  if (!match) return false;
  const [, t, v1] = match;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
  return timingSafeEqual(expected, Buffer.from(v1, 'hex'));
}
```

```python
import hashlib, hmac, re, time

def verify_mesh(raw_body: bytes, signature_header: str, secret: str) -> bool:
    m = re.fullmatch(r"t=(\d+),v1=([0-9a-f]{64})", signature_header or "")
    if not m or abs(time.time() - int(m[1])) > 300:
        return False
    expected = hmac.new(secret.encode(), f"{m[1]}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, m[2])
```

Answer with any `2xx` status within ten seconds; do slow work after replying.
Anything else (an error status, a timeout, a redirect) counts as a failure and
is retried up to five more times, waiting 10 s, 20 s, 40 s, 80 s and 160 s. After
20 deliveries in a row fail completely, Mesh pauses the webhook and tells the
club's leads; turn it back on once the receiver is fixed. The *Delivery log*
shows the last 30 attempts.

Webhook URLs must be public `https://` addresses; Mesh refuses addresses that
resolve to private or internal networks. For local development only, a
self-hoster can set `WEBHOOKS_ALLOW_PRIVATE=true` to allow `http://localhost`
receivers.
