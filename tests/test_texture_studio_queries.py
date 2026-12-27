import unittest
from pathlib import Path


class TextureStudioPostgresQueryTests(unittest.TestCase):
    def test_asset_queries_use_supported_jsonb_key_enumeration(self):
        source = (Path(__file__).resolve().parents[1] / "backend" / "texture_studio.py").read_text(encoding="utf-8")
        self.assertNotIn("jsonb_object_length", source)
        self.assertEqual(source.count("jsonb_object_keys("), 3)
        self.assertIn("COALESCE(face_data, '{}'::jsonb)", source)


if __name__ == "__main__":
    unittest.main()
