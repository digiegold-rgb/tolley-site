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

if __name__ == "__main__":
    unittest.main()
