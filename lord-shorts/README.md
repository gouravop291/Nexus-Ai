# lord-shorts

Automated YouTube Shorts pipeline: **generate** a punchy script (trending /
mythology / meme / mix) → **render** a 1080×1920 `.mp4` with synced captions
and TTS narration → **upload** to YouTube (privacy + scheduled publish),
with de-duplication across runs via `data/history.json`.

Works on **Termux/Android** and desktop (Linux/macOS).

```
lord-shorts/
├── main.py                 # single CLI entry point
├── config/
│   ├── config.py           # .env loading + validated defaults
│   └── history.py          # data/history.json (topics + uploads)
├── generators/script_gen.py  # LLM script + metadata generator
├── renderer/video_maker.py   # Pillow+ffmpeg vertical Shorts renderer
├── uploader/youtube_uploader.py  # OAuth2 + Data API v3 scheduled upload
├── scheduler/
│   ├── run_job.sh          # cron/termux-safe wrapper
│   └── install_cron.sh     # installs the daily cron line
├── output/               # rendered .mp4 files
├── data/                 # history.json, scripts/, tmp/, pipeline.log
├── .env.example          # copy to .env and fill in
└── requirements.txt
```

## 1. Setup

### Termux (Android)

```bash
pkg update
pkg install python ffmpeg
pkg install python-cryptography        # native build of `cryptography`
pip install -r requirements.txt
# optional, faster moviepy engine:
pkg install python-numpy
pip install imageio imageio-ffmpeg moviepy
```

ffmpeg (libx264 + aac) ships with `pkg install ffmpeg` and is what the
renderer actually uses — `moviepy` is an optional alternate engine, not a
hard dependency.

### Desktop

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
# ffmpeg must be on PATH:  apt/brew install ffmpeg
```

### `.env`

```bash
cp .env.example .env
```

Fill in at minimum:

| Variable | What |
|---|---|
| `FREELLM_API_KEY` | Bearer token for your LLM endpoint |
| `FREELLM_API_URL` | Base of an OpenAI-compatible API (`…/v1`); `/chat/completions` is appended |
| `FREELLM_MODEL` | Model id (defaults to `gpt-4o-mini` if empty) |
| `YOUTUBE_CLIENT_SECRET_FILE` | Path to `client_secret_*.json` |
| `YOUTUBE_TOKEN_FILE` | Where the OAuth token is persisted (`token.json`) |
| `DEFAULT_PRIVACY` | `private`/`unlisted`/`public` (default `unlisted`) |
| `SCHEDULE_HOUR` / `SCHEDULE_MINUTE` / `TZ` | daily-run defaults |

## 2. Google Cloud YouTube credentials

1. [Google Cloud Console](https://console.cloud.google.com) → create/select a project.
2. **APIs & Services → Enable** the *YouTube Data API v3*.
3. **OAuth consent screen**: External, add yourself as a test user.
4. **Credentials → Create OAuth client ID → Desktop app** → download the JSON.
5. Save it in the project root as `client_secret.json` (or point
   `YOUTUBE_CLIENT_SECRET_FILE` at it). `token.json` is created on first run.

> The first upload opens a local browser flow
> (`http://localhost:<port>/oauth2redirect`). On a headless device, complete
> the consent page on any machine and copy the redirect URL's access token
> into a `token.json` of the form produced by `google.oauth2.credentials`
> (or run the flow interactively once from a desktop that shares the same
> client secret).

## 3. Test locally (no API key needed)

```bash
# Generate an offline sample script, no API calls:
python generators/script_gen.py --mode meme --sample

# Render that script to a real .mp4 (gTTS narration, or silent fallback
# if there's no network):
python renderer/video_maker.py data/scripts/<the-sample>.json --export-downloads

# Full offline pipeline, including a validated upload dry-run:
python main.py --mode mix --sample --dry-run
```

## 4. Daily runs

```bash
# One-off:
./scheduler/run_job.sh --mode mix --count 3

# With upload (unlisted, scheduled for 18:00 IST):
./scheduler/run_job.sh --mode mythology --upload \
    --privacy unlisted --publish-at 2026-12-09T18:00:00+05:30

# Install as a daily cron job (desktop):
./scheduler/install_cron.sh 18 0
```

On Termux, run `pkg install cronie` and start `cronies &` (add to a
Termux:Boot plugin), or invoke `scheduler/run_job.sh` from Termux:Boot /
tasker-style scheduler.

## 5. CLI reference

`main.py` (orchestrator):

```
--mode {trending,mythology,meme,mix}   content flavour (default mix)
--topic "..."                          seed topic/prompt
--count N                              generate+render N items
--upload                               upload after rendering
--privacy {private,unlisted,public}    upload privacy (default from .env)
--publish-at <ISO-8601>                schedule a private publish
--dry-run                              validate upload w/o calling the API
--export-downloads                     copy mp4 to EXPORT_DIR
--sample                               offline sample scripts, no LLM
--engine {ffmpeg,moviepy}              renderer backend
--bgm path                             music bed under narration
--keep-temp                            keep intermediate frames/audio
```

`generators/script_gen.py`: `--mode --topic --sample --json-only --save`
`uploader/youtube_uploader.py`: `video --title --description --tags
--privacy --publish-at --dry-run`
`renderer/video_maker.py`: `script.json --out --bgm --keep-temp --engine
--export-downloads`

## Notes

- Every generation records its topic in `data/history.json`; the generator
  is asked to avoid topics from the last ~100 runs. Uploads are recorded
  with `videoId`, watch URL, privacy, and publish time.
- Temp frames/audio live in `data/tmp/<script-id>/` and are deleted after a
  successful render unless `--keep-temp`.
- `.gitignore` excludes `.env`, client secrets, tokens, rendered media, and
  temp artifacts.
- The renderer keeps text within safe margins (top 240px, bottom 460px,
  right 190px) so YouTube Shorts UI never covers the captions.
