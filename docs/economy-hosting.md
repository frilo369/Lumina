# Hosted Lumina economy proxy

This optional Cloudflare Workers and KV deployment serves the same read-only
`/v1/leagues` and `/v1/prices?league=…&category=…` endpoints as Lumina's local
Node proxy. The desktop does not need a rebuild: paste the verified HTTPS
origin into **Settings → Market & Data**, select **Save source**, then **Test connection**.

- An hourly sweep checks the current league and its 24 documented categories;
  the second published league is checked every other hour. Other leagues
  do not fall back to a different league's data. The first sweep populates
  categories incrementally. Every scheduled minute handles at most one
  upstream request, and idle minutes send none.
- Desktop traffic reads saved responses and does not create upstream
  requests. Conditional checks honor ETags and keep the original observation
  timestamp; rate-limit backoff applies across categories. Previously saved
  prices are marked stale only where provider policy allows it, otherwise
  the app receives an unavailable response and can use its own saved data.
- A normal full UTC day schedules up to 888 writes. This fits the 1,000 daily
  KV writes for an otherwise unused Free allowance. A read uses one KV lookup.
  Users hitting the endpoint still count toward Worker requests even when the
  data is unchanged. The same Cloudflare account may have other usage.
- No user credentials, trade actions, gameplay input, or undocumented
  poe.ninja routes are used. This repository does not contain a live deployment.

## Deploy and verify

1. Use an authorized Cloudflare account that stays on Workers Free.
   Create a KV namespace for the proxy, and copy
   `services/wrangler.economy.example.toml` to a working config beside it.
   Replace both `SET_` placeholders with the namespace ID and a public project
   contact URL. No secrets should be written into that file.
2. Apply the config with Wrangler after confirming the account, worker name,
   and public endpoint. Do not overwrite an existing worker of the same name.
   The supported upstream is [poe.ninja's public API](https://poe.ninja/docs/api).
3. Verify the scheduled trigger, the public HTTPS `/v1/leagues` endpoint, and
   `/v1/prices` for both Currency and Ritual in the current league. Check the
   observation and last-check timestamps, then test Omen of Light in Chaos
   from Lumina. Repeat after a full refresh cycle and inspect the provider
   status and Worker/KV usage. If the provider disallows stale responses,
   expect unavailable periods after that response expires; do not loosen the
   provider cache rules to hide them.
4. Local, no-deployment test:
   `node --test services/economy-proxy.test.mjs services/economy-worker.test.mjs`.
