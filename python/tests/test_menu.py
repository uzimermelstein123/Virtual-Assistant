import json
import os
import subprocess
import sys
import tempfile
import unittest

import menu


class MenuTest(unittest.TestCase):
    def test_menu_comes_from_the_shared_knowledge_base(self):
        with open(menu.MENU_FILE, encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(menu.MENU_FILE.name, "menu.json")
        self.assertEqual(menu.MENU_FILE.parent.name, "knowledge")
        self.assertEqual(menu.TAX_RATE, data["taxRate"])
        names = [item["name"] for cat in data["categories"] for item in cat["items"]]
        self.assertEqual(sorted(names), sorted(n for items in menu.MENU.values() for n in items))
        self.assertEqual(menu.MODIFIERS, set(data["modifiers"]))

    def test_prices(self):
        self.assertEqual(menu.pick_price("cheeseburger", None), 2.99)
        self.assertEqual(menu.pick_price("Fries", "lg"), 2.79)
        self.assertEqual(menu.pick_price("fries", None), 0.0)   # sized item without a size
        self.assertEqual(menu.pick_price("pizza", None), 0.0)

    def test_sizes_and_options(self):
        self.assertEqual(menu.ALIASES["large"], "lg")
        self.assertEqual(menu.size_keys_for("soda"), {"sm", "md", "lg"})
        self.assertEqual(menu.options_for("hamburger"), [])
        self.assertEqual(menu.find_item_category("vanilla shake"), "shakes")

    def test_menu_file_can_be_swapped(self):
        other = {
            "taxRate": 0.1,
            "sizes": [{"id": "reg", "name": "regular"}],
            "categories": [{"id": "tacos", "name": "Tacos", "items": [{"name": "fish taco", "price": 4}]}],
            "modifiers": ["no cilantro"],
        }
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "tacos.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(other, f)
            # A fresh interpreter, because the menu is loaded when the module is imported.
            code = (
                "from nlu import nlu_to_commands; from order_engine import Cart, LineItem; import menu;"
                "c = Cart(); [c.add(LineItem(**a)) for a in nlu_to_commands('two fish tacos no cilantro')['adds']];"
                "print(sorted(menu.MENU), [(i.qty, i.item, i.mods) for i in c.items], c.total())"
            )
            out = subprocess.run(
                [sys.executable, "-c", code], env={**os.environ, "MENU_FILE": path},
                cwd=os.path.dirname(menu.__file__), capture_output=True, text=True, check=True,
            ).stdout.strip()
        self.assertEqual(out, "['tacos'] [(2, 'fish taco', ['no cilantro'])] 8.8")


if __name__ == "__main__":
    unittest.main()
