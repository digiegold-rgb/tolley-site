import sqlite3
import unittest
import requests
from unittest.mock import Mock, patch
from distribute import dispatch, facebook, main, PAGE

class Receipts(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("CREATE TABLE attempts(edition,channel,observed,status,evidence)")
    def test_accepted_and_ambiguous_request_not_repeated(self):
        calls = []
        def send():
            calls.append(1)
            return "receipt"
        def ambiguous():
            calls.append(2)
            raise TimeoutError()
        for _ in range(2):
            self.assertEqual(dispatch(self.db,"website",lambda:send),"accepted")
            self.assertEqual(dispatch(self.db,"youtube",lambda:ambiguous),"unknown")
        self.assertEqual(calls,[1,2])
    def test_definitive_rejection_can_retry_but_server_error_cannot(self):
        for code, status in ((429,"provider_rejected"),(503,"unknown")):
            channel = str(code)
            def reject():
                response = requests.Response()
                response.status_code = code
                raise requests.HTTPError(response=response)
            self.assertEqual(dispatch(self.db,channel,lambda:reject),status)
            after = dispatch(self.db,channel,lambda:lambda:"receipt")
            self.assertEqual(after,"accepted" if code==429 else "unknown")

    def test_preflight_retry(self):
        def missing():
            raise ValueError()
        self.assertEqual(dispatch(self.db,"google",missing),"preflight_failed")
        self.assertEqual(dispatch(self.db,"google",lambda:lambda:"id"),"accepted")


class Destination(unittest.TestCase):
    def test_facebook_requires_owner_page_id_and_permission(self):
        for page_id, tasks, can_send in [("230414410149647",["CREATE_CONTENT"],False),(PAGE,[],False),(PAGE,["CREATE_CONTENT"],True)]:
            response = Mock()
            response.json.return_value = {"data":[{"id":page_id,"tasks":tasks,"name":"Your KC Homes","access_token":"mock"}]}
            with patch("distribute.Path.read_text",return_value="FACEBOOK_USER_ACCESS_TOKEN=mock"), patch("distribute.requests.get",return_value=response), patch("distribute.requests.post") as post:
                if can_send:
                    post.return_value.json.return_value={"id":PAGE+"_123"}
                    self.assertEqual(facebook("test")(),PAGE+"_123")
                    self.assertIn(PAGE,post.call_args.args[0])
                else:
                    with self.assertRaises(ValueError):
                        facebook("test")
                    post.assert_not_called()


class PublicationGate(unittest.TestCase):
    def test_publish_is_rejected_before_fetch_render_or_receipt_access(self):
        with patch("distribute.fetch") as fetch, patch("distribute.render") as render, patch("distribute.dispatch") as dispatch, patch("sys.stderr"):
            with self.assertRaises(SystemExit) as raised:
                main(["--publish","--preview-video","draft.mp4"])
            self.assertEqual(raised.exception.code,2)
            fetch.assert_not_called()
            render.assert_not_called()
            dispatch.assert_not_called()

    def test_local_preview_still_renders(self):
        from distribute import SNAPSHOT
        import json
        from pathlib import Path
        rows=json.loads(SNAPSHOT.read_text())
        with patch("distribute.fetch",side_effect=[rows,[]]), patch("distribute.render") as render, patch("builtins.print"):
            main(["--preview-video","draft.mp4"])
        render.assert_called_once_with(rows,Path("draft.mp4"))
