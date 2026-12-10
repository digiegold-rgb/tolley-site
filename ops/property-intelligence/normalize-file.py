#!/usr/bin/env python3
"""Stream a licensed CSV or NDJSON export into canonical observations. No network."""
import argparse, csv, json, os

def value_at(row, path):
    value = row
    for key in path.split('.'):
        value = value.get(key) if isinstance(value, dict) else None
    return value

def normalize(row, mapping):
    out = {}
    for target, rule in mapping.items():
        keys = target.split('.')
        if any(k in ('__proto__', 'constructor', 'prototype') for k in keys):
            raise ValueError('Invalid mapping target')
        value = rule.get('value') if 'value' in rule else value_at(row, rule['path'])
        if value == '' and rule.get('emptyIsNull', True): value = None
        kind = rule.get('type')
        if value is not None:
            if kind == 'number': value = float(value)
            elif kind == 'integer':
                number = float(value)
                if not number.is_integer(): raise ValueError('Expected integer')
                value = int(number)
            elif kind == 'boolean':
                if str(value).lower() not in ('true', 'false', '1', '0'): raise ValueError('Expected boolean')
                value = str(value).lower() in ('true', '1')
            elif kind == 'json' and isinstance(value, str): value = json.loads(value)
            elif kind == 'string': value = str(value)
        dest = out
        for key in keys[:-1]: dest = dest.setdefault(key, {})
        dest[keys[-1]] = value
    return out

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', required=True)
    parser.add_argument('--mapping', required=True)
    parser.add_argument('--format', choices=['csv', 'ndjson'], required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    os.umask(0o077)
    with open(args.mapping) as f: mapping = json.load(f)
    count = 0
    with open(args.input, encoding='utf-8-sig', newline='') as src, open(args.output, 'x', encoding='utf-8') as dst:
        rows = csv.DictReader(src) if args.format == 'csv' else (json.loads(line) for line in src if line.strip())
        for row in rows:
            dst.write(json.dumps(normalize(row, mapping), allow_nan=False) + '\n')
            count += 1
    print(json.dumps({'normalized': count}))
if __name__ == '__main__': main()
