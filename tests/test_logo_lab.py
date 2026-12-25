import unittest

from fastapi import HTTPException
from pydantic import ValidationError

from backend.logo_lab import LogoGenerateRequest, _sanitize_svg, _validate_logo_quality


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
            '<svg onload="alert(1)"><circle href="https://example.com" cx="10" cy="10" r="5" fill="red"/>'
            '</svg>'
        )
        self.assertNotIn("onload", result)
        self.assertNotIn("href", result)
        self.assertNotIn("https://", result)

    def test_rejects_malformed_svg(self):
        with self.assertRaises(HTTPException):
            _sanitize_svg("<svg><path></svg>")

    def test_replaces_black_logo_fills_with_brand_palette(self):
        result = _sanitize_svg(
            '<svg><path d="M0 0L10 0L10 10Z" fill="#000000"/>'
            '<circle cx="12" cy="12" r="5" fill="black"/></svg>'
        )
        self.assertNotIn('fill="#000000"', result)
        self.assertNotIn('fill="black"', result)
        self.assertIn('fill="#8b5cf6"', result)

    def test_missing_svg_fills_get_delux_palette_defaults(self):
        result = _sanitize_svg(
            '<svg><path d="M0 0L10 0L10 10Z"/>'
            '<text x="5" y="15">DELUX</text><line x1="0" y1="0" x2="5" y2="5"/></svg>'
        )
        self.assertIn('fill="#8b5cf6"', result)
        self.assertIn('fill="#f8fafc"', result)
        self.assertIn('stroke="#22d3ee"', result)

    def test_quality_validator_requires_requested_brand_name(self):
        svg = '<svg>' + ''.join(f'<circle cx="{i}" cy="{i}" r="2"/>' for i in range(4)) + '<text>OTHER BRAND</text></svg>'
        with self.assertRaises(HTTPException):
            _validate_logo_quality(svg, "DELUX HACK TOOLS")
        valid = '<svg>' + ''.join(f'<circle cx="{i}" cy="{i}" r="2"/>' for i in range(4)) + '<text>DELUX HACK TOOLS</text></svg>'
        _validate_logo_quality(valid, "DELUX HACK TOOLS")

    def test_rejects_placeholder_logo_without_enough_visible_shapes(self):
        with self.assertRaises(HTTPException):
            _validate_logo_quality('<svg><defs><path d="M0 0L5 5"/></defs><polygon points="0,0 5,0 5,5"/><text>DELUX</text></svg>')
        good = '<svg>' + ''.join(
            f'<circle cx="{i}" cy="{i}" r="2"/>' for i in range(4)
        ) + '<text>DELUX</text></svg>'
        _validate_logo_quality(good)


if __name__ == "__main__":
    unittest.main()
