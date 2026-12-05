(() => {
  "use strict";

  const PLACEHOLDER_BY_CATEGORY = {
    dance: "assets/placeholders/dance.svg",
    music: "assets/placeholders/music.svg",
    sports: "assets/placeholders/sports.svg",
    "art-craft": "assets/placeholders/art-craft.svg",
    "martial-arts": "assets/placeholders/martial-arts.svg",
    "skills-learning": "assets/placeholders/skills-learning.svg"
  };

  const state = {
    meta: null,
    categoryLabelById: {},
    organizations: [],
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
    dialogImage: document.getElementById("dialog-image"),
    dialogImageNote: document.getElementById("dialog-image-note"),
    dialogCategory: document.getElementById("dialog-category"),
    dialogTitle: document.getElementById("dialog-title"),
    dialogOrgWebsite: document.getElementById("dialog-org-website"),
    dialogSubcategories: document.getElementById("dialog-subcategories"),
    dialogBranchesHeading: document.getElementById("dialog-branches-heading"),
    dialogBranches: document.getElementById("dialog-branches"),
    dialogOtherWrap: document.getElementById("dialog-other-branches-wrap"),
    dialogOtherSummary: document.getElementById("dialog-other-branches-summary"),
    dialogOtherBranches: document.getElementById("dialog-other-branches"),
    dialogCopyLink: document.getElementById("dialog-copy-link")
  };

  let activeOrgId = null;
  let activeAcademyEntries = [];

  function normalizeOrganizations(data) {
    state.categoryLabelById = Object.fromEntries(
      data.meta.categories.map((cat) => [cat.id, cat.label])
    );

    const seenBranchIds = new Set();

    return (data.organizations || [])
      .map((org) => {
        const branches = [];
        (org.branches || []).forEach((branch) => {
          if (branch.status && branch.status !== "active") return;
          if (seenBranchIds.has(branch.id)) {
            console.warn(`Duplicate branch id skipped: ${branch.id}`);
            return;
          }
          seenBranchIds.add(branch.id);

          const classes = (branch.classes || []).map((cls) => ({
            ...cls,
            categoryLabel: state.categoryLabelById[cls.category] || cls.category
          }));

          branches.push({
            ...branch,
            classes
          });
        });

        const primaryCategory =
          org.primaryCategory ||
          branches[0]?.classes[0]?.category ||
          "skills-learning";

        return {
          ...org,
          primaryCategory,
          primaryCategoryLabel:
            state.categoryLabelById[primaryCategory] || primaryCategory,
          branches
        };
      })
      .filter((org) => org.branches.length > 0);
  }

  function getClassAgeRank(cls, branch, targetAge) {
    if (targetAge === "all") return 0;
    const isAgeVerified = branch.claims?.ageRange?.status === "verified";
    const groups = cls.ageGroups || [];
    if (isAgeVerified && groups.includes(targetAge)) return 0;
    if (!isAgeVerified || groups.length === 0) return 1;
    return -1;
  }

  function evaluateBranchForFilters(org, branch) {
    let classes = branch.classes.slice();

    if (state.category !== "all") {
      classes = classes.filter((cls) => cls.category === state.category);
    }

    if (state.age !== "all") {
      classes = classes.filter(
        (cls) => getClassAgeRank(cls, branch, state.age) !== -1
      );
    }

    if (classes.length === 0) return null;

    const q = state.query.trim().toLowerCase();
    if (q) {
      const branchMetaText = [
        org.name,
        branch.branchName,
        branch.locality,
        branch.address
      ]
        .join(" ")
        .toLowerCase();

      const branchMetaMatch = branchMetaText.includes(q);
      const matchingClasses = classes.filter((cls) => {
        const clsText = [
          cls.title,
          cls.categoryLabel,
          ...(cls.subcategories || []),
          cls.summary || ""
        ]
          .join(" ")
          .toLowerCase();
        return clsText.includes(q);
      });

      if (!branchMetaMatch && matchingClasses.length === 0) {
        return null;
      }

      if (!branchMetaMatch && matchingClasses.length > 0) {
        classes = matchingClasses;
      }
    }

    const ageRank =
      state.age === "all"
        ? 0
        : Math.min(...classes.map((cls) => getClassAgeRank(cls, branch, state.age)));

    return {
      ...branch,
      filteredClasses: classes,
      ageRank
    };
  }

  function summarizeAcademyEntry(org, primaryBranches, extraNearbyBranches, otherBranches, localityMode) {
    const subcategories = Array.from(
      new Set(
        primaryBranches.flatMap((b) =>
          b.filteredClasses.flatMap((c) => c.subcategories || [])
        )
      )
    );

    const categoryIds = Array.from(
      new Set(primaryBranches.flatMap((b) => b.filteredClasses.map((c) => c.category)))
    );

    const displayCategory =
      state.category !== "all"
        ? state.categoryLabelById[state.category]
        : state.categoryLabelById[categoryIds[0]] || org.primaryCategoryLabel;

    const primaryCategoryId =
      state.category !== "all"
        ? state.category
        : categoryIds[0] || org.primaryCategory;

    const localities = Array.from(new Set(primaryBranches.map((b) => b.locality)));
    const kidsConfirmed = primaryBranches.some(
      (b) => b.claims?.childrenClasses?.status === "verified"
    );
    const ageConfirmed = primaryBranches.some(
      (b) => b.claims?.ageRange?.status === "verified"
    );
    const ageLabels = Array.from(
      new Set(
        primaryBranches.flatMap((b) =>
          b.filteredClasses.map((c) => c.ageLabel).filter(Boolean)
        )
      )
    );
    const ageRank =
      state.age === "all"
        ? 0
        : Math.min(...primaryBranches.map((b) => b.ageRank));

    return {
      org,
      primaryBranches,
      extraNearbyBranches,
      otherBranches,
      localityMode,
      displayCategory,
      primaryCategoryId,
      subcategories,
      localities,
      kidsConfirmed,
      ageConfirmed,
      ageLabel: ageLabels[0] || null,
      ageRank
    };
  }

  function buildAcademyGroups() {
    const nearbyLocalities =
      state.locality !== "all" ? state.meta.nearbyMap[state.locality] || [] : [];

    const exactEntries = [];
    const nearbyEntries = [];
    const allEntries = [];

    state.organizations.forEach((org) => {
      const matchedBranches = org.branches
        .map((branch) => evaluateBranchForFilters(org, branch))
        .filter(Boolean);

      if (matchedBranches.length === 0) return;

      const matchedIds = new Set(matchedBranches.map((b) => b.id));
      const unmatchedBranches = org.branches.filter((b) => !matchedIds.has(b.id));

      if (state.locality !== "all") {
        const exactBranches = matchedBranches.filter(
          (b) => b.locality === state.locality
        );
        const nearbyBranches = matchedBranches.filter((b) =>
          nearbyLocalities.includes(b.locality)
        );
        const outsideBranches = [
          ...matchedBranches.filter(
            (b) => b.locality !== state.locality && !nearbyLocalities.includes(b.locality)
          ),
          ...unmatchedBranches
        ];

        if (exactBranches.length > 0) {
          exactEntries.push(
            summarizeAcademyEntry(
              org,
              exactBranches,
              nearbyBranches,
              [...nearbyBranches, ...outsideBranches],
              "exact"
            )
          );
        } else if (nearbyBranches.length > 0) {
          nearbyEntries.push(
            summarizeAcademyEntry(
              org,
              nearbyBranches,
              [],
              outsideBranches,
              "nearby"
            )
          );
        }
        return;
      }

      allEntries.push(
        summarizeAcademyEntry(org, matchedBranches, [], unmatchedBranches, "all")
      );
    });

    const sortEntries = (entries) =>
      entries.sort((a, b) => {
        if (a.ageRank !== b.ageRank) return a.ageRank - b.ageRank;
        if (a.kidsConfirmed !== b.kidsConfirmed) return a.kidsConfirmed ? -1 : 1;
        return a.org.name.localeCompare(b.org.name);
      });

    return {
      exactEntries: sortEntries(exactEntries),
      nearbyEntries: sortEntries(nearbyEntries),
      allEntries: sortEntries(allEntries),
      nearbyLocalities
    };
  }

  function getImageMedia(org, categoryId) {
    const placeholder =
      PLACEHOLDER_BY_CATEGORY[categoryId] ||
      PLACEHOLDER_BY_CATEGORY[org.primaryCategory] ||
      PLACEHOLDER_BY_CATEGORY["skills-learning"];

    const imgMeta = org.image || {};
    const hasAuthenticUrl = Boolean(imgMeta.imageUrl);

    return {
      src: hasAuthenticUrl ? imgMeta.imageUrl : placeholder,
      fallback: placeholder,
      alt: hasAuthenticUrl
        ? imgMeta.imageAlt || `${org.name} learning space`
        : `${state.categoryLabelById[categoryId] || org.primaryCategoryLabel} category illustration`,
      isPlaceholder: !hasAuthenticUrl,
      rightsStatus: imgMeta.imageRightsStatus || "unavailable",
      source: imgMeta.imageSource || org.website || null
    };
  }

  function createMediaImage(media) {
    const img = document.createElement("img");
    img.src = media.src;
    img.alt = media.alt;
    img.loading = "lazy";
    img.addEventListener("error", () => {
      if (img.dataset.fallbackApplied === "1") return;
      img.dataset.fallbackApplied = "1";
      img.src = media.fallback;
    });
    return img;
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

  function getMapsHref(org, branch) {
    if (branch.contact?.mapsUrl) return branch.contact.mapsUrl;
    const query = branch.mapsQuery || `${org.name}, ${branch.address}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  function formatLocationCount(count, isNearby) {
    if (isNearby) {
      return count === 1 ? "1 nearby branch" : `${count} nearby branches`;
    }
    return count === 1 ? "1 location" : `${count} locations`;
  }

  function buildAcademyCard(entry) {
    const { org, primaryBranches, extraNearbyBranches, localityMode } = entry;
    const article = document.createElement("article");
    article.className = "card";

    const media = getImageMedia(org, entry.primaryCategoryId);

    const mediaBtn = document.createElement("button");
    mediaBtn.type = "button";
    mediaBtn.className = "card-media-btn";
    mediaBtn.setAttribute("aria-label", `View details for ${org.name}`);
    mediaBtn.appendChild(createMediaImage(media));
    mediaBtn.addEventListener("click", () => openDialog(entry));

    const body = document.createElement("div");
    body.className = "card-body";

    const top = document.createElement("div");
    top.className = "card-top";
    top.appendChild(createChip(entry.displayCategory, "chip-cat"));

    const locCount = document.createElement("span");
    locCount.className = "location-count";
    locCount.textContent = formatLocationCount(
      primaryBranches.length,
      localityMode === "nearby"
    );
    top.appendChild(locCount);

    const title = document.createElement("h3");
    title.className = "card-title";
    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "card-title-btn";
    titleBtn.textContent = org.name;
    titleBtn.addEventListener("click", () => openDialog(entry));
    title.appendChild(titleBtn);

    const classesRow = document.createElement("div");
    classesRow.className = "card-classes-row";
    const maxVisibleClasses = 4;
    entry.subcategories.slice(0, maxVisibleClasses).forEach((sub) => {
      const pill = document.createElement("span");
      pill.className = "class-pill";
      pill.textContent = sub;
      classesRow.appendChild(pill);
    });
    if (entry.subcategories.length > maxVisibleClasses) {
      const more = document.createElement("span");
      more.className = "class-pill";
      more.textContent = `+${entry.subcategories.length - maxVisibleClasses} more`;
      classesRow.appendChild(more);
    }

    const localitiesLine = document.createElement("p");
    localitiesLine.className = "card-localities";
    if (localityMode === "exact") {
      const extraNote =
        extraNearbyBranches.length > 0
          ? ` (+${extraNearbyBranches.length} nearby)`
          : "";
      localitiesLine.textContent = `Locality: ${state.locality}${extraNote}`;
    } else if (localityMode === "nearby") {
      localitiesLine.textContent = `Nearby: ${entry.localities.join(", ")}`;
    } else {
      localitiesLine.textContent = entry.localities.join(" · ");
    }

    const trustLine = document.createElement("p");
    trustLine.className = "card-trust-line";
    const kidsText = entry.kidsConfirmed
      ? "Kids classes confirmed"
      : "Public info · confirm kids batches";
    const ageText =
      entry.ageConfirmed && entry.ageLabel
        ? entry.ageLabel
        : "Age: confirm directly";
    trustLine.textContent = `${kidsText} · ${ageText}`;

    const footer = document.createElement("div");
    footer.className = "card-footer";
    const detailsBtn = document.createElement("button");
    detailsBtn.type = "button";
    detailsBtn.className = "btn btn-primary";
    detailsBtn.textContent = "View details";
    detailsBtn.addEventListener("click", () => openDialog(entry));
    footer.appendChild(detailsBtn);

    body.append(top, title, classesRow, localitiesLine, trustLine, footer);
    article.append(mediaBtn, body);
    return article;
  }

  function renderSection(titleText, subtitleText, entries) {
    const section = document.createElement("section");
    section.className = "result-section";

    const header = document.createElement("div");
    header.className = "section-header";

    const h2 = document.createElement("h2");
    h2.className = "section-title";
    h2.textContent = `${titleText} (${entries.length})`;
    header.appendChild(h2);

    if (subtitleText) {
      const sub = document.createElement("p");
      sub.className = "section-subtitle";
      sub.textContent = subtitleText;
      header.appendChild(sub);
    }

    const grid = document.createElement("div");
    grid.className = "card-grid";
    entries.forEach((entry) => {
      grid.appendChild(buildAcademyCard(entry));
    });

    section.append(header, grid);
    return section;
  }

  function buildBranchDetailCard(org, branch, classesToShow, highlightBranchId) {
    const card = document.createElement("div");
    card.className =
      branch.id === highlightBranchId ? "branch-card is-highlighted" : "branch-card";

    const header = document.createElement("div");
    header.className = "branch-header";

    const name = document.createElement("h4");
    name.className = "branch-name";
    name.textContent = branch.branchName;

    header.append(name, createChip(branch.locality, "chip-kids-confirmed"));

    const address = document.createElement("p");
    address.className = "branch-address";
    address.textContent = branch.address;

    const classesWrap = document.createElement("div");
    classesWrap.className = "branch-classes";
    classesToShow.forEach((cls) => {
      const item = document.createElement("div");
      item.className = "branch-class-item";

      const title = document.createElement("div");
      title.className = "branch-class-title";
      title.textContent = `${cls.title} — ${(cls.subcategories || []).join(", ")}`;

      const meta = document.createElement("div");
      meta.className = "branch-class-meta";
      const parts = [cls.summary];
      if (branch.claims?.ageRange?.status === "verified" && cls.ageLabel) {
        parts.push(`Ages: ${cls.ageLabel}`);
      }
      if (cls.scheduleNote) {
        parts.push(`Schedule: ${cls.scheduleNote}`);
      }
      meta.textContent = parts.filter(Boolean).join(" · ");

      item.append(title, meta);
      classesWrap.appendChild(item);
    });

    const facts = document.createElement("div");
    facts.className = "branch-facts";
    const claims = branch.claims || {};

    const kidsOk = claims.childrenClasses?.status === "verified";
    facts.appendChild(
      createChip(
        kidsOk ? "Kids classes confirmed" : "Kids batches unverified — confirm directly",
        kidsOk ? "chip-kids-confirmed" : "chip-unverified"
      )
    );

    const ageOk = claims.ageRange?.status === "verified";
    facts.appendChild(
      createChip(
        ageOk ? "Age range confirmed" : "Age range not listed — confirm directly",
        ageOk ? "chip-age-confirmed" : "chip-unverified"
      )
    );

    const actions = document.createElement("div");
    actions.className = "branch-actions";
    const contact = branch.contact || {};

    if (contact.phone) {
      const callLink = document.createElement("a");
      callLink.className = "btn btn-call";
      callLink.href = `tel:${contact.phone}`;
      callLink.textContent = `Call ${contact.phone}`;
      actions.appendChild(callLink);
    }

    if (contact.whatsapp) {
      actions.appendChild(createExternalButton("WhatsApp", contact.whatsapp, "btn-wa"));
    }

    if (contact.website) {
      actions.appendChild(createExternalButton("Branch page ↗", contact.website, "btn-secondary"));
    }

    actions.appendChild(createExternalButton("Map ↗", getMapsHref(org, branch), "btn-secondary"));

    const provenance = document.createElement("div");
    provenance.className = "branch-provenance";
    const addrClaim = claims.existenceAndAddress || {};
    provenance.textContent = `Address & contact: ${addrClaim.status === "verified" ? "Verified" : "Unverified"} (${addrClaim.source || "Public info"}, checked ${addrClaim.checkedAt || "2026-12-05"}) `;
    if (addrClaim.sourceUrl) {
      const srcLink = document.createElement("a");
      srcLink.href = addrClaim.sourceUrl;
      srcLink.target = "_blank";
      srcLink.rel = "noopener noreferrer";
      srcLink.setAttribute("referrerpolicy", "no-referrer");
      srcLink.textContent = "View source";
      provenance.appendChild(srcLink);
    }

    card.append(header, address, classesWrap, facts, actions, provenance);
    return card;
  }

  function openDialog(entry, highlightBranchId = null) {
    const { org, primaryBranches, otherBranches } = entry;
    activeOrgId = org.id;
    syncUrlState();

    const media = getImageMedia(org, entry.primaryCategoryId);
    const modalImg = createMediaImage(media);
    els.dialogImage.replaceWith(modalImg);
    modalImg.id = "dialog-image";
    els.dialogImage = modalImg;

    els.dialogImageNote.textContent = media.isPlaceholder
      ? "Category illustration (academy photo permissions pending)"
      : `Official image · ${media.rightsStatus}`;

    els.dialogCategory.textContent = entry.displayCategory;
    els.dialogTitle.textContent = org.name;

    if (org.website) {
      els.dialogOrgWebsite.href = org.website;
      els.dialogOrgWebsite.classList.remove("is-hidden");
    } else {
      els.dialogOrgWebsite.classList.add("is-hidden");
      els.dialogOrgWebsite.removeAttribute("href");
    }

    els.dialogSubcategories.replaceChildren(
      ...entry.subcategories.map((sub) => createChip(sub))
    );

    const hasFilterNarrowing = otherBranches.length > 0;
    els.dialogBranchesHeading.textContent = hasFilterNarrowing
      ? `Matching locations (${primaryBranches.length})`
      : `Locations (${primaryBranches.length})`;

    els.dialogBranches.replaceChildren(
      ...primaryBranches.map((branch) =>
        buildBranchDetailCard(
          org,
          branch,
          branch.filteredClasses || branch.classes,
          highlightBranchId
        )
      )
    );

    if (otherBranches.length > 0) {
      els.dialogOtherWrap.classList.remove("is-hidden");
      els.dialogOtherWrap.open = false;
      els.dialogOtherSummary.textContent = `Other locations of ${org.name} (${otherBranches.length})`;
      els.dialogOtherBranches.replaceChildren(
        ...otherBranches.map((branch) =>
          buildBranchDetailCard(org, branch, branch.classes, highlightBranchId)
        )
      );
    } else {
      els.dialogOtherWrap.classList.add("is-hidden");
      els.dialogOtherBranches.replaceChildren();
    }

    els.dialogCopyLink.textContent = "Copy academy link";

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
    activeOrgId = null;
    syncUrlState();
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

    if (activeOrgId) params.set("academy", activeOrgId);
    else params.delete("academy");

    params.delete("listing");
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

  function render() {
    updateControls();
    syncUrlState();

    const { exactEntries, nearbyEntries, allEntries, nearbyLocalities } =
      buildAcademyGroups();

    if (state.locality !== "all") {
      activeAcademyEntries = [...exactEntries, ...nearbyEntries];
      const total = activeAcademyEntries.length;

      els.resultsSummary.textContent =
        total === 0
          ? `No matching academies in ${state.locality} or nearby areas`
          : `${exactEntries.length} ${exactEntries.length === 1 ? "academy" : "academies"} in ${state.locality} · ${nearbyEntries.length} in nearby areas`;

      const sections = [];
      if (exactEntries.length > 0) {
        sections.push(
          renderSection(
            `In ${state.locality}`,
            state.age !== "all"
              ? "Confirmed age matches shown first; unlisted ages marked for confirmation"
              : null,
            exactEntries
          )
        );
      }

      if (nearbyEntries.length > 0) {
        sections.push(
          renderSection(
            `Nearby areas (${nearbyLocalities.join(", ")})`,
            "Academies with branches in nearby neighbourhoods",
            nearbyEntries
          )
        );
      }

      if (sections.length === 0) {
        renderEmptyState(
          `No matching academies found in ${state.locality} or nearby areas (${nearbyLocalities.join(", ")}).`
        );
      } else {
        els.resultsContainer.replaceChildren(...sections);
      }
      return;
    }

    activeAcademyEntries = allEntries;

    if (allEntries.length === 0) {
      els.resultsSummary.textContent = "Showing 0 academies";
      renderEmptyState("No academies match your current search or filters.");
      return;
    }

    if (state.age !== "all") {
      const confirmedAge = allEntries.filter((e) => e.ageRank === 0);
      const unlistedAge = allEntries.filter((e) => e.ageRank === 1);

      els.resultsSummary.textContent = `Showing ${allEntries.length} academies (${confirmedAge.length} age-confirmed · ${unlistedAge.length} age unlisted)`;

      const sections = [];
      if (confirmedAge.length > 0) {
        sections.push(
          renderSection(
            "Confirmed for selected age",
            "Age eligibility explicitly stated on the official public source",
            confirmedAge
          )
        );
      }
      if (unlistedAge.length > 0) {
        sections.push(
          renderSection(
            "Age range unlisted — confirm directly",
            "Matching academies whose public source does not list child age cutoffs",
            unlistedAge
          )
        );
      }
      els.resultsContainer.replaceChildren(...sections);
      return;
    }

    const totalBranches = allEntries.reduce(
      (sum, e) => sum + e.primaryBranches.length,
      0
    );
    els.resultsSummary.textContent =
      allEntries.length === 1
        ? `Showing 1 academy (${totalBranches} ${totalBranches === 1 ? "location" : "locations"})`
        : `Showing ${allEntries.length} academies (${totalBranches} locations across Ahmedabad)`;

    els.resultsContainer.replaceChildren(
      renderSection("Ahmedabad academies", null, allEntries)
    );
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
      activeOrgId = null;
      syncUrlState();
    });

    els.dialog.addEventListener("click", (event) => {
      if (event.target === els.dialog) closeDialog();
    });

    els.dialogCopyLink.addEventListener("click", async () => {
      if (!activeOrgId) return;
      const shareUrl = new URL(window.location.href);
      shareUrl.searchParams.set("academy", activeOrgId);
      try {
        await navigator.clipboard.writeText(shareUrl.toString());
        els.dialogCopyLink.textContent = "Link copied";
      } catch {
        els.dialogCopyLink.textContent = "Copy unavailable";
      }
    });
  }

  async function init() {
    bindEvents();

    try {
      const response = await fetch("data/listings.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();

      state.meta = data.meta;
      state.organizations = normalizeOrganizations(data);
      populateFilterControls();
      applyInitialUrlParams();

      const params = new URLSearchParams(window.location.search);
      const requestedAcademy = params.get("academy");
      const requestedBranch = params.get("listing");

      let initialEntry = null;
      let highlightBranchId = null;

      if (requestedAcademy) {
        activeOrgId = requestedAcademy;
      } else if (requestedBranch) {
        const owner = state.organizations.find((o) =>
          o.branches.some((b) => b.id === requestedBranch)
        );
        if (owner) {
          activeOrgId = owner.id;
          highlightBranchId = requestedBranch;
        }
      }

      render();

      if (activeOrgId) {
        initialEntry = activeAcademyEntries.find((e) => e.org.id === activeOrgId);
        if (!initialEntry) {
          const fallbackOrg = state.organizations.find((o) => o.id === activeOrgId);
          if (fallbackOrg) {
            initialEntry = summarizeAcademyEntry(
              fallbackOrg,
              fallbackOrg.branches,
              [],
              [],
              "all"
            );
          }
        }
        if (initialEntry) {
          openDialog(initialEntry, highlightBranchId);
        } else {
          activeOrgId = null;
          syncUrlState();
        }
      }
    } catch (err) {
      els.resultsSummary.textContent = "Unable to load academies";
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
