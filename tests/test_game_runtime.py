import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from backend.game_runtime import ensure_phaser_runtime, normalize_generated_html
from backend.game_lab import _normalize_spec, _generate_with_ai


def html_game(script="const ctx = document.querySelector('canvas').getContext('2d'); window.DELUX_GAME_CONTROL = function(action) {};"):
    return (
        "<!doctype html><html lang='tr'><head><title>Test 2D</title></head>"
        "<body><canvas id='game'></canvas><script>" + script + "</script></body></html>"
    )


def phaser_game(script="const gameEngine = Phaser.CANVAS; window.DELUX_GAME_CONTROL=function(){};"):
    return (
        "<!doctype html><html lang='tr'><head><title>Test Phaser</title></head>"
        "<body><canvas id='game'></canvas>"
        '<script src="https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js"></script>'
        "<script>" + script + "</script></body></html>"
    )


class GameRuntimeTests(unittest.TestCase):
    def test_missing_phaser_runtime_is_added_before_game_code(self):
        source = phaser_game().replace(
            '<script src="https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js"></script>',
            "",
        )
        repaired = ensure_phaser_runtime(source)
        runtime_tag = '<script src="https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js"></script>'
        self.assertIn(runtime_tag, repaired)
        self.assertLess(repaired.index(runtime_tag), repaired.index("const gameEngine"))
        self.assertEqual(normalize_generated_html(repaired), repaired)

    def test_native_canvas_game_does_not_gain_external_runtime(self):
        source = html_game()
        self.assertEqual(ensure_phaser_runtime(source), source)

    def test_generated_2d_html_is_accepted(self):
        source = html_game()
        self.assertEqual(normalize_generated_html(source), source)

    def test_nested_iframe_is_rejected(self):
        source = (
            "<!doctype html><html><body><canvas></canvas><iframe></iframe>"
            "<script>window.DELUX_GAME_CONTROL=function(){};</script></body></html>"
        )
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_unapproved_script_host_is_rejected(self):
        source = (
            '<!doctype html><html><body><canvas></canvas>'
            '<script src="https://evil.example/game.js"></script>'
            "<script>window.DELUX_GAME_CONTROL=function(){};</script>"
            "</body></html>"
        )
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_oversized_html_is_rejected(self):
        source = (
            "<!doctype html><html><body><canvas></canvas><script>"
            "window.DELUX_GAME_CONTROL=function(){};" + ("x" * 650001)
            + "</script></body></html>"
        )
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_3d_engine_markers_are_rejected(self):
        source = html_game("const scene = new BABYLON.Scene(); window.DELUX_GAME_CONTROL=function(){};")
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_webgl_is_rejected(self):
        source = html_game("const gl = canvas.getContext('webgl'); window.DELUX_GAME_CONTROL=function(){};")
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_missing_canvas_is_rejected(self):
        source = (
            "<!doctype html><html><body><script>"
            "window.DELUX_GAME_CONTROL=function(){};</script></body></html>"
        )
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_truncated_html_is_rejected(self):
        source = "<!doctype html><html><body><canvas></canvas><script>const ctx = canvas.getContext('2d'); window.DELUX_GAME_CONTROL=function(){};</script>"
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_network_access_is_rejected(self):
        source = html_game("fetch('https://example.com'); window.DELUX_GAME_CONTROL=function(){};")
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_canvas_without_2d_context_is_rejected(self):
        source = html_game("window.DELUX_GAME_CONTROL=function(){};")
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_phaser_requires_approved_runtime_script(self):
        source = html_game("const gameEngine = Phaser.CANVAS; window.DELUX_GAME_CONTROL=function(){};")
        with self.assertRaisesRegex(ValueError, "Phaser 3.90 CDN"):
            normalize_generated_html(source)

    def test_phaser_canvas_with_approved_runtime_is_accepted(self):
        source = phaser_game()
        self.assertEqual(normalize_generated_html(source), source)

    def test_phaser_runtime_must_load_before_game_code(self):
        source = (
            "<!doctype html><html><body><canvas></canvas>"
            "<script>const gameEngine=Phaser.CANVAS; window.DELUX_GAME_CONTROL=function(){};</script>"
            '<script src="https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js"></script>'
            "</body></html>"
        )
        with self.assertRaisesRegex(ValueError, "önce yüklenmeli"):
            normalize_generated_html(source)

    def test_phaser_runtime_must_not_be_async_or_deferred(self):
        source = (
            "<!doctype html><html><body><canvas></canvas>"
            '<script defer src="https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js"></script>'
            "<script>const gameEngine=Phaser.CANVAS; window.DELUX_GAME_CONTROL=function(){};</script>"
            "</body></html>"
        )
        with self.assertRaisesRegex(ValueError, "senkron yüklenmeli"):
            normalize_generated_html(source)

    def test_generated_project_spec_is_normalized_as_2d(self):
        source = phaser_game()
        spec = _normalize_spec({"kind": "custom", "engine": "babylonjs", "html": source}, "Bir 2D RPG yap.")
        self.assertEqual(spec["kind"], "custom")
        self.assertEqual(spec["runtime"], "generated")
        self.assertEqual(spec["engine"], "phaser")
        self.assertEqual(spec["schema_version"], 3)

    def test_missing_ai_key_does_not_use_template_fallback(self):
        async def run():
            from backend.game_lab import _generate_with_ai
            with patch.dict(os.environ, {"GAME_AI_API_KEY": ""}):
                with self.assertRaises(HTTPException) as caught:
                    await _generate_with_ai("Bir 2D macera oyunu yap.")
                self.assertEqual(caught.exception.status_code, 503)
        import asyncio
        asyncio.run(run())


if __name__ == "__main__":
    unittest.main()
