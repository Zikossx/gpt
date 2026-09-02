# tv-playlist

Turn a folder of video files on your computer into an M3U playlist URL that a
TV app (IPTV player, "Add TV Source", VLC, Kodi, etc.) can open over your Wi-Fi.

An M3U file is just a text list of stream URLs. A TV app can't read
`/Users/you/Desktop/...` — that path only exists on your machine — so this
script serves the folder over HTTP and generates a playlist whose entries are
`http://<your-lan-ip>:8080/media/...` URLs.

## Usage

```bash
node tools/tv-playlist.js "/Users/zackalba/Desktop/The Manipulated/The.Manipulated.S01.1080p.WEB" --name "The Manipulated"
```

It prints something like:

```
  Paste this into the TV app's "PlayList URL":
  http://192.168.1.24:8080/playlist.m3u
```

Paste that into the app, give it any nickname, and hit Connect. Leave the
terminal window running while you watch.

### Options

| Flag | Default | Meaning |
| --- | --- | --- |
| `--port`, `-p` | `8080` | Port to listen on. Use another one if 8080 is taken. |
| `--name`, `-n` | folder name | Group/channel name shown in the TV app. |
| `--host` | auto-detected LAN IP | Override the address written into the playlist. |
| `--base`, `-b` | — | Public URL prefix where the files are already hosted. |
| `--write`, `-w` | — | Write the playlist to a file and exit, serving nothing. |

## Hosting the files elsewhere (laptop off)

If the videos live on object storage, a VPS, or a NAS instead of your laptop,
you don't need the server at all — just a playlist pointing at them:

```bash
node tools/tv-playlist.js "/path/to/local/copy" \
  --base "https://pub-xxxx.r2.dev/the-manipulated" \
  --name "The Manipulated" \
  --write playlist.m3u
```

It scans the local copy for names and ordering, writes `playlist.m3u` with
`--base` URLs, and lists the files to upload. Upload them keeping the same
names and folder layout, upload `playlist.m3u` alongside them, then give the
TV app the playlist's URL.

Whatever you host on must support **HTTP Range requests** (object storage and
any normal web server do) or seeking will break. Google Drive and Dropbox
share links do *not* work here — they redirect to HTML interstitials that a
player can't read.

## Notes

- **Same Wi-Fi.** The TV and the computer must be on the same network. The
  computer must stay awake and the script must keep running.
- **macOS firewall.** If the TV can't connect, allow incoming connections for
  Node under System Settings → Network → Firewall → Options.
- **Seeking works.** The server implements HTTP Range requests, so
  fast-forward and scrubbing behave normally.
- **Codec support is the player's problem.** `.mp4` (H.264/AAC) plays almost
  everywhere. `.mkv`, HEVC/x265, and DTS/EAC3 audio depend on the TV app — if
  a file loads but shows no picture or no sound, that's the codec, not the
  playlist. VLC or Kodi on the TV handles far more than most IPTV apps.
- **LAN only.** Nothing here is exposed to the internet, and there's no
  authentication — anyone on your local network can read the served folder.
  Only point it at media you're fine sharing on your own Wi-Fi.
