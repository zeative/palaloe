# Third-party programs

Palaloe's API image carries two programs of others next to its own code. They run as
separate processes.

| Program | What for | Licence | Source |
|---|---|---|---|
| [GOWA](https://github.com/aldinokemal/go-whatsapp-web-multidevice) 10.9.0, with [whatsmeow](https://github.com/tulir/whatsmeow) and [meowcaller](https://github.com/purpshell/meowcaller) inside | Numbers linked by QR code, and their calls | MIT, © Aldino Kemal; meowcaller MIT, © Rajeh Taher; whatsmeow is MPL-2.0 | built from the commits in `apps/api/engine/build.sh`, with the files next to it; `meowcaller/patches` are fixes by Wellington Fonseca |
| [FFmpeg](https://ffmpeg.org) 8.1.4 | The picture a video shows before it plays, and the wave of a voice message | LGPL-2.1-or-later | built from the release and with the options in the `Dockerfile` |

Icons, fonts and libraries are credited in the [README](README.md) and in their own
packages.
