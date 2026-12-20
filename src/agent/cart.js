'use strict';

// The order itself. The cart applies structured actions, checks every one
// against the knowledge base, and computes all prices and totals. The language
// model never supplies a price.

const { formatMoney } = require('../knowledge/menu');

const MAX_QTY = 99;

function sameMods(a, b) {
  return a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
}

function plural(name, qty) {
  return qty === 1 || name.endsWith('s') ? name : `${name}s`;
}

function parseQty(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const qty = Number(value);
  return Number.isInteger(qty) ? qty : NaN;
}

class Cart {
  constructor() {
    /** @type {{item: string, size: string|null, qty: number, mods: string[], unitCents: number}[]} */
    this.lines = [];
  }

  get isEmpty() {
    return this.lines.length === 0;
  }

  /**
   * Apply one action from the interpreter.
   * Returns { applied, summary, problems }: `summary` is a short phrase for
   * what changed and `problems` are sentences to say to the customer.
   */
  apply(action, menu) {
    switch (action?.type) {
      case 'add':
        return this.#add(action, menu);
      case 'update':
        return this.#update(action, menu);
      case 'remove':
        return this.#remove(action, menu);
      case 'clear':
        this.lines = [];
        return { applied: true, summary: 'cleared your order', problems: [] };
      default:
        return { applied: false, summary: null, problems: [] };
    }
  }

  #add(action, menu) {
    const item = menu.findItem(action.item);
    if (!item) return fail(`Sorry, "${action.item ?? ''}" isn't on the menu.`);

    const qty = parseQty(action.qty, 1);
    if (!(qty >= 1 && qty <= MAX_QTY)) return fail(`How many ${plural(item.name, 2)} would you like?`);

    const size = item.sized ? menu.normalizeSize(action.size) : null;
    if (item.sized && menu.priceCents(item.name, size) === null) return fail(askSize(item, menu));

    const { mods, problems } = checkMods(action.mods, [], item, menu);
    const line = { item: item.name, size, qty, mods, unitCents: menu.priceCents(item.name, size) };

    const existing = this.lines.find(
      (l) => l.item === line.item && l.size === line.size && sameMods(l.mods, line.mods),
    );
    if (existing && existing.qty + qty <= MAX_QTY) existing.qty += qty;
    else this.lines.push(line);

    return { applied: true, summary: `added ${describeLine(line, menu)}`, problems };
  }

  #update(action, menu) {
    const line = this.#lineAt(action.line);
    if (!line) return fail("I couldn't find that item in your order.");

    // Work on a copy so a rejected update leaves the line untouched.
    const next = { ...line, mods: [...line.mods] };

    if (action.item !== undefined && action.item !== null) {
      const item = menu.findItem(action.item);
      if (!item) return fail(`Sorry, "${action.item}" isn't on the menu.`);
      next.item = item.name;
      if (!item.sized) next.size = null;
    }
    const item = menu.findItem(next.item);
    if (!item) return fail(`Sorry, ${next.item} is no longer on the menu.`);

    if (action.size !== undefined && action.size !== null && item.sized) {
      next.size = menu.normalizeSize(action.size);
    }
    if (item.sized && menu.priceCents(item.name, next.size) === null) return fail(askSize(item, menu));

    const qty = parseQty(action.qty, next.qty);
    if (qty === 0) return this.#remove(action, menu);
    if (!(qty >= 1 && qty <= MAX_QTY)) return fail(`How many ${plural(item.name, 2)} would you like?`);
    next.qty = qty;

    const removeMods = new Set(asList(action.removeMods).map((m) => menu.normalizeModifier(m) || m));
    const kept = next.mods.filter((m) => !removeMods.has(m));
    const { mods, problems } = checkMods(action.addMods, kept, item, menu);
    next.mods = mods;
    next.unitCents = menu.priceCents(item.name, next.size);

    Object.assign(line, next);
    return { applied: true, summary: `changed that to ${describeLine(line, menu)}`, problems };
  }

  #remove(action, menu) {
    const line = this.#lineAt(action.line);
    if (!line) return fail("I couldn't find that item in your order.");
    this.lines.splice(this.lines.indexOf(line), 1);
    return { applied: true, summary: `removed ${describeLine(line, menu)}`, problems: [] };
  }

  /** Lines are numbered from 1, the way they are shown to the model. */
  #lineAt(number) {
    const index = Number(number);
    return Number.isInteger(index) ? this.lines[index - 1] || null : null;
  }

  totals(menu) {
    const subtotalCents = this.lines.reduce((sum, l) => sum + l.unitCents * l.qty, 0);
    const taxCents = Math.round(subtotalCents * menu.taxRate);
    return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
  }

  /** Plain data for the API and for receipts. Money is in dollars. */
  snapshot(menu) {
    const { subtotalCents, taxCents, totalCents } = this.totals(menu);
    return {
      items: this.lines.map((l, i) => ({
        line: i + 1,
        item: l.item,
        size: l.size,
        qty: l.qty,
        mods: [...l.mods],
        unitPrice: l.unitCents / 100,
        lineTotal: (l.unitCents * l.qty) / 100,
      })),
      subtotal: subtotalCents / 100,
      tax: taxCents / 100,
      total: totalCents / 100,
    };
  }

  /** The order as numbered lines, for the language model. */
  toPromptText() {
    if (this.isEmpty) return '(empty)';
    return this.lines
      .map((l, i) => {
        const mods = l.mods.length ? ` (${l.mods.join(', ')})` : '';
        return `${i + 1}. ${l.qty}x ${l.size ? `${l.size} ` : ''}${l.item}${mods}`;
      })
      .join('\n');
  }

  /** The order as one spoken sentence fragment: "2 cheeseburgers and 1 large fries". */
  toSpeech(menu) {
    return joinList(this.lines.map((l) => describeLine(l, menu)));
  }

  /** What to say when the customer asks for the order or the total. */
  readback(menu) {
    if (this.isEmpty) return 'Your order is empty so far.';
    const { totalCents } = this.totals(menu);
    return `You have ${this.toSpeech(menu)}. Your total is ${formatMoney(totalCents)} with tax.`;
  }

  /** What to say when the order is placed. */
  checkoutSpeech(menu) {
    const { subtotalCents, taxCents, totalCents } = this.totals(menu);
    return (
      `Your order is ${this.toSpeech(menu)}. ` +
      `The subtotal is ${formatMoney(subtotalCents)}, tax is ${formatMoney(taxCents)}, ` +
      `and your total is ${formatMoney(totalCents)}.`
    );
  }
}

function fail(problem) {
  return { applied: false, summary: null, problems: [problem] };
}

function asList(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function askSize(item, menu) {
  const names = Object.keys(item.pricesCents).map((size) => menu.sizeName(size));
  return `What size would you like for the ${item.name}: ${joinList(names, 'or')}?`;
}

/** Add the requested modifiers that the menu offers; report the ones it does not. */
function checkMods(requested, existing, item, menu) {
  const mods = [...existing];
  const problems = [];
  for (const raw of asList(requested)) {
    const mod = menu.normalizeModifier(raw);
    if (!mod) problems.push(`Sorry, I can't do "${raw}" on the ${item.name}.`);
    else if (!mods.includes(mod)) mods.push(mod);
  }
  return { mods, problems };
}

function describeLine(line, menu) {
  const size = line.size ? `${menu.sizeName(line.size)} ` : '';
  const mods = line.mods.length ? ` with ${joinList(line.mods)}` : '';
  return `${line.qty} ${size}${plural(line.item, line.qty)}${mods}`;
}

function joinList(parts, word = 'and') {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} ${word} ${parts[parts.length - 1]}`;
}

module.exports = { Cart, joinList };
