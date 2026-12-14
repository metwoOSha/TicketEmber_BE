# Architecture

Database schema: [ERD.md](./ERD.md) (generated from the Prisma schema).

## Services

```mermaid
flowchart LR
    browser[Browser<br/>site and admin] --> next[Next.js on Vercel<br/>pages, cookies, BFF]
    next --> api[NestJS API on Render<br/>REST, auth, admin]
    api --> pg[(Postgres<br/>Neon)]
    api --> redis[(Redis<br/>Render Key Value)]
    redis -- BullMQ jobs --> workers[BullMQ processors<br/>order expiry, emails,<br/>TMDB sync, schedule]
    workers --> pg
    workers --> brevo[Brevo HTTP API<br/>tickets with QR]
    api --> fakepay[FakePay<br/>checkout and refunds]
    fakepay -- signed webhook --> api
    api --> tmdb[TMDB API]
```

- The API never waits for timers or email: it puts a job into Redis and answers.
- The processors run in the same Nest process as the API.

## Order lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING: POST /orders, seats FREE to HELD
    PENDING --> PENDING: payment declined, can retry
    PENDING --> PAID: FakePay webhook, seats SOLD, tickets issued, email queued
    PENDING --> EXPIRED: BullMQ delayed job after 15 min, seats FREE
    PENDING --> CANCELLED: user cancels, seats FREE
    PAID --> CANCELLED: admin refund, payment REFUNDED, seats FREE
    EXPIRED --> [*]
    CANCELLED --> [*]
    PAID --> [*]
```

## Seat status in a screening

```mermaid
stateDiagram-v2
    [*] --> FREE: screening created, seats copied from the hall
    FREE --> HELD: order created, heldUntil = now + 15 min
    HELD --> SOLD: order paid
    HELD --> FREE: order expired or cancelled
    SOLD --> FREE: refund
```
