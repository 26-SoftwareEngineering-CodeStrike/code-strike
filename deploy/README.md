# Deployment

The CodeStrike student app, the administration console and the FastAPI backend
run as one Docker Compose stack on a single host.

## The live deployment

| Part | Address | What serves it |
| --- | --- | --- |
| Student app (H5) | `http://43.161.221.140/` | nginx, port 80 |
| Administration console | `http://43.161.221.140:8080/` | nginx, port 8080 |
| API | `http://43.161.221.140/api/v1` | FastAPI behind nginx |
| Health | `http://43.161.221.140/api/v1/health` | FastAPI |

The WeChat mini program is **not** served from this host. Version `1.0.0` is
uploaded in the WeChat console as the development version and carries the mock
transport, so it does not talk to this deployment. A mini program build that
talks to this API needs the host registered as a legal domain in the WeChat
console **before** the build, because the base URL is compiled into the bundle.

## The stack

`docker-compose.yml` at the repository root defines four services:

| Service | Image | Role |
| --- | --- | --- |
| `db` | `mysql:8.4` | the database, on the `mysql_data` volume |
| `api` | built from `deploy/Dockerfile.api` | the FastAPI backend |
| `worker` | built from `deploy/Dockerfile.api` | the recruitment deadline worker |
| `web` | built from `deploy/Dockerfile.web` | nginx, serving the two front ends |

The API container runs `alembic upgrade head` on start, so the schema is
migrated before the server accepts traffic. There is one Alembic revision,
`0001`, which creates the whole schema.

## Configuration

The stack reads its configuration from a `.env.deploy` file in the repository
root. `deploy/env.example` is the template. **The file is git ignored and must
never be committed.**

| Variable | Meaning |
| --- | --- |
| `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD` | the database credentials |
| `MYSQL_DATABASE`, `MYSQL_USER` | the database and the application user |
| `ENABLE_DOCS` | `false` keeps the OpenAPI document off a public instance |
| `CORS_ORIGINS` | the origins the API accepts |
| `TOKEN_TTL_SECONDS` | the lifetime of a session token |
| `SEMESTER_START_DATE` | the first day of the semester, `YYYY-MM-DD` |
| `PERIOD_TIMES` | the period timetable, a JSON object of period to start and end time |
| `UVICORN_WORKERS` | the number of API workers |

### The planner timetable

The planner is the one part of the product whose behaviour depends on the
server configuration:

- `SEMESTER_START_DATE` is the Monday-based calendar week that carries the
  first teaching week.
- `PERIOD_TIMES` is a JSON object whose keys are the period numbers and whose
  values are the start and the end time of that period:

```json
{"1": ["08:00", "08:45"], "2": ["08:55", "09:40"]}
```

The client reads both values from `GET /api/v1/planner/timetable`, so the
periods it offers and the teaching week it prefills are always the ones the
server accepts. A period that is not in `PERIOD_TIMES` is refused with
`PLANNER_PERIOD_UNKNOWN`, and a missing or malformed timetable is answered
with `PLANNER_CONFIG_MISSING`.

`PERIOD_TIMES` has to be valid JSON. The settings are read when the process
starts, so a malformed value stops the API from starting rather than producing
a runtime error.

## Deploying a new version

The stack reads its configuration from an environment file. **Docker Compose only
picks up a file named `.env` in the project directory on its own**, so the file has to
be passed with `--env-file` when it is called something else.

```bash
cd /path/to/code-strike

# 1. The environment file. Use the one the running deployment already uses.
ls -l .env .env.deploy 2>/dev/null      # find out which one it is
#    .env.deploy is the name deploy/env.example asks for.
#    Never commit it and never overwrite it with the example.

# 2. The new source.
git fetch origin sprint/alpha
git checkout sprint/alpha
git pull --ff-only
git log --oneline -1                    # note the commit, for a rollback

# 3. Rebuild and roll the services. The database keeps its volume.
docker compose --env-file .env.deploy up -d --build

# 4. Watch the API start. It runs the migrations before it accepts traffic.
docker compose --env-file .env.deploy logs -f api
```

What this does **not** touch:

- the `mysql_data` volume, and with it every user, team, competition and planner row;
- the `MYSQL_*` values in the environment file;
- the `.env.deploy` file itself.

`docker compose down` is not needed at all for a code update — `up -d --build`
recreates the containers that changed and leaves the rest alone. **`docker compose down -v`
must never be used here**: `-v` deletes the named volumes, and with them the whole
database.

### Checking that the right version is deployed

The API and the web image are two different builds, so both are checked.

```bash
# The API answers through the same origin the browser uses.
curl -s http://43.161.221.140/api/v1/health
# {"status":"ok","service":"CodeStrike API","api_version":"v1"}

# The API version. The planner timetable route was added by the hotfix of
# 2026-11-29 and answers 404 before it and 200 after it.
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer <token>" \
  "http://43.161.221.140/api/v1/planner/timetable?date=2026-11-29"
# 200 means the new API is deployed.

# The web version. The name of the bundle changes with every build.
curl -s http://43.161.221.140/ | grep -o 'index-[A-Za-z0-9_-]*\.js'
curl -s http://43.161.221.140:8080/ | grep -o 'index-[A-Za-z0-9_-]*\.js'

# The running images and the commit they were built from.
docker compose --env-file .env.deploy ps
docker compose --env-file .env.deploy images
docker compose --env-file .env.deploy logs --tail 50 api | grep -i alembic
```

The bundle name of the student app was `index-BvyTOCH8.js` before the hotfix of
2026-11-29. A different name after the rebuild means the new web image is served.

### Rolling back

A rollback is a code rollback. The database is **not** rolled back, because the hotfix
of 2026-11-29 added no migration: the schema is still the single revision `0001`, and
the old code runs against it unchanged.

```bash
cd /path/to/code-strike
git log --oneline -3                  # find the commit to go back to
git checkout <the previous commit>
docker compose --env-file .env.deploy up -d --build
curl -s http://43.161.221.140/api/v1/health
```

If the environment file itself was the problem, restore the previous file first and
rebuild:

```bash
cp .env.deploy.bak .env.deploy
docker compose --env-file .env.deploy up -d --build
```

Two rules for a rollback: never `docker compose down -v`, and never
`docker volume rm mysql_data`. The data of the real users is in that volume, and no
code rollback needs it gone.

## What is not deployed

- The prototype HTML under `prototype/` is a static artefact of the
  pre-sprint phase and is not part of the stack.
- The mock transport of the student app is not deployed either: the web image
  is built with `VITE_USE_MOCK=false`.
