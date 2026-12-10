import os
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from quickgen_routes import register_generate_store

PNG = b"\x89PNG\r\n\x1a\n" + bytes(32)
MP4 = b"\x00\x00\x00\x18ftypisom" + bytes(32)


class StorageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        app = FastAPI()
        def auth(request):
            if request.headers.get("x-api-key") != "test":
                raise HTTPException(401)
        register_generate_store(app, auth, self.root)
        self.client = TestClient(app)
        self.headers = {"x-api-key": "test", "content-type": "video/mp4"}

    def tearDown(self):
        self.temp.cleanup()

    def test_mp4_larger_than_old_limit_roundtrip(self):
        body = MP4 + bytes(26 * 1024 * 1024)
        response = self.client.put("/generate-jobs/test/0", content=body, headers=self.headers)
        self.assertEqual(response.status_code, 200)
        result = self.client.get("/generate-jobs/test/0", headers=self.headers)
        self.assertEqual(result.headers["content-type"], "video/mp4")
        self.assertEqual(result.content, body)

    def test_auth_invalid_media_and_atomic_replacement(self):
        self.assertEqual(self.client.put("/generate-jobs/test/0", content=MP4).status_code, 401)
        self.client.put("/generate-jobs/test/0", content=MP4, headers=self.headers)
        self.assertEqual(self.client.put("/generate-jobs/test/0", content=b"bad", headers=self.headers).status_code, 415)
        self.assertEqual((self.root / "test/0.mp4").read_bytes(), MP4)
        self.assertFalse(list(self.root.glob("**/.upload-*")))
        self.assertEqual(self.client.put("/generate-jobs/test/8", content=MP4, headers=self.headers).status_code, 400)

    def test_oversized_and_low_disk_uploads_preserve_existing_file(self):
        self.client.put("/generate-jobs/test/0", content=MP4, headers=self.headers)
        with patch("quickgen_routes.MAX_BYTES", 32):
            self.assertEqual(self.client.put("/generate-jobs/test/0", content=MP4, headers=self.headers).status_code, 413)
        with patch("quickgen_routes.DISK_RESERVE_BYTES", 10**18):
            self.assertEqual(self.client.put("/generate-jobs/test/0", content=MP4, headers=self.headers).status_code, 507)
        self.assertEqual((self.root / "test/0.mp4").read_bytes(), MP4)
        self.assertFalse(list(self.root.glob("**/.upload-*")))

    def test_legacy_video_saved_as_png_and_png(self):
        folder = self.root / "legacy"
        folder.mkdir()
        (folder / "0.png").write_bytes(MP4)
        self.assertEqual(self.client.get("/generate-jobs/legacy/0", headers=self.headers).headers["content-type"], "video/mp4")
        self.assertEqual(self.client.put("/generate-jobs/test/1", content=PNG, headers={**self.headers, "content-type": "image/png"}).status_code, 200)

    def test_delete_erases_one_output_and_is_idempotent(self):
        png = {**self.headers, "content-type": "image/png"}
        self.assertEqual(self.client.put("/generate-jobs/del/0", content=PNG, headers=png).status_code, 200)
        self.assertEqual(self.client.put("/generate-jobs/del/1", content=PNG, headers=png).status_code, 200)
        self.assertEqual(self.client.delete("/generate-jobs/del/0").status_code, 401)
        self.assertEqual(self.client.delete("/generate-jobs/del/0", headers=self.headers).status_code, 200)
        self.assertFalse((self.root / "del" / "0.png").exists())
        self.assertTrue((self.root / "del" / "1.png").exists())
        self.assertEqual(self.client.delete("/generate-jobs/del/0", headers=self.headers).status_code, 404)
        self.assertEqual(self.client.delete("/generate-jobs/del/1", headers=self.headers).status_code, 200)
        self.assertFalse((self.root / "del").exists())
        self.assertEqual(self.client.delete("/generate-jobs/bad.id/0", headers=self.headers).status_code, 400)
        self.assertEqual(self.client.delete("/generate-jobs/del/9", headers=self.headers).status_code, 400)


class FullEraseTests(unittest.TestCase):
    """Whole-job erase against a scratch tree that mimics the Spark layout. Never touches real paths."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir="/tmp")
        base = Path(self.temp.name)
        self.root = base / "store"
        self.ltx = base / "ltx25-jobs"
        self.comfy_in = base / "comfy-input"
        self.comfy_out = base / "comfy-output"
        self.outside = base / "outside"
        for d in (self.root, self.ltx, self.comfy_in, self.comfy_out, self.outside):
            d.mkdir()
        app = FastAPI()
        def auth(request):
            if request.headers.get("x-api-key") != "test":
                raise HTTPException(401)
        cleanup = {"job_dirs": [self.ltx], "comfy_dirs": [self.comfy_in, self.comfy_out]}
        register_generate_store(app, auth, self.root, cleanup)
        self.client = TestClient(app)
        self.h = {"x-api-key": "test"}
        self.job = "ltx0123456789abcdef"
        self.other = "ltx0123456789abcdee"

    def tearDown(self):
        self.temp.cleanup()

    def populate(self, job):
        folder = self.root / job
        folder.mkdir()
        (folder / "0.mp4").write_bytes(MP4)
        (folder / "1.png").write_bytes(PNG)
        (folder / ".upload-abc123").write_bytes(b"partial")
        (folder / "._stray.png").write_bytes(b"x")
        (folder / "notes.txt").write_bytes(b"stray")
        work = self.ltx / job
        work.mkdir()
        for name in ("input.json", "source.png", "raw.mp4", "output.mp4", "result.json", "render.log"):
            (work / name).write_bytes(b"w")
        (self.comfy_in / f"generate-{job}.png").write_bytes(b"i")
        (self.comfy_out / f"generate-{job}_00001.mp4").write_bytes(b"o")
        (self.comfy_out / f"generate-{job}_00001-audio.mp4").write_bytes(b"o")

    def tree(self):
        return sorted(str(p.relative_to(self.temp.name)) for p in Path(self.temp.name).rglob("*"))

    def test_erases_everything_for_job_and_nothing_else(self):
        self.populate(self.job)
        self.populate(self.other)
        # Names that merely look similar must survive.
        (self.comfy_out / f"generate-{self.job}x_00001.mp4").write_bytes(b"keep")
        (self.comfy_out / f"generate-{self.job}_extra_00001.mp4").write_bytes(b"keep")
        (self.comfy_out / "channel-real_00001_.png").write_bytes(b"keep")
        (self.root / "refs").mkdir()
        (self.root / "refs" / "a.png").write_bytes(PNG)
        before_other = [t for t in self.tree() if self.other in t]
        res = self.client.delete(f"/generate-jobs/{self.job}", headers=self.h)
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["store_folder"])
        self.assertEqual(body["working_dirs"], [str(self.ltx)])
        self.assertEqual(body["comfy_files"], 3)
        self.assertEqual(body["files"], 5 + 6 + 3)
        self.assertFalse((self.root / self.job).exists())
        self.assertFalse((self.ltx / self.job).exists())
        self.assertEqual([t for t in self.tree() if self.job in t and self.other not in t and "x_" not in t and "_extra_" not in t], [])
        self.assertTrue((self.comfy_out / f"generate-{self.job}x_00001.mp4").exists())
        self.assertTrue((self.comfy_out / f"generate-{self.job}_extra_00001.mp4").exists())
        self.assertTrue((self.comfy_out / "channel-real_00001_.png").exists())
        self.assertTrue((self.root / "refs" / "a.png").exists())
        self.assertEqual([t for t in self.tree() if self.other in t], before_other)

    def test_idempotent_and_auth(self):
        self.assertEqual(self.client.delete(f"/generate-jobs/{self.job}").status_code, 401)
        res = self.client.delete(f"/generate-jobs/{self.job}", headers=self.h)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["files"], 0)
        self.assertFalse(res.json()["store_folder"])

    def test_invalid_and_reserved_ids(self):
        (self.root / "refs").mkdir()
        (self.root / "refs" / "a.png").write_bytes(PNG)
        for bad in ("refs", "bad.id", "x" * 81, "a%20b"):
            self.assertEqual(self.client.delete(f"/generate-jobs/{bad}", headers=self.h).status_code, 400, bad)
        self.assertEqual(self.client.delete("/generate-jobs/refs/0", headers=self.h).status_code, 400)
        self.assertTrue((self.root / "refs" / "a.png").exists())

    def test_symlinks_are_never_followed(self):
        self.populate(self.job)
        (self.outside / "precious.txt").write_bytes(b"keep")
        os.symlink(self.outside, self.root / self.job / "linkdir")
        os.symlink(self.outside / "precious.txt", self.root / self.job / "2.png")
        os.symlink(self.outside / "precious.txt", self.comfy_in / f"generate-{self.job}.webp")
        res = self.client.delete(f"/generate-jobs/{self.job}", headers=self.h)
        self.assertEqual(res.status_code, 200)
        self.assertTrue((self.outside / "precious.txt").exists())
        self.assertFalse((self.root / self.job).exists())
        self.assertTrue((self.comfy_in / f"generate-{self.job}.webp").is_symlink())  # skipped, not followed

    def test_symlinked_job_folder_is_refused(self):
        os.symlink(self.outside, self.root / self.job)
        (self.outside / "precious.txt").write_bytes(b"keep")
        self.assertEqual(self.client.delete(f"/generate-jobs/{self.job}", headers=self.h).status_code, 400)
        self.assertTrue((self.outside / "precious.txt").exists())
        os.unlink(self.root / self.job)
        os.symlink(self.outside, self.ltx / self.job)
        self.assertEqual(self.client.delete(f"/generate-jobs/{self.job}", headers=self.h).status_code, 400)
        self.assertTrue((self.outside / "precious.txt").exists())

    def test_default_cleanup_only_for_live_root(self):
        import quickgen_routes
        calls = []
        real = quickgen_routes.live_cleanup
        quickgen_routes.live_cleanup = lambda: calls.append(1) or {"job_dirs": [], "comfy_dirs": []}
        try:
            register_generate_store(FastAPI(), lambda r: None, self.root)
            self.assertEqual(calls, [])
            register_generate_store(FastAPI(), lambda r: None, quickgen_routes.LIVE_ROOT)
            self.assertEqual(calls, [1])
        finally:
            quickgen_routes.live_cleanup = real

    def test_per_output_delete_leaves_other_outputs_and_strays(self):
        self.populate(self.job)
        res = self.client.delete(f"/generate-jobs/{self.job}/1", headers=self.h)
        self.assertEqual(res.status_code, 200)
        folder = self.root / self.job
        self.assertFalse((folder / "1.png").exists())
        self.assertTrue((folder / "0.mp4").exists())
        self.assertTrue((folder / ".upload-abc123").exists())
        self.assertTrue((self.ltx / self.job / "output.mp4").exists())


if __name__ == "__main__":
    unittest.main()
