import unittest
from datetime import datetime, timezone

from backend.insta_trace import (
    _clean_archive_url,
    _clean_capture_url,
    _parse_timestamp,
    _record,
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

    def test_malformed_port_is_rejected_without_server_error(self):
        with self.assertRaises(ValueError):
            normalize_target("https://instagram.com:not-a-port/sample_user/")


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

    def test_capture_timestamp_rejects_trailing_data(self):
        self.assertIsNone(_parse_timestamp("20241225091530extra"))

    def test_profile_capture_allows_exact_profile_and_subpages(self):
        target = "https://www.instagram.com/sample_user/"
        self.assertEqual(
            _clean_capture_url("https://www.instagram.com/sample_user/", target),
            "https://www.instagram.com/sample_user/",
        )
        self.assertEqual(
            _clean_capture_url("http://instagram.com/sample_user/archive/", target),
            "https://www.instagram.com/sample_user/archive/",
        )

    def test_profile_capture_rejects_prefix_collision_and_external_host(self):
        target = "https://www.instagram.com/sample_user/"
        self.assertIsNone(
            _clean_capture_url("https://www.instagram.com/sample_user_fake/", target)
        )
        self.assertIsNone(
            _clean_capture_url("https://evil.example/sample_user/", target)
        )

    def test_profile_capture_drops_query_and_fragment(self):
        target = "https://www.instagram.com/sample_user/"
        self.assertEqual(
            _clean_capture_url(
                "https://www.instagram.com/sample_user/?token=private#section", target
            ),
            "https://www.instagram.com/sample_user/",
        )

    def test_profile_capture_rejects_encoded_path_traversal(self):
        target = "https://www.instagram.com/sample_user/"
        self.assertIsNone(
            _clean_capture_url(
                "https://www.instagram.com/sample_user/%2e%2e/another_user/", target
            )
        )

    def test_archive_url_rejects_userinfo_and_nonstandard_port(self):
        self.assertIsNone(
            _clean_archive_url("https://user@arquivo.pt/archive", {"arquivo.pt"})
        )
        self.assertIsNone(
            _clean_archive_url("https://arquivo.pt:444/archive", {"arquivo.pt"})
        )

    def test_record_requires_allowed_target_and_archive_hosts(self):
        since = datetime(2024, 1, 1, tzinfo=timezone.utc)
        until = datetime(2024, 12, 31, tzinfo=timezone.utc)
        captured = datetime(2024, 5, 1, tzinfo=timezone.utc)
        target = "https://www.instagram.com/sample_user/"
        good = _record(
            "wayback", captured, target,
            "https://web.archive.org/web/20240501000000/https://www.instagram.com/sample_user/",
            since=since, until=until, target_url=target,
        )
        self.assertIsNotNone(good)
        wrong_profile = _record(
            "wayback", captured, "https://www.instagram.com/sample_user_fake/",
            "https://web.archive.org/web/20240501000000/https://www.instagram.com/sample_user_fake/",
            since=since, until=until, target_url=target,
        )
        self.assertIsNone(wrong_profile)
        wrong_archive = _record(
            "wayback", captured, target, "https://evil.example/archive",
            since=since, until=until, target_url=target,
        )
        self.assertIsNone(wrong_archive)

    def test_commoncrawl_endpoint_rejects_credentials_and_wrong_path(self):
        since = datetime(2024, 1, 1, tzinfo=timezone.utc)
        until = datetime(2024, 3, 1, tzinfo=timezone.utc)
        common = {
            "id": "CC-MAIN-2024-10",
            "from": "2024-02-01T00:00:00Z",
            "to": "2024-02-15T00:00:00Z",
            "cdx-api": "https://index.commoncrawl.org/CC-MAIN-2024-10-index",
        }
        bad_credentials = {**common, "cdx-api": "https://user@index.commoncrawl.org/CC-MAIN-2024-10-index"}
        bad_path = {**common, "cdx-api": "https://index.commoncrawl.org/other-index"}
        selected = select_commoncrawl_collections(
            [bad_credentials, bad_path, common], since, until
        )
        self.assertEqual([item["id"] for item in selected], ["CC-MAIN-2024-10"])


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
