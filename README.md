# Seat booking

A small service where people hold seats for an event, confirm them, or wait for seats that are released.
NestJS, PostgreSQL, Redis, Next.js, Tailwind CSS. How it works and why: [DESIGN.md](DESIGN.md).

## Run it

You need Docker. Ports 3000, 8080, 55432 and 56379 must be free.

```sh
docker compose up
```

The first start builds the images and takes a few minutes. It creates the tables and one event with 500 seats.

| | |
|---|---|
| Web page | http://localhost:3000 |
| API, through nginx | http://localhost:8080 |
| API documentation (Swagger) | http://localhost:8080/docs |

This starts two API instances behind nginx, two workers, the web page, PostgreSQL and Redis. To try two users, open
the page in a normal and a private window. `docker compose down -v` stops everything and deletes the data.

## Run the tests and the load script

Both use the running services, so start the app first. You need Node.js 22.12 or newer.

```sh
npm ci
npm test
npm run load
```

The tests use the real PostgreSQL and Redis, with no mocks. Each test creates its own event.

| Required test | File |
|---|---|
| T1: many users want the same seat | [t1-same-seat.test.ts](api/test/t1-same-seat.test.ts) |
| T2: confirm and expiry at the same moment, 50 times | [t2-confirm-expiry-race.test.ts](api/test/t2-confirm-expiry-race.test.ts) |
| T3: a worker crashes, then restarts | [t3-worker-crash.test.ts](api/test/t3-worker-crash.test.ts) |
| T4: rate limit across both API instances | [t4-rate-limit.test.ts](api/test/t4-rate-limit.test.ts) |
| T5: the same request twice | [t5-idempotency.test.ts](api/test/t5-idempotency.test.ts) |

The load script starts 1,000 users within 60 seconds. `npm run load -- 2` starts them all within 2 seconds, which is
much harder. Both results below are from a fresh clone, with everything on one laptop.

```
1000 users start within 60 seconds...

Seats booked:             500 of 500
Double bookings found:    0 (checked in the database)
Failed requests:          3 of 1411
  409 SEAT_UNAVAILABLE: 3
95th percentile response: 14 ms
Total run time:           60.0 s
```

```
1000 users start within 2 seconds...

Seats booked:             500 of 500
Double bookings found:    0 (checked in the database)
Failed requests:          372 of 1830
  409 SEAT_UNAVAILABLE: 372
95th percentile response: 12144 ms
Total run time:           15.6 s
```

Every failed request is the correct answer "somebody else took this seat first". In the 2-second rush the results stay
correct, but the answers are slow: the 95th percentile was between 3 and 12 seconds in four runs.

Double bookings are counted with SQL, from the bookings and the seats each hold was given. The check does not use
`seats.hold_id`, the column that prevents them. With the seat lock removed on purpose, it found 17.

## Checks

`npm run lint`, `npm run format:check` and `npm run typecheck` check the code. GitHub Actions runs them for every
push, together with the tests against the real services and a check for known serious problems in the packages
([ci.yml](.github/workflows/ci.yml)).

Every API response has an `X-Request-Id`. When a request fails with a 500, the API log has an entry with the same id.

## Where each rule is

| Rule | Code |
|---|---|
| R1 one owner per seat, R3 all or nothing | `create` in [holds.service.ts](api/src/holds/holds.service.ts) |
| R2 one active hold per user | unique index in [the schema](api/migrations/1_initial-schema.sql) |
| R4 10 minutes | [insert-hold.ts](api/src/holds/insert-hold.ts) |
| R5 confirm, R6 cancel | `confirm` and `cancel` in [holds.service.ts](api/src/holds/holds.service.ts) |
| R7 waitlist offers, R10 crashes | [release-hold.ts](api/src/release/release-hold.ts), [choose-seats.ts](api/src/release/choose-seats.ts) |
| R8 rate limit | [hold-rate-limiter.ts](api/src/rate-limit/hold-rate-limiter.ts) |
| R9 repeated requests | [idempotency.service.ts](api/src/idempotency/idempotency.service.ts) |

## Live updates: polling

The page asks for the seats and for `/me` once a second, so a change is visible well within the 2-second limit.
WebSockets or server-sent events would be faster, but they need a message channel between the two API instances and
code for lost connections. With polling, any instance can answer, and a page that was offline is correct again after
the next request. The price is many reads, which is also the first thing that breaks at large scale (see
[DESIGN.md](DESIGN.md)).

## Assumptions

**Holds**
- When a hold's time is up it can no longer be confirmed. Until a worker has processed it (about half a second), it
  still blocks its seats, and its user cannot create a new hold.
- After a cancel, the seats are free at once if nobody waits for that section. Otherwise they stay held until a
  worker has offered them, so nobody can take them before the people who are waiting.

**Waitlist**
- Only released seats are offered. Joining when a section still has free seats does not create an offer.
- If the next person already has an active hold, they are skipped but keep their place.
- An offer that expires does not put the person back on the waitlist.
- An entry that already has an offer cannot be left (409 `ALREADY_OFFERED`). Cancel the hold instead.

**Rate limit**
- It is a sliding window: at most 10 hold requests in any 60 seconds. Requests that end in 400 or 409 count too.
- Repeating a request with the same `Idempotency-Key` does not count.
- Without Redis the limit cannot be checked, so new holds answer 503. Everything else keeps working.
- T4 counts a request as accepted when the answer is not 429.
- There is also a limit per network address for all routes, in [nginx.conf](nginx.conf): 600 requests per minute, or
  about 5 open pages. Private addresses are not limited, because the tests and the load script send everything from
  one computer. nginx trusts the address that the web page forwards, so a visitor can send a false one. In
  production, the proxy in front must overwrite `X-Forwarded-For`.

**Repeated requests**
- Errors such as `SEAT_UNAVAILABLE` are saved and repeated for 24 hours too. Use a new key to really try again.
- 429, 5xx and badly formed requests are not saved, so the same key can be used again.

**API**
- `X-User-Id` is trusted, there is no login. Names outside plain ASCII must be percent-encoded, as the page does.
- `unavailable`, the list of taken seats, is inside the `error` object.
- `/me` is not limited to one event. It also returns `serverTime`, so the countdown does not depend on the clock of
  the user's device.
- Error codes added to the ones in the task: `EVENT_NOT_FOUND`, `WAITLIST_ENTRY_NOT_FOUND`, `ALREADY_OFFERED`,
  `TOO_MANY_REQUESTS`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`.

## What was skipped, and why

- **Login:** the task identifies users by a header, so anybody can use any name. This must change before production.
- **HTTPS, and a real database password:** this setup is for local use. Both belong to the deployment. The HSTS
  header is ready, and is sent when a proxy in front reports HTTPS.
- **Pagination:** the seat map needs all its seats, and `/me` only lists what one user has.
- **Automated tests for the page:** the time went into the booking rules. The page was checked by hand in a browser,
  in both languages.
- **A job queue such as BullMQ:** the workers check PostgreSQL instead. [DESIGN.md](DESIGN.md) explains why.
- **Deleting old idempotency keys:** they stop working after 24 hours, but the rows stay in the table.
- **Metrics and alerts:** only described in DESIGN.md. The services have a health check, and errors are in the log.

## With more time

1. One shared seat map that is cached, with only "mine" added per user. This removes the first limit in DESIGN.md.
2. Browser tests for hold, confirm, expiry and an arriving offer.
3. Metrics for the signals in DESIGN.md, starting with double bookings and the oldest overdue hold.
4. A daily job that deletes old idempotency keys.
5. A check of the Arabic texts by a native-speaking editor.

## Where the AI was wrong

The code was written with Claude Code. These are its real mistakes, and how each one was found.

1. **The API crashed at start, although the type check and the build passed.** It used the class `pg.Pool` to inject
   the database connection. TypeScript emitted `Object` as the type, so NestJS found nothing to inject.
   *Found by* starting the real containers and reading the log. *Fix:* an explicit `DATABASE` token.
2. **It said the web packages were installed, but `next` was missing.** It had read only the last lines of the npm
   output. *Found by* the type check and the Docker build. *Fix:* installed again and checked `package.json`. Why the
   first install missed them is not known.
3. **The first T1 could not fail.** All requests hit a database pool with no open connections yet, so they hardly
   overlapped. With the seat lock removed, the test still passed. *Found by* running the tests against a broken copy
   of the API. *Fix:* five rounds. The broken copy then gave one seat to 20 users, and T1 fails.
4. **The first T2 was one-sided.** Confirm won only 3 of 50 races, because network time was ignored.
   *Found by* printing the winners. *Fix:* confirm requests start 0 to 24 ms earlier, and now both sides win often.
5. **The first idempotency draft lost the error responses it had to save.** It threw the error inside the
   transaction, and the rollback would have removed the saved response. *Found by* reading the draft again before
   running it. *Fix:* throw after the commit. A test covers it.
6. **T5 assumed that two requests in a row reach different API instances.** Test files run in parallel and share
   nginx, so this is not always true. *Found by* the test failing. T4 had a similar weakness. *Fix:* both now check
   the instances on requests sent at the same moment.
7. **During a hold, the page still let the user select more seats,** with no button to use them.
   *Found by* using the page in a browser. *Fix:* the map is locked during a hold.
8. **A check of the event time in other time zones checked nothing.** The zone setting never reached the script, so
   each run used the computer's own zone. *Found by* three zones printing the same time. *Fix:* set the zone inside
   the script. Dubai, Tokyo and New York are then correct.
9. **The first check of the limit per address proved nothing.** It started 300 separate `curl` programs, which was too
   slow to reach the limit, so nothing was refused. *Found by* seeing only 200 answers where 429 was expected.
   *Fix:* all requests from one program at once. Then most of them were refused.
