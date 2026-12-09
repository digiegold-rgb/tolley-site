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

    def test_reject_unsupported_settings(self):
        for override in ({'aspect': '1:1'}, {'seed': -1}, {'prompt': ''}):
            with self.assertRaises(ValueError):
                command(Path('/r'), Path('/m'), **({'prompt': 'test', 'output': Path('/o')} | override))


if __name__ == '__main__':
    unittest.main()
