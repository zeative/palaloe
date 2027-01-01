# The WhatsApp engine

What is behind a number linked by its QR code: [GOWA](https://github.com/aldinokemal/go-whatsapp-web-multidevice)
(MIT), built from its source, with calls by
[meowcaller](https://github.com/purpshell/meowcaller) (MIT) built in.

GOWA itself calls through a worker that is free but closed: a binary nobody can read,
with no license, and the first version of it was obfuscated. An install that people
trust with their customers' calls runs nothing like that, so `gowa/` takes its place.
It is the same interface; everything else of GOWA is as it was released.

- `build.sh` fetches both at one exact commit, puts the files here over them, and
  builds one static program. To move to another version, change the commits there and
  build: whatever no longer fits fails to compile.
- `gowa/` and `meowcaller/` mirror the folders of those repositories.
- `meowcaller/patches/` are pull requests to meowcaller that it has not taken in yet, by
  their number: [83](https://github.com/purpshell/meowcaller/pull/83) and
  [84](https://github.com/purpshell/meowcaller/pull/84), both by Wellington Fonseca. Without
  the second a phone that sends its sound in pieces of 120 ms is not heard at all. Once one is
  taken in, its file goes, and the commit in `build.sh` moves on.

What a phone sends that this cannot play shows up in the API's log as "A call has sound that
cannot be played", with its first byte: what to look for in meowcaller's `mlow/toc.go`.

The Docker image builds it. For development, `bun run whatsapp:install` fetches GOWA as
it was released, in a second and without calls; `bun run whatsapp:build` makes this one
with Docker.
