# menu.py — knowledge base for the Python voice pipeline.
#
# The menu itself lives in ../knowledge/menu.json, the same file the web app
# reads, so items, prices, modifiers and the tax rate are defined in one place.
# Swap the file (see MENU_FILE below) and the whole pipeline follows.
# This module loads it and offers the lookups the rest of the pipeline uses.

import json
import os
from pathlib import Path

# Set MENU_FILE to use a different menu (a path relative to the repository
# root, or an absolute one). The web app honours the same variable.
_REPO_ROOT = Path(__file__).resolve().parent.parent
MENU_FILE = _REPO_ROOT / os.getenv("MENU_FILE", os.path.join("knowledge", "menu.json"))

with open(MENU_FILE, encoding="utf-8") as _f:
    _data = json.load(_f)

TAX_RATE = float(_data["taxRate"])

# Canonical menu: category -> item -> price, or item -> {size: price}
MENU = {
    category["id"]: {
        item["name"]: (dict(item["prices"]) if "prices" in item else float(item["price"]))
        for item in category["items"]
    }
    for category in _data["categories"]
}

# Spoken names that mean a menu item ("fry" -> "fries")
ITEM_ALIASES = {
    alias: item["name"]
    for category in _data["categories"]
    for item in category["items"]
    for alias in item.get("aliases", [])
}

# Size words -> size key ("small" -> "sm")
ALIASES = {}
for _size in _data["sizes"]:
    ALIASES[_size["name"]] = _size["id"]
    ALIASES[_size["id"]] = _size["id"]

SIZE_KEYS = {size["id"] for size in _data["sizes"]}
SIZE_NAMES = {size["id"]: size["name"] for size in _data["sizes"]}

# Allowed modifiers for simple customization (text only; they do not change price).
MODIFIER_LIST = list(_data["modifiers"])   # in menu order
MODIFIERS = set(MODIFIER_LIST)

def norm(s: str) -> str:
    return " ".join((s or "").lower().strip().split())

def find_item_category(item_name: str) -> str | None:
    n = norm(item_name)
    for cat, items in MENU.items():
        if isinstance(items, dict):
            if n in items:
                return cat
    return None

def options_for(item: str) -> list[str]:
    """Return available option keys (sizes/flavors) for an item."""
    item = norm(item)
    cat = find_item_category(item)
    if not cat:
        return []
    opts = MENU[cat][item]
    return list(opts.keys()) if isinstance(opts, dict) else []

def size_keys_for(item: str) -> set[str]:
    return set(options_for(item)) & SIZE_KEYS

def variant_keys_for(item: str) -> set[str]:
    return set(options_for(item)) - SIZE_KEYS

def pick_price(item: str, size_or_variant: str | None) -> float:
    """Return unit price for item at given size/variant."""
    item = norm(item)
    cat = find_item_category(item)
    if not cat:
        return 0.0
    options = MENU[cat][item]
    if isinstance(options, dict):
        key = size_or_variant
        if key not in options:
            return 0.0
        return float(options[key])
    try:
        return float(options)
    except Exception:
        return 0.0
