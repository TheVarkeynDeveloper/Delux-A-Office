import unittest
from pydantic import ValidationError

from backend.watch_party_discovery import RoomVisibilityBody, normalize_search_entries


class RoomVisibilityContractTests(unittest.TestCase):
    def test_public_visibility_is_accepted(self):
        self.assertEqual(RoomVisibilityBody(visibility="public").visibility, "public")

    def test_private_visibility_is_accepted(self):
        self.assertEqual(RoomVisibilityBody(visibility="private").visibility, "private")

    def test_other_visibility_values_are_rejected(self):
        for value in ("friends", "hidden", "PUBLIC", "", None):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                RoomVisibilityBody(visibility=value)


class VideoSearchNormalizationTests(unittest.TestCase):
    def test_extracts_safe_metadata_and_watch_url(self):
        results = normalize_search_entries([{
            "id": "aqz-KE-bpKQ",
            "title": "  Example   Film ",
            "channel": "Example Channel",
            "duration": 125,
            "thumbnails": [
                {"url": "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg"}
            ],
        }])
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["video_id"], "aqz-KE-bpKQ")
        self.assertEqual(results[0]["title"], "Example Film")
        self.assertEqual(results[0]["channel"], "Example Channel")
        self.assertEqual(results[0]["duration"], 125)
        self.assertEqual(results[0]["url"], "https://www.youtube.com/watch?v=aqz-KE-bpKQ")
        self.assertTrue(results[0]["thumbnail"].startswith("https://i.ytimg.com/"))

    def test_invalid_video_ids_and_empty_titles_are_dropped(self):
        results = normalize_search_entries([
            {"id": "short", "title": "Invalid ID"},
            {"id": "aqz-KE-bpKQ", "title": "   "},
            {"id": "àqz-KE-bpKQ", "title": "Unicode ID"},
            None,
            "not-an-entry",
        ])
        self.assertEqual(results, [])

    def test_thumbnail_falls_back_to_youtube_thumbnail(self):
        results = normalize_search_entries([{
            "id": "aqz-KE-bpKQ",
            "title": "Example Film",
            "thumbnails": [{"url": "https://evil.example/image.jpg"}],
        }])
        self.assertEqual(
            results[0]["thumbnail"],
            "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg",
        )

    def test_untrusted_thumbnail_url_is_not_returned(self):
        results = normalize_search_entries([{
            "id": "aqz-KE-bpKQ",
            "title": "Example Film",
            "thumbnails": [{"url": "javascript:alert(1)"}],
        }])
        self.assertFalse(results[0]["thumbnail"].startswith("javascript:"))

    def test_result_limit_is_respected(self):
        entries = [
            {"id": f"aqz-KE-bpK{i}", "title": f"Film {i}"}
            for i in range(11)
        ]
        self.assertEqual(len(normalize_search_entries(entries, limit=4)), 4)


if __name__ == "__main__":
    unittest.main()
