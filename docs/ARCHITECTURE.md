# Architecture

Database schema: [ERD.md](./ERD.md) (generated from the Prisma schema).

## Services

```mermaid
flowchart LR
    browser[Browser<br/>site and admin] --> next[Next.js on Vercel<br/>pages, cookies, BFF]
    next --> api[NestJS API<br/>REST, auth, TMDB import]
    api --> pg[(Postgres<br/>Neon)]
    api --> redis[(Redis<br/>Upstash)]
    redis -- BullMQ jobs --> worker[Worker<br/>order expiry, emails]
    worker --> pg
    worker --> smtp[Gmail SMTP<br/>tickets with QR]
```

- The API never waits for timers or SMTP: it puts a job into Redis and answers.
- The worker is the same codebase started as a second process.

## Order lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING: POST /orders, seats FREE to HELD
    PENDING --> PENDING: payment declined, can retry
    PENDING --> PAID: POST /orders/:id/pay, seats SOLD, tickets issued, email queued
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
