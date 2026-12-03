# Spark monthly ZIP collector

The patch updates `fetch_realtor_zip` in `~/housing-hub/market_pulse.py`. The original module is archived on Spark under `~/housing-hub/backups/20261130-weekly-daily/market_pulse.py`. The three regression tests use generated CSV fixtures, a controlled UTC clock and temporary cache directories. All network calls in the tests are mocked.

The new collector requires all three requested ZIPs, one reporting month, valid core metrics and a zero quality flag per ZIP. It records retrieval time and the SHA-256 of the complete CSV. A cache hit expires at the next UTC day or after 24 hours. A network failure may return a verified slice for up to 72 hours with its original timestamps. The maximum age of the reporting period is 75 days from the start of the month. The source's automated commercial reuse rights require separate verification.

## Check and install

Run these commands in Bash on the housing Spark. An already-patched file needs only the tests.

```bash
source_patch_dir="$HOME/tolley-housing-intelligence/ops/housing/source-refresh"
cd "$HOME/housing-hub"
if patch --dry-run --silent --force --reverse --fuzz=0 -p1 < "$source_patch_dir/market-pulse-zip-cache.patch"; then
  echo "Collector patch already present"
else
  patch --dry-run --forward --fuzz=0 -p1 < "$source_patch_dir/market-pulse-zip-cache.patch" &&
    patch --forward --fuzz=0 -p1 < "$source_patch_dir/market-pulse-zip-cache.patch" || exit 1
fi
PYTHONPATH="$PWD" python3 -m unittest discover -s "$source_patch_dir" -p test_realtor_zip_cache.py -v
```

The collector runs on the next normal invocation of the housing process. A standalone test run does not start timers or publish content.

## Review evidence

The [Kansas City October permits packet](../reviews/kc-permits-2026-10/sources.json) contains the federal Census monthly and year-to-date source URLs, retrieval metadata, SHA-256 checksums and local values used for the separate editorial review.
