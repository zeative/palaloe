#!/bin/sh
# Puts Palaloe on this machine, with Docker, in a folder of its own:
#   curl -fsSL https://palaloe.kejaa.id/install.sh | sh
#
# It downloads the finished images, makes up the passwords, starts it, and prints the
# link to create your account. Run again in the same place it brings the newest version
# and leaves everything else as it is. What can be said before "sh":
#   PALALOE_DIR=/srv/palaloe    another folder than ./palaloe
#   PALALOE_VERSION=0.4.0       another version than the newest
#   PALALOE_UPDATER=no          without the button that updates it from the app, whose
#                               container gets to talk to Docker
#   HTTP_PORT=8080              another port than 80 (HTTPS_PORT for 443)
set -eu

DIR=${PALALOE_DIR:-palaloe}
REPO=https://github.com/zeative/palaloe
FILES=https://raw.githubusercontent.com/zeative/palaloe

say() { printf '%s\n' "$*"; }
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
secret() { # bytes, as hex
  od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'
}
# 7 is curl's "connection refused": nobody is there.
is_free() {
  code=0
  curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$1" || code=$?
  [ "$code" = 7 ]
}

# All of it in one function: half a script, from a download that broke off, does nothing.
main() {
  command -v curl >/dev/null || stop "This needs curl."
  command -v docker >/dev/null || stop "Docker is not here yet. Install it, then run this again:
    curl -fsSL https://get.docker.com | sh"
  docker info >/dev/null 2>&1 || stop "Docker does not answer. Start it, or run this as someone who may use it (sudo)."
  docker compose version >/dev/null 2>&1 || stop "This needs Docker Compose 2.24 or newer: https://docs.docker.com/compose/install/"

  VERSION=${PALALOE_VERSION:-$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$REPO/releases/latest" | sed 's#.*/v##')}
  case $VERSION in
    [0-9]*.[0-9]*.[0-9]*) ;;
    *) stop "The newest version could not be found out. Is there internet?" ;;
  esac

  mkdir -p "$DIR"
  cd "$DIR"
  say "Palaloe $VERSION, in $(pwd)"
  for file in compose.yaml compose.server.yaml; do
    curl -fsSL "$FILES/v$VERSION/$file" -o "$file.new" || stop "$file could not be downloaded."
    mv "$file.new" "$file"
  done

  if [ ! -f .env ]; then
    http=${HTTP_PORT:-80}
    https=${HTTPS_PORT:-443}
    if ! is_free "$http"; then
      [ -z "${HTTP_PORT:-}" ] || stop "Something answers on port $http already."
      http=8080
      is_free $http || stop "Ports 80 and 8080 are taken. Choose one: HTTP_PORT=8090 before sh."
      [ -n "${HTTPS_PORT:-}" ] || https=8443
      say "Port 80 is taken by something else, so it is at port $http."
    fi
    umask 077
    {
      echo "# Written by install.sh. Everything else there is to set is in the app;"
      echo "# what else can be here: $REPO/blob/main/.env.example"
      echo "POSTGRES_PASSWORD=$(secret 24)"
      echo "# Locks the keys pasted in the app. Without it, they have to be pasted again."
      echo "SECRETS_KEY=$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
      echo "COMPOSE_FILE=compose.yaml:compose.server.yaml"
      [ "$http" = 80 ] || echo "HTTP_BIND=$http"
      [ "$https" = 443 ] || echo "HTTPS_BIND=$https"
      if [ "${PALALOE_UPDATER:-yes}" != no ]; then
        echo "# The button under Settings, Updates. Its container may talk to Docker."
        echo "COMPOSE_PROFILES=updates"
      fi
    } >.env
    IS_NEW=yes
  fi

  if [ -z "${IS_NEW:-}" ] && [ -n "$(docker compose ps -q db 2>/dev/null </dev/null)" ]; then
    copy=before-$VERSION-$(date +%Y%m%d-%H%M).sql.gz
    say "Copying the database to $copy…"
    # Every customer is in it: for whoever runs this, and nobody else on the server.
    (umask 077 && docker compose exec -T db pg_dump -U palaloe palaloe </dev/null >"$copy.part") ||
      stop "The database could not be copied, so nothing was changed."
    (umask 077 && gzip -c "$copy.part" >"$copy") && rm "$copy.part"
    # Those from before were open to all.
    chmod 600 before-*.sql.gz 2>/dev/null || true
  fi

  say "Downloading…"
  PALALOE_VERSION=$VERSION docker compose pull -q </dev/null || stop "The images could not be downloaded."
  # So that "docker compose up -d" by hand starts this one too, and never builds.
  images=$(sed -n 's/^PALALOE_IMAGES=//p' .env)
  images=${images:-ghcr.io/zeative}
  for part in api web proxy updater; do
    if docker image inspect "$images/palaloe-$part:$VERSION" >/dev/null 2>&1; then
      docker tag "$images/palaloe-$part:$VERSION" "$images/palaloe-$part:latest"
    fi
  done
  say "Starting…"
  PALALOE_VERSION=$VERSION docker compose up -d --no-build --wait --wait-timeout 300 </dev/null >/dev/null 2>&1 ||
    stop "It did not start. What went wrong is in here:
    cd $(pwd) && docker compose logs"

  port=$(sed -n 's/^HTTP_BIND=//p' .env)
  address=$(curl -fs --max-time 5 https://1.1.1.1/cdn-cgi/trace 2>/dev/null | sed -n 's/^ip=//p' || true)
  case $(uname) in Darwin) address=localhost ;; esac
  case $address in *:*) address="[$address]" ;; '') address=localhost ;; esac
  # Bound to one address (HTTP_BIND=127.0.0.1:8080), it is only there.
  case $port in
    *:*) at="http://$port" ;;
    *) at="http://$address${port:+:$port}" ;;
  esac

  say ""
  code=$(docker compose logs api 2>/dev/null </dev/null | sed -n 's/.*setup#code=\([a-z0-9-]*\).*/\1/p' | tail -1)
  if [ -n "${IS_NEW:-}" ] && [ -n "$code" ]; then
    say "It runs. Create your account here:"
    say ""
    say "  $at/setup#code=$code"
  else
    say "It runs, at $at or the domain you gave it."
  fi
  say ""
  say "Its folder is $(pwd). Keep a copy of .env with your back-ups."
}

main
