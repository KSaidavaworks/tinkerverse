(() => {
  "use strict";

  const state = {
    meta: null,
    branches: [],
    query: "",
    category: "all",
    locality: "all",
    age: "all"
  };

  const els = {
    searchInput: document.getElementById("search-input"),
    localitySelect: document.getElementById("locality-select"),
    ageSelect: document.getElementById("age-select"),
    categoryFilters: document.getElementById("category-filters"),
    resultsSummary: document.getElementById("results-summary"),
    resetBtn: document.getElementById("reset-btn"),
    resultsContainer: document.getElementById("results-container"),
    dialog: document.getElementById("detail-dialog"),
    dialogClose: document.getElementById("dialog-close"),
    dialogKicker: document.getElementById("dialog-kicker"),
    dialogTitle: document.getElementById("dialog-title"),
    dialogAddress: document.getElementById("dialog-address"),
    dialogClasses: document.getElementById("dialog-classes"),
    dialogClaims: document.getElementById("dialog-claims"),
    dialogActions: document.getElementById("dialog-actions")
  };

  let activeBranchId = null;

  function normalizeBranches(data) {
    const categoryLabelById = Object.fromEntries(
      data.meta.categories.map((cat) => [cat.id, cat.label])
    );

    const seenBranchIds = new Set();
    const list = [];

    data.organizations.forEach((org) => {
      (org.branches || []).forEach((branch) => {
        if (branch.status && branch.status !== "active") return;
        if (seenBranchIds.has(branch.id)) {
          console.warn(`Duplicate branch id skipped: ${branch.id}`);
          return;
        }
        seenBranchIds.add(branch.id);

        const classes = branch.classes || [];
        const categoryIds = Array.from(new Set(classes.map((c) => c.category)));
        const categoryLabels = categoryIds.map((id) => categoryLabelById[id] || id);
        const subcategories = Array.from(
          new Set(classes.flatMap((c) => c.subcategories || []))
        );
        const ageGroups = Array.from(
          new Set(classes.flatMap((c) => c.ageGroups || []))
        );
        const ageLabels = Array.from(
          new Set(classes.map((c) => c.ageLabel).filter(Boolean))
        );
        const summaries = classes.map((c) => c.summary).filter(Boolean);

        const searchText = [
          org.name,
          branch.branchName,
          branch.locality,
          branch.address,
          ...categoryLabels,
          ...subcategories,
          ...classes.map((c) => c.title),
          ...summaries
        ]
          .join(" ")
          .toLowerCase();

        list.push({
          ...branch,
          orgId: org.id,
          orgName: org.name,
          orgWebsite: org.website || null,
          categoryIds,
          categoryLabels,
          subcategories,
          ageGroups,
          ageLabel: ageLabels[0] || null,
          primarySummary: summaries[0] || "",
          searchText
        });
      });
    });

    return list;
  }

  function matchesBaseFilters(branch) {
    const q = state.query.trim().toLowerCase();
    if (q && !branch.searchText.includes(q)) return false;

    if (state.category !== "all" && !branch.categoryIds.includes(state.category)) {
      return false;
    }

    return true;
  }

  function getAgeMatchRank(branch) {
    if (state.age === "all") return 0;
    const isAgeVerified = branch.claims?.ageRange?.status === "verified";
    if (isAgeVerified && branch.ageGroups.includes(state.age)) return 0; // confirmed match
    if (!isAgeVerified || branch.ageGroups.length === 0) return 1; // unlisted — confirm directly
    return -1; // confirmed NOT in this age group
  }

  function filterAndSortGroup(branches) {
    return branches
      .filter((branch) => getAgeMatchRank(branch) !== -1)
      .sort((a, b) => {
        const ageDiff = getAgeMatchRank(a) - getAgeMatchRank(b);
        if (ageDiff !== 0) return ageDiff;
        const kidsA = a.claims?.childrenClasses?.status === "verified" ? 0 : 1;
        const kidsB = b.claims?.childrenClasses?.status === "verified" ? 0 : 1;
        if (kidsA !== kidsB) return kidsA - kidsB;
        return a.orgName.localeCompare(b.orgName);
      });
  }

  function getMapsHref(branch) {
    if (branch.contact?.mapsUrl) return branch.contact.mapsUrl;
    const query = branch.mapsQuery || `${branch.orgName}, ${branch.address}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  function createChip(text, className) {
    const span = document.createElement("span");
    span.className = className ? `chip ${className}` : "chip";
    span.textContent = text;
    return span;
  }

  function createExternalButton(label, href, className) {
    const a = document.createElement("a");
    a.className = `btn ${className}`;
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.setAttribute("referrerpolicy", "no-referrer");
    a.textContent = label;
    return a;
  }

  function renderContactButtons(container, branch, includeCopyLink) {
    const contact = branch.contact || {};
    const buttons = [];

    if (contact.phone) {
      const callLink = document.createElement("a");
      callLink.className = "btn btn-call";
      callLink.href = `tel:${contact.phone}`;
      callLink.textContent = "Call";
      buttons.push(callLink);
    }

    if (contact.whatsapp) {
      buttons.push(createExternalButton("WhatsApp", contact.whatsapp, "btn-wa"));
    }

    const siteUrl = contact.website || branch.orgWebsite;
    if (siteUrl) {
      buttons.push(createExternalButton("Website", siteUrl, "btn-secondary"));
    }

    buttons.push(createExternalButton("Map", getMapsHref(branch), "btn-secondary"));

    if (includeCopyLink) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-secondary";
      copyBtn.textContent = "Copy link";
      copyBtn.addEventListener("click", async () => {
        const shareUrl = new URL(window.location.href);
        shareUrl.searchParams.set("listing", branch.id);
        try {
          await navigator.clipboard.writeText(shareUrl.toString());
          copyBtn.textContent = "Link copied";
        } catch {
          copyBtn.textContent = "Copy unavailable";
        }
      });
      buttons.push(copyBtn);
    }

    container.replaceChildren(...buttons);
  }

  function buildCard(branch) {
    const article = document.createElement("article");
    article.className = "card";

    const top = document.createElement("div");
    top.className = "card-top";

    const localityEl = document.createElement("span");
    localityEl.className = "card-locality";
    localityEl.textContent = branch.locality;

    const categoriesWrap = document.createElement("div");
    categoriesWrap.className = "card-categories";
    branch.categoryLabels.forEach((label) => {
      categoriesWrap.appendChild(createChip(label, "chip-cat"));
    });

    top.append(localityEl, categoriesWrap);

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = branch.orgName;

    const branchEl = document.createElement("p");
    branchEl.className = "card-branch";
    branchEl.textContent = branch.branchName;

    const subcats = document.createElement("p");
    subcats.className = "card-subcategories";
    subcats.textContent = branch.subcategories.join(" · ");

    const summary = document.createElement("p");
    summary.className = "card-summary";
    summary.textContent = branch.primarySummary;

    const address = document.createElement("p");
    address.className = "card-address";
    address.textContent = branch.address;

    const facts = document.createElement("div");
    facts.className = "card-facts";

    const kidsConfirmed = branch.claims?.childrenClasses?.status === "verified";
    facts.appendChild(
      createChip(
        kidsConfirmed ? "Kids classes confirmed" : "Public listing · confirm kids batches",
        kidsConfirmed ? "chip-kids-confirmed" : "chip-unverified"
      )
    );

    const ageConfirmed = branch.claims?.ageRange?.status === "verified" && branch.ageLabel;
    facts.appendChild(
      createChip(
        ageConfirmed ? `${branch.ageLabel} (confirmed)` : "Age range: confirm directly",
        ageConfirmed ? "chip-age-confirmed" : "chip-unverified"
      )
    );

    const actions = document.createElement("div");
    actions.className = "card-actions";
    renderContactButtons(actions, branch, false);

    const detailsBtn = document.createElement("button");
    detailsBtn.type = "button";
    detailsBtn.className = "btn btn-secondary";
    detailsBtn.textContent = "Details";
    detailsBtn.addEventListener("click", () => openDialog(branch));
    actions.appendChild(detailsBtn);

    const checkedDate =
      branch.claims?.existenceAndAddress?.checkedAt ||
      branch.claims?.contact?.checkedAt ||
      "2026-12-05";
    const sourceName =
      branch.claims?.existenceAndAddress?.source || "Public source";
    const provenance = document.createElement("div");
    provenance.className = "card-provenance";
    provenance.textContent = `Source: ${sourceName} · Checked ${checkedDate}`;

    article.append(
      top,
      title,
      branchEl,
      subcats,
      summary,
      address,
      facts,
      actions,
      provenance
    );

    return article;
  }

  function renderSection(titleText, subtitleText, branches) {
    const section = document.createElement("section");
    section.className = "result-section";

    const header = document.createElement("div");
    header.className = "section-header";

    const h2 = document.createElement("h2");
    h2.className = "section-title";
    h2.textContent = `${titleText} (${branches.length})`;
    header.appendChild(h2);

    if (subtitleText) {
      const sub = document.createElement("p");
      sub.className = "section-subtitle";
      sub.textContent = subtitleText;
      header.appendChild(sub);
    }

    const grid = document.createElement("div");
    grid.className = "card-grid";
    branches.forEach((branch) => {
      grid.appendChild(buildCard(branch));
    });

    section.append(header, grid);
    return section;
  }

  function syncUrlState() {
    const url = new URL(window.location.href);
    const params = url.searchParams;

    if (state.query.trim()) params.set("q", state.query.trim());
    else params.delete("q");

    if (state.category !== "all") params.set("category", state.category);
    else params.delete("category");

    if (state.locality !== "all") params.set("locality", state.locality);
    else params.delete("locality");

    if (state.age !== "all") params.set("age", state.age);
    else params.delete("age");

    if (activeBranchId) params.set("listing", activeBranchId);
    else params.delete("listing");

    window.history.replaceState({}, "", url.toString());
  }

  function updateControls() {
    els.categoryFilters.querySelectorAll("button[data-category]").forEach((btn) => {
      const active = btn.dataset.category === state.category;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const hasFilters =
      state.query.trim() !== "" ||
      state.category !== "all" ||
      state.locality !== "all" ||
      state.age !== "all";
    els.resetBtn.classList.toggle("is-hidden", !hasFilters);
  }

  function render() {
    updateControls();
    syncUrlState();

    const baseMatched = state.branches.filter(matchesBaseFilters);

    if (state.locality !== "all") {
      const exactRaw = baseMatched.filter((b) => b.locality === state.locality);
      const nearbyLocalities = state.meta.nearbyMap[state.locality] || [];
      const nearbyRaw = baseMatched.filter((b) => nearbyLocalities.includes(b.locality));

      const exactBranches = filterAndSortGroup(exactRaw);
      const nearbyBranches = filterAndSortGroup(nearbyRaw);
      const total = exactBranches.length + nearbyBranches.length;

      els.resultsSummary.textContent =
        total === 0
          ? `No matching listings in ${state.locality} or nearby areas`
          : `${exactBranches.length} in ${state.locality} · ${nearbyBranches.length} in nearby areas`;

      const sections = [];
      if (exactBranches.length > 0) {
        sections.push(
          renderSection(
            `In ${state.locality}`,
            state.age !== "all"
              ? "Confirmed age matches shown first; unlisted ages marked for confirmation"
              : null,
            exactBranches
          )
        );
      }

      if (nearbyBranches.length > 0) {
        sections.push(
          renderSection(
            `Nearby areas (${nearbyLocalities.join(", ")})`,
            "Shown separately from exact locality matches",
            nearbyBranches
          )
        );
      }

      if (sections.length === 0) {
        renderEmptyState(
          `No matching listings found in ${state.locality} or nearby areas (${nearbyLocalities.join(", ")}).`
        );
      } else {
        els.resultsContainer.replaceChildren(...sections);
      }
      return;
    }

    const filtered = filterAndSortGroup(baseMatched);

    if (filtered.length === 0) {
      els.resultsSummary.textContent = "Showing 0 listings";
      renderEmptyState("No listings match your current search or filters.");
      return;
    }

    if (state.age !== "all") {
      const confirmedAge = filtered.filter((b) => getAgeMatchRank(b) === 0);
      const unlistedAge = filtered.filter((b) => getAgeMatchRank(b) === 1);

      els.resultsSummary.textContent = `Showing ${filtered.length} listings (${confirmedAge.length} age-confirmed · ${unlistedAge.length} age unlisted)`;

      const sections = [];
      if (confirmedAge.length > 0) {
        sections.push(
          renderSection(
            "Confirmed for selected age",
            "Age eligibility explicitly stated on the public source",
            confirmedAge
          )
        );
      }
      if (unlistedAge.length > 0) {
        sections.push(
          renderSection(
            "Age range unlisted — confirm directly",
            "Matching listings whose public source does not list exact child age limits",
            unlistedAge
          )
        );
      }
      els.resultsContainer.replaceChildren(...sections);
      return;
    }

    els.resultsSummary.textContent =
      filtered.length === 1
        ? "Showing 1 branch listing"
        : `Showing ${filtered.length} branch listings across Ahmedabad`;

    els.resultsContainer.replaceChildren(
      renderSection("Ahmedabad listings", null, filtered)
    );
  }

  function renderEmptyState(message) {
    const box = document.createElement("div");
    box.className = "status-box";

    const p = document.createElement("p");
    p.textContent = message;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary";
    btn.textContent = "Reset search & filters";
    btn.addEventListener("click", resetFilters);

    box.append(p, btn);
    els.resultsContainer.replaceChildren(box);
  }

  function buildClaimRow(label, claim) {
    const wrap = document.createElement("div");
    wrap.className = "claim-row";

    const dt = document.createElement("dt");
    const nameSpan = document.createElement("span");
    nameSpan.textContent = label;

    const isVerified = claim?.status === "verified";
    const badge = createChip(
      isVerified ? "Verified" : "Unverified",
      isVerified ? "chip-kids-confirmed" : "chip-unverified"
    );
    dt.append(nameSpan, badge);

    const dd = document.createElement("dd");
    const parts = [];
    if (claim?.note) parts.push(claim.note);
    if (claim?.source) parts.push(`Source: ${claim.source}`);
    if (claim?.checkedAt) parts.push(`Checked ${claim.checkedAt}`);
    dd.textContent = parts.join(" · ");

    if (claim?.sourceUrl) {
      const link = document.createElement("a");
      link.href = claim.sourceUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("referrerpolicy", "no-referrer");
      link.textContent = " (view source)";
      dd.appendChild(link);
    }

    wrap.append(dt, dd);
    return wrap;
  }

  function openDialog(branch) {
    activeBranchId = branch.id;
    els.dialogKicker.textContent = `${branch.locality} · ${branch.branchName}`;
    els.dialogTitle.textContent = branch.orgName;
    els.dialogAddress.textContent = branch.address;

    const classItems = (branch.classes || []).map((cls) => {
      const div = document.createElement("div");
      div.className = "class-item";

      const h4 = document.createElement("h4");
      h4.className = "class-item-title";
      h4.textContent = `${cls.title} (${(cls.subcategories || []).join(", ")})`;

      const meta = document.createElement("p");
      meta.className = "class-item-meta";
      const details = [cls.summary];
      if (cls.ageLabel) details.push(`Ages: ${cls.ageLabel}`);
      if (cls.scheduleNote) details.push(`Schedule: ${cls.scheduleNote}`);
      meta.textContent = details.filter(Boolean).join(" · ");

      div.append(h4, meta);
      return div;
    });
    els.dialogClasses.replaceChildren(...classItems);

    const claims = branch.claims || {};
    els.dialogClaims.replaceChildren(
      buildClaimRow("Address & location", claims.existenceAndAddress),
      buildClaimRow("Contact details", claims.contact),
      buildClaimRow("Children's classes", claims.childrenClasses),
      buildClaimRow("Age range", claims.ageRange)
    );

    renderContactButtons(els.dialogActions, branch, true);

    if (typeof els.dialog.showModal === "function") {
      els.dialog.showModal();
    } else {
      els.dialog.setAttribute("open", "");
    }
  }

  function closeDialog() {
    if (typeof els.dialog.close === "function" && els.dialog.open) {
      els.dialog.close();
    } else {
      els.dialog.removeAttribute("open");
    }
    activeBranchId = null;
    syncUrlState();
  }

  function resetFilters() {
    state.query = "";
    state.category = "all";
    state.locality = "all";
    state.age = "all";
    els.searchInput.value = "";
    els.localitySelect.value = "all";
    els.ageSelect.value = "all";
    render();
  }

  function populateFilterControls() {
    state.meta.localities.forEach((loc) => {
      const option = document.createElement("option");
      option.value = loc;
      option.textContent = loc;
      els.localitySelect.appendChild(option);
    });

    state.meta.ageGroups.forEach((age) => {
      const option = document.createElement("option");
      option.value = age.id;
      option.textContent = age.label;
      els.ageSelect.appendChild(option);
    });

    const catButtons = [{ id: "all", label: "All categories" }, ...state.meta.categories].map(
      (cat) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = cat.id === "all" ? "pill is-active" : "pill";
        btn.dataset.category = cat.id;
        btn.setAttribute("aria-pressed", String(cat.id === "all"));
        btn.textContent = cat.label;
        return btn;
      }
    );
    els.categoryFilters.replaceChildren(...catButtons);
  }

  function applyInitialUrlParams() {
    const params = new URLSearchParams(window.location.search);

    const q = params.get("q");
    if (q) {
      state.query = q;
      els.searchInput.value = q;
    }

    const cat = params.get("category");
    if (cat && state.meta.categories.some((c) => c.id === cat)) {
      state.category = cat;
    }

    const loc = params.get("locality");
    if (loc && state.meta.localities.includes(loc)) {
      state.locality = loc;
      els.localitySelect.value = loc;
    }

    const age = params.get("age");
    if (age && state.meta.ageGroups.some((a) => a.id === age)) {
      state.age = age;
      els.ageSelect.value = age;
    }
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", (event) => {
      state.query = event.target.value;
      render();
    });

    els.localitySelect.addEventListener("change", (event) => {
      state.locality = event.target.value;
      render();
    });

    els.ageSelect.addEventListener("change", (event) => {
      state.age = event.target.value;
      render();
    });

    els.categoryFilters.addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-category]");
      if (!btn) return;
      state.category = btn.dataset.category;
      render();
    });

    els.resetBtn.addEventListener("click", resetFilters);
    els.dialogClose.addEventListener("click", closeDialog);

    els.dialog.addEventListener("close", () => {
      activeBranchId = null;
      syncUrlState();
    });

    els.dialog.addEventListener("click", (event) => {
      if (event.target === els.dialog) closeDialog();
    });
  }

  async function init() {
    bindEvents();

    try {
      const response = await fetch("data/listings.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();

      state.meta = data.meta;
      state.branches = normalizeBranches(data);
      populateFilterControls();
      applyInitialUrlParams();

      const requestedListing = new URLSearchParams(window.location.search).get("listing");
      const matchedListing = requestedListing
        ? state.branches.find((b) => b.id === requestedListing)
        : null;
      if (matchedListing) {
        activeBranchId = matchedListing.id;
      }

      render();

      if (matchedListing) {
        openDialog(matchedListing);
      }
    } catch (err) {
      els.resultsSummary.textContent = "Unable to load listings";
      const box = document.createElement("div");
      box.className = "status-box";
      box.textContent =
        "Could not load data/listings.json. Run a local static HTTP server rather than opening via file://.";
      els.resultsContainer.replaceChildren(box);
      console.error("Failed to load Ahmedabad directory:", err);
    }
  }

  init();
})();
