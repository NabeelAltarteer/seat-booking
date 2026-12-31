# Design

One event, 500 seats. Two API instances behind nginx, two workers, PostgreSQL and Redis.
PostgreSQL holds all the state that matters. Redis only counts hold requests for the rate limit.

## 1. How double booking is prevented

**One column owns a seat.** Each row in `seats` has one `hold_id`. The status is not stored, it follows from it:

| `hold_id` | Status |
|---|---|
| null | free |
| points to a confirmed hold | booked |
| points to my active hold | mine |
| anything else | held |

**A row lock decides who gets it.** Creating a hold is one transaction:

1. `SELECT ... FROM seats ... ORDER BY id FOR UPDATE` locks the requested seats.
2. If any `hold_id` is not null, answer 409 and change nothing (all or nothing).
3. Insert the hold and set `hold_id` on the seats.

A second request for the same seat, on any API instance, waits at step 1 and then sees that the seat is taken.
The lock is essential. The column alone cannot store two owners, but without the lock two requests could both
read "free", and the second would overwrite the first. With the lock removed on purpose, the load script found
17 double-booked seats.

**Confirm against expiry.** Confirm, cancel and the worker all lock the hold row first, so one goes first and the
others see its result. Confirm reads the clock *after* it has the lock, with `clock_timestamp()`. `now()` would
return the start of the transaction, and a confirm that waited for the lock could succeed too late.

**One lock order.** Everybody locks in the same order: idempotency key, hold, seats by id, waitlist. This prevents
deadlocks, with one rare exception: two workers that offer seats to the same two users, in two sections, in opposite
order. PostgreSQL then stops one of them after a second, and that worker tries again. No data is lost.

**Crashes.** A worker expires the hold, frees the seats and creates the offers in one transaction. If it dies,
everything rolls back and the hold is still overdue, so the next check by any worker finds it again.

**Why this approach**
- The rule is in the database, so it holds for any number of API instances and workers.
- There is no second lock system (such as Redis locks) that can expire early or disagree with the data.
- `UPDATE ... WHERE hold_id IS NULL` would also be safe for one seat. For several seats it can lock them in any
  order and deadlock, and it does not directly tell the user which seats were taken.
- The cost: requests for the same seat wait for each other. The transactions are short, so this is acceptable here.

## 2. 50,000 seats, 200,000 people at the same moment

**What breaks first: reading the seat map, not booking.** Each open page asks for the full map and for `/me` every
second. That is 400,000 requests per second. On a developer laptop, the API answered about 900 full maps per second
*with 500 seats*. A map with 50,000 seats is 100 times larger, more than 3 MB before compression, so 200,000 of them
per second is more than 600 GB per second. The API processes and the database connections (20 per instance) would be used up by reads, and holds and
confirms would then wait behind them.

**The fix, in this order**
1. **A waiting room** in front of the site. People get a place in a queue and enter at the rate the system can
   serve. This limits every other problem, and it is fair to users.
2. **One shared seat map.** Free, held and booked are the same for everybody. Only "mine" is personal, and `/me`
   already has it. One process writes a snapshot per section every second, and a CDN serves it. The database then
   does one read per section per second, for any number of viewers. The page loads only the section on screen.
3. **Separate database connections for reads and bookings**, so slow reads cannot block a confirm.

**What breaks next**
- **Popular seats.** Hundreds of requests wait for the same row, each using a connection. Fix: `FOR UPDATE NOWAIT`,
  so they fail at once with "not free", and a "best available seats" option that spreads people out.
- **The workers.** Many holds end about 10 minutes after the start, all together. Each release locks a whole
  section, and with thousands of seats per section that also blocks new holds there. Fix: smaller sections, more
  workers (`SKIP LOCKED` already allows this), and locking only the free seats that are needed.

The booking writes themselves are small: at 1 to 6 seats per hold, 50,000 seats is about 8,000 to 50,000
bookings in total. One PostgreSQL server should handle that once the reads are moved away. This scale was not tested.

## 3. What to monitor and alert on

The limits are starting points, to adjust with real traffic.

| Signal | Alert when | Why |
|---|---|---|
| Seats with more than one booking (the SQL in the load script, every minute) | above 0, wake somebody up | The one thing that must never happen |
| Age of the oldest overdue or `release_pending` hold | above 10 s | Workers are down or too slow; seats are stuck |
| Confirm: error rate (5xx) and p95 time | above 1%, or above 1 s | People lose seats they already have |
| Hold requests answered with 503 | any for 1 minute | Redis is down, nobody can hold |
| Requests waiting for a database connection | above 0 for 30 s | The first sign of overload |
| Lock waits and deadlocks in PostgreSQL | waits above 1 s, any deadlock | Popular seats, or a mistake in the lock order |
| Holds that become bookings | graph, sudden drop | Finds problems the technical signals miss |

## 4. Considered and rejected: a BullMQ job for each hold

The idea: when a hold is created, add a delayed job to Redis that runs after 10 minutes and releases the seats.

It would remove the check every 500 ms. It was rejected because the hold is in PostgreSQL and the
job is in Redis, and they cannot be saved in one transaction. If the API crashes between the two, or Redis loses
data, the hold has no job and its seats stay blocked forever. The usual repair is a regular check of the database
for overdue holds. But that check is already a complete solution, so the queue would only add a second one.

Now the hold row itself is the job. The price is a small indexed query from each worker every 500 ms, and seats that
come back up to about half a second late. Confirm checks the time itself, so this delay never allows a late booking.
