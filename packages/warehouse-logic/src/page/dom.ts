// Small DOM builders for the test page. Text is always set as text, never as HTML, so a value typed
// into the page can't turn into markup. Tailwind compiles the classes written here, so a class must
// appear whole in this file, in another page file or in src/index.html.

/** What a builder takes as children: a node or text, and `null` for nothing, which is left out. */
export type Child = Node | string | null;

function present(children: readonly Child[]): Array<Node | string> {
  return children.filter((child): child is Node | string => child !== null);
}

/** An element with optional classes and children; a string child becomes a text node. */
export function element<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  className = "",
  children: readonly Child[] = [],
): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  if (className !== "") {
    node.className = className;
  }
  node.append(...present(children));
  return node;
}

/** Replaces what an output region shows. */
export function show(output: HTMLElement, children: readonly Child[]): void {
  output.replaceChildren(...present(children));
}

/** The element with this id, which the page must have. */
export function byId<ElementType extends HTMLElement>(id: string): ElementType {
  const found = document.getElementById(id);
  if (found === null) {
    throw new Error(`The page has no element with id "${id}"`);
  }
  return found as ElementType;
}

/** The functions a result came from, as a quiet line under it. */
export function calls(written: readonly string[]): HTMLElement {
  return element("p", "calls", [
    element("span", "font-semibold", ["Ran"]),
    ...written.map((call) => element("code", "call", [call])),
  ]);
}

/** A line of text in the page's small style. */
export function note(text: string): HTMLElement {
  return element("p", "small", [text]);
}

export type Tone = "good" | "warn" | "bad" | "muted";

/** A short label in colour, for a result such as "Pass" or "Low stock". */
export function pill(text: string, tone: Tone): HTMLElement {
  const toneClass = { good: "pill-good", warn: "pill-warn", bad: "pill-bad", muted: "pill-muted" }[tone];
  return element("span", `pill ${toneClass}`, [text]);
}

/** A table row: its cells, and whether to mark it as failing. */
export interface Row {
  cells: readonly Child[];
  failing?: boolean;
}

/**
 * A table in a region that scrolls sideways on a narrow screen, so the page itself never does. The
 * region can take focus, so it can be scrolled from the keyboard, and is named by the caption, which
 * only a screen reader reads. Columns listed in `numeric` are aligned right.
 */
export function table(
  caption: string,
  headers: readonly string[],
  rows: ReadonlyArray<Row | readonly Child[]>,
  numeric: readonly number[] = [],
): HTMLElement {
  const align = (index: number): string => (numeric.includes(index) ? "text-right" : "text-left");
  const head = element("thead", "", [
    element(
      "tr",
      "",
      headers.map((header, index) => {
        const cell = element(
          "th",
          `border-b border-slate-200 px-2.5 py-2 text-xs font-bold whitespace-nowrap text-slate-700 ${align(index)}`,
          [header],
        );
        cell.scope = "col";
        return cell;
      }),
    ),
  ]);
  const body = element(
    "tbody",
    "",
    rows.map((row) => {
      const { cells, failing = false } = "cells" in row ? row : { cells: row };
      return element(
        "tr",
        failing ? "bg-rose-50" : "",
        cells.map((value, index) =>
          element("td", `border-b border-slate-100 px-2.5 py-2 align-top whitespace-nowrap ${align(index)}`, [value]),
        ),
      );
    }),
  );
  const tableNode = element("table", "w-full border-collapse text-sm tabular-nums", [
    element("caption", "sr-only", [caption]),
    head,
    body,
  ]);
  const region = element(
    "div",
    "min-w-0 overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700",
    [tableNode],
  );
  region.tabIndex = 0;
  region.setAttribute("role", "region");
  region.setAttribute("aria-label", caption);
  return region;
}

/** Fills a select with options, each a value and its label, and picks one. */
export function fillSelect(
  select: HTMLSelectElement,
  options: ReadonlyArray<readonly [string, string]>,
  selected?: string,
): void {
  select.replaceChildren(
    ...options.map(([value, label]) => {
      const option = element("option", "", [label]);
      option.value = value;
      return option;
    }),
  );
  if (selected !== undefined) {
    select.value = selected;
  }
}
