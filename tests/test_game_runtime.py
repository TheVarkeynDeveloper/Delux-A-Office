import unittest

from backend.game_runtime import dragon_flight_html, normalize_generated_html
from backend.game_lab import _normalize_spec, _local_spec


class GameRuntimeTests(unittest.TestCase):
    def test_generated_html_is_accepted(self):
        source = '<!doctype html><html><head></head><body><script>window.DELUX_GAME_CONTROL = function() {};</script></body></html>'
        self.assertEqual(normalize_generated_html(source), source)

    def test_nested_iframe_is_rejected(self):
        source = '<!doctype html><html><body><iframe></iframe><script>window.DELUX_GAME_CONTROL=function(){};</script></body></html>'
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_unapproved_script_host_is_rejected(self):
        source = '<!doctype html><html><body><script src="https://evil.example/game.js"></script><script>window.DELUX_GAME_CONTROL=function(){};</script></body></html>'
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_oversized_html_is_rejected(self):
        source = '<!doctype html><html><body><script>window.DELUX_GAME_CONTROL=function(){};' + ('x' * 100001) + '</script></body></html>'
        with self.assertRaises(ValueError):
            normalize_generated_html(source)

    def test_dragon_prompt_builds_3d_local_game(self):
        spec = _local_spec("3D ejderha uçurma oyunu yap; kristalleri toplayıp dağlardan kaçayım.")
        self.assertEqual(spec["runtime"], "generated")
        self.assertEqual(spec["engine"], "babylonjs")
        self.assertIn("BABYLON", spec["html"])
        self.assertIn("DELUX_GAME_CONTROL", spec["html"])

    def test_regular_local_prompt_keeps_canvas_engine(self):
        spec = _local_spec("Neon şehirde engellerden kaçtığım bir koşu oyunu yap.")
        self.assertEqual(spec["runtime"], "canvas")
        self.assertEqual(spec["engine"], "canvas")
        self.assertEqual(spec["html"], "")

    def test_generated_project_spec_is_normalized(self):
        source = '<!doctype html><html><body><script>window.DELUX_GAME_CONTROL = function() {};</script></body></html>'
        spec = _normalize_spec({"kind":"custom","engine":"phaser","html":source}, "Özel oyun üret")
        self.assertEqual(spec["kind"], "custom")
        self.assertEqual(spec["runtime"], "generated")
        self.assertEqual(spec["engine"], "phaser")


if __name__ == "__main__":
    unittest.main()
