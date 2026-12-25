import unittest

from fastapi import HTTPException
from pydantic import ValidationError

from backend.logo_lab import LogoGenerateRequest, _sanitize_svg


class LogoLabValidationTests(unittest.TestCase):
    def test_request_limits_and_rejects_extra_fields(self):
        request = LogoGenerateRequest(prompt="A clean geometric technology logo")
        self.assertEqual(request.style, "modern")
        with self.assertRaises(ValidationError):
            LogoGenerateRequest.model_validate({
                "prompt": "A clean geometric technology logo",
                "provider_url": "https://attacker.example",
            })

    def test_sanitizes_valid_vector_svg(self):
        result = _sanitize_svg(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
            '<circle cx="50" cy="50" r="30" fill="#8b5cf6"/>'
            '<text x="50" y="90" text-anchor="middle">DELUX</text>'
            '</svg>'
        )
        self.assertIn('viewBox="0 0 900 620"', result)
        self.assertIn('fill="#8b5cf6"', result)
        self.assertIn("DELUX", result)

    def test_rejects_script_and_foreign_object(self):
        for tag in ("script", "foreignObject"):
            with self.subTest(tag=tag):
                with self.assertRaises(HTTPException):
                    _sanitize_svg(f"<svg><{tag}>bad</{tag}></svg>")

    def test_drops_event_handlers_and_external_links(self):
        result = _sanitize_svg(
            '<svg onload="alert(1)"><a href="https://example.com">'
            '<circle cx="10" cy="10" r="5" fill="red"/>'
            '</a></svg>'
        )
        self.assertNotIn("onload", result)
        self.assertNotIn("href", result)
        self.assertNotIn("https://", result)

    def test_rejects_malformed_svg(self):
        with self.assertRaises(HTTPException):
            _sanitize_svg("<svg><path></svg>")


if __name__ == "__main__":
    unittest.main()
