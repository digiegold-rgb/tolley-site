import sqlite3
import unittest
import requests
from unittest.mock import Mock, patch
from distribute import dispatch, facebook, PAGE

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
