# nlu.py — rule-based language understanding for OrderBuddy.
#
# Turns one customer sentence into structured commands (adds, edits, remove,
# readback, checkout) using patterns built from the knowledge base in menu.py.
# No audio and no network: this module is plain text in, plain data out.

import re
from typing import List, Optional

from menu import MENU, MODIFIER_LIST, ALIASES, ITEM_ALIASES, SIZE_KEYS


def needs_size(item_name: str) -> bool:
    """True when the item is sold by size (fries, shakes, soda)."""
    item_name = (item_name or "").lower().strip()
    for _cat, items in MENU.items():
        if item_name in items and isinstance(items[item_name], dict):
            return bool(SIZE_KEYS & set(items[item_name].keys()))
    return False


def parse_size(text: str) -> Optional[str]:
    """Find a size word in the text and return its key (sm/md/lg)."""
    t = f" {text.lower()} "
    for word, key in ALIASES.items():
        if f" {word} " in t:
            return key
    return None


def extract_modifiers(text: str) -> List[str]:
    """Find allowed modifiers in the text. "add pickles" counts as "extra pickles"."""
    t = text.lower()
    found = []
    for mod in MODIFIER_LIST:
        if mod.startswith("extra "):
            pattern = rf"\b(extra|add) {re.escape(mod[len('extra '):])}\b"
        else:
            pattern = rf"\b{re.escape(mod)}\b"
        if re.search(pattern, t) and mod not in found:
            found.append(mod)
    return found


def all_item_names() -> List[str]:
    names = []
    for _cat, items in MENU.items():
        names.extend(list(items.keys()))
    # longest first so multi-word items match before single-word
    return sorted(names, key=lambda s: (-len(s), s))


ITEM_NAMES = all_item_names()
ITEM_PATTERN = r"(?:%s)" % "|".join(re.escape(n) for n in ITEM_NAMES)

# Spoken quantities: "2 cheeseburgers", "two cheeseburgers", "two large fries"
NUMBER_WORDS = {
    "a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
}
_SIZE_WORDS = "|".join(re.escape(w) for w in ALIASES)
QTY_ITEM = re.compile(
    rf"\b(\d+|{'|'.join(NUMBER_WORDS)})\s+(?:x\s*)?(?:(?:{_SIZE_WORDS})\s+)?({ITEM_PATTERN})s?\b", re.I
)


# "change the first one to a hamburger": the part naming the replacement item
REPLACE_TARGET = re.compile(rf"\bto (?:an? )?({ITEM_PATTERN})s?\b", re.I)


def parse_qty(word: str) -> int:
    word = word.lower()
    return int(word) if word.isdigit() else NUMBER_WORDS.get(word, 1)


# Checked in this order. Checkout comes first so that "place the order" is not
# mistaken for an add because it contains the word "order".
ACTION_WORDS = {
    "checkout": {
        "that's it", "that is it", "that'll be it", "that will be it",
        "i'm done", "im done", "i am done", "no that's all", "no thats all",
        "nope that's all", "nope thats all", "that's all", "thats all",
        "place the order", "complete the order", "checkout", "check out",
    },
    "add": {"add", "order", "get", "include", "plus", "i'll take", "i would like", "i want"},
    "edit": {"change", "make", "switch", "swap", "turn", "set", "update", "modify"},
    "remove": {"remove", "delete", "drop", "undo"},
    "readback": {"readback", "total", "summary", "what's", "whats", "review"},
}
ORDINAL_MAP = {"first": "first", "1st": "first", "second": "second", "2nd": "second", "last": "last"}


def split_clauses(text: str) -> List[str]:
    parts = re.split(r"\s*(?:,?\s+and\s+|,\s*then\s*|;\s*|\.\s+)\s*", text, flags=re.I)
    return [p.strip() for p in parts if p.strip()]


def detect_action(clause: str) -> str:
    t = clause.lower()
    for act, words in ACTION_WORDS.items():
        if any(re.search(rf"\b{w}\b", t) for w in words):
            return act
    return "add"


def find_alias(clause: str) -> Optional[str]:
    """Return the menu item a spoken alias refers to ("a large fry" -> "fries")."""
    for alias in sorted(ITEM_ALIASES, key=lambda s: (-len(s), s)):
        if re.search(rf"\b{re.escape(alias)}\b", clause, re.I):
            return ITEM_ALIASES[alias]
    return None


def extract_selector(clause: str) -> dict:
    """Which cart line an edit is about: by position, by item name, by id, or all."""
    t = clause.lower()
    sel = {}
    for k, v in ORDINAL_MAP.items():
        if re.search(rf"\b{k}\b", t):
            sel["nth"] = v
    if re.search(r"\b(all|both)\b", t):
        sel["all"] = True
    # The item after "to" is the replacement, not the line being selected.
    m = re.search(rf"\b({ITEM_PATTERN})s?\b", REPLACE_TARGET.sub("", t))
    if m:
        sel["item"] = m.group(1)
    m2 = re.search(r"\[?(it\d+)\]?", t)
    if m2:
        sel["uid"] = m2.group(1)
    return sel


def extract_ops(clause: str) -> dict:
    """What an edit changes: size, modifiers, quantity or the item itself."""
    t = clause.lower()
    ops = {}
    sz = parse_size(t)
    if sz:
        ops["size_or_variant"] = sz
    mods = extract_modifiers(t)
    if mods:
        ops["add_mod"] = mods
    m2 = re.search(r"\b(?:qty|quantity|make it|make them)\s*(\d+)\b", t)
    if m2:
        ops["qty"] = int(m2.group(1))
    m3 = REPLACE_TARGET.search(t)
    if m3:
        ops["replace_item"] = m3.group(1)
    return ops


def nlu_to_commands(user_text: str) -> dict:
    """Parse a sentence into commands for the cart."""
    cmds = {"adds": [], "edits": [], "remove_last": False, "readback": False, "place_order": False}
    for clause in split_clauses(user_text):
        act = detect_action(clause)
        if act == "remove" and re.search(r"\blast\b", clause, re.I):
            cmds["remove_last"] = True
            continue
        if act == "readback":
            cmds["readback"] = True
            continue
        if act == "checkout":
            cmds["place_order"] = True
            continue
        if act == "edit":
            where = extract_selector(clause)
            ops = extract_ops(clause)
            if where and ops:
                cmds["edits"].append({"where": where, "ops": ops})
            continue

        # --- Add ---
        qty = 1
        mqty = QTY_ITEM.search(clause)
        mone = re.search(rf"\b({ITEM_PATTERN})s?\b", clause, re.I)
        item = None
        if mqty:
            qty = parse_qty(mqty.group(1))
            item = mqty.group(2).lower()
        elif mone:
            item = mone.group(1).lower()
        else:
            item = find_alias(clause)

        if item:
            size = parse_size(clause)
            mods = extract_modifiers(clause)
            cmds["adds"].append({"item": item, "qty": qty, "size_or_variant": size, "mods": mods})
    return cmds
