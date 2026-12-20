# agent.py — the ordering agent: one customer sentence in, one reply out.
#
# OrderAgent owns the cart, the memory and any question it is waiting on
# (a shake flavor, a missing size). It first tries the fast local rules in
# nlu.py and only falls back to the language model when they find nothing.
# It does no audio: orderbuddy_talk.py feeds it text and speaks its replies.

import re
from dataclasses import dataclass
from typing import Callable, List, Optional

from menu import MENU, SIZE_NAMES
from memory_state import ConversationMemory
from nlu import extract_modifiers, needs_size, nlu_to_commands, parse_size
from order_engine import Cart, LineItem

GREETING = "Hi! What can I get you today?"

# Shake flavors come from the menu: "chocolate shake" -> "chocolate"
SHAKE_FLAVORS = [name[: -len(" shake")] for name in MENU.get("shakes", {}) if name.endswith(" shake")]
SIZE_CHOICES = "/".join(SIZE_NAMES.values())  # "small/medium/large"


def _or_list(words: List[str]) -> str:
    if len(words) <= 1:
        return "".join(words)
    return ", ".join(words[:-1]) + ", or " + words[-1]


FLAVOR_QUESTION = f"What flavor of shake would you like: {_or_list(SHAKE_FLAVORS)}?"
FLAVORED_SHAKE = re.compile(rf"({'|'.join(map(re.escape, SHAKE_FLAVORS))})\s+shake", re.I) if SHAKE_FLAVORS else None


def base_system_prompt() -> str:
    menu_summary = ", ".join(f"{c}: {', '.join(v.keys())}" for c, v in MENU.items())
    sized = ", ".join(name for items in MENU.values() for name in items if needs_size(name))
    return (
        "You are OrderBuddy, a friendly voice ordering agent for a fast-food menu. "
        "Do NOT assume missing details. Ask minimally for any missing size if needed. "
        "You can ADD items, EDIT existing items (by uid, position like first/second/last, or by group), "
        "and REMOVE the last item. Prefer one consolidated follow-up when multiple items need size. "
        f"Menu: {menu_summary}. Sizes: {'/'.join(SIZE_NAMES)} (only for {sized})."
    )


# Tools the language model may call when the local rules do not understand.
TOOLS = [
    {"type": "function", "function": {
        "name": "add_items", "description": "Add multiple items to the cart",
        "parameters": {
            "type": "object",
            "properties": {"items": {"type": "array", "items": {
                "type": "object",
                "properties": {
                    "item": {"type": "string"},
                    "qty": {"type": "integer", "minimum": 1, "default": 1},
                    "size_or_variant": {"type": "string"},
                },
                "required": ["item"],
            }}},
            "required": ["items"],
        }}},
    {"type": "function", "function": {
        "name": "edit_items", "description": "Edit items in the cart by uid/position/group",
        "parameters": {
            "type": "object",
            "properties": {"edits": {"type": "array", "items": {
                "type": "object",
                "properties": {"where": {"type": "object"}, "ops": {"type": "object"}},
                "required": ["where", "ops"],
            }}},
            "required": ["edits"],
        }}},
    {"type": "function", "function": {"name": "remove_last", "description": "Remove the most recent item",
                                      "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "readback", "description": "Read cart with subtotal/tax/total",
                                      "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "place_order", "description": "Finalize order and report total",
                                      "parameters": {"type": "object", "properties": {}}}},
]


@dataclass
class Reply:
    text: str            # what to say to the customer
    done: bool = False   # True once the order has been placed


class OrderAgent:
    def __init__(self, memory: Optional[ConversationMemory] = None,
                 call_model: Optional[Callable[[list, list], dict]] = None):
        self.cart = Cart()
        self.memory = memory if memory is not None else ConversationMemory(user_id="local-user")
        if call_model is None:
            from llm import call_model
        self._call_model = call_model
        self.convo = [{"role": "system", "content": base_system_prompt() + " " + self.memory.system_suffix()}]
        # Questions the agent is waiting on
        self._pending_sizes: List[dict] = []       # items that still need a size
        self._awaiting_flavor = False              # asked "what flavor of shake?"
        self._flavor_size: Optional[str] = None    # size already given with "a large shake"

    # ---- public -----------------------------------------------------------
    def handle(self, user_text: str) -> Reply:
        """Process one customer sentence and return what to say back."""
        user_text = (user_text or "").strip()

        # Waiting for a shake flavor: resolve it first
        if self._awaiting_flavor:
            return self._resolve_flavor(user_text)

        # "A shake" without a flavor: ask once, remembering any size given
        if FLAVORED_SHAKE and re.search(r"\bshake\b", user_text, re.I) and not FLAVORED_SHAKE.search(user_text):
            self._awaiting_flavor = True
            self._flavor_size = parse_size(user_text)
            return Reply(FLAVOR_QUESTION)

        parsed = nlu_to_commands(user_text)

        if parsed["place_order"]:
            self.memory.add_summary_bullet("Order placed.")
            return Reply(f"Okay! Your total is ${self.cart.total():.2f}. Placing your order now.", done=True)

        did_local = False
        if parsed["edits"] and self.cart.apply_edit(parsed["edits"]):
            did_local = True
        if parsed["remove_last"]:
            self.cart.remove_last()
            did_local = True

        need_sizes = []
        for it in parsed["adds"]:
            if needs_size(it["item"]) and it.get("size_or_variant") is None:
                need_sizes.append(it)
            else:
                self._add(it)
                did_local = True
        if need_sizes:
            return self._ask_for_sizes(need_sizes)

        if self._pending_sizes:
            return self._resolve_sizes(user_text)

        if parsed["readback"]:
            return self._summary("Readback: ")
        if did_local:
            return self._summary()

        return self._ask_model(user_text)

    # ---- helpers ----------------------------------------------------------
    def _add(self, it: dict):
        self.cart.add(LineItem(
            item=it["item"],
            qty=it.get("qty", 1),
            size_or_variant=it.get("size_or_variant"),
            mods=it.get("mods") or [],
        ))
        if self.cart.items:
            self.memory.learn_prefs_from_item(self.cart.items[-1])

    def _summary(self, note: str = "") -> Reply:
        spoken = self.cart.summary_speech()   # total + follow-up question
        self.memory.add_summary_bullet(note + spoken)
        return Reply(spoken)

    def _ask_for_sizes(self, items: List[dict]) -> Reply:
        self._pending_sizes = items
        asks = [f"{it['item']}: size ({SIZE_CHOICES})" for it in items]
        return Reply("Before I add those, could you confirm — " + "; ".join(asks) + "?")

    def _resolve_sizes(self, user_text: str) -> Reply:
        size = parse_size(user_text)
        if not size:
            asks = [f"{it.get('qty', 1)} {it['item']}: size ({SIZE_CHOICES})" for it in self._pending_sizes]
            return Reply("Thanks — just need: " + "; ".join(asks) + ".")
        mods = extract_modifiers(user_text)
        for it in self._pending_sizes:
            it["size_or_variant"] = size
            if mods:
                it["mods"] = list({*(it.get("mods") or []), *mods})
            self._add(it)
        self._pending_sizes = []
        return self._summary("Added items; ")

    def _resolve_flavor(self, user_text: str) -> Reply:
        low = user_text.lower()
        flavor = next((w for w in SHAKE_FLAVORS if w in low), None)
        if not flavor:
            return Reply(FLAVOR_QUESTION)
        it = {"item": f"{flavor} shake", "qty": 1, "size_or_variant": self._flavor_size or parse_size(user_text)}
        self._awaiting_flavor = False
        self._flavor_size = None
        if it["size_or_variant"] is None:
            # A shake has no price without a size, so ask instead of adding it at $0.
            return self._ask_for_sizes([it])
        self._add(it)
        return self._summary("Added shake; ")

    def _ask_model(self, user_text: str) -> Reply:
        """Local rules found nothing to do: let the language model pick a tool or just answer."""
        self.convo.append({"role": "user", "content": user_text})
        result = self._call_model(self.convo, TOOLS)
        tool = result.get("tool_name")
        args = result.get("args") or {}
        if tool == "add_items":
            for it in args.get("items", []):
                self._add(it)
            spoken = self.cart.summary_speech()
        elif tool == "edit_items":
            changed = self.cart.apply_edit(args.get("edits", []))
            spoken = self.cart.summary_speech() if changed else "I couldn't find those items to edit."
        elif tool == "remove_last":
            self.cart.remove_last()
            spoken = self.cart.summary_speech()
        elif tool == "readback":
            spoken = self.cart.summary_speech()
        elif tool == "place_order":
            spoken = "Order placed. " + self.cart.summary_speech()
        else:
            spoken = result.get("content", "Okay.")
        self.convo.append({"role": "assistant", "content": spoken})
        self.memory.add_summary_bullet(spoken)
        return Reply(spoken)
