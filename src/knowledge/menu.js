'use strict';

// Knowledge base: everything the assistant knows about the menu.
// The single source of truth is knowledge/menu.json. Nothing outside this
// module reads that file or hard-codes an item, a price or the tax rate.

const fs = require('fs');
const path = require('path');

const DEFAULT_MENU_FILE = path.join(__dirname, '..', '..', 'knowledge', 'menu.json');

function norm(text) {
  return String(text ?? '')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

function titleCase(text) {
  return text.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function toCents(dollars) {
  return Math.round(Number(dollars) * 100);
}

function formatMoney(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Build a menu object from the parsed contents of menu.json.
 * Throws with a readable message when the data is malformed, so a bad edit
 * to the menu is caught at load time instead of producing wrong prices.
 */
function createMenu(data) {
  if (!data || typeof data !== 'object') throw new Error('Menu data must be an object');
  if (!(data.taxRate >= 0 && data.taxRate < 1)) throw new Error('Menu taxRate must be between 0 and 1');
  if (!Array.isArray(data.sizes) || !Array.isArray(data.categories)) {
    throw new Error('Menu must have "sizes" and "categories" lists');
  }

  const sizes = data.sizes.map((s) => ({ id: norm(s.id), name: norm(s.name) }));
  const sizeIds = new Set(sizes.map((s) => s.id));
  const sizeLookup = new Map();
  for (const s of sizes) {
    sizeLookup.set(s.id, s.id);
    sizeLookup.set(s.name, s.id);
  }

  const items = [];
  const itemLookup = new Map();
  const categories = data.categories.map((category) => {
    const entries = (category.items || []).map((raw) => {
      const name = norm(raw.name);
      if (!name) throw new Error(`Menu category "${category.id}" has an item without a name`);
      const sized = raw.prices && typeof raw.prices === 'object';
      const item = {
        name,
        displayName: titleCase(name),
        category: category.id,
        sized: Boolean(sized),
        priceCents: null,
        pricesCents: null,
      };
      if (sized) {
        item.pricesCents = {};
        for (const [size, price] of Object.entries(raw.prices)) {
          if (!sizeIds.has(size)) throw new Error(`Menu item "${name}" uses unknown size "${size}"`);
          item.pricesCents[size] = toCents(price);
        }
      } else if (Number.isFinite(raw.price)) {
        item.priceCents = toCents(raw.price);
      } else {
        throw new Error(`Menu item "${name}" needs a "price" or a "prices" table`);
      }
      for (const key of [name, ...(raw.aliases || []).map(norm)]) {
        if (itemLookup.has(key)) throw new Error(`Menu name "${key}" is used twice`);
        itemLookup.set(key, item);
      }
      items.push(item);
      return item;
    });
    return { id: category.id, name: category.name, icon: category.icon || '', items: entries };
  });

  const modifiers = (data.modifiers || []).map(norm);
  const modifierSet = new Set(modifiers);

  /** Find a menu item by name or alias. Tolerates case, spacing and a plural "s". */
  function findItem(name) {
    const key = norm(name);
    if (!key) return null;
    return itemLookup.get(key) || (key.endsWith('s') && itemLookup.get(key.slice(0, -1))) || null;
  }

  /** Turn "Large", "lg" and the like into a size id, or null. */
  function normalizeSize(size) {
    return sizeLookup.get(norm(size)) || null;
  }

  /** Return the modifier as the menu spells it, or null when it is not offered. */
  function normalizeModifier(modifier) {
    const key = norm(modifier);
    return modifierSet.has(key) ? key : null;
  }

  function sizeName(sizeId) {
    return sizes.find((s) => s.id === sizeId)?.name || sizeId;
  }

  /** Unit price in cents, or null when the item or size is not valid. */
  function priceCents(itemName, size) {
    const item = findItem(itemName);
    if (!item) return null;
    if (!item.sized) return item.priceCents;
    return item.pricesCents[normalizeSize(size)] ?? null;
  }

  /** The menu board shown to customers. */
  function toBoardText() {
    const width = 42;
    const rule = '─'.repeat(40);
    const title = `${String(data.restaurant || 'Menu').toUpperCase()}  MENU`;
    const left = Math.floor((width - title.length) / 2);
    const lines = [
      `╔${'═'.repeat(width)}╗`,
      `║${' '.repeat(left)}${title}${' '.repeat(width - left - title.length)}║`,
      `╚${'═'.repeat(width)}╝`,
    ];
    const sizedWidth = Math.max(12, ...items.filter((i) => i.sized).map((i) => i.displayName.length)) + 2;
    for (const category of categories) {
      lines.push('', `${category.icon}  ${category.name.toUpperCase()}`, rule);
      for (const item of category.items) {
        if (item.sized) {
          const prices = Object.entries(item.pricesCents)
            .map(([size, cents]) => `${size} ${formatMoney(cents)}`)
            .join('  ');
          lines.push(`  ${item.displayName.padEnd(sizedWidth)}${prices}`);
        } else {
          lines.push(`  ${`${item.displayName} `.padEnd(34, '.')} ${formatMoney(item.priceCents)}`);
        }
      }
    }
    lines.push('', rule, `  Tax: ${+(data.taxRate * 100).toFixed(2)}%`, rule);
    return lines.join('\n');
  }

  /** A compact description of the menu for the language model. */
  function toPromptText() {
    const lines = categories.map((category) => {
      const entries = category.items.map((item) => {
        if (!item.sized) return `${item.name} ${formatMoney(item.priceCents)}`;
        const prices = Object.entries(item.pricesCents)
          .map(([size, cents]) => `${size} ${formatMoney(cents)}`)
          .join(', ');
        return `${item.name} (${prices})`;
      });
      return `${category.name}: ${entries.join('; ')}`;
    });
    lines.push(`Sizes: ${sizes.map((s) => `${s.id} = ${s.name}`).join(', ')}`);
    lines.push(`Modifiers: ${modifiers.join(', ') || 'none'}`);
    return lines.join('\n');
  }

  return {
    restaurant: data.restaurant || 'OrderBuddy',
    taxRate: data.taxRate,
    sizes,
    categories,
    items,
    modifiers,
    findItem,
    normalizeSize,
    normalizeModifier,
    sizeName,
    priceCents,
    toBoardText,
    toPromptText,
  };
}

function loadMenu(file = DEFAULT_MENU_FILE) {
  return createMenu(JSON.parse(fs.readFileSync(file, 'utf8')));
}

/**
 * A menu that follows edits to the file: `current()` reloads when the file
 * has changed, so the menu can be edited without restarting the server.
 * If an edit leaves the file invalid, the last good menu stays in use.
 */
function createMenuSource(file = DEFAULT_MENU_FILE, { onError = console.error } = {}) {
  let menu = loadMenu(file);
  let loadedAt = fs.statSync(file).mtimeMs;
  return {
    current() {
      try {
        const modifiedAt = fs.statSync(file).mtimeMs;
        if (modifiedAt !== loadedAt) {
          loadedAt = modifiedAt;
          menu = loadMenu(file);
        }
      } catch (err) {
        onError(`Menu file could not be reloaded, keeping the previous menu: ${err.message}`);
      }
      return menu;
    },
  };
}

module.exports = { createMenu, loadMenu, createMenuSource, formatMoney, norm, DEFAULT_MENU_FILE };
