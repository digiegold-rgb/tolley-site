import json
import unittest
from unittest.mock import patch
import worker
from test_api_safety import ApiSafetyTests, Session, Response

class MemberSafety(ApiSafetyTests):
    def test_member_requires_explicit_resource(self):
        url = "https://api.mlsgrid.com/v2/Member"
        session = Session()
        with self.assertRaisesRegex(RuntimeError, "Unexpected pagination URL"):
            worker.fetch(self.db, session, url)
        self.assertEqual(session.calls, [])
        worker.fetch(self.db, session, url, resource="Member")
        self.assertEqual(len(session.calls), 1)
        self.assertEqual(self.db.execute("SELECT count(*) FROM usage").fetchone()[0], 1)

    def test_member_rejects_cross_resource_pagination(self):
        body=json.dumps({"value": [], "@odata.nextLink":worker.ENDPOINT}).encode()
        with self.assertRaisesRegex(RuntimeError, "Invalid or repeating pagination"):
            worker.fetch(self.db, Session([Response(body=body)]), "https://api.mlsgrid.com/v2/Member", resource="Member")

    def test_member_obeys_existing_hold(self):
        worker.pause_api("fixture hold")
        session=Session()
        with self.assertRaisesRegex(RuntimeError, "persistently paused"):
            worker.fetch(self.db, session, "https://api.mlsgrid.com/v2/Member", resource="Member")
        self.assertEqual(session.calls, [])

    def test_member_obeys_website_authorization(self):
        session=Session()
        with patch.object(worker, "before_request", side_effect=RuntimeError("fixture stop")):
            with self.assertRaisesRegex(RuntimeError, "fixture stop"):
                worker.fetch(self.db, session, "https://api.mlsgrid.com/v2/Member", resource="Member")
        self.assertEqual(session.calls, [])

    def test_member_rejects_other_hosts_and_resources(self):
        for url in ["https://evil.com/v2/Member", "https://api.mlsgrid.com/v2/Property", "http://api.mlsgrid.com/v2/Member"]:
            self.assertFalse(worker.valid_url(url, "Member"))
        self.assertTrue(worker.valid_url("https://api.mlsgrid.com/v2/Office", "Office"))
