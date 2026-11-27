# Activity database

Everything the Reel Factory does is copied into one database: reels, every status change, every step of every pass,
every job (with when, where and why it failed), every Claude run (turns, tokens, cost, the full prompt), every
ElevenLabs call, every prompt sent, the topic bank, Style Clone looks, the work queue, daily reports, and each version
of `settings.json` and brand facts. API keys are **never** stored in it (they stay in `.env.local`).

The dashboard writes it every 2 minutes (and on **Usage & logs → Database → Sync now**). The factory's own files stay
the master copy, so if the database can't be reached nothing is lost: the next sync catches up.

## Where it lives

| `DATABASE_URL` | Database |
|---|---|
| empty (default) | SQLite file `factory/data/factory.db` on this computer. Nothing to install. |
| `postgres://user:password@host:5432/reelfactory?sslmode=require` | PostgreSQL, e.g. on a VPS. |

Set it on the dashboard's **API keys** page (**Database address**), or as `DATABASE_URL=` in `.env.local`. It applies
on the next sync; no restart needed. The tables are created automatically.

## PostgreSQL on an Ubuntu VPS

```bash
sudo apt update && sudo apt install -y postgresql
sudo -u postgres psql -c "CREATE USER reelfactory WITH PASSWORD 'choose-a-long-password';"
sudo -u postgres psql -c "CREATE DATABASE reelfactory OWNER reelfactory;"
```

**If the factory runs on the same VPS** (a client install): use
`DATABASE_URL=postgres://reelfactory:PASSWORD@127.0.0.1:5432/reelfactory`. Nothing is opened to the internet.

**If the factory runs on a laptop and the database is on the VPS**, the safest way is an SSH tunnel (the database
stays closed to the internet):

```bash
ssh -N -L 5433:127.0.0.1:5432 root@YOUR_VPS_IP
```

then `DATABASE_URL=postgres://reelfactory:PASSWORD@127.0.0.1:5433/reelfactory`.

Opening port 5432 to the internet instead works too, but only with SSL (`?sslmode=require`), a strong password, and the
firewall limited to your own IP address (`pg_hba.conf` + `ufw allow from YOUR_IP to any port 5432`).

## Tables

| Table | What it holds |
|---|---|
| `reels` | Every reel: topic, recipe, status, length, script, voice text, caption, files |
| `reel_status_history` | Each status change of each reel, with time and note |
| `reel_steps` | Each step of each factory pass (script, check, voice, timing, mix, stills, render, export) |
| `jobs` | Every job (Claude run, final render, reel steps, Style Clone): when, status, failed step, error, plain-English cause |
| `claude_runs` | Every Claude Code run: trigger, turns, tools, tokens, cost, outcome, full prompt |
| `api_calls` | Every call to ElevenLabs (voice, word timing, credit check) and Claude |
| `prompts` | Every prompt sent, full text (voice text to ElevenLabs; briefs and run instructions to Claude) |
| `topics` | Topic bank, with which topics were used and when |
| `styles` | Style Clone looks |
| `queue` | Requests in the work queue |
| `reports` | Daily reports |
| `config_history` | Each version of `settings.json` and brand facts |
| `sync_runs` | Each sync: when, rows written, errors |

Each row also has `row_hash`, used to write only what changed. Times are ISO text (UTC).

## Example queries

```sql
-- failures this week, newest first, with the cause
SELECT started_at, kind, what, failed_step, cause FROM jobs
WHERE status IN ('failed','interrupted','stopped') AND started_at >= '2026-11-20' ORDER BY started_at DESC;

-- calls per service per day
SELECT substr(at, 1, 10) AS day, service, count(*) AS calls, sum(chars) AS chars FROM api_calls GROUP BY 1, 2 ORDER BY 1 DESC;

-- Claude usage
SELECT count(*) AS runs, sum(turns) AS turns, sum(tokens_out) AS tokens_out, sum(cost_usd) AS value_usd FROM claude_runs;
```

Open the SQLite file with any SQLite viewer (e.g. DB Browser for SQLite), or PostgreSQL with `psql`, pgAdmin or DBeaver.
