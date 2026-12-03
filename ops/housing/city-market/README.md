# Monthly city market comparisons

The December 3, 2026 snapshot covers 26 Kansas City metro municipalities in Missouri and Kansas for October 2026. It contains city-level monthly statistics created by Zillow Research, the previous month's observations for comparisons, direct source URLs, retrieval time, publisher modification timestamps, ETags and SHA-256 hashes of the three complete published CSVs. Its city names and states match the website's area registry; Zillow's spelling "Lees Summit" is the same Kansas City metro municipality as Lee's Summit, Missouri. Prices and timing for small areas can be unavailable. The month-end date drives the 90-day stale label even when a file is retrieved again.

The aggregate [Zillow Research Housing Data](https://www.zillow.com/research/data/) page offers CSVs for analysis and defines these metrics. The selected files are the raw, unsmoothed **City** monthly series for all homes (single-family and condo). The asking price represents homes listed for sale, the inventory measure counts listings active at any time in the month, and days to pending measures time from listing to pending status. Trend deltas use the same source series, geography and previous calendar month; no ZIP medians are averaged to estimate a city.

[Zillow Terms of Use §4(C) and §5](https://www.zillow.com/corporate/terms-of-use/) describe the non-personal market-analysis exception for local aggregate data, derivative displays and automated-query restrictions. The public site displays original city comparisons, credits **Data Provided by Zillow Group** on every page with Zillow measures and links to the research library. There is no permission recorded here for automated remote polling or republication of Zillow’s raw files. The importer reads only operator-supplied releases. MLS listing records, the Redfin commercial-use-restricted download, and Realtor.com ZIP figures are separate from this dataset.

## Import a release

Obtain all three monthly **City** CSVs from Zillow Research using an authorized download. Save them together on Spark under `~/.local/share/tolley-housing-market/inbox`, preserving the distributor filenames. The direct source paths are included in [the published snapshot](../../../lib/housing-intelligence/city-market.json).

- `City_mlp_uc_sfrcondo_month.csv` contains median asking prices.
- `City_invt_fs_uc_sfrcondo_month.csv` contains inventory counts.
- `City_med_doz_pending_uc_sfrcondo_month.csv` contains median days to pending.

An optional `.receipt.json` next to each CSV can supply the verified transfer metadata. Replace `.csv` with `.receipt.json` and include the original `url`, full-file `sha256`, and optional HTTP `lastModified` and `etag`. Without transfer receipts, the importer records upstream modification time and ETag as unknown. The verification timestamp records when the collector read the three source files; the reporting period always identifies when the observations were made.

Preview or validate an import without a database:

```sh
python3 ops/housing/city-market/collect.py --input-dir "$HOME/.local/share/tolley-housing-market/inbox" > /tmp/housing-city-market-candidate.json
```

After validating, use the checkout's local database credentials through the provided oneshot on Spark. It runs only when invoked. Review the target database before running it.

```sh
install -m 0644 ops/housing/city-market/housing-city-market.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user start housing-city-market.service
journalctl --user -u housing-city-market.service -n 15 --no-pager
```

The importer writes one public-data-only row in the existing `HousingSparkHealth` table under `city-market-zillow`. It validates geography, aligned monthly periods, source columns, checksums and numeric values before the database transaction. Missing observations remain null. A rejected release leaves the previous snapshot available. The site reads the database snapshot with a 30-minute cache and can fall back to the shipped snapshot during a database outage. No external publisher or video timer is involved.
