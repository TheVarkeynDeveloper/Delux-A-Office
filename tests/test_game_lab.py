import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from backend.game_lab import _provider_headers


class GameLabProviderAuthorizationTests(unittest.TestCase):
    def test_uses_server_side_bearer_key_and_never_forwards_session_cookie(self):
        with patch.dict(
            os.environ,
            {
                "GAME_AI_API_KEY": "test-server-provider-key",
                "GAME_AI_AUTH_MODE": "session-cookie",
            },
            clear=True,
        ):
            headers = _provider_headers()

        self.assertEqual(headers["Authorization"], "Bearer test-server-provider-key")
        self.assertNotIn("Cookie", headers)
        self.assertNotIn("cookie", headers)

    def test_requires_server_side_key_even_when_session_cookie_mode_is_configured(self):
        with patch.dict(
            os.environ,
            {"GAME_AI_AUTH_MODE": "session-cookie"},
            clear=True,
        ):
            with self.assertRaises(HTTPException) as error:
                _provider_headers()

        self.assertEqual(error.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
