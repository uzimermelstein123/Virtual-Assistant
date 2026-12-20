import unittest

from order_engine import Cart, LineItem


class CartTest(unittest.TestCase):
    def test_add_prices_and_totals(self):
        cart = Cart()
        cart.add(LineItem(item="Cheeseburger", qty=2))
        cart.add(LineItem(item="fries", size_or_variant="lg"))
        self.assertEqual([(i.item, i.qty, i.price) for i in cart.items],
                         [("cheeseburger", 2, 2.99), ("fries", 1, 2.79)])
        self.assertEqual(cart.subtotal(), 8.77)
        self.assertEqual(cart.tax(), 0.61)
        self.assertEqual(cart.total(), 9.38)

    def test_merges_identical_items_only(self):
        cart = Cart()
        cart.add(LineItem(item="hamburger"))
        cart.add(LineItem(item="hamburger", qty=2))
        cart.add(LineItem(item="hamburger", mods=["no onions"]))
        self.assertEqual([(i.qty, i.mods) for i in cart.items], [(3, []), (1, ["no onions"])])

    def test_drops_unknown_modifiers_and_invalid_sizes(self):
        cart = Cart()
        cart.add(LineItem(item="hamburger", mods=["no onions", "no lettuce"]))
        cart.add(LineItem(item="soda", size_or_variant="giant"))
        self.assertEqual(cart.items[0].mods, ["no onions"])
        self.assertIsNone(cart.items[1].size_or_variant)

    def test_edits(self):
        cart = Cart()
        cart.add(LineItem(item="hamburger"))
        cart.add(LineItem(item="fries", size_or_variant="sm"))
        cart.apply_edit([{"where": {"item": "fries"}, "ops": {"size_or_variant": "lg", "qty": 3}}])
        cart.apply_edit([{"where": {"nth": "first"}, "ops": {"replace_item": "big mac", "add_mod": "extra cheese"}}])
        self.assertEqual([(i.item, i.qty, i.size_or_variant, i.price, i.mods) for i in cart.items],
                         [("big mac", 1, None, 5.49, ["extra cheese"]), ("fries", 3, "lg", 2.79, [])])

    def test_remove_last_and_summary(self):
        cart = Cart()
        self.assertFalse(cart.remove_last())
        self.assertEqual(cart.summary_speech(), "Your cart is empty.")
        cart.add(LineItem(item="hamburger"))
        self.assertEqual(cart.summary_speech(), "That will be $2.66. Would you like anything else?")
        self.assertTrue(cart.remove_last())
        self.assertEqual(cart.items, [])


if __name__ == "__main__":
    unittest.main()
