import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from backend.game_lab import _provider_headers, _stream_progress


class GameLabProgressTests(unittest.TestCase):
    def test_stream_progress_tracks_received_source_characters(self):
        self.assertEqual(_stream_progress(0), 18)
        self.assertEqual(_stream_progress(300), 19)
        self.assertEqual(_stream_progress(1500), 23)

    def test_stream_progress_is_bounded_and_monotonic(self):
        samples = [_stream_progress(value) for value in (0, 300, 900, 3000, 9000, 20400, 50000)]
        self.assertEqual(samples, sorted(samples))
        self.assertEqual(samples[-2], 86)
        self.assertEqual(samples[-1], 86)
        self.assertTrue(all(18 <= value <= 86 for value in samples))


class GameLabProviderAuthorizationTests(unittest.TestCase):
    def test_sends_server_key_and_only_the_delux_session_cookie(self):
        with patch.dict(
            os.environ,
            {
                "GAME_AI_API_KEY": "test-server-provider-key",
                "GAME_AI_AUTH_MODE": "session-cookie",
            },
            clear=True,
        ):
            headers = _provider_headers("test-session-token")

        self.assertEqual(headers["Authorization"], "Bearer test-server-provider-key")
        self.assertEqual(headers["Cookie"], "dht_session=test-session-token")
        self.assertNotIn("password", headers)
        self.assertNotIn("Set-Cookie", headers)

    def test_requires_session_cookie_for_first_party_game_worker(self):
        with patch.dict(os.environ, {"GAME_AI_API_KEY": "test-server-provider-key"}, clear=True):
            with self.assertRaises(HTTPException) as error:
                _provider_headers()
        self.assertEqual(error.exception.status_code, 401)

    def test_requires_server_side_key_even_when_session_cookie_is_present(self):
        with patch.dict(os.environ, {"GAME_AI_AUTH_MODE": "session-cookie"}, clear=True):
            with self.assertRaises(HTTPException) as error:
                _provider_headers("test-session-token")
        self.assertEqual(error.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
