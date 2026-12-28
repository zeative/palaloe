#!/bin/sh
# Puts a new version of Palaloe in place when its owner asks for one in the app.
#
# It runs beside the others (compose.yaml and deploy/dokploy, profile "updates") and is
# the only one that may talk to Docker. Every 15 seconds it asks the API whether there
# is something to do. When there is: the new images, a copy of the database, and the
# old ones back if the new do not start.
set -u
# Every customer is in a copy of the database.
umask 077
API=http://palaloe-api:8000/updates/updater
# What the services are called where it was installed.
API_SERVICE=${API_SERVICE:-api}
PARTS="$API_SERVICE ${WEB_SERVICE:-web} ${PROXY_SERVICE:-proxy}"
DB_SERVICE=${DB_SERVICE:-db}
KEPT=/backups/version
TOKEN=$(printf 'palaloe-updater:%s' "$POSTGRES_PASSWORD" | sha256sum | cut -d' ' -f1)

log() { echo "$(date -u +%FT%TZ) $*"; }

report() { # state [problem]
  wget -q -T 10 -O /dev/null --header "Authorization: Bearer $TOKEN" \
    --header 'Content-Type: application/json' \
    --post-data "{\"state\":\"$1\"${2:+,\"problem\":\"$2\"}}" "$API" 2>/dev/null
}

give_up() { log "$1"; report "${2:-failed}" "$1"; }

# --- Where it was installed -------------------------------------------------------

mine() { docker inspect -f "$1" "$(hostname)"; }
label() { mine "{{index .Config.Labels \"com.docker.compose.project$1\"}}"; }

SELF=$(mine '{{.Image}}') && PROJECT=$(label "") && FOLDER=$(label .working_dir) &&
  FILES=$(label .config_files) && ENV_FILES=$(label .environment_file) || exit 1

# With the files it was started with, read where they are on the server. They are not
# mounted here for good: a panel clones them again for every deploy, and this one would
# be left with the folder from before.
compose() { # version, arguments
  version=$1
  shift
  set -- "$SELF" docker compose --project-directory "$FOLDER" "$@"
  IFS='
'
  for folder in $(
    { echo "$FOLDER"; echo "$FILES,$ENV_FILES" | tr , '\n' | sed -n 's|/[^/]*$||p'; } | sort -u
  ); do
    set -- --mount "type=bind,src=$folder,dst=$folder,readonly" "$@"
  done
  unset IFS
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
    -e PALALOE_VERSION="$version" -e COMPOSE_PROJECT_NAME="$PROJECT" \
    -e COMPOSE_FILE="$FILES" -e COMPOSE_PATH_SEPARATOR=, \
    -e COMPOSE_ENV_FILES="$ENV_FILES" "$@" </dev/null
}

container() { # service
  docker ps -aq --filter "label=com.docker.compose.project=$PROJECT" \
    --filter "label=com.docker.compose.service=$1" \
    --filter label=com.docker.compose.oneoff=False | head -n 1
}
image() { # service
  docker inspect -f '{{.Config.Image}}' "$(container "$1")"
}

# --- A new version ----------------------------------------------------------------

backup() { # version
  mkdir -p /backups
  file=/backups/before-$1-$(date -u +%Y%m%d-%H%M).sql.gz
  set -o pipefail
  docker exec "$(container "$DB_SERVICE")" pg_dump -U palaloe palaloe </dev/null |
    gzip >"$file.part"
  done=$?
  set +o pipefail
  [ $done -eq 0 ] || { rm -f "$file.part"; return 1; }
  mv "$file.part" "$file"
  # The last five are kept.
  ls -1t /backups/before-*.sql.gz | tail -n +6 | while read -r old; do rm -f "$old"; done
}

start() { # version
  # shellcheck disable=SC2086
  compose "$1" up -d --no-build --no-deps --wait --wait-timeout 300 $PARTS
}

fetch() { # version
  for part in $PARTS; do
    now=$(image "$part")
    docker pull -q "${now%:*}:$1" </dev/null >/dev/null || return 1
  done
}

update() { # version
  log "Updating to $1"
  report running
  compose "$1" config -q ||
    { give_up "The files it was installed with are not at $FOLDER any more"; return; }
  fetch "$1" || { give_up "Version $1 could not be downloaded" missing; return; }
  backup "$1" || { give_up "The database could not be copied first"; return; }

  for part in $PARTS; do
    now=$(image "$part")
    docker tag "$(docker inspect -f '{{.Image}}' "$(container "$part")")" "${now%:*}:previous"
  done
  if start "$1"; then
    # So that "docker compose up -d" by hand starts this one too.
    for part in $PARTS; do
      now=$(image "$part")
      docker tag "$now" "${now%:*}:latest"
    done
    echo "$1" >$KEPT
    log "Running $1"
  else
    log "$1 did not start: back to the one before"
    start previous
    give_up "Version $1 did not start. The one before is back"
  fi
}

# A panel starts what its own file says, and that is the version from before: once
# someone deploys there again, the one that was put in place here comes back. Two
# minutes later, so the panel is done with it.
seen="" times=0
keep() {
  [ -f $KEPT ] || return
  now=$(image "$API_SERVICE" 2>/dev/null) || return
  now=${now##*:} want=$(cat $KEPT)
  case $now in "$want" | *[!0-9.]*) return ;; esac
  if [ "$(printf '%s\n%s\n' "$now" "$want" | sort -V | tail -n 1)" = "$now" ]; then
    echo "$now" >$KEPT
    return
  fi
  id=$(container "$API_SERVICE")
  [ "$id" = "$seen" ] || { seen=$id times=0; }
  times=$((times + 1))
  [ $times -ge 8 ] || return
  log "$now was started again: back to $want"
  start "$want" || { log "$want did not start"; rm -f $KEPT; start "$now"; }
}

# Without them there is nothing it can do, and the app does not offer it.
until compose latest config -q; do
  log "The files it was installed with are not at $FOLDER"
  sleep 300
done
log "Waiting for something to do"
while true; do
  wanted=$(wget -q -T 10 -O - --header "Authorization: Bearer $TOKEN" "$API" 2>/dev/null |
    sed -n 's/.*"version":"\([0-9]*\.[0-9]*\.[0-9]*\)".*/\1/p')
  if [ -n "$wanted" ]; then update "$wanted"; else keep; fi
  sleep 15
done
