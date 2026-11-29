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

```bash
git fetch origin sprint/alpha
git checkout sprint/alpha && git pull --ff-only

cp deploy/env.example .env.deploy      # only the first time; never commit it
docker compose up -d --build
docker compose logs -f api
```

`--build` rebuilds the API and the web images from the current source. The
database volume is not touched by a rebuild, and the schema is migrated by the
API container on start.

To check the result:

```bash
curl http://43.161.221.140/api/v1/health
curl -H "Authorization: Bearer <token>" \
  "http://43.161.221.140/api/v1/planner/timetable?date=2026-11-29"
```

## What is not deployed

- The prototype HTML under `prototype/` is a static artefact of the
  pre-sprint phase and is not part of the stack.
- The mock transport of the student app is not deployed either: the web image
  is built with `VITE_USE_MOCK=false`.
