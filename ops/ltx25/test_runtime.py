import unittest
from pathlib import Path
from runtime import command


class RuntimeTests(unittest.TestCase):
    def test_prompt_is_a_literal_argument(self):
        prompt = 'a bird; $(touch /tmp/never-run)'
        cmd = command(Path('/runtime'), Path('/models'), prompt=prompt, output=Path('/out.mp4'))
        self.assertEqual(cmd[cmd.index('--prompt') + 1], prompt)
        self.assertIn('--duration-head-path', cmd)

    def test_portrait_and_smoke(self):
        cmd = command(Path('/runtime'), Path('/models'), prompt='a bird', output=Path('/out.mp4'), aspect='9:16', smoke=True)
        self.assertEqual(cmd[cmd.index('--width') + 1], '512')
        self.assertEqual(cmd[cmd.index('--height') + 1], '768')
        self.assertEqual(cmd[cmd.index('--num-frames') + 1], '9')

    def test_resolution_and_frame_count(self):
        for resolution, dims in [('720p', ('1280','768')), ('1080p', ('1920','1088')), ('4k', ('3840','2176')), ('4k-upscaled', ('1920','1088'))]:
            cmd = command(Path('/r'), Path('/m'), prompt='test', output=Path('/o'), resolution=resolution, seconds=10)
            self.assertEqual((cmd[cmd.index('--width')+1],cmd[cmd.index('--height')+1]),dims)
            self.assertEqual(cmd[cmd.index('--num-frames')+1], '241')

    def test_seed_reaches_the_pipeline(self):
        default = command(Path('/r'), Path('/m'), prompt='test', output=Path('/o.mp4'))
        self.assertEqual(default[default.index('--seed') + 1], '42')
        for seed in (0, 2147483647):
            cmd = command(Path('/r'), Path('/m'), prompt='test', output=Path('/o.mp4'), seed=seed)
            self.assertEqual(cmd[cmd.index('--seed') + 1], str(seed))

    def test_reject_unsupported_settings(self):
        for override in ({'aspect': '1:1'}, {'seed': -1}, {'prompt': ''}, {'resolution': '8k'}, {'seconds': 11}):
            with self.assertRaises(ValueError):
                command(Path('/r'), Path('/m'), **({'prompt': 'test', 'output': Path('/o')} | override))

    def test_addons_off_matches_the_stock_command(self):
        base = command(Path('/runtime'), Path('/models'), prompt='a bird', output=Path('/out.mp4'))
        off = command(Path('/runtime'), Path('/models'), prompt='a bird', output=Path('/out.mp4'), addons='off')
        self.assertEqual(base, off)
        self.assertNotIn('--lora', base)
        encoder = base[base.index('--text-encoder-path') + 1]
        self.assertTrue(encoder.endswith('gemma4-12b-with-proj-ltx-2.5-bf16.safetensors'))
        self.assertNotIn('heretic', encoder)

    def test_addon_arguments(self):
        encoder = Path('/verified/gemma4-12b-heretic-with-proj-ltx-2.5-bf16.safetensors')
        lora = Path('/verified/nsfw-helper-multi-concept-experimental-ltx-2.3.safetensors')
        both = command(Path('/r'), Path('/m'), prompt='test', output=Path('/o.mp4'), image=Path('/src.png'),
                       addons='both', encoder_path=encoder, lora_path=lora)
        self.assertEqual(both.count('--text-encoder-path'), 1)
        self.assertEqual(both[both.index('--text-encoder-path') + 1], str(encoder.resolve()))
        self.assertEqual(both[both.index('--lora') + 1], str(lora))
        self.assertEqual(both[both.index('--lora') + 2], '1.0')
        self.assertEqual(both[both.index('--image') + 1], '/src.png')
        encoder_only = command(Path('/r'), Path('/m'), prompt='test', output=Path('/o.mp4'), addons='encoder', encoder_path=encoder)
        self.assertNotIn('--lora', encoder_only)
        self.assertEqual(encoder_only[encoder_only.index('--text-encoder-path') + 1], str(encoder.resolve()))
        lora_only = command(Path('/r'), Path('/m'), prompt='test', output=Path('/o.mp4'), addons='lora', lora_path=lora)
        self.assertTrue(lora_only[lora_only.index('--text-encoder-path') + 1].endswith('gemma4-12b-with-proj-ltx-2.5-bf16.safetensors'))
        self.assertEqual(lora_only[lora_only.index('--lora') + 2], '1.0')
        stock = Path('/m/text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors')
        for kwargs in (
            {'addons': 'both'},
            {'addons': 'encoder'},
            {'addons': 'lora'},
            {'addons': 'experimental'},
            {'addons': 'both', 'encoder_path': stock, 'lora_path': lora},
            {'addons': 'off', 'lora_path': lora},
        ):
            with self.assertRaises(ValueError):
                command(Path('/r'), Path('/m'), prompt='test', output=Path('/o.mp4'), **kwargs)

    def test_card_uses_verified_addons_or_fails(self):
        import hashlib
        import tempfile
        from runtime import ADDON_FILES, job_arguments, resolve_addons
        folder = Path('/jobs/abc')
        card = {'prompt': 'boat', 'aspect': '16:9', 'seed': 7, 'resolution': '720p', 'seconds': 5}
        stock = job_arguments(Path('/r'), Path('/m'), folder, card, root=Path('/missing-addons'))
        self.assertEqual(stock[stock.index('--seed') + 1], '7')
        self.assertNotIn('--lora', stock)
        self.assertTrue(stock[stock.index('--text-encoder-path') + 1].endswith('gemma4-12b-with-proj-ltx-2.5-bf16.safetensors'))
        with self.assertRaises(RuntimeError) as missing:
            job_arguments(Path('/r'), Path('/m'), folder, {**card, 'addons': 'both'}, root=Path('/missing-addons'), receipt_dir=Path('/tmp'))
        self.assertIn('stock', str(missing.exception).lower())
        self.assertEqual(resolve_addons('off', root=Path('/missing-addons')), (None, None))
        payload = b'pinned-addon-bytes'
        digest = hashlib.sha256(payload).hexdigest()
        originals = {kind: ADDON_FILES[kind]['sha256'] for kind in ADDON_FILES}
        for kind in ADDON_FILES:
            ADDON_FILES[kind]['sha256'] = digest
        try:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp) / 'addons'
                for kind in ('encoder', 'lora'):
                    path = root / ADDON_FILES[kind]['relative']
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(payload)
                receipts = Path(tmp) / 'receipts'
                both = job_arguments(Path('/r'), Path('/m'), folder, {**card, 'addons': 'both', 'source_image_url': 'still'}, root=root, receipt_dir=receipts)
                self.assertTrue(both[both.index('--text-encoder-path') + 1].endswith(ADDON_FILES['encoder']['relative']))
                self.assertTrue(both[both.index('--lora') + 1].endswith(ADDON_FILES['lora']['relative']))
                self.assertEqual(both[both.index('--lora') + 2], '1.0')
                self.assertIn('--image', both)
                lora_path = root / ADDON_FILES['lora']['relative']
                lora_path.write_bytes(b'tampered-addon-bytes')
                with self.assertRaises(RuntimeError) as tampered:
                    job_arguments(Path('/r'), Path('/m'), folder, {**card, 'addons': 'lora'}, root=root, receipt_dir=receipts)
                self.assertIn('checksum', str(tampered.exception).lower())
        finally:
            for kind, sha in originals.items():
                ADDON_FILES[kind]['sha256'] = sha


if __name__ == '__main__':
    unittest.main()
