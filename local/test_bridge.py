import unittest
from bridge import local_base, endpoint_url, sse_deltas

class BridgeTests(unittest.TestCase):
    def test_loopback_only(self):
        self.assertEqual(local_base('http://127.0.0.1:1234/v1'), 'http://127.0.0.1:1234/v1')
        for value in ('http://example.com/v1', 'http://user:pass@localhost/v1', 'file:///tmp/foo'):
            with self.assertRaises(ValueError):
                local_base(value)
    def test_stream_content_only(self):
        raw = [b'data: {"choices":[{"delta":{"reasoning_content":"secret"}}]}\n',
               b'data: {"choices":[{"delta":{"content":"hello"}}]}\n',
               b'data: [DONE]\n']
        self.assertEqual(list(sse_deltas(raw)), ['hello'])
    def test_wss(self):
        self.assertEqual(endpoint_url('https://example.com'), 'wss://example.com/api/local/connect')
        with self.assertRaises(ValueError): endpoint_url('http://example.com')
if __name__ == '__main__':
    unittest.main()
