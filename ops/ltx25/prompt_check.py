"""Count the pinned Gemma tokenizer's tokens without loading model weights."""
import json
import struct
from pathlib import Path
from tokenizers import Tokenizer


def prompt_tokens(prompt, models):
    pack = models / 'text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors'
    with pack.open('rb') as stream:
        size = struct.unpack('<Q', stream.read(8))[0]
        header = json.loads(stream.read(size))
        start, end = header['tokenizer_json']['data_offsets']
        stream.seek(8 + size + start)
        tokenizer = Tokenizer.from_buffer(stream.read(end-start))
    tokenizer.no_truncation()
    tokenizer.no_padding()
    ids = tokenizer.encode(prompt.strip()).ids
    bos = tokenizer.token_to_id('<bos>')
    return len(ids) + (0 if ids and ids[0] == bos else 1)


def validate_prompt(prompt, models):
    count = prompt_tokens(prompt, models)
    if count > 1024:
        raise ValueError(f'Prompt has {count} model tokens; the limit is 1024. Shorten the description so its ending is not discarded. Aim for 4–8 focused sentences.')
    return count


if __name__ == '__main__':
    import sys
    count = validate_prompt(sys.stdin.read(), Path.home() / 'ltx25-models')
    print(json.dumps({'tokens': count, 'limit': 1024}))
