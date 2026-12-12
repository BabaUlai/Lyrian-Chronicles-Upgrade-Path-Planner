# AI Development Rules & Project Architecture

## 1. High-Level Architecture & Flow
- **Single Source of Truth (`Store`):** All application state resides strictly inside `Store.state`. Never introduce global variables for UI or transient state.
- **Unidirectional Data Flow:** User Actions → `Store` Mutations / Helpers → `UI.render()` → DOM Update.
- **Local Data Sources Only:** Data is fetched strictly from local files (`classes.json`, `true-abilities.json`, `key-abilities.json`, `breakthroughs.json`, `keywords.json`). Do NOT introduce remote API calls, fetch fallbacks, or mock default arrays.
- **Pure HTML String Rendering:** View components generate clean HTML string payloads for container updates. Do not attach inline event listeners inside loop iterations; rely exclusively on central event delegation.

---

## 2. File & Section Organization (Order Preservation)
To keep the code clean and easily navigable for AI systems and human developers alike, maintain the numbered section structure in `script.js`:

1. `CORE DATA INITIALIZATION & CONSTANTS`
2. `STATE MANAGEMENT & DATA STORE`
3. `HELPER UTILITIES & GRAPH LOGIC`
4. `LAYOUT ALGORITHMS (GRAPH & TREE CALCULATIONS)`
5. `UI RENDER ENGINE`
6. `CANVAS INTERACTION MODULE (PAN / ZOOM / HOVER TRACING)`
7. `EVENT LISTENERS`
8. `INITIALIZATION`

### Rules for Modifying `script.js`:
- **Preserve Section Headers & JSDoc:** When editing code within a section, retain section header banners and JSDoc type annotations.
- **No Direct DOM Mutations for State:** Do not directly modify DOM nodes for state-driven UI changes. Update `Store.state` and call `UI.render()`.
- **Maintain Function Signatures:** Keep existing utility parameters and return types predictable.

---

## 3. Fragile & Guardrailed Code Areas
Do NOT alter or simplify the following logic blocks without explicit context and instructions:

- **`Canvas.setupHoverTracing()`:** Handles parent/child path highlighting across dynamic SVG paths and DOM elements.
- **Pointer Drag & Release Logic (`endDrag`, `pointerdown`, `pointermove`):** Uses pointer capture to handle multi-touch, stylus, and desktop mouse interactions across edge cases (e.g., `lostpointercapture`, window blur).
- **Spatial Positioning Algorithms (`Layouts.focus()` & `Layouts.full()`):** Handles graph layout calculations, depth offsets, and node alignment.
- **Wishlist & Local JSON Fetch Logic (`Store.fetchLocalData()`):** Handles asynchronous loading and schema mapping for external datasets.

---

## 4. Guidelines for AI Modifying Code
When making changes as an AI assistant, strictly follow these operational constraints:

1. **Self-Preservation & Rule Maintenance:**
   - If an architectural change, new module, or fragile logic area is introduced, update this `AI_RULES.md` file in the same turn.
   - Never remove or shorten comment banners or documentation notes in source files unless the underlying code is deleted or refactored with explicit permission.

2. **Minimal Touch / Surgical Edits:**
   - Edit only the functions or sections directly related to the user request.
   - Avoid reordering unrelated functions or reformatting unedited files.

3. **Incremental Testing Verification:**
   - Ensure modifications maintain full compatibility with existing listeners in Section 7 (`EVENT LISTENERS`).
   - Ensure all view modes (`tree`, `full`, `lineages`, `abilities`, `key-abilities`, `breakthroughs`, `keywords`, `wishlist`) remain supported by `UI.render()`.