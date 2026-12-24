import unittest
from datetime import datetime, timezone

from backend.insta_trace import (
    _clean_archive_url,
    _parse_timestamp,
    normalize_target,
    select_commoncrawl_collections,
)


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

    def test_commoncrawl_indexes_are_selected_by_date_window(self):
        since = datetime(2024, 1, 1, tzinfo=timezone.utc)
        until = datetime(2024, 3, 1, tzinfo=timezone.utc)
        collections = [
            {
                "id": "CC-MAIN-2024-10",
                "from": "2024-02-01T00:00:00Z",
                "to": "2024-02-15T00:00:00Z",
                "cdx-api": "https://index.commoncrawl.org/CC-MAIN-2024-10-index",
            },
            {
                "id": "CC-MAIN-2023-50",
                "from": "2023-12-01T00:00:00Z",
                "to": "2023-12-15T00:00:00Z",
                "cdx-api": "https://index.commoncrawl.org/CC-MAIN-2023-50-index",
            },
            {
                "id": "CC-MAIN-2024-10-EVIL",
                "from": "2024-02-01T00:00:00Z",
                "to": "2024-02-15T00:00:00Z",
                "cdx-api": "https://evil.example/cdx",
            },
        ]
        selected = select_commoncrawl_collections(collections, since, until)
        self.assertEqual([item["id"] for item in selected], ["CC-MAIN-2024-10"])



if __name__ == "__main__":
    unittest.main()
