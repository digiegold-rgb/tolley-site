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
- `DELETE /generate-jobs/{job_id}/{index}` — erase one output (`{index}.mp4` / `{index}.png`); 404 when nothing was there; other outputs untouched
- `DELETE /generate-jobs/{job_id}` — erase the whole job ("in full"). Always 200 with a report. Removes the store folder (outputs, posters, `.upload-*` temp files, strays), `~/ltx25-jobs/{job_id}/` (LTX working files + logs) and `~/comfyui/{input,output}/generate-{job_id}*` (exact names only). Other jobs are never touched; symlinks are never followed; job ids must match `[A-Za-z0-9_-]{1,80}` and `refs` is reserved.
- `GET /health` — liveness (no auth)

## Installing the delete routes on the live QuickGen service

`quickgen_routes.py` is the live module (`/home/jelly/quickgen/generate_store_routes.py`).
`quickgen_api.py` needs no change: the extra Spark locations are only enabled when the store
root is the live `/home/jelly/growth-engine/shorts/generate-jobs`.
Run `spark/generate-store/install-live.sh` on the Spark (backs up, compiles, installs, restarts
`quickgen-api.service`, smoke-tests), or follow the steps in the script by hand.

HQ never hits this host from the browser. `/generate` loads
`GET /api/generate/jobs/:id/image?i=0` after the Jared/admin gate **and** the
library PIN cookie (`GENERATE_LIBRARY_PIN`). Spark itself is still
server-to-server only (`GENERATE_SPARK_STORE_KEY`).
