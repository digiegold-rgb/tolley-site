import unittest
from unittest.mock import patch
import mailbox as adapter
class FakeInbox:
    def __enter__(self): return self
    def __exit__(self,*args): pass
    def login(self,*args): pass
    def select(self,name,readonly):
        assert readonly
        return 'OK',[]
    def uid(self,command,*args):
        if command=='search':return 'OK',[b'1' if 'FROM' in args else b'']
        assert 'BODY.PEEK' in args[-1]
        return 'OK',[(b'header',b'From: Buyer <buyer@example.invalid>\r\nDate: Thu, 03 Dec 2026 12:00:00 +0000\r\nMessage-ID: <reply-test>\r\nContent-Type: text/plain\r\n\r\nPlease call me.')]
class MailboxTest(unittest.TestCase):
    def test_readonly_matching_reply_and_heartbeat(self):
        calls=[]
        def api(method,payload=None):
            if method=='GET':return {'recipients':[{'email':'buyer@example.invalid','since':'2026-12-02T00:00:00Z'}]}
            calls.append(payload);return {}
        with patch.dict(adapter.os.environ,{'EMAIL_SERVER_HOST':'smtp.gmail.com','EMAIL_SERVER_USER':'test','EMAIL_SERVER_PASSWORD':'test'}),patch.object(adapter,'api',api),patch.object(adapter.imaplib,'IMAP4_SSL',return_value=FakeInbox()):adapter.main()
        self.assertEqual(calls,[{'email':'buyer@example.invalid','event':'reply','messageId':'<reply-test>','receivedAt':'2026-12-03T12:00:00Z','text':'Please call me.'},{'event':'scan_complete'}])
    def test_failed_scan_does_not_refresh_health(self):
        calls=[]
        def api(method,payload=None):
            if method=='GET':return {'recipients':[]}
            calls.append(payload)
        with patch.dict(adapter.os.environ,{'EMAIL_SERVER_HOST':'smtp.gmail.com'}),patch.object(adapter,'api',api),patch.object(adapter.imaplib,'IMAP4_SSL',side_effect=RuntimeError('offline')):
            with self.assertRaises(RuntimeError):adapter.main()
        self.assertEqual(calls,[])
if __name__=='__main__':unittest.main()
