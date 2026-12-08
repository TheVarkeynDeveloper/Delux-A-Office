import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from backend.game_runtime import normalize_generated_html
from backend.game_lab import _normalize_spec, _generate_with_ai


def html_game(script="const ctx = document.querySelector('canvas').getContext('2d'); window.DELUX_GAME_CONTROL = function(action) {};"):
    return (
        "<!doctype html><html lang='tr'><head><title>Test 2D</title></head>"
        "<body><canvas id='game'></canvas><script>" + script + "</script></body></html>"
    )


class GameRuntimeTests(unittest.TestCase):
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

    def test_generated_project_spec_is_normalized_as_2d(self):
        source = html_game(
            "const gameEngine = Phaser.CANVAS; window.DELUX_GAME_CONTROL=function(){};"
        )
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
