"""Fetch only the two reviewed federal county housing-unit tables, retaining numeric facts."""
import hashlib
import io
import json
import urllib.request

import openpyxl

STATES = {
    "20": ("Kansas", ["Johnson", "Wyandotte", "Leavenworth", "Miami"]),
    "29": ("Missouri", ["Jackson", "Clay", "Platte", "Cass", "Ray"]),
}
BASE = "https://www2.census.gov/programs-surveys/popest/tables/2020-2025/housing/totals/"

def fetch(state_code):
    state, counties = STATES[state_code]
    url = BASE + f"CO-EST2025-HU-{state_code}.xlsx"
    with urllib.request.urlopen(url, timeout=30) as response:
        if response.geturl() != url:
            raise ValueError("Census table redirected")
        payload = response.read(2_000_001)
    if len(payload) > 2_000_000:
        raise ValueError("Unexpected Census table size")
    workbook = openpyxl.load_workbook(io.BytesIO(payload), read_only=True, data_only=True)
    rows = list(workbook.active.values)
    if rows[1][0] != f"Annual Estimates of Housing Units for Counties in {state}: April 1, 2020 to July 1, 2025" or rows[3][-2:] != (2024, 2025):
        raise ValueError("Unexpected Census table layout")
    facts = []
    for county in counties:
        area = f"{county} County, {state}"
        matches = [row for row in rows if row[0] == "." + area]
        if len(matches) != 1 or not all(type(n) is int and n > 0 for n in matches[0][-2:]):
            raise ValueError("County row missing or invalid")
        previous, current = matches[0][-2:]
        facts.append(dict(area=area, previous=previous, current=current, source=url,
                          sourceSha256=hashlib.sha256(payload).hexdigest()))
    return facts

if __name__ == "__main__":
    print(json.dumps([r for s in STATES for r in fetch(s)], indent=2))
