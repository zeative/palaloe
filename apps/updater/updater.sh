#!/bin/sh
# Puts a new version of Palaloe in place when its owner asks for one in the app.
#
# It runs beside the others (compose.yaml, profile "updates") and is the only one
# that may talk to Docker. Every 15 seconds it asks the API whether there is
# something to do. When there is: the new images, a copy of the database, and the old
# ones back if the new do not start.
set -u
API=http://palaloe-api:8000/updates/updater
IMAGES=${PALALOE_IMAGES:-ghcr.io/zeative}
PARTS="api web proxy"
TOKEN=$(printf 'palaloe-updater:%s' "$POSTGRES_PASSWORD" | sha256sum | cut -d' ' -f1)

log() { echo "$(date -u +%FT%TZ) $*"; }

report() { # state [problem]
  wget -q -T 10 -O /dev/null --header "Authorization: Bearer $TOKEN" \
    --header 'Content-Type: application/json' \
    --post-data "{\"state\":\"$1\"${2:+,\"problem\":\"$2\"}}" "$API" 2>/dev/null
}

give_up() { log "$1"; report "${2:-failed}" "$1"; }

backup() { # version
  mkdir -p /backups
  file=/backups/before-$1-$(date -u +%Y%m%d-%H%M).sql.gz
  set -o pipefail
  docker compose exec -T db pg_dump -U palaloe palaloe </dev/null | gzip >"$file.part"
  done=$?
  set +o pipefail
  [ $done -eq 0 ] || { rm -f "$file.part"; return 1; }
  mv "$file.part" "$file"
  # The last five are kept.
  ls -1t /backups/before-*.sql.gz | tail -n +6 | while read -r old; do rm -f "$old"; done
}

start() { # version
  # shellcheck disable=SC2086
  PALALOE_VERSION=$1 docker compose up -d --no-build --no-deps \
    --wait --wait-timeout 300 $PARTS </dev/null
}

update() { # version
  log "Updating to $1"
  report running
  # shellcheck disable=SC2086
  PALALOE_VERSION=$1 docker compose pull -q $PARTS </dev/null ||
    { give_up "Version $1 could not be downloaded" missing; return; }
  backup "$1" || { give_up "The database could not be copied first"; return; }

  for part in $PARTS; do
    now=$(docker compose ps -q "$part" </dev/null)
    [ -n "$now" ] && docker tag "$(docker inspect -f '{{.Image}}' "$now")" \
      "$IMAGES/palaloe-$part:previous"
  done
  if start "$1"; then
    # So that "docker compose up -d" by hand starts this one too.
    for part in $PARTS; do
      docker tag "$IMAGES/palaloe-$part:$1" "$IMAGES/palaloe-$part:latest"
    done
    log "Running $1"
  else
    log "$1 did not start: back to the one before"
    start previous
    give_up "Version $1 did not start. The one before is back"
  fi
}

cd /palaloe || exit 1
log "Waiting for something to do"
while true; do
  wanted=$(wget -q -T 10 -O - --header "Authorization: Bearer $TOKEN" "$API" 2>/dev/null |
    sed -n 's/.*"version":"\([0-9]*\.[0-9]*\.[0-9]*\)".*/\1/p')
  [ -n "$wanted" ] && update "$wanted"
  sleep 15
done
