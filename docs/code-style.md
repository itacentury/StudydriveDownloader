# Code Style

Style conventions for this repository. These apply on every machine and do not depend on a global Claude configuration.

## Project-specific rules (non-obvious — read these first)

Only the Python release tooling has a toolchain: `ruff` (line length 100, rule set in `pyproject.toml`) and `mypy --strict`. The extension's JavaScript and CSS are **not linted or formatted by any tool**, so every JS/CSS rule below is human-checked. Everything below this block (`## Python` onwards) is the full human-oriented language reference.

**Engineering principles**

- **Do not touch unrelated code.**
- Prefer pure functions: output depends solely on input, no side effects, where feasible.
- Break code into small, focused, reusable functions or modules.
- Use early returns where they improve readability and reduce nesting.
- **Comments:** explain "why", not "what", used sparingly and only when non-obvious. Only document what is not obvious. Known limits of a workaround (what still goes wrong and why it is accepted) are worth a comment.

**Python**

- Target Python 3.11 (`requires-python`, ruff `target-version`, mypy `python_version`).
- **Annotate all local variables**, not just parameters and return types (`count: int = 0`). Always specify type parameters for generics; otherwise they default to `Any`.
- **Comprehensions:** no multiple `for` clauses or filter expressions — optimize for readability, not conciseness.
- **Lambdas:** if the body spans multiple lines or exceeds ~60–80 chars, use a named nested function instead.
- **Ternaries:** only when each of the true / `if` / else parts fits on one line; otherwise use a full `if`.
- **Naming:** never abbreviate by deleting letters within a word; avoid ambiguous abbreviations.
- **Docstrings:** minimal Sphinx-style for modules, classes, and functions.
- The scripts are run standalone (`uv run <script>.py`, and CI calls `python check_updates.py` without installing anything), so they use the **standard library only**. A new script must be added to `[tool.mypy] files`.

**JavaScript (extension)**

- Plain browser scripts: no modules, no bundler, no dependencies. Each content script is its own file and its own scope; a helper needed by scripts in different worlds (MAIN vs. isolated) has to be duplicated, with a comment pointing to the other copy.
- 4-space indentation; prefer double quotes.
- Top-level and named functions are `function` declarations; anonymous callbacks are arrow functions.
- **Treat everything from the page as untrusted:** data received through `window.postMessage`, the page's DOM and responses read by a MAIN-world hook can be forged by any page script. Validate it at the receiving end even if the sender already checked it.
- Code in the MAIN world must not break the page: wrap hooks in `try`/`catch`, always call the original function, and never delay the page's own response.
- **Optional destructured array parameter** defaults to `[]`, with element defaults on the left-hand side.
- No non-numeric properties on arrays (other than `length`) — use a `Map` or object instead.

**CSS (extension)**

- **Rules that hide Studydrive elements** (`hide_ads.css`) must override the site's own styles, so `!important` is expected there, and selectors may use the site's ids, utility classes and `:has()`. Give every rule a comment naming the element it hides; the site's markup changes without notice, and the comment is what tells a broken selector apart from an obsolete one.
- **The extension's own styles** (`spinner.css`) use meaningful, kebab-case class names that are unlikely to collide with the site's classes; don't qualify them with type selectors.
- **CSS declaration order:** group related properties logically (box model → layout → visual detail) so a rule reads top-down — not alphabetical.
- **CSS value hygiene:** prefer shorthand properties; omit the unit on `0` values; keep leading zeros (`0.5`, not `.5`); use 3-character hex where possible.

## Python

- Use `pathlib` instead of `os.path`.
- Keep imports at module top level.
- Add explicit type annotations everywhere possible — including local variables (`count: int = 0`, not just parameters and return types). For generic types, always specify type parameters; otherwise they default to `Any`.
- Prefer `dataclass` over untyped dictionaries where appropriate.
- Write minimal Sphinx-style docstrings for modules, classes, and functions.
- Prefer explicit exception handling over silent failures; catch specific exceptions.
- Prioritize readability, simplicity, and the Pythonic way.
- Use list comprehensions for concise list construction, but no multiple `for` clauses or filter expressions — optimize for readability, not conciseness.
- Use generators to iterate without holding the whole sequence in memory.
- Avoid mutable global state.
- Nested local functions/classes are fine when closing over a local variable; inner classes are fine.
- Lambdas are allowed; if the body spans multiple lines or exceeds ~60–80 chars, use a named nested function instead.
- Conditional (ternary) expressions are fine for simple cases — each of the true / `if` / else parts must fit on one line. Use a full `if` statement when it gets more complicated.
- Use decorators judiciously, only with a clear advantage. Avoid `staticmethod`; limit `classmethod`.
- Avoid "power features" (custom metaclasses, bytecode access, dynamic inheritance, reflection).
- Use `from __future__ import ...` to adopt modern syntax early; remove once the minimum supported Python version no longer needs it.
- Names are descriptive (functions, classes, variables, files, …). Avoid ambiguous abbreviations and never abbreviate by deleting letters within a word.
- Use getters/setters only when they carry meaningful behavior or non-trivial cost.
- Use parentheses sparingly: not in `return`/conditional statements unless for line continuation or to denote a tuple.

## JavaScript

- Use arrow functions for anonymous functions and callbacks, or to preserve lexical `this`.
- Prefer `const`; use `let` only for variables that are reassigned.
- Wrap async logic in `try`/`catch` (or a `.catch()` on the promise) so errors in asynchronous operations don't go uncaught; embrace Promises and `async`/`await`.
- Prefer template literals over string concatenation, especially when interpolating variables/expressions or building multi-line strings.
- Use destructuring to extract object/array properties succinctly, especially in function parameters; for an optional destructured array parameter default to `[]` and put element defaults on the left-hand side.
- Use the spread operator (`...`) to combine/clone arrays and objects; use rest parameters to collect variadic arguments into an array.
- Declare local variables close to first use to minimize scope, and initialize them as soon as possible.
- Do not put non-numeric properties on an array (other than `length`); use a `Map` or object instead.
- Use an object literal (`{}`) instead of `new Object()`.
- For named functions nested inside another function, assign the function to a local `const`.
- Generators may be used where they enable a useful abstraction.
