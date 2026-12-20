import os
import tempfile
import unittest

from agent import FLAVOR_QUESTION, OrderAgent
from memory_state import ConversationMemory


class AgentTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.model_calls = []
        self.model_reply = {"role": "assistant", "content": "We are open until ten."}

        def call_model(convo, tools):
            self.model_calls.append(list(convo))
            return self.model_reply

        memory = ConversationMemory(user_id="test", path=os.path.join(self.tmp.name, "memory.json"))
        self.agent = OrderAgent(memory=memory, call_model=call_model)

    def cart(self):
        return [(i.qty, i.size_or_variant, i.item, i.mods) for i in self.agent.cart.items]

    def test_simple_order_is_handled_without_the_model(self):
        reply = self.agent.handle("two cheeseburgers and a large fries")
        self.assertEqual(self.cart(), [(2, None, "cheeseburger", []), (1, "lg", "fries", [])])
        self.assertEqual(reply.text, "That will be $9.38. Would you like anything else?")
        self.assertFalse(reply.done)
        self.assertEqual(self.model_calls, [])

    def test_asks_for_a_missing_size(self):
        reply = self.agent.handle("a hamburger and fries")
        self.assertIn("fries: size (small/medium/large)", reply.text)
        self.assertEqual(self.cart(), [(1, None, "hamburger", [])])
        self.assertIn("just need", self.agent.handle("hmm").text)
        self.agent.handle("large")
        self.assertEqual(self.cart(), [(1, None, "hamburger", []), (1, "lg", "fries", [])])

    def test_asks_for_a_shake_flavor_and_remembers_the_size(self):
        self.assertEqual(self.agent.handle("a large shake").text, FLAVOR_QUESTION)
        self.assertEqual(self.agent.handle("uh").text, FLAVOR_QUESTION)
        self.agent.handle("strawberry please")
        self.assertEqual(self.cart(), [(1, "lg", "strawberry shake", [])])

    def test_shake_without_a_size_is_not_added_for_free(self):
        self.agent.handle("a shake")
        reply = self.agent.handle("vanilla")
        self.assertIn("vanilla shake: size", reply.text)
        self.assertEqual(self.cart(), [])
        reply = self.agent.handle("medium")
        self.assertEqual(self.cart(), [(1, "md", "vanilla shake", [])])
        self.assertEqual(reply.text, "That will be $3.95. Would you like anything else?")

    def test_edit_remove_and_readback(self):
        self.agent.handle("a hamburger and a small soda")
        self.agent.handle("make the soda large")
        self.assertEqual(self.cart()[1], (1, "lg", "soda", []))
        self.agent.handle("remove the last one")
        self.assertEqual(self.cart(), [(1, None, "hamburger", [])])
        self.assertEqual(self.agent.handle("what's my total").text, "That will be $2.66. Would you like anything else?")

    def test_checkout_ends_the_conversation(self):
        self.agent.handle("a big mac")
        reply = self.agent.handle("that's all")
        self.assertTrue(reply.done)
        self.assertEqual(reply.text, "Okay! Your total is $5.87. Placing your order now.")

    def test_falls_back_to_the_model(self):
        reply = self.agent.handle("how late are you open")
        self.assertEqual(reply.text, "We are open until ten.")
        self.assertEqual(self.model_calls[0][-1], {"role": "user", "content": "how late are you open"})
        self.assertIn("Menu: burgers: hamburger", self.model_calls[0][0]["content"])

    def test_model_tool_calls_change_the_cart(self):
        self.model_reply = {"tool_name": "add_items", "args": {"items": [{"item": "hamburger", "qty": 2}]}}
        self.agent.handle("gimme a couple of the plain ones")
        self.assertEqual(self.cart(), [(2, None, "hamburger", [])])

    def test_memory_is_saved_to_the_given_file(self):
        self.agent.handle("a large soda")
        saved = ConversationMemory(user_id="test", path=self.agent.memory.path)
        self.assertEqual(saved.prefs["default_size"], "lg")
        self.assertTrue(saved.summary)


if __name__ == "__main__":
    unittest.main()
