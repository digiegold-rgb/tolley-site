import hashlib
import json
import subprocess
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import briefing_review as gate
import market_briefing as worker
from housing_runtime import save

class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.day = date.today()
        self.state = self.base / "state"
        self.state.mkdir()
        self.out = self.base / "out" / str(self.day) / "market-briefing"
        self.out.mkdir(parents=True)
        self.review = self.state / "briefing-review" / (str(self.day) + ".json")
        self.receipt = self.state / ("briefing-published-" + str(self.day) + ".json")
        self.intent = self.out / "upload-intent.json"

    def run_publish(self):
        with patch.object(worker, "BASE", self.base), patch.object(worker, "STATE", self.state), \
             patch.object(worker, "load_environment"), patch.object(worker, "job_lock"), \
             patch.object(worker.sys, "argv", ["market_briefing", "--publish"]), \
             patch.object(worker.requests, "post", side_effect=AssertionError("Unexpected network request")):
            worker.main()

    def fixture(self, quiet=False):
        month = self.day.strftime("%Y-%m")
        script = {"date": str(self.day), "segments": [{"text": "Local context."}], "sources": [
            {"published": month, "url": "https://www.realtor.com/research/data/"}]}
        save(self.out / "script.json", script)
        save(self.out / "sources.json", {"date": str(self.day), "local": {"as_of": month, "zips": {"64055": {"median_listing_price": 250000}}}})
        save(self.out / "publication.json", {"title": "Local context"})
        (self.out / "segment-0.png").write_bytes(b"synthetic poster")
        wav = self.out / "segment-0-0.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
                        "anullsrc" if quiet else "sine=frequency=440", "-t", "1", str(wav)], check=True)
        video = self.out / "market-briefing.mp4"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=s=64x64",
                        "-i", str(wav), "-t", "1", "-c:v", "libx264", "-c:a", "aac", str(video)], check=True)
        ref = "a"*64
        save(wav.with_suffix(".qa.json"), {"voice":"Jared-C", "backend":"modal", "referenceHash":ref,
             "textHash":hashlib.sha256(b"Local context.").hexdigest(), "audioHash":gate.sha(wav)})
        save(self.out / "render-proof.json", {"voice":"Jared-C","referenceHash":ref,"segments":[["Local context."]],
             "videoHash":gate.sha(video),"scriptHash":gate.sha(self.out / "script.json")})

    def synthetic_review(self):
        save(self.review, {"decision":"publish","reviewer":"Jared Tolley","destinations":["youtube:kchomes","tolley.io/housing"],
             "reviewedAt":datetime.now(timezone.utc).isoformat(),"hashes":gate.artifact_hashes(self.out)})
        self.review.chmod(0o600)

    def test_unapproved_preparation_and_legacy_receipt_do_not_publish(self):
        with self.assertRaises(gate.ReviewError):
            self.run_publish()
        save(self.receipt, {"status":"published","url":"https://youtu.be/abcdefghijk","hubPublished":False})
        old = self.receipt.read_bytes()
        with self.assertRaises(gate.ReviewError):
            self.run_publish()
        self.assertEqual(old, self.receipt.read_bytes())
        self.assertFalse(self.intent.exists())

    def test_unknown_upload_intent_kept(self):
        save(self.intent, {"startedAt":"unknown"})
        with self.assertRaisesRegex(gate.ReviewError, "reconciliation"):
            self.run_publish()
        self.assertEqual(gate.read(self.intent), {"startedAt":"unknown"})

    def test_approved_exact_media_and_script(self):
        self.fixture()
        self.synthetic_review()
        gate.approved_release(self.out, self.review, self.day)
        for name in ("market-briefing.mp4", "script.json", "segment-0.png", "sources.json", "publication.json"):
            p = self.out / name
            previous = p.read_bytes()
            p.write_bytes(previous + b" ")
            with self.assertRaisesRegex(gate.ReviewError, "exact artifacts"):
                gate.approved_release(self.out, self.review, self.day)
            p.write_bytes(previous)
        (self.out / "segment-0-0.wav").write_bytes(b"replaced voice")
        with self.assertRaisesRegex(gate.ReviewError, "narration chunk"):
            gate.approved_release(self.out, self.review, self.day)

    def test_missing_wrong_or_quiet_narration(self):
        self.fixture(quiet=True)
        self.synthetic_review()
        with self.assertRaisesRegex(gate.ReviewError, "silent"):
            gate.approved_release(self.out, self.review, self.day)
        proof = self.out / "segment-0-0.qa.json"
        save(proof, dict(gate.read(proof), backend="elevenlabs"))
        with self.assertRaisesRegex(gate.ReviewError, "narration chunk"):
            gate.approved_release(self.out, self.review, self.day)
        subprocess.run(["ffmpeg","-y","-v","error","-f","lavfi","-i","color=s=64x64","-t","1",str(self.out/"silent.mp4")],check=True)
        with self.assertRaisesRegex(gate.ReviewError, "narration stream"):
            gate.audible_video(self.out / "silent.mp4")

    def test_stale_local_data_rejected_even_on_current_publication_date(self):
        self.fixture()
        script = gate.read(self.out / "script.json")
        packet = gate.read(self.out / "sources.json")
        old = (self.day - timedelta(days=120)).strftime("%Y-%m")
        script["sources"][0]["published"] = packet["local"]["as_of"] = old
        with self.assertRaisesRegex(gate.ReviewError, "stale"):
            gate.source_dates(script, packet, self.day)

    def test_unknown_receipt_rejected_despite_approval(self):
        self.fixture()
        self.synthetic_review()
        save(self.intent, {"hashes":gate.artifact_hashes(self.out)})
        save(self.receipt, {"status":"published", "url":"https://example.invalid/video", "date": str(self.day)})
        old = self.receipt.read_bytes()
        with self.assertRaisesRegex(gate.ReviewError, "ambiguous"):
            self.run_publish()
        self.assertEqual(old, self.receipt.read_bytes())

if __name__ == "__main__":
    unittest.main()
