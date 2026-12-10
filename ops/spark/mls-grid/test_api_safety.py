import json
import multiprocessing
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import requests
import worker


class Response:
    def __init__(self, status=200, body=b'{"value": []}'):
        self.status_code = status
        self.body = body
        self.closed = False

    def iter_content(self, chunk_size):
        yield self.body

    def close(self):
        self.closed = True


class Session:
    def __init__(self, results=None):
        self.results = list(results or [Response()])
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append(time.time())
        assert kwargs['allow_redirects'] is False
        assert kwargs['stream'] is True
        result = self.results.pop(0)
        if isinstance(result, Exception):
            raise result
        return result


def concurrent_fetch(state):
    worker.STATE = Path(state)
    db = worker.connect(Path(state) / 'test.sqlite')
    worker.fetch(db, Session(), worker.ENDPOINT)
    db.close()


class ApiSafetyTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.state = Path(self.tmp.name)
        self.patch = patch.object(worker, 'STATE', self.state)
        self.patch.start()
        self.authorization = patch.object(worker, 'before_request', return_value=None)
        self.authorization.start()
        self.db = worker.connect(self.state / 'test.sqlite')

    def tearDown(self):
        self.db.close()
        self.patch.stop()
        self.authorization.stop()
        self.tmp.cleanup()

    def test_pause_blocks_network_and_usage(self):
        worker.pause_api('incident')
        session = Session()
        with self.assertRaisesRegex(RuntimeError, 'persistently paused'):
            worker.fetch(self.db, session, worker.ENDPOINT)
        self.assertEqual(session.calls, [])
        self.assertEqual(self.db.execute('SELECT count(*) FROM usage').fetchone()[0], 0)

    def test_auth_and_rate_failures_latch_across_invocations(self):
        for code in [401, 403, 429]:
            with self.subTest(code=code):
                with self.db:
                    self.db.execute('DELETE FROM usage')
                response = Response(code)
                session = Session([response])
                with self.assertRaisesRegex(RuntimeError, 'persistent API pause set'):
                    worker.fetch(self.db, session, worker.ENDPOINT)
                self.assertTrue(response.closed)
                with self.assertRaisesRegex(RuntimeError, 'persistently paused'):
                    worker.fetch(self.db, session, worker.ENDPOINT)
                self.assertEqual(len(session.calls), 1)
                self.assertEqual(self.db.execute('SELECT bytes FROM usage').fetchone()[0], worker.MAX_RESPONSE_BYTES)
                (self.state / 'API-PAUSED.json').unlink()

    def test_rolling_count_and_byte_budgets_prevent_network(self):
        now = time.time()
        cases = [([(now, 0)] * 3000), ([(now - 4000, 0)] * 20000),
                 [(now, 1_500_000_000 - worker.MAX_RESPONSE_BYTES + 1)],
                 [(now - 4000, 10_000_000_000 - worker.MAX_RESPONSE_BYTES + 1)]]
        for usage in cases:
            with self.subTest(rows=len(usage), bytes=usage[0][1]):
                with self.db:
                    self.db.execute('DELETE FROM usage')
                    self.db.executemany('INSERT INTO usage VALUES (?,?)', usage)
                session = Session()
                with self.assertRaisesRegex(RuntimeError, 'budget reached'):
                    worker.fetch(self.db, session, worker.ENDPOINT)
                self.assertEqual(session.calls, [])

    def test_retry_is_counted_and_paced(self):
        session = Session([requests.ConnectionError('offline test'), Response()])
        worker.fetch(self.db, session, worker.ENDPOINT)
        self.assertEqual(len(session.calls), 2)
        self.assertGreaterEqual(session.calls[1] - session.calls[0], worker.MIN_REQUEST_INTERVAL)
        charges = self.db.execute('SELECT bytes FROM usage ORDER BY at').fetchall()
        self.assertEqual(charges, [(worker.MAX_RESPONSE_BYTES,), (len(b'{"value": []}'),)])

    def test_oversized_download_latches_pause(self):
        response = Response(body=b'12345')
        with patch.object(worker, 'MAX_RESPONSE_BYTES', 4):
            with self.assertRaisesRegex(RuntimeError, 'too large'):
                worker.fetch(self.db, Session([response]), worker.ENDPOINT)
        self.assertTrue(response.closed)
        self.assertTrue((self.state / 'API-PAUSED.json').exists())

    def test_separate_processes_share_pacing(self):
        processes = [multiprocessing.Process(target=concurrent_fetch, args=(str(self.state),)) for _ in range(3)]
        for process in processes:
            process.start()
        for process in processes:
            process.join(10)
            self.assertEqual(process.exitcode, 0)
        times = [r[0] for r in self.db.execute('SELECT at FROM usage ORDER BY at')]
        self.assertEqual(len(times), 3)
        self.assertTrue(all(b - a >= worker.MIN_REQUEST_INTERVAL for a, b in zip(times, times[1:])))

    def test_cost_fields_retained_without_private_fields(self):
        p = dict(ListingKey='fixture', ListingId='HMSFIXTURE', OriginatingSystemName='hmls',
                 ModificationTimestamp='2026-12-10T14:00:00Z', MlgCanView=True,
                 YearBuilt=2000, HMS_TaxTotalAmount='4,200', TaxAnnualAmount=4200,
                 AssociationFee=50, AssociationFeeFrequency='Monthly', Furnished='Unfurnished',
                 LeaseAmountFrequency='Monthly', HMS_LeaseOptions='1 Year Lease', OwnerPhone='private')
        with self.db:
            worker.apply(self.db, [p])
        stored = json.loads(self.db.execute('SELECT payload FROM properties').fetchone()[0])
        for key in ['YearBuilt', 'HMS_TaxTotalAmount', 'AssociationFee', 'Furnished', 'HMS_LeaseOptions']:
            self.assertEqual(stored[key], p[key])
        self.assertNotIn('OwnerPhone', stored)


if __name__ == '__main__':
    unittest.main()
