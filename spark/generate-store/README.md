# Generate still store (Spark)

Private disk for `/generate` Modal stills. Vercel never publishes these as
`*.public.blob.vercel-storage.com` URLs.

## Layout

```
/home/jelly/growth-engine/shorts/generate-jobs/{job_id}/{index}.png
/home/jelly/growth-engine/shorts/generate-jobs/{job_id}/{index}.mp4
```

## Run on Spark

```bash
export GENERATE_SPARK_STORE_KEY='same-secret-as-vercel'
export GENERATE_SPARK_STORE_ROOT=/home/jelly/growth-engine/shorts/generate-jobs
export GENERATE_SPARK_STORE_HOST=127.0.0.1
export GENERATE_SPARK_STORE_PORT=8765
python3 /home/jelly/tolley-site/spark/generate-store/server.py
```

Put Caddy / Cloudflare / the existing `quickgen.tolley.io` tunnel in front so
**Vercel can reach it over HTTPS**. Tailscale `100.x` / `.ts.net` is fine on
the LAN; Vercel serverless cannot dial Tailscale unless a public hostname
terminates on Spark.

## Vercel env

| Variable | Notes |
|---|---|
| `GENERATE_SPARK_STORE_URL` | `https://quickgen.tolley.io` or the dedicated tunnel origin (no trailing slash) |
| `GENERATE_SPARK_STORE_KEY` | Same bearer as `GENERATE_SPARK_STORE_KEY` on Spark. May reuse `QUICKGEN_API_KEY` if you mount this app on that host. |

## Routes

- `PUT /generate-jobs/{job_id}/{index}` — raw `image/png` or `video/mp4` body (max 80MB)
- `GET /generate-jobs/{job_id}/{index}` — PNG or MP4 (content-type from the stored file)
- `GET /refs/{relative}` — read-only stills placed on disk at `{root}/refs/…` (no PUT). Lady 2 cinema refs use this. Bearer auth.
- `GET /health` — liveness (no auth)

HQ never hits this host from the browser. `/generate` loads
`GET /api/generate/jobs/:id/image?i=0` after the Jared/admin gate **and** the
library PIN cookie (`GENERATE_LIBRARY_PIN`). Spark itself is still
server-to-server only (`GENERATE_SPARK_STORE_KEY`).
