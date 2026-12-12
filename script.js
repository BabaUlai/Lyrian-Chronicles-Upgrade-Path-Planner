/**
 * ============================================================================
 * RPG PLANNER ARCHITECTURE
 * 
 * AI GUARDRAIL:
 * - Preserve section headers (1-8) and JSDoc annotations across all edits.
 * - State modifications MUST flow through Store methods or trigger UI.render().
 * - Do NOT remove pointer-capture guardrails or hover-tracing logic.
 * 
 * Flow Model:
 *   [Local JSON Files] -> Store.fetchLocalData() -> Store.state
 *   [User Inputs]       -> Store Mutations / Helpers -> UI.render() -> DOM Refresh
 * ============================================================================
 */

/* ==========================================================================
   1. CORE DATA INITIALIZATION & CONSTANTS
   ========================================================================== */

// Read inline payload embedded in the document
const DATA = JSON.parse(document.getElementById("payload").textContent);
const classes = DATA.classes;

/** @type {Record<string, Object>} Fast lookup table mapping Class ID to Class Object */
const byId = Object.fromEntries(classes.map(c => [c.id, c]));

/** @type {Record<string, string>} CSS variable mapping for RPG class role badges */
const ROLE_COLORS = {
  Striker: "var(--striker)", Controller: "var(--controller)", Utility: "var(--utility)",
  Support: "var(--support)", Defender: "var(--defender)", Healer: "var(--healer)",
  Artisan: "var(--artisan)", Specialist: "var(--specialist)", Gatherer: "var(--gatherer)"
};

// Build relational class adjacency graph (Parents = Prerequisites, Children = Unlocks)
const parents = {};
const children = {};
classes.forEach(c => { parents[c.id] = []; children[c.id] = []; });
classes.forEach(c => {
  c.gates.forEach(g => {
    if (g.kind === "classes") {
      g.ids.forEach(id => {
        if (!byId[id]) return;
        parents[c.id].push({ id, mode: g.mode });
        children[id].push({ id: c.id, mode: g.mode });
      });
    }
    if (g.kind === "points" && byId[g.id]) {
      parents[c.id].push({ id: g.id, mode: "points" });
      children[g.id].push({ id: c.id, mode: "points" });
    }
  });
});

/* ==========================================================================
   2. STATE MANAGEMENT & DATA STORE
   ========================================================================== */

/**
 * Central State Container
 * RULE: All state modifications must pass through Store methods or trigger UI.render()
 */
const Store = {
  state: {
    q: "",
    roles: new Set(),
    tiers: new Set(),
    view: "tree",
    selected: classes.find(c => c.name === "Mage")?.id || classes[0].id,
    selectedApiItem: null,
    cam: { x: 40, y: 40, k: 1 },
    abilities: [],
    keyAbilities: [],
    breakthroughs: [],
    keywords: [],
    taxonomy: null,
    wishlist: JSON.parse(localStorage.getItem("planner_wishlist") || "[]")
  },

  /**
   * Sets the active search query string and updates the view
   * @param {string} query
   */
  setQuery(query) {
    this.state.q = query.trim();
    UI.render();
  },

  /**
   * Toggles role filter inclusion
   * @param {string} role
   */
  toggleRole(role) {
    if (this.state.roles.has(role)) this.state.roles.delete(role);
    else this.state.roles.add(role);
    UI.render();
  },

  /**
   * Toggles tier filter inclusion
   * @param {number} tier
   */
  toggleTier(tier) {
    if (this.state.tiers.has(tier)) this.state.tiers.delete(tier);
    else this.state.tiers.add(tier);
    UI.render();
  },

  /**
   * Updates current active view mode
   * @param {string} view
   */
  setView(view) {
    this.state.view = view;
    UI.render();
  },

  /**
   * Sets the selected class node ID
   * @param {string} id
   */
  setSelected(id) {
    if (!byId[id]) return;
    this.state.selected = id;
    if (this.state.view === "lineages") this.state.view = "tree";
    UI.render();
  },

  /**
   * Sets the selected external API item (ability, key ability, breakthrough, keyword)
   * @param {Object|null} item
   */
  setSelectedApiItem(item) {
    this.state.selectedApiItem = item;
  },

  /** Persists wishlist state to browser local storage */
  saveWishlist() {
    localStorage.setItem("planner_wishlist", JSON.stringify(this.state.wishlist));
  },

  /**
   * Toggles an item in or out of the wishlist
   * @param {{ id: string, name: string, type: string }} item 
   */
  toggleWishlist(item) {
    const idx = this.state.wishlist.findIndex(w => w.id === item.id && w.type === item.type);
    if (idx >= 0) this.state.wishlist.splice(idx, 1);
    else this.state.wishlist.push(item);
    this.saveWishlist();
    UI.render();
  },

  /**
   * Checks if an item exists in the wishlist
   * @param {string} id 
   * @param {string} type 
   * @returns {boolean}
   */
  isWishlisted(id, type) {
    return this.state.wishlist.some(w => w.id === id && w.type === type);
  },

  /**
   * AI GUARDRAIL: Data Source Guardrail
   * Loads dataset strictly from local JSON files.
   * Do NOT introduce remote API calls or inline mock fallbacks here.
   */
 
  async fetchLocalData() {
    try {
      const [abRes, kaRes, btRes, kwRes, taxRes] = await Promise.all([
        fetch("true-abilities.json"),
        fetch("key-abilities.json"),
        fetch("breakthroughs.json"),
        fetch("keywords.json"),
        fetch("taxonomy.json")
      ]);

      if (taxRes.ok) {
        this.state.taxonomy = await taxRes.json();
      }

      if (abRes.ok) {
        const data = await abRes.json();
        if (Array.isArray(data)) {
          this.state.abilities = data.map(item => ({
            ...item,
            type: "Ability",
            description: item.description || item.effect || ""
          }));
        }
      }

      if (kaRes.ok) {
        const data = await kaRes.json();
        if (Array.isArray(data)) {
          this.state.keyAbilities = data.map(item => {
            const benefits = [item.benefit1, item.benefit2, item.benefit3, item.benefit4]
              .filter(Boolean)
              .map(b => `• ${b}`)
              .join("\n");
            return {
              ...item,
              type: "Key Ability",
              description: benefits || "No benefits listed."
            };
          });
        }
      }

      if (btRes.ok) {
        const data = await btRes.json();
        if (Array.isArray(data)) {
          this.state.breakthroughs = data.map(item => ({
            ...item,
            type: "Breakthrough",
            description: item.description || item.effect || ""
          }));
        }
      }

      if (kwRes.ok) {
        const data = await kwRes.json();
        if (Array.isArray(data)) this.state.keywords = data;
      }
    } catch (e) {
      console.warn("Error loading local JSON datasets.", e);
    } finally {
      UI.render();
    }
  }
};

/* ==========================================================================
   3. HELPER UTILITIES & GRAPH LOGIC
   ========================================================================== */

const Helpers = {
  roman: n => ["", "I", "II", "III", "IV"][n] || n,
  stars: n => "★".repeat(n || 0) + "☆".repeat(Math.max(0, 4 - (n || 0))),
  roleClass: c => "role-" + ((c.roles[0] || "utility").toLowerCase()),

  /**
   * Evaluates if a class matches current search query, role filter, and tier filter
   * @param {Object} c Class Object
   * @returns {boolean}
   */
  matchesFilter(c) {
    const { roles, tiers, q } = Store.state;
    if (roles.size && !c.roles.some(r => roles.has(r))) return false;
    if (tiers.size && !tiers.has(c.tier)) return false;
    if (!q) return true;
    const blob = (c.name + " " + c.roles.join(" ") + " " + c.req).toLowerCase();
    return blob.includes(q.toLowerCase());
  },

  /**
   * Human-readable string generator for class entry prerequisites
   * @param {Object} c Class Object
   * @returns {string[]}
   */
  gateSummary(c) {
    const bits = [];
    c.gates.forEach(g => {
      if (g.kind === "starter") bits.push("Starting class");
      if (g.kind === "any") bits.push("Any class mastered");
      if (g.kind === "tier2") bits.push("A tier II class mastered");
      if (g.kind === "two") bits.push("Two classes mastered" + (g.tier2 ? " (one tier II)" : ""));
      if (g.kind === "classes") bits.push((g.mode === "or" ? "One of: " : "All of: ") + g.ids.map(id => byId[id]?.name || id).join(", "));
      if (g.kind === "points") bits.push("Points in " + (byId[g.id]?.name || g.id));
      if (g.kind === "tags") bits.push(g.tags.join(" · "));
      if (g.kind === "other") bits.push("See official requirement");
    });
    return bits;
  },

  /**
   * Breadth-First Search (BFS) algorithm to calculate shortest unlock path to a class
   * @param {string} id Class ID
   * @returns {string[]} Chain of Class IDs
   */
  shortestChain(id) {
    const prev = {};
    const queue = [id];
    const seen = new Set([id]);
    while (queue.length) {
      const cur = queue.shift();
      const spec = parents[cur].filter(p => p.mode !== "points");
      if (!spec.length) {
        const chain = [cur];
        while (prev[chain[0]]) chain.unshift(prev[chain[0]]);
        return chain;
      }
      for (const p of spec) {
        if (!seen.has(p.id)) {
          seen.add(p.id);
          prev[p.id] = cur;
          queue.push(p.id);
        }
      }
    }
    return [id];
  },

  /**
   * Graph traversal to extract direct ancestors and descendants for visual node tracing
   * @param {string} targetId
   * @returns {{ nodeIds: Set<string>, edgeKeys: Set<string> }}
   */
  getAncestorsAndDescendants(targetId) {
    const nodeIds = new Set([targetId]);
    const edgeKeys = new Set();

    function walkUp(currId) {
      (parents[currId] || []).forEach(p => {
        edgeKeys.add(`${p.id}->${currId}`);
        if (!nodeIds.has(p.id)) {
          nodeIds.add(p.id);
          walkUp(p.id);
        }
      });
    }

    function walkDown(currId) {
      (children[currId] || []).forEach(ch => {
        edgeKeys.add(`${currId}->${ch.id}`);
        if (!nodeIds.has(ch.id)) {
          nodeIds.add(ch.id);
          walkDown(ch.id);
        }
      });
    }

    walkUp(targetId);
    walkDown(targetId);
    return { nodeIds, edgeKeys };
  },

  /**
   * Groups class networks into connected lineage families
   * @returns {string[][]} Array of Class ID arrays
   */
  getComponents() {
    const seen = new Set();
    const comps = [];
    classes.forEach(c => {
      if (seen.has(c.id)) return;
      const stack = [c.id];
      const comp = [];
      seen.add(c.id);
      while (stack.length) {
        const id = stack.pop();
        comp.push(id);
        [...(parents[id] || []), ...(children[id] || [])].forEach(p => {
          if (!seen.has(p.id)) { seen.add(p.id); stack.push(p.id); }
        });
      }
      comps.push(comp);
    });
    comps.sort((a, b) => b.length - a.length || byId[a[0]].name.localeCompare(byId[b[0]].name));
    return comps;
  },

  /**
   * Generates a descriptive title for a connected component lineage
   * @param {string[]} comp Component array of Class IDs
   * @returns {string}
   */
  titleOf(comp) {
    const nodes = comp.map(id => byId[id]);
    const roots = nodes.filter(c => !(parents[c.id] || []).length).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
    const root = roots[0] || nodes[0];
    return root.name + " line · " + comp.length;
  },



  /**
   * Generates dynamic legend markup using taxonomy.json categories if available
   */
  renderKeywordLegend() {
    const tax = Store.state.taxonomy;
    if (!tax || !tax.categories) return '';

    const legendItems = tax.categories.map(cat => {
      const symbol = cat.symbol || '✦';
      const color = cat.color || '#475467';
      const name = cat.name || cat.id;
      return `<span class="kw-legend-item"><span class="chip-badge" style="background: ${color};">${symbol}</span> ${name}</span>`;
    }).join('');

    return `
      <div class="kw-legend">
        <div class="kw-legend-title">Symbol Legend Key</div>
        <div class="kw-legend-items">
          ${legendItems}
        </div>
      </div>`;
  }
};

/* ==========================================================================
   4. LAYOUT ALGORITHMS (GRAPH & TREE CALCULATIONS)
   ========================================================================== */

/**
 * AI GUARDRAIL: Graph Geometry Calculation Engine
 * Do NOT alter spatial coordinates calculations without testing canvas rendering.
 */
const Layouts = {
  /** Calculates 2D spatial coordinates for focused unlock tree view */
  focus() {
    const id = Store.state.selected;
    const back = new Map([[id, 0]]);
    const fwd = new Map([[id, 0]]);

    function walk(map, nextOf, depth) {
      let edge = [id];
      for (let d = 0; d < depth; d++) {
        const nxt = [];
        for (const cur of edge) {
          for (const p of nextOf(cur)) {
            if (!map.has(p.id)) { map.set(p.id, d + 1); nxt.push(p.id); }
          }
        }
        edge = nxt;
      }
    }

    walk(back, cur => parents[cur] || [], 3);
    walk(fwd, cur => children[cur] || [], 2);

    const cols = new Map();
    back.forEach((d, nid) => { if (nid !== id) cols.set(nid, -d); });
    fwd.forEach((d, nid) => { if (nid !== id) cols.set(nid, d); });
    cols.set(id, 0);

    const c = byId[id];
    const ghosts = [];
    if (c.gates.some(g => g.kind === "any")) ghosts.push({ id: "ghost-any", name: "Any class mastered", col: -1 });
    if (c.gates.some(g => g.kind === "tier2")) ghosts.push({ id: "ghost-t2", name: "Any tier II mastered", col: -1 });
    if (c.gates.some(g => g.kind === "two")) ghosts.push({ id: "ghost-two", name: "Two classes mastered", col: -1 });
    if (c.gates.some(g => g.kind === "starter")) ghosts.push({ id: "ghost-start", name: "No class prerequisite", col: -1 });

    const grouped = new Map();
    cols.forEach((col, nid) => {
      if (!grouped.has(col)) grouped.set(col, []);
      grouped.get(col).push(nid);
    });
    ghosts.forEach(g => {
      if (!grouped.has(g.col)) grouped.set(g.col, []);
      grouped.get(g.col).push(g.id);
    });

    const colKeys = [...grouped.keys()].sort((a, b) => a - b);
    const NW = 196, NH = 74, GX = 250, GY = 16;
    const pos = {};
    let maxH = 0;

    colKeys.forEach(col => {
      const ids = grouped.get(col).sort((a, b) => (byId[a]?.name || a).localeCompare(byId[b]?.name || b));
      maxH = Math.max(maxH, ids.length * (NH + GY));
    });

    colKeys.forEach((col, i) => {
      const ids = grouped.get(col).sort((a, b) => (byId[a]?.name || a).localeCompare(byId[b]?.name || b));
      const h = ids.length * (NH + GY);
      const y0 = (maxH - h) / 2;
      ids.forEach((nid, j) => { pos[nid] = { x: i * GX, y: y0 + j * (NH + GY) }; });
    });

    const edges = [];
    classes.forEach(node => {
      if (!pos[node.id]) return;
      node.gates.forEach(g => {
        if (g.kind === "classes") g.ids.forEach(pid => {
          if (pos[pid]) edges.push({ from: pid, to: node.id, mode: g.mode });
        });
        if (g.kind === "points" && pos[g.id]) edges.push({ from: g.id, to: node.id, mode: "points" });
      });
    });
    ghosts.forEach(g => edges.push({ from: g.id, to: id, mode: "or" }));

    return { pos, edges, ghosts, width: colKeys.length * GX, height: maxH + 20 };
  },

  /** Calculates 2D grid placement for full class tree view */
  full() {
    const comps = Helpers.getComponents();
    const linked = comps.filter(c => c.length > 1);
    const isolated = comps.filter(c => c.length === 1);
    const bands = [];

    linked.forEach(comp => bands.push({ title: Helpers.titleOf(comp), ids: comp, isolated: false }));
    if (isolated.length) bands.push({ title: "No class-to-class link", ids: isolated.map(c => c[0]), isolated: true });

    const NW = 156, NH = 46, GX = 16, GY = 14, TIER = 72, PAD = 28, LABEL = 26;
    const pitch = NW + GX;
    const cols = 6;
    const pos = {};
    const bandBoxes = [];
    let y = 16;
    let maxW = 720;

    function avg(list, index) {
      const nums = (list || []).map(p => index[p.id]).filter(n => n != null);
      return nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 999;
    }

    function orderTiers(byTier) {
      const index = {};
      for (let pass = 0; pass < 4; pass++) {
        [1, 2, 3].forEach(t => byTier[t].forEach((id, i) => index[id] = i));
        [2, 3].forEach(t => byTier[t].sort((a, b) => avg(parents[a], index) - avg(parents[b], index) || byId[a].name.localeCompare(byId[b].name)));
        [1, 2].forEach(t => byTier[t].sort((a, b) => avg(children[a], index) - avg(children[b], index) || byId[a].name.localeCompare(byId[b].name)));
      }
    }

    function place(ids, y0, stagger) {
      ids.forEach((id, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const brick = (row + stagger) % 2 ? pitch / 2 : 0;
        pos[id] = { x: PAD + brick + col * pitch, y: y0 + row * (NH + GY) };
      });
      const rows = Math.ceil(ids.length / cols) || 1;
      return rows * (NH + GY);
    }

    bands.forEach(band => {
      const top = y + LABEL;
      let used = 8;
      let bandW = PAD + cols * pitch + pitch / 2 + 16;
      if (band.isolated) {
        const ids = band.ids.slice().sort((a, b) => byId[a].tier - byId[b].tier || byId[a].name.localeCompare(byId[b].name));
        used = place(ids, top, 0);
      } else {
        const byTier = {1: [], 2: [], 3: []};
        band.ids.forEach(id => (byTier[byId[id].tier || 1] || byTier[1]).push(id));
        [1, 2, 3].forEach(t => byTier[t].sort((a, b) => byId[a].name.localeCompare(byId[b].name)));
        orderTiers(byTier);
        let cursor = top;
        [1, 2, 3].forEach((t, i) => {
          if (!byTier[t].length) return;
          const h = place(byTier[t], cursor, i);
          cursor += h + TIER - GY;
        });
        used = cursor - top;
      }
      const bandH = LABEL + used + 10;
      bandBoxes.push({ title: band.title, x: 10, y, w: bandW, h: bandH });
      maxW = Math.max(maxW, bandW + 20);
      y += bandH + 22;
    });

    const edges = [];
    classes.forEach(node => {
      node.gates.forEach(g => {
        if (g.kind === "classes") g.ids.forEach(pid => {
          if (pos[pid] && pos[node.id]) edges.push({ from: pid, to: node.id, mode: g.mode });
        });
        if (g.kind === "points" && pos[g.id] && pos[node.id]) edges.push({ from: g.id, to: node.id, mode: "points" });
      });
    });

    return { pos, edges, bandBoxes, width: maxW, height: y + 20, NW, NH };
  }
};

/* ==========================================================================
   5. UI RENDER ENGINE
   ========================================================================== */

/**
 * UI Rendering Controller
 * RULE: All views generate standard HTML strings and update DOM targets cleanly.
 */
const UI = {
  render() {
    this.stats();
    this.filters();
    this.list();
    this.detail();

    const { view, abilities, keyAbilities, breakthroughs } = Store.state;
    if (view === "tree") this.tree();
    else if (view === "full") this.fullTree();
    else if (view === "lineages") this.lineages();
    else if (view === "abilities") this.apiGrid(abilities, "Abilities");
    else if (view === "key-abilities") this.apiGrid(keyAbilities, "Key Abilities");
    else if (view === "breakthroughs") this.apiGrid(breakthroughs, "Breakthroughs");
    else if (view === "keywords") this.keywordsGrid();
    else if (view === "wishlist") this.wishlistGrid();
  },

  stats() {
    const t1 = classes.filter(c => c.tier === 1).length;
    const t2 = classes.filter(c => c.tier === 2).length;
    const t3 = classes.filter(c => c.tier === 3).length;
    const starters = classes.filter(c => c.gates.some(g => g.kind === "starter")).length;
    document.getElementById("stats").innerHTML = [
      [classes.length, "Classes"], [starters, "Starters"], [t1, "Tier I"], [t2, "Tier II"], [t3, "Tier III"]
    ].map(([n, l]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join("");
  },

  filters() {
    const { roles, tiers, view } = Store.state;
    const allRoles = [...new Set(classes.flatMap(c => c.roles))];
    const isClassView = ["tree", "full", "lineages"].includes(view);

    document.getElementById("roles").style.display = isClassView ? "flex" : "none";
    document.getElementById("tiers").style.display = isClassView ? "flex" : "none";

    document.getElementById("roles").innerHTML = allRoles.map(r =>
      `<button class="chip ${roles.has(r) ? "on" : ""}" data-role="${r}"><i class="dot" style="background:${ROLE_COLORS[r]}"></i>${r}</button>`
    ).join("");

    document.getElementById("tiers").innerHTML = [1, 2, 3].map(t =>
      `<button class="chip ${tiers.has(t) ? "on" : ""}" data-tier="${t}">Tier ${Helpers.roman(t)}</button>`
    ).join("");

    document.getElementById("views").innerHTML = [
      ["tree", "Unlock path"], ["full", "Full tree"], ["lineages", "Lineages"],
      ["abilities", "Abilities"], ["key-abilities", "Key Abilities"], ["breakthroughs", "Breakthroughs"], ["keywords", "Keywords"], ["wishlist", `Wish List (${Store.state.wishlist.length})`]
    ].map(([id, label]) => `<button class="viewbtn ${view === id ? "on" : ""}" data-view="${id}">${label}</button>`).join("");
  },

  list() {
    const { view, abilities, keyAbilities, breakthroughs, keywords, wishlist, selected, selectedApiItem, q } = Store.state;
    const listHead = document.getElementById("listTitle");

    if (view === "abilities") {
      listHead.textContent = "Abilities";
      const filtered = abilities.filter(a => !q || a.name.toLowerCase().includes(q.toLowerCase()));
      document.getElementById("count").textContent = filtered.length + " items";
      document.getElementById("list").innerHTML = filtered.map(a => `
        <button class="classbtn ${selectedApiItem?.id === a.id ? "active" : ""}" data-api-id="${a.id}" data-type="ability">
          <span><div class="cname">${a.name}</div><div class="cmeta">Ability</div></span>
        </button>`).join("") || `<div class="empty">No abilities found.</div>`;
    } else if (view === "key-abilities") {
      listHead.textContent = "Key Abilities";
      const filtered = keyAbilities.filter(k => !q || (k.name + " " + k.description).toLowerCase().includes(q.toLowerCase()));
      document.getElementById("count").textContent = filtered.length + " items";
      document.getElementById("list").innerHTML = filtered.map(k => `
        <button class="classbtn ${selectedApiItem?.id === k.id ? "active" : ""}" data-api-id="${k.id}" data-type="key-ability">
          <span><div class="cname">${k.name}</div><div class="cmeta">Key Ability</div></span>
        </button>`).join("") || `<div class="empty">No key abilities found.</div>`;
    } else if (view === "breakthroughs") {
      listHead.textContent = "Breakthroughs";
      const filtered = breakthroughs.filter(b => !q || b.name.toLowerCase().includes(q.toLowerCase()));
      document.getElementById("count").textContent = filtered.length + " items";
      document.getElementById("list").innerHTML = filtered.map(b => `
        <button class="classbtn ${selectedApiItem?.id === b.id ? "active" : ""}" data-api-id="${b.id}" data-type="breakthrough">
          <span><div class="cname">${b.name}</div><div class="cmeta">Breakthrough</div></span>
        </button>`).join("") || `<div class="empty">No breakthroughs found.</div>`;
    } else if (view === "keywords") {
      listHead.textContent = "Keywords";
      const filtered = keywords.filter(item => {
        if (!q) return true;
        const query = q.toLowerCase();
        if (item.searchText && item.searchText.toLowerCase().includes(query)) return true;
        const categoriesBlob = (item.categories || []).join(' ');
        const effectsBlob = (item.effects || []).map(e => `${e.axis} ${e.direction} ${e.summary}`).join(' ');
        const fallbackBlob = `${item.name} ${item.summary || ''} ${item.descriptionText || ''} ${item.polarity || ''} ${categoriesBlob} ${effectsBlob}`;
        return fallbackBlob.toLowerCase().includes(query);
      });
      document.getElementById("count").textContent = filtered.length + " items";
      document.getElementById("list").innerHTML = filtered.map(k => {
        const color = k.color || '#3dbea8';
        const symbol = k.symbol || '✦';
        return `
        <button class="classbtn ${selectedApiItem?.id === k.id ? "active" : ""}" data-api-id="${k.id}" data-type="keyword">
          <span>
            <div class="cname" style="display:flex; align-items:center; gap:6px;">
              <span class="chip-badge" style="background:${color}; padding: 1px 6px; font-size:10px;">${symbol}</span>
              ${k.name}
            </div>
            <div class="cmeta">${k.summary || k.primaryCategory || 'Keyword'}</div>
          </span>
        </button>`;
      }).join("") || `<div class="empty">No keywords found.</div>`;
    } else if (view === "wishlist") {
      listHead.textContent = "Wish List";
      document.getElementById("count").textContent = wishlist.length + " items";
      document.getElementById("list").innerHTML = wishlist.map(w => `
        <button class="classbtn" data-api-id="${w.id}" data-type="${w.type.toLowerCase().replace(/\s+/g, '-')}">
          <span><div class="cname">${w.name}</div><div class="cmeta">${w.type}</div></span>
        </button>`).join("") || `<div class="empty">Wish list empty.</div>`;
    } else {
      listHead.textContent = "Classes";
      const shown = classes.filter(c => Helpers.matchesFilter(c));
      document.getElementById("count").textContent = shown.length + " shown";
      document.getElementById("list").innerHTML = shown.map(c => `
        <button class="classbtn ${c.id === selected ? "active" : ""}" data-id="${c.id}">
          <img class="thumb" alt="" src="${c.image}" onerror="this.style.visibility='hidden'" />
          <span>
            <div class="cname">${c.name}</div>
            <div class="cmeta">Tier ${Helpers.roman(c.tier)} · ${c.roles.join(" / ") || "—"} · ${Helpers.stars(c.difficulty)}</div>
          </span>
        </button>`).join("") || `<div class="empty">No classes match.</div>`;
    }
  },

  detail() {
    const { view, selectedApiItem, selected } = Store.state;
    if (["abilities", "key-abilities", "breakthroughs", "keywords", "wishlist"].includes(view)) {
      const item = selectedApiItem;
      if (!item) {
        document.getElementById("detail").innerHTML = `<div class="dbody"><p class="empty">Select an item to view full information.</p></div>`;
        return;
      }

      if (item.type === "Keyword" || view === "keywords") {
        const added = Store.isWishlisted(item.id, "Keyword");
        const tax = Store.state.taxonomy;
        
        // Lookup polarity metadata from taxonomy.json
        const polarityObj = tax?.polarities?.find(p => p.id === item.polarity);
        const polaritySymbol = polarityObj?.symbol || (item.polarity === 'negative' ? '−' : item.polarity === 'positive' ? '+' : '·');
        const polarityName = polarityObj?.name || item.polarity || 'Rule';
        const badgeColor = polarityObj?.color || (item.polarity === 'negative' ? '#B42318' : item.polarity === 'positive' ? '#067647' : '#475467');
        const badgeText = `${polaritySymbol} ${polarityName}`;

        const color = item.color || "#3dbea8";
        const symbol = item.symbol || "✦";
        const category = item.primaryCategory || "Rule";

        const effectsList = item.effects ? item.effects.map(eff => {
          const axisObj = tax?.effects?.find(a => a.id === eff.axis);
          const axisLabel = axisObj ? axisObj.name : eff.axis;
          return `
            <div class="effect-box">
              <div class="effect-head">${axisLabel} (${eff.direction || 'effect'})</div>
              <div>${eff.summary || eff.desc || ''}</div>
            </div>
          `;
        }).join('') : '';

        document.getElementById("detail").innerHTML = `
          <div class="dbody">
            <h2 class="dtitle">${item.name}</h2>
            <div class="badges">
              <span class="chip-badge" style="background:${color};">${symbol} ${category}</span>
              <span class="badge" style="color:${badgeColor}; border-color:${badgeColor};">${badgeText}</span>
            </div>
            ${item.summary ? `<h3>Summary</h3><div class="req">${item.summary}</div>` : ''}
            <h3>Official Rule</h3>
            <div class="req">${item.description || item.descriptionText || item.req || "No additional rule text available."}</div>
            ${effectsList ? `<h3>Effect Axes</h3>${effectsList}` : ''}
            <button class="wish-btn ${added ? "added" : ""}" id="detailWishBtn">
              ${added ? "★ Saved in Wish List" : "+ Add Keyword to Wish List"}
            </button>
          </div>`;

        document.getElementById("detailWishBtn")?.addEventListener("click", () => {
          Store.toggleWishlist({ id: item.id, name: item.name, type: "Keyword" });
        });
        return;
      }

      const itemType = item.type || (view === "abilities" ? "Ability" : view === "key-abilities" ? "Key Ability" : "Breakthrough");
      const added = Store.isWishlisted(item.id, itemType);

      let metaBadges = [];
      if (item.apCost) metaBadges.push(`${item.apCost} AP`);
      if (item.manaCost) metaBadges.push(`${item.manaCost} Mana`);
      if (item.rpCost) metaBadges.push(`${item.rpCost} RP`);
      if (item.cost) metaBadges.push(`${item.cost} Cost`);
      if (item.range) metaBadges.push(`Range: ${item.range}`);

      document.getElementById("detail").innerHTML = `
        <div class="dbody">
          <h2 class="dtitle">${item.name}</h2>
          <div class="badges">
            <span class="badge">${itemType}</span>
            ${metaBadges.map(b => `<span class="badge">${b}</span>`).join("")}
          </div>
          ${item.keywords ? `
            <h3>Keywords</h3>
            <div class="badges" style="margin-top: 6px; gap: 6px; flex-wrap: wrap;">
              ${(() => {
                const keywordMap = new Map(Store.state.keywords.map(k => [k.name.toLowerCase().trim(), k]));
                return item.keywords.split(',').map(s => s.trim()).filter(Boolean).map(kwName => {
                  const kwObj = keywordMap.get(kwName.toLowerCase());
                  if (kwObj) {
                    const color = kwObj.color || '#475467';
                    const symbol = kwObj.symbol || '✦';
                    return `<span class="chip-badge" style="background:${color}; padding: 2px 8px; font-size: 11px;">${symbol}${kwObj.name}</span>`;
                  }
                  return `<span class="badge">${kwName}</span>`;
                }).join(' ');
              })()}
            </div>
          ` : ''}
          ${(item.requirement || item.requirements) ? `
            <h3>Requirements</h3>
            <div class="req">${item.requirement || item.requirements}</div>
          ` : ''}
          <h3>Description</h3>
          <div class="req" style="white-space: pre-wrap;">${item.description || item.req || item.effect || "No additional description available."}</div>
          <button class="wish-btn ${added ? "added" : ""}" id="detailWishBtn">
            ${added ? "★ Saved in Wish List" : "+ Add to Wish List"}
          </button>
        </div>`;

      document.getElementById("detailWishBtn")?.addEventListener("click", () => {
        Store.toggleWishlist({ id: item.id, name: item.name, type: itemType });
      });
      return;
    }

    const c = byId[selected];
    const unlocks = children[c.id] || [];
    const chain = Helpers.shortestChain(c.id);

    document.getElementById("detail").innerHTML = `
      <img class="portraitlg" alt="" src="${c.image}" onerror="this.style.display='none'" />
      <div class="dbody">
        <h2 class="dtitle">${c.name}</h2>
        <div class="badges">
          <span class="badge">Tier ${Helpers.roman(c.tier)}</span>
          <span class="badge">${Helpers.stars(c.difficulty)} difficulty</span>
          ${c.roles.map(r => `<span class="badge role" style="border-color:${ROLE_COLORS[r]}">${r}</span>`).join("")}
        </div>
        <h3>Official requirement</h3>
        <div class="req">${c.req || "—"}</div>
        <h3>Read as</h3>
        <ul class="clean">${Helpers.gateSummary(c).map(b => `<li>${b}</li>`).join("") || "<li>—</li>"}</ul>
        <h3>One way in</h3>
        <div class="cmeta">${chain.map(id => byId[id].name).join(" → ")}</div>
        <h3>Directly unlocks</h3>
        <ul class="clean">${unlocks.length ? unlocks.map(u => `<li><button data-id="${u.id}">${byId[u.id].name} <span class="or">${u.mode === "or" ? "ONE OF" : u.mode === "points" ? "POINTS" : "REQUIRED"}</span></button></li>`).join("") : "<li>No specific class lists this as a mastery prerequisite.</li>"}</ul>
        <p><a class="ulink" href="${c.url}" target="_blank" rel="noopener">Open on Angel's Sword →</a></p>
      </div>`;
  },

  tree() {
    this.stagePrep("Unlock path");
    const { pos, edges, ghosts, width, height } = Layouts.focus();
    const world = document.getElementById("world");

    const svgEdges = edges.map(e => {
      const a = pos[e.from], b = pos[e.to];
      const x1 = a.x + 196, y1 = a.y + 34, x2 = b.x, y2 = b.y + 34;
      const mid = (x1 + x2) / 2;
      const dash = e.mode === "or" ? "6 5" : e.mode === "points" ? "2 4" : "";
      return `<path data-from="${e.from}" data-to="${e.to}" d="M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}" fill="none" stroke="${e.mode === "and" ? "#e4c27a" : "#8d7a52"}" stroke-width="1.6" ${dash ? `stroke-dasharray="${dash}"` : ""} />`;
    }).join("");

    const nodes = Object.entries(pos).map(([nid, p]) => {
      const ghost = ghosts.find(g => g.id === nid);
      if (ghost) return `<button class="node ghost" style="left:${p.x}px;top:${p.y}px" disabled><div class="ntier">Gate</div><div class="nname">${ghost.name}</div></button>`;
      const c = byId[nid];
      return `<button class="node ${Helpers.roleClass(c)} ${c.id === Store.state.selected ? "sel" : ""}" style="left:${p.x}px;top:${p.y}px" data-id="${c.id}"><div class="ntier">Tier ${Helpers.roman(c.tier)} · ${Helpers.stars(c.difficulty)}</div><div class="nname">${c.name}</div><div class="nroles">${c.roles.join(" / ") || "—"}</div></button>`;
    }).join("");

    world.innerHTML = `<svg class="edges" width="${width}" height="${height}">${svgEdges}</svg>${nodes}`;
    world.style.width = width + "px";
    world.style.height = height + "px";

    Canvas.fit();
    Canvas.setupHoverTracing();
  },

  fullTree() {
    this.stagePrep("Full unlock tree");
    const { pos, edges, bandBoxes, width, height, NW, NH } = Layouts.full();
    const { selected, q, roles, tiers } = Store.state;
    const query = q.toLowerCase();

    const svgEdges = edges.map(e => {
      const a = pos[e.from], b = pos[e.to];
      const x1 = a.x + NW / 2, y1 = a.y + NH, x2 = b.x + NW / 2, y2 = b.y;
      const mid = (y1 + y2) / 2;
      const dash = e.mode === "or" ? "6 5" : e.mode === "points" ? "2 4" : "";
      return `<path data-from="${e.from}" data-to="${e.to}" d="M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}" fill="none" stroke="rgba(228,194,122,.55)" stroke-width="1.6" ${dash ? `stroke-dasharray="${dash}"` : ""} />`;
    }).join("");

    const bands = bandBoxes.map(b => `<div class="band" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"><span>${b.title}</span></div>`).join("");
    const nodes = Object.entries(pos).map(([nid, p]) => {
      const c = byId[nid];
      const dim = (query && !Helpers.matchesFilter(c)) || (roles.size && !c.roles.some(r => roles.has(r))) || (tiers.size && !tiers.has(c.tier));
      return `<button class="node compact ${Helpers.roleClass(c)} ${c.id === selected ? "sel" : ""} ${dim ? "dim" : ""}" style="left:${p.x}px;top:${p.y}px" data-id="${c.id}"><div class="ntier">Tier ${Helpers.roman(c.tier)}</div><div class="nname">${c.name}</div><div class="nroles">${c.roles[0] || "—"}</div></button>`;
    }).join("");

    const world = document.getElementById("world");
    world.innerHTML = `<svg class="edges" width="${width}" height="${height}">${svgEdges}</svg>${bands}${nodes}<div class="pathtip" id="pathtip" hidden></div>`;
    world.style.width = width + "px";
    world.style.height = height + "px";

    Canvas.fit();
    Canvas.setupHoverTracing();
    if (query && pos[selected]) Canvas.centerOn(selected);
  },

  lineages() {
    this.stagePrepGrid("Lineages");
    const comps = Helpers.getComponents().filter(comp => comp.some(id => Helpers.matchesFilter(byId[id])));
    document.getElementById("lineages").innerHTML = comps.map(comp => {
      const nodes = comp.map(id => byId[id]).filter(Helpers.matchesFilter);
      const title = nodes.slice().sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name))[0]?.name || "Lineage";
      const cols = [1, 2, 3].map(t => nodes.filter(c => c.tier === t));
      return `<section class="family"><h3>${title} line · ${comp.length} class${comp.length > 1 ? "es" : ""}</h3>
        <div class="tierrow">${[1, 2, 3].map(t => `<div class="tiercol"><h4>Tier ${Helpers.roman(t)}</h4>${cols[t - 1].map(c => `<button class="mini ${c.id === Store.state.selected ? "active" : ""}" data-id="${c.id}">${c.name}</button>`).join("") || `<div class="cmeta">—</div>`}</div>`).join("")}</div>
      </section>`;
    }).join("") || `<div class="empty">No lineages match.</div>`;
  },

  keywordsGrid() {
    this.stagePrepGrid("Keywords");
    const { keywords, q, selectedApiItem } = Store.state;
    const filtered = keywords.filter(item => {
      if (!q) return true;
      const query = q.toLowerCase();
      if (item.searchText && item.searchText.toLowerCase().includes(query)) return true;
      const categoriesBlob = (item.categories || []).join(' ');
      const effectsBlob = (item.effects || []).map(e => `${e.axis} ${e.direction} ${e.summary}`).join(' ');
      const fallbackBlob = `${item.name} ${item.summary || ''} ${item.descriptionText || ''} ${item.polarity || ''} ${categoriesBlob} ${effectsBlob}`;
      return fallbackBlob.toLowerCase().includes(query);
    });
    
    if (!selectedApiItem && filtered.length > 0) {
      Store.setSelectedApiItem(filtered[0]);
    }

    const pillsMarkup = filtered.map(item => {
      const color = item.color || '#3dbea8';
      const symbol = item.symbol || '✦';
      const isActive = selectedApiItem?.id === item.id ? 'active' : '';
      return `
        <div class="pill-item ${isActive}" data-pill-id="${item.id}" data-api-id="${item.id}" data-type="keyword">
          <span class="chip-badge" style="background: ${color};">${symbol}</span>
          ${item.name}
        </div>`;
    }).join('');

    const legendMarkup = Helpers.renderKeywordLegend();

    document.getElementById("lineages").innerHTML = `
      <div class="lineages" id="lineages">
        ${legendMarkup}
        <div class="family">
          <h3>Keywords (${filtered.length})</h3>
          <div class="pill-grid">
            ${pillsMarkup || '<div class="empty">No matching keywords found.</div>'}
          </div>
        </div>
      </div>`;
  },

 apiGrid(data, type) {
    this.stagePrepGrid(type);
    const { q, keywords } = Store.state;
    const filtered = data.filter(item => !q || (item.name + " " + (item.description || item.req || '')).toLowerCase().includes(q.toLowerCase()));
    
    // Fast lookup map for loaded keyword objects by name
    const keywordMap = new Map(keywords.map(k => [k.name.toLowerCase().trim(), k]));

    // Keyword legend markup (shown on Abilities view when keywords exist)
  // Dynamic Legend from taxonomy for Abilities and Keywords
    const legendMarkup = (type === "Abilities" || type === "Keywords") ? Helpers.renderKeywordLegend() : '';

    document.getElementById("lineages").innerHTML = `
      <div class="lineages">
        ${legendMarkup}
        <div class="family">
          <h3>${type} (${filtered.length})</h3>
          <div class="tierrow" style="grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px;">
            ${filtered.map(item => {
              const itemType = type === "Abilities" ? "Ability" : type === "Key Abilities" ? "Key Ability" : "Breakthrough";
              const added = Store.isWishlisted(item.id, itemType);
              
              // Parse and format keywords for ability cards
              let keywordsMarkup = '';
              if (item.keywords) {
                const kwList = item.keywords.split(',').map(s => s.trim()).filter(Boolean);
                if (kwList.length > 0) {
                  keywordsMarkup = `
                    <div class="badges" style="margin: 6px 0; gap: 4px; flex-wrap: wrap;">
                      ${kwList.map(kwName => {
                        const kwObj = keywordMap.get(kwName.toLowerCase());
                        if (kwObj) {
                          const color = kwObj.color || '#475467';
                          const symbol = kwObj.symbol || '✦';
                          return `<span class="chip-badge" style="background:${color}; padding: 1px 6px; font-size:10px;" title="${kwObj.summary || ''}">${symbol} ${kwObj.name}</span>`;
                        }
                        return `<span class="badge" style="font-size: 10px;">${kwName}</span>`;
                      }).join('')}
                    </div>`;
                }
              }

              return `
                <div class="mini" style="height: auto; padding: 10px;">
                  <div style="font-weight: 560; color: var(--gold); font-size: 14px;">${item.name}</div>${keywordsMarkup}
                  <div class="cmeta" style="margin: 6px 0; font-size: 12px; line-height: 1.3; white-space: pre-wrap;">
                    ${item.description || item.req || item.effect || 'No description provided.'}
                  </div>
                  <button class="wish-btn ${added ? 'added' : ''}" data-wish-id="${item.id}" data-wish-name="${item.name.replace(/"/g, '&quot;')}" data-wish-type="${itemType}">
                    ${added ? '★ In Wish List' : '+ Add to Wish List'}
                  </button>
                </div>`;
            }).join('') || '<div class="empty">No matching items found.</div>'}
          </div>
        </div>
      </div>`;
  },

  wishlistGrid() {
    this.stagePrepGrid("Wish List");
    const { wishlist } = Store.state;
    document.getElementById("lineages").innerHTML = `
      <div class="lineages">
        <div class="family">
          <h3>Wish List Items (${wishlist.length})</h3>
          <div class="tierrow" style="grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px;">
            ${wishlist.map(item => `
              <div class="mini" style="height: auto; padding: 10px;">
                <span class="badge" style="float: right;">${item.type}</span>
                <div style="font-weight: 560; color: var(--gold); font-size: 14px;">${item.name}</div>
                <button class="wish-btn added" data-wish-id="${item.id}" data-wish-name="${item.name.replace(/"/g, '&quot;')}" data-wish-type="${item.type}">
                  Remove
                </button>
              </div>
            `).join('') || '<div class="empty">Your wish list is currently empty.</div>'}
          </div>
        </div>
      </div>`;
  },

  stagePrep(title) {
    document.getElementById("lineages").hidden = true;
    document.getElementById("wrap").hidden = false;
    document.getElementById("stageLegend").hidden = false;
    document.getElementById("zoomBar").hidden = false;
    document.getElementById("stageTitle").textContent = title;
  },

  stagePrepGrid(title) {
    document.getElementById("wrap").hidden = true;
    document.getElementById("lineages").hidden = false;
    document.getElementById("stageLegend").hidden = true;
    document.getElementById("zoomBar").hidden = true;
    document.getElementById("stageTitle").textContent = title;
  }
};

/* ==========================================================================
   6. CANVAS INTERACTION MODULE (PAN / ZOOM / HOVER TRACING)
   ========================================================================== */

/**
 * Interactive Canvas Engine
 * AI GUARDRAIL: DO NOT MODIFY panning, scaling, or capture handlers without testing touch devices.
 */
const Canvas = {
  /** Applies current camera translate/scale values to the DOM */
  applyCam() {
    const { x, y, k } = Store.state.cam;
    document.getElementById("world").style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  },

  /** Recalculates zoom & camera offset to fit active graph bounds */
  fit() {
    const wrap = document.getElementById("wrap");
    const world = document.getElementById("world");
    const w = world.offsetWidth || 600, h = world.offsetHeight || 400;
    const k = Math.min(1, (wrap.clientWidth - 40) / w, (wrap.clientHeight - 40) / h);
    Store.state.cam.k = Math.max(0.45, k || 0.8);
    Store.state.cam.x = Math.max(20, (wrap.clientWidth - w * Store.state.cam.k) / 2);
    Store.state.cam.y = 24;
    this.applyCam();
  },

  /** Smoothly centers camera view on a selected node ID */
  centerOn(id) {
    const node = document.querySelector(`.node[data-id="${CSS.escape(id)}"]`);
    if (!node) return;
    const wrap = document.getElementById("wrap");
    const k = Store.state.cam.k;
    Store.state.cam.x = wrap.clientWidth / 2 - (node.offsetLeft + node.offsetWidth / 2) * k;
    Store.state.cam.y = wrap.clientHeight / 2 - (node.offsetTop + node.offsetHeight / 2) * k;
    this.applyCam();
  },

  /**
   * AI GUARDRAIL: Hover Path Tracing
   * Binds hover path tracing listeners to nodes and svg connector paths
   */
  setupHoverTracing() {
    const worldEl = document.getElementById("world");
    if (!worldEl) return;

    worldEl.addEventListener("mouseover", e => {
      const nodeEl = e.target.closest(".node[data-id]");
      if (!nodeEl) return;

      const hoveredId = nodeEl.dataset.id;
      if (!byId[hoveredId]) return;

      const { nodeIds, edgeKeys } = Helpers.getAncestorsAndDescendants(hoveredId);
      worldEl.classList.add("tracing");

      worldEl.querySelectorAll(".node[data-id]").forEach(el => {
        const id = el.dataset.id;
        if (nodeIds.has(id)) {
          el.classList.add("onpath");
          if (id === hoveredId) el.classList.add("hover");
        }
      });

      worldEl.querySelectorAll("svg.edges path").forEach(pathEl => {
        const from = pathEl.getAttribute("data-from");
        const to = pathEl.getAttribute("data-to");
        if (from && to && edgeKeys.has(`${from}->${to}`)) pathEl.classList.add("hot");
      });
    });

    worldEl.addEventListener("mouseout", e => {
      const nodeEl = e.target.closest(".node[data-id]");
      if (!nodeEl) return;

      const related = e.relatedTarget;
      if (related && nodeEl.contains(related)) return;

      worldEl.classList.remove("tracing");
      worldEl.querySelectorAll(".node").forEach(el => el.classList.remove("onpath", "hover"));
      worldEl.querySelectorAll("svg.edges path").forEach(pathEl => pathEl.classList.remove("hot"));
    });
  }
};

/* ==========================================================================
   7. EVENT LISTENERS
   ========================================================================== */

// Global Event Delegation (Click Router)
document.body.addEventListener("click", e => {
  const role = e.target.closest("[data-role]");
  const tier = e.target.closest("[data-tier]");
  const view = e.target.closest("[data-view]");
  const id = e.target.closest("[data-id]");
  const apiId = e.target.closest("[data-api-id]");
  const wishBtn = e.target.closest("[data-wish-id]");

  if (wishBtn) {
    Store.toggleWishlist({ id: wishBtn.dataset.wishId, name: wishBtn.dataset.wishName, type: wishBtn.dataset.wishType });
    return;
  }
  if (role) {
    Store.toggleRole(role.dataset.role);
    return;
  }
  if (tier) {
    Store.toggleTier(Number(tier.dataset.tier));
    return;
  }
  if (view) {
    Store.setView(view.dataset.view);
    return;
  }
  if (apiId) {
    const type = apiId.dataset.type;
    const targetArr = type === "ability" ? Store.state.abilities 
      : type === "key-ability" ? Store.state.keyAbilities 
      : type === "breakthrough" ? Store.state.breakthroughs 
      : type === "keyword" ? Store.state.keywords 
      : Store.state.wishlist;
      
    const item = targetArr.find(x => x.id === apiId.dataset.apiId) || Store.state.wishlist.find(x => x.id === apiId.dataset.apiId);
    Store.setSelectedApiItem(item);
    UI.detail();
    if (type === "keyword") UI.keywordsGrid();
    return;
  }
  if (id && byId[id.dataset.id]) {
    Store.setSelected(id.dataset.id);
  }
});

// Search Filter Input Listener
document.getElementById("q").addEventListener("input", e => {
  Store.setQuery(e.target.value);
});

// Canvas Pan Dragging & Zooming
const wrap = document.getElementById("wrap");
let drag = null;

/**
 * AI GUARDRAIL: Pointer Capture Cleanup Logic
 * Handles drag release across pointer devices without throwing exceptions.
 */
function endDrag(e) {
  drag = null;
  if (e && e.pointerId != null && wrap.hasPointerCapture && wrap.hasPointerCapture(e.pointerId)) {
    try { wrap.releasePointerCapture(e.pointerId); } catch (err) {}
  }
}

wrap.addEventListener("pointerdown", e => {
  if (e.button !== 0 || e.target.closest(".node, button")) return;
  drag = { x: e.clientX, y: e.clientY, cx: Store.state.cam.x, cy: Store.state.cam.y, id: e.pointerId };
  try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
});

wrap.addEventListener("pointermove", e => {
  if (!drag) return;
  if ((e.buttons & 1) === 0) { endDrag(e); return; }
  Store.state.cam.x = drag.cx + e.clientX - drag.x;
  Store.state.cam.y = drag.cy + e.clientY - drag.y;
  Canvas.applyCam();
});

wrap.addEventListener("pointerup", endDrag);
wrap.addEventListener("pointercancel", endDrag);
wrap.addEventListener("lostpointercapture", () => { drag = null; });
window.addEventListener("pointerup", endDrag);
window.addEventListener("blur", () => { drag = null; });

wrap.addEventListener("wheel", e => {
  e.preventDefault();
  endDrag();
  const prev = Store.state.cam.k;
  const next = Math.min(1.6, Math.max(0.35, prev * (e.deltaY < 0 ? 1.08 : 0.92)));
  const rect = wrap.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;
  Store.state.cam.x = mx - (mx - Store.state.cam.x) * (next / prev);
  Store.state.cam.y = my - (my - Store.state.cam.y) * (next / prev);
  Store.state.cam.k = next;
  Canvas.applyCam();
}, { passive: false });

// Top Control Buttons
document.getElementById("fit")?.addEventListener("click", () => {
  if (["tree", "full"].includes(Store.state.view)) Canvas.fit();
});

document.getElementById("center")?.addEventListener("click", () => {
  if (["tree", "full"].includes(Store.state.view)) Canvas.centerOn(Store.state.selected);
});

document.getElementById("fullbtn")?.addEventListener("click", async () => {
  const stage = document.querySelector(".stage");
  try {
    if (!document.fullscreenElement) await stage.requestFullscreen();
    else await document.exitFullscreen();
  } catch (err) {}
});

/* ==========================================================================
   8. INITIALIZATION
   ========================================================================== */
Store.fetchLocalData();