# Narrated market preview

This edition replaces a nine-card silent Census slideshow with one researched question: why did Kansas City's October permit total increase while single-unit authorizations decreased? It uses original federal Building Permits Survey data for the Kansas City MO–KS metro, CBSA 28140, from October 2025 and October 2026. Permits are not completions, available homes, or sales. The graphic compares counts on a common zero-based scale.

The source packet includes original URLs, retrieval dates, file hashes, and monthly/year-to-date rows. The renderer deliberately requires the exact monthly observations used in the authored narration; a revised figure stops this edition rather than silently mismatching spoken and visual numbers. Year-to-date figures cannot substitute for monthly observations.

Run from the repository on Spark:

```sh
python3 -u ops/housing/editorial_brief.py --sources ops/housing/reviews/kc-permits-2026-10/sources.json --out ~/housing-hub/out/2026-12-03/editorial-review
```

The renderer uses the installed Jared-C reference through the existing bounded Modal voice service. Each utterance records script, audio and reference fingerprints, decoded transcript quality and an estimated voice cost. The final 1080p file includes narration, timed script captions, animated data comparisons, brokerage attribution, Jared's headshot and contact information. Caption timing is estimated from each utterance's duration. The final manifest verifies the presence and measured volume of narration and records the finished artifact hashes. This is a locally rendered preview, with no upload capability and no permission to publish inferred from rendering success.

Both legacy publishing timers were disabled on December 3 after Jared rejected their output. Data synchronization and the intelligence health timer remain enabled. The silent renderer refuses publication; the existing daily worker requires approval of exact reviewed artifacts before either destination. No approval has been issued for this preview. A revised publishing policy and channel cleanup can follow the owner's review of the actual voice and visual format.

Validation: `python3 -m unittest discover -s ops/housing -p test_editorial_brief.py`. Full video/source inspection remains necessary; tests do not establish editorial quality or owner acceptance.
