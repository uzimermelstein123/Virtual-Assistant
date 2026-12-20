import unittest

from nlu import extract_modifiers, needs_size, nlu_to_commands, parse_size


def adds(text):
    return [(a["qty"], a["size_or_variant"], a["item"], a["mods"]) for a in nlu_to_commands(text)["adds"]]


class NluTest(unittest.TestCase):
    def test_sizes_and_modifiers(self):
        self.assertEqual(parse_size("a Large fries"), "lg")
        self.assertEqual(parse_size("make it md"), "md")
        self.assertIsNone(parse_size("a hamburger"))
        self.assertEqual(extract_modifiers("no onions and add pickles, extra cheese"),
                         ["no onions", "extra pickles", "extra cheese"])
        self.assertEqual(extract_modifiers("no lettuce"), [])

    def test_needs_size(self):
        self.assertTrue(needs_size("fries"))
        self.assertTrue(needs_size("vanilla shake"))
        self.assertFalse(needs_size("hamburger"))
        self.assertFalse(needs_size("pizza"))

    def test_adds(self):
        self.assertEqual(adds("a cheeseburger"), [(1, None, "cheeseburger", [])])
        self.assertEqual(adds("2 cheeseburgers and a large fries"),
                         [(2, None, "cheeseburger", []), (1, "lg", "fries", [])])
        self.assertEqual(adds("two double cheeseburgers with no onions"),
                         [(2, None, "double cheeseburger", ["no onions"])])
        self.assertEqual(adds("three large fries"), [(3, "lg", "fries", [])])
        self.assertEqual(adds("I want a small chocolate shake"), [(1, "sm", "chocolate shake", [])])
        self.assertEqual(adds("a pizza"), [])

    def test_longest_item_name_wins(self):
        self.assertEqual(adds("double cheeseburger"), [(1, None, "double cheeseburger", [])])

    def test_alias(self):
        self.assertEqual(adds("a large fry"), [(1, "lg", "fries", [])])

    def test_edits(self):
        cmds = nlu_to_commands("change the first one to a hamburger")
        self.assertEqual(cmds["edits"], [{"where": {"nth": "first"}, "ops": {"replace_item": "hamburger"}}])
        cmds = nlu_to_commands("swap the cheeseburger to a big mac")
        self.assertEqual(cmds["edits"], [{"where": {"item": "cheeseburger"}, "ops": {"replace_item": "big mac"}}])
        cmds = nlu_to_commands("make the fries large")
        self.assertEqual(cmds["edits"], [{"where": {"item": "fries"}, "ops": {"size_or_variant": "lg"}}])

    def test_remove_readback_checkout(self):
        self.assertTrue(nlu_to_commands("remove the last one")["remove_last"])
        self.assertTrue(nlu_to_commands("what's my total")["readback"])
        for phrase in ["that's all", "I'm done", "checkout", "place the order"]:
            self.assertTrue(nlu_to_commands(phrase)["place_order"], phrase)
        self.assertFalse(nlu_to_commands("a hamburger")["place_order"])


if __name__ == "__main__":
    unittest.main()
