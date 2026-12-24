import unittest

from backend.insta_trace import _clean_archive_url, _parse_timestamp, normalize_target


class InstaTraceTargetTests(unittest.TestCase):
    def test_username_is_normalized(self):
        username, url = normalize_target("@sample.user_01")
        self.assertEqual(username, "sample.user_01")
        self.assertEqual(url, "https://www.instagram.com/sample.user_01/")

    def test_profile_url_is_normalized(self):
        username, url = normalize_target("https://instagram.com/sample_user/")
        self.assertEqual(username, "sample_user")
        self.assertEqual(url, "https://www.instagram.com/sample_user/")

    def test_external_host_is_rejected(self):
        with self.assertRaises(ValueError):
            normalize_target("https://example.com/sample_user/")

    def test_post_or_nested_path_is_rejected(self):
        with self.assertRaises(ValueError):
            normalize_target("https://www.instagram.com/p/abc123/")

    def test_query_parameters_are_rejected(self):
        with self.assertRaises(ValueError):
            normalize_target("https://www.instagram.com/sample_user/?__a=1")

    def test_archive_url_host_allowlist(self):
        self.assertIsNone(_clean_archive_url("https://evil.example/record", {"arquivo.pt"}))
        self.assertEqual(
            _clean_archive_url("https://arquivo.pt/wayback/20240101000000/https://example.org/", {"arquivo.pt"}),
            "https://arquivo.pt/wayback/20240101000000/https://example.org/",
        )

    def test_capture_timestamp_is_utc(self):
        parsed = _parse_timestamp("20241225091530")
        self.assertEqual(parsed.isoformat(), "2024-12-25T09:15:30+00:00")
        self.assertIsNone(_parse_timestamp("not-a-date"))


if __name__ == "__main__":
    unittest.main()
