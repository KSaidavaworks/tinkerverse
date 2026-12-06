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

  const STOP_WORDS = new Set([
    "in",
    "near",
    "at",
    "for",
    "of",
    "the",
    "and",
    "with",
    "to",
    "on",
    "by",
    "class",
    "classes",
    "coaching"
  ]);

  const SYNONYMS = {
    piano: ["piano", "keyboard"],
    keyboard: ["keyboard", "piano"],
    karate: ["karate", "martial arts", "goju ryu"],
    martial: ["martial", "karate", "goju ryu"],
    abacus: ["abacus", "mental arithmetic"],
    vedic: ["vedic", "speed maths"],
    swim: ["swim", "swimming"],
    swimming: ["swimming", "swim"],
    skate: ["skate", "skating", "roller skating"],
    skating: ["skating", "skate", "roller skating"],
    draw: ["draw", "drawing"],
    drawing: ["drawing", "draw"],
    paint: ["paint", "painting"],
    painting: ["painting", "paint"],
    robot: ["robot", "robotics"],
    robotics: ["robotics", "robot"],
    dance: ["dance", "dancing"],
    dances: ["dance", "dancing"],
    dancing: ["dancing", "dance"]
  };

  const EMPTY_CATEGORY_HINTS = {
    ballet: "dance",
    kathak: "dance",
    hiphop: "dance",
    hip: "dance",
    zumba: "dance",
    swimming: "sports",
    swim: "sports",
    tennis: "sports",
    badminton: "sports",
    cricket: "sports",
    football: "sports",
    skating: "sports",
    chess: "sports",
    piano: "music",
    keyboard: "music",
    guitar: "music",
    violin: "music",
    tabla: "music",
    singing: "music",
    vocal: "music",
    painting: "art-craft",
    drawing: "art-craft",
    pottery: "art-craft",
    sketching: "art-craft",
    karate: "martial-arts",
    taekwondo: "martial-arts",
    judo: "martial-arts",
    coding: "skills-learning",
    robotics: "skills-learning",
    abacus: "skills-learning"
  };

  const state = {
    meta: null,
    categoryLabelById: {},
    activityKeywords: new Set(),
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
  let dialogPushedHistory = false;
  let suppressCloseHistory = false;
  let dialogClosingViaBack = false;

  function normalizeText(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[/,&.-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function tokenizeQuery(rawQuery) {
    const normalized = normalizeText(rawQuery);
    if (!normalized) return [];
    const tokens = normalized.split(" ").filter((t) => t && !STOP_WORDS.has(t));
    return Array.from(new Set(tokens));
  }

  function variantMatchesWord(normalizedText, variantNorm) {
    if (!variantNorm) return false;
    const base =
      variantNorm.length > 3 && variantNorm.endsWith("s") && !variantNorm.endsWith("ss")
        ? variantNorm.slice(0, -1)
        : variantNorm;
    return new RegExp(`(?:^| )${escapeRegex(base)}(?:s|es|ing)?(?:$| )`).test(normalizedText);
  }

  function tokenMatches(normalizedText, token) {
    if (!normalizedText) return false;
    const variants = SYNONYMS[token] || [token];
    return variants.some((v) => variantMatchesWord(normalizedText, normalizeText(v)));
  }

  function addActivityWords(set, text) {
    normalizeText(text)
      .split(" ")
      .filter((w) => w && !STOP_WORDS.has(w))
      .forEach((w) => {
        set.add(w);
        if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) {
          set.add(w.slice(0, -1));
        }
      });
  }

  function isActivityKeyword(token) {
    if (state.activityKeywords.has(token)) return true;
    if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) {
      return state.activityKeywords.has(token.slice(0, -1));
    }
    return false;
  }

  function normalizeOrganizations(data) {
    state.categoryLabelById = Object.fromEntries(
      data.meta.categories.map((cat) => [cat.id, cat.label])
    );

    const kw = new Set();
    Object.keys(EMPTY_CATEGORY_HINTS).forEach((k) => addActivityWords(kw, k));
    Object.entries(SYNONYMS).forEach(([k, vals]) => {
      addActivityWords(kw, k);
      vals.forEach((v) => addActivityWords(kw, v));
    });
    (data.meta.categories || []).forEach((cat) => addActivityWords(kw, cat.label));

    const seenBranchIds = new Set();

    const normalizedOrgs = (data.organizations || [])
      .map((org) => {
        const branches = [];
        (org.branches || []).forEach((branch) => {
          if (branch.status && branch.status !== "active") return;
          if (seenBranchIds.has(branch.id)) {
            console.warn(`Duplicate branch id skipped: ${branch.id}`);
            return;
          }
          seenBranchIds.add(branch.id);

          const classes = (branch.classes || []).map((cls) => {
            (cls.subcategories || []).forEach((sub) => addActivityWords(kw, sub));
            return {
              ...cls,
              categoryLabel: state.categoryLabelById[cls.category] || cls.category
            };
          });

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

    state.activityKeywords = kw;
    return normalizedOrgs;
  }

  function isClassAgeVerified(cls, branch) {
    if (typeof cls.ageVerified === "boolean") return cls.ageVerified;
    return branch.claims?.ageRange?.status === "verified";
  }

  function isClassChildrenVerified(cls, branch) {
    if (typeof cls.childrenVerified === "boolean") return cls.childrenVerified;
    return branch.claims?.childrenClasses?.status === "verified";
  }

  function getClassAgeRank(cls, branch, targetAge) {
    if (targetAge === "all") return 0;
    const ageVerified = isClassAgeVerified(cls, branch);
    const groups = cls.ageGroups || [];
    if (ageVerified && groups.includes(targetAge)) return 0;
    if (!ageVerified || groups.length === 0) return 1;
    return -1;
  }

  function evaluateBranchForFilters(org, branch, tokens) {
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

    if (tokens.length > 0) {
      const orgText = normalizeText(org.name);
      const branchNameLocText = normalizeText(
        [branch.branchName, branch.locality].join(" ")
      );
      const branchAddressText = normalizeText(branch.address);
      const orgAndBranchLabelText = `${orgText} ${branchNameLocText}`.trim();

      const classTexts = classes.map((cls) =>
        normalizeText(
          [
            cls.title,
            cls.categoryLabel,
            ...(cls.subcategories || []),
            cls.summary || ""
          ].join(" ")
        )
      );

      const allTokensRepresented = tokens.every((t) => {
        if (tokenMatches(orgAndBranchLabelText, t)) return true;
        if (!isActivityKeyword(t) && tokenMatches(branchAddressText, t)) return true;
        return classTexts.some((ct) => tokenMatches(ct, t));
      });

      if (!allTokensRepresented) {
        return null;
      }

      const activityTokens = tokens.filter((t) => {
        const inBranchLabel = tokenMatches(branchNameLocText, t);
        const inAnyClass = classTexts.some((ct) => tokenMatches(ct, t));
        return !inBranchLabel && inAnyClass;
      });

      if (activityTokens.length > 0) {
        classes = classes.filter((cls, idx) =>
          activityTokens.every((t) => tokenMatches(classTexts[idx], t))
        );
        if (classes.length === 0) return null;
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

  function sortSubcategoriesForQuery(subcategories, tokens) {
    if (tokens.length === 0) return subcategories;
    const matched = [];
    const rest = [];
    subcategories.forEach((sub) => {
      const subNorm = normalizeText(sub);
      if (tokens.some((t) => tokenMatches(subNorm, t))) {
        matched.push(sub);
      } else {
        rest.push(sub);
      }
    });
    return [...matched, ...rest];
  }

  function formatAgeLabel(rawLabel) {
    return String(rawLabel || "")
      .trim()
      .replace(/^ages?\s*:\s*/i, "")
      .replace(/^ages?\s+(?=ages?\b)/i, "");
  }

  function formatAgeSummary(branches) {
    const entries = [];
    let hasUnverified = false;

    branches.forEach((branch) => {
      (branch.filteredClasses || branch.classes).forEach((cls) => {
        if (isClassAgeVerified(cls, branch) && cls.ageLabel) {
          const cleanAge = formatAgeLabel(cls.ageLabel);
          if (!entries.some((e) => e.label === cleanAge && e.title === cls.title)) {
            entries.push({ title: cls.title, label: cleanAge });
          }
        } else {
          hasUnverified = true;
        }
      });
    });

    if (entries.length === 0) {
      return null;
    }

    const uniqueLabels = Array.from(new Set(entries.map((e) => e.label)));
    if (!hasUnverified) {
      return uniqueLabels.join(" · ");
    }

    const uniqueTitles = Array.from(new Set(entries.map((e) => e.title)));
    if (uniqueTitles.length === 1 && uniqueLabels.length === 1) {
      return `${uniqueLabels[0]} (${uniqueTitles[0]})`;
    }
    return `${uniqueLabels.join(" · ")} (select classes)`;
  }

  function summarizeAcademyEntry(
    org,
    primaryBranches,
    extraNearbyBranches,
    otherBranches,
    localityMode,
    tokens
  ) {
    const rawSubcategories = Array.from(
      new Set(
        primaryBranches.flatMap((b) =>
          b.filteredClasses.flatMap((c) => c.subcategories || [])
        )
      )
    );
    const subcategories = sortSubcategoriesForQuery(rawSubcategories, tokens);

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
    const kidsConfirmedLocs = primaryBranches.filter((b) =>
      (b.filteredClasses || b.classes).some((cls) =>
        isClassChildrenVerified(cls, b)
      )
    ).length;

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
      kidsConfirmedLocs,
      ageSummary: formatAgeSummary(primaryBranches),
      ageRank
    };
  }

  function buildAcademyGroups(overrideLocality = state.locality) {
    const tokens = tokenizeQuery(state.query);
    const nearbyLocalities =
      overrideLocality !== "all" ? state.meta.nearbyMap[overrideLocality] || [] : [];

    const exactEntries = [];
    const nearbyEntries = [];
    const allEntries = [];

    state.organizations.forEach((org) => {
      const matchedBranches = org.branches
        .map((branch) => evaluateBranchForFilters(org, branch, tokens))
        .filter(Boolean);

      if (matchedBranches.length === 0) return;

      const matchedIds = new Set(matchedBranches.map((b) => b.id));
      const unmatchedBranches = org.branches.filter((b) => !matchedIds.has(b.id));

      if (overrideLocality !== "all") {
        const exactBranches = matchedBranches.filter(
          (b) => b.locality === overrideLocality
        );
        const nearbyBranches = matchedBranches.filter((b) =>
          nearbyLocalities.includes(b.locality)
        );
        const outsideBranches = [
          ...matchedBranches.filter(
            (b) =>
              b.locality !== overrideLocality &&
              !nearbyLocalities.includes(b.locality)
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
              "exact",
              tokens
            )
          );
        } else if (nearbyBranches.length > 0) {
          nearbyEntries.push(
            summarizeAcademyEntry(
              org,
              nearbyBranches,
              [],
              outsideBranches,
              "nearby",
              tokens
            )
          );
        }
        return;
      }

      allEntries.push(
        summarizeAcademyEntry(
          org,
          matchedBranches,
          [],
          unmatchedBranches,
          "all",
          tokens
        )
      );
    });

    const sortEntries = (entries) =>
      entries.sort((a, b) => {
        if (a.ageRank !== b.ageRank) return a.ageRank - b.ageRank;
        const aKids = a.kidsConfirmedLocs > 0 ? 0 : 1;
        const bKids = b.kidsConfirmedLocs > 0 ? 0 : 1;
        if (aKids !== bKids) return aKids - bKids;
        return a.org.name.localeCompare(b.org.name);
      });

    return {
      exactEntries: sortEntries(exactEntries),
      nearbyEntries: sortEntries(nearbyEntries),
      allEntries: sortEntries(allEntries),
      nearbyLocalities,
      tokens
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
      rightsStatus: imgMeta.imageRightsStatus || "unavailable"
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

  function stripTrailingPeriod(value) {
    return String(value || "").trim().replace(/\.+$/, "");
  }

  function formatSourceLabel(rawSource) {
    const map = {
      Official: "Official source",
      "Official + Secondary": "Official & public listings",
      Secondary: "Public listing"
    };
    return map[rawSource] || rawSource || "Public listing";
  }

  function formatBranchClassHeading(cls) {
    const subs = (cls.subcategories || []).filter(Boolean);
    if (subs.length === 0) return cls.title;
    const stem = (w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
    const titleNorm = normalizeText(cls.title);
    const titleWords = new Set(titleNorm.split(" ").filter(Boolean).map(stem));
    const remainingSubs = subs.filter((sub) => {
      const subNorm = normalizeText(sub);
      if (!subNorm || titleNorm.includes(subNorm)) return false;
      const subWords = subNorm.split(" ").filter((w) => w && !STOP_WORDS.has(w)).map(stem);
      return !subWords.every((w) => titleWords.has(w));
    });
    if (remainingSubs.length === 0) return cls.title;
    return `${cls.title} — ${remainingSubs.join(", ")}`;
  }

  function buildAcademyCard(entry) {
    const { org, primaryBranches, extraNearbyBranches, localityMode } = entry;
    const article = document.createElement("article");
    article.className = "card";

    const media = getImageMedia(org, entry.primaryCategoryId);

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

    if (media.isPlaceholder) {
      article.classList.add("card-compact");
      const headerStrip = document.createElement("div");
      headerStrip.className = "card-header-strip";

      const iconBtn = document.createElement("button");
      iconBtn.type = "button";
      iconBtn.className = "card-icon-btn";
      iconBtn.setAttribute("aria-label", `View details for ${org.name}`);
      iconBtn.appendChild(createMediaImage(media));
      iconBtn.addEventListener("click", () => openDialog(entry));

      const headingCol = document.createElement("div");
      headingCol.className = "card-heading-col";
      headingCol.append(top, title);

      headerStrip.append(iconBtn, headingCol);
      body.appendChild(headerStrip);
    } else {
      const mediaBtn = document.createElement("button");
      mediaBtn.type = "button";
      mediaBtn.className = "card-media-btn";
      mediaBtn.setAttribute("aria-label", `View details for ${org.name}`);
      mediaBtn.appendChild(createMediaImage(media));
      mediaBtn.addEventListener("click", () => openDialog(entry));
      article.appendChild(mediaBtn);
      body.append(top, title);
    }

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
      localitiesLine.textContent = `${state.locality}${extraNote}`;
    } else if (localityMode === "nearby") {
      localitiesLine.textContent = `Nearby: ${entry.localities.join(", ")}`;
    } else {
      localitiesLine.textContent = entry.localities.join(" · ");
    }

    let addressLine = null;
    if (primaryBranches.length === 1 && primaryBranches[0].address) {
      const b0 = primaryBranches[0];
      const addrNorm = normalizeText(b0.address);
      const locNorm = normalizeText(b0.locality);
      const isMinimalRepeat =
        addrNorm === locNorm || addrNorm === `${locNorm} ahmedabad`;
      if (!isMinimalRepeat) {
        addressLine = document.createElement("p");
        addressLine.className = "card-address";
        addressLine.textContent = b0.address;
      }
    }

    let ageLine = null;
    if (entry.ageSummary) {
      ageLine = document.createElement("p");
      ageLine.className = "card-age-line";
      ageLine.textContent = entry.ageSummary;
    }

    const footer = document.createElement("div");
    footer.className = "card-footer";
    const detailsBtn = document.createElement("button");
    detailsBtn.type = "button";
    detailsBtn.className = "btn btn-primary";
    detailsBtn.textContent = "View details";
    detailsBtn.addEventListener("click", () => openDialog(entry));
    footer.appendChild(detailsBtn);

    if (primaryBranches.length === 1) {
      const b0 = primaryBranches[0];
      if (b0.contact?.phone) {
        const callBtn = document.createElement("a");
        callBtn.className = "btn btn-secondary card-quick-btn";
        callBtn.href = `tel:${b0.contact.phone}`;
        callBtn.textContent = "Call";
        footer.appendChild(callBtn);
      } else if (b0.contact?.mapsUrl || b0.mapsQuery || b0.address) {
        const mapBtn = createExternalButton("Map ↗", getMapsHref(org, b0), "btn-secondary card-quick-btn");
        footer.appendChild(mapBtn);
      }
    }

    body.append(classesRow, localitiesLine);
    if (addressLine) body.appendChild(addressLine);
    if (ageLine) body.appendChild(ageLine);
    body.appendChild(footer);
    article.appendChild(body);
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

    header.append(name, createChip(branch.locality, "chip-locality"));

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
      title.textContent = formatBranchClassHeading(cls);
      item.appendChild(title);

      const cleanSummary = stripTrailingPeriod(cls.summary);
      if (cleanSummary) {
        const summaryEl = document.createElement("p");
        summaryEl.className = "branch-class-summary";
        summaryEl.textContent = `${cleanSummary}.`;
        item.appendChild(summaryEl);
      }

      const ageOk = isClassAgeVerified(cls, branch);
      const metaParts = [];
      if (ageOk && cls.ageLabel) {
        metaParts.push(formatAgeLabel(cls.ageLabel));
      } else if (state.age !== "all") {
        metaParts.push("Age range unlisted — confirm directly");
      }
      if (cls.scheduleNote) {
        metaParts.push(`Schedule: ${stripTrailingPeriod(cls.scheduleNote)}`);
      }

      if (metaParts.length > 0) {
        const meta = document.createElement("div");
        meta.className = "branch-class-meta";
        meta.textContent = metaParts.join(" · ");
        item.appendChild(meta);
      }

      classesWrap.appendChild(item);
    });

    const contact = branch.contact || {};
    let missingPhoneNote = null;
    if (!contact.phone) {
      missingPhoneNote = document.createElement("p");
      missingPhoneNote.className = "branch-contact-note";
      missingPhoneNote.textContent = "Phone not listed publicly";
    }

    const actions = document.createElement("div");
    actions.className = "branch-actions";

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
      actions.appendChild(
        createExternalButton("Branch page ↗", contact.website, "btn-secondary")
      );
    }

    if (contact.mapsUrl || branch.mapsQuery || branch.address) {
      actions.appendChild(
        createExternalButton("Map ↗", getMapsHref(org, branch), "btn-secondary")
      );
    }

    const provenance = document.createElement("div");
    provenance.className = "branch-provenance";
    const claims = branch.claims || {};
    const addrClaim = claims.existenceAndAddress || {};
    const sourceLabel = formatSourceLabel(addrClaim.source);
    const checkedDate = addrClaim.checkedAt || "2026-12-06";
    provenance.textContent = `Source: ${sourceLabel} · Checked ${checkedDate} `;
    if (addrClaim.sourceUrl) {
      const srcLink = document.createElement("a");
      srcLink.href = addrClaim.sourceUrl;
      srcLink.target = "_blank";
      srcLink.rel = "noopener noreferrer";
      srcLink.setAttribute("referrerpolicy", "no-referrer");
      srcLink.textContent = "View source";
      provenance.appendChild(srcLink);
    }

    card.append(header, address, classesWrap);
    if (missingPhoneNote) card.appendChild(missingPhoneNote);
    card.append(actions, provenance);
    return card;
  }

  function buildUrlWithState(academyId) {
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

    if (academyId) params.set("academy", academyId);
    else params.delete("academy");

    params.delete("listing");
    return url.toString();
  }

  function syncUrlState() {
    window.history.replaceState(
      activeOrgId ? { academy: activeOrgId } : null,
      "",
      buildUrlWithState(activeOrgId)
    );
  }

  function openDialog(entry, highlightBranchId = null, { pushHistory = true } = {}) {
    const { org, primaryBranches, otherBranches } = entry;
    const alreadyOpenSameOrg = els.dialog.open && activeOrgId === org.id;
    activeOrgId = org.id;

    if (pushHistory && !alreadyOpenSameOrg) {
      window.history.pushState(
        { academy: org.id },
        "",
        buildUrlWithState(org.id)
      );
      dialogPushedHistory = true;
    } else if (!pushHistory) {
      dialogPushedHistory = Boolean(
        window.history.state && window.history.state.academy
      );
    }

    const media = getImageMedia(org, entry.primaryCategoryId);
    const modalImg = createMediaImage(media);
    els.dialogImage.replaceWith(modalImg);
    modalImg.id = "dialog-image";
    els.dialogImage = modalImg;
    const dialogMediaWrap = modalImg.closest(".dialog-media");
    if (dialogMediaWrap) {
      dialogMediaWrap.classList.toggle("is-placeholder", media.isPlaceholder);
    }

    if (media.isPlaceholder) {
      els.dialogImageNote.textContent = "";
      els.dialogImageNote.classList.add("is-hidden");
    } else {
      els.dialogImageNote.textContent = "Official academy photo";
      els.dialogImageNote.classList.remove("is-hidden");
    }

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

    if (!els.dialog.open) {
      if (typeof els.dialog.showModal === "function") {
        els.dialog.showModal();
      } else {
        els.dialog.setAttribute("open", "");
      }
    }
  }

  function closeDialog() {
    if (typeof els.dialog.close === "function" && els.dialog.open) {
      els.dialog.close();
    } else {
      els.dialog.removeAttribute("open");
      handleDialogClosed();
    }
  }

  function handleDialogClosed() {
    activeOrgId = null;
    if (suppressCloseHistory) {
      suppressCloseHistory = false;
      return;
    }

    if (dialogPushedHistory) {
      dialogPushedHistory = false;
      dialogClosingViaBack = true;
      window.history.back();
    } else {
      syncUrlState();
    }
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

  function findSuggestedCategory(tokens) {
    for (const token of tokens) {
      if (EMPTY_CATEGORY_HINTS[token]) {
        return EMPTY_CATEGORY_HINTS[token];
      }
    }
    return null;
  }

  function renderEmptyState({ message, hasMatchesAcrossAllLocalities, tokens }) {
    const box = document.createElement("div");
    box.className = "status-box";

    const p = document.createElement("p");
    p.textContent = message;

    const actions = document.createElement("div");
    actions.className = "status-actions";

    if (state.locality !== "all" && hasMatchesAcrossAllLocalities) {
      const expandBtn = document.createElement("button");
      expandBtn.type = "button";
      expandBtn.className = "btn btn-call";
      expandBtn.textContent = "Search across all 8 Ahmedabad localities";
      expandBtn.addEventListener("click", () => {
        state.locality = "all";
        els.localitySelect.value = "all";
        render();
      });
      actions.appendChild(expandBtn);
    }

    const suggestedCatId = findSuggestedCategory(tokens);
    if (suggestedCatId && state.category !== suggestedCatId) {
      const catLabel = state.categoryLabelById[suggestedCatId] || suggestedCatId;
      const catBtn = document.createElement("button");
      catBtn.type = "button";
      catBtn.className = "btn btn-secondary";
      catBtn.textContent = `Browse ${catLabel} academies`;
      catBtn.addEventListener("click", () => {
        state.query = "";
        els.searchInput.value = "";
        state.category = suggestedCatId;
        render();
      });
      actions.appendChild(catBtn);
    }

    if (state.query.trim() !== "") {
      const clearSearchBtn = document.createElement("button");
      clearSearchBtn.type = "button";
      clearSearchBtn.className = "btn btn-secondary";
      clearSearchBtn.textContent = "Clear search text";
      clearSearchBtn.addEventListener("click", () => {
        state.query = "";
        els.searchInput.value = "";
        render();
      });
      actions.appendChild(clearSearchBtn);
    }

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "btn btn-secondary";
    resetBtn.textContent = "Clear all filters";
    resetBtn.addEventListener("click", resetFilters);
    actions.appendChild(resetBtn);

    box.append(p, actions);
    els.resultsContainer.replaceChildren(box);
  }

  function getSelectedAgeLabel() {
    if (state.age === "all" || !state.meta?.ageGroups) return "";
    const match = state.meta.ageGroups.find((a) => a.id === state.age);
    return match ? match.label : state.age;
  }

  function appendAgeClassifiedSections(sections, prefix, entries, confirmedSubtitle, unlistedSubtitle) {
    if (entries.length === 0) return;
    if (state.age === "all") {
      sections.push(renderSection(prefix, confirmedSubtitle, entries));
      return;
    }

    const confirmed = entries.filter((e) => e.ageRank === 0);
    const unlisted = entries.filter((e) => e.ageRank === 1);
    const ageText = getSelectedAgeLabel();

    if (confirmed.length > 0) {
      sections.push(
        renderSection(
          `${prefix} — Listed for ${ageText}`,
          confirmedSubtitle || `Stated age range covers ${ageText}`,
          confirmed
        )
      );
    }
    if (unlisted.length > 0) {
      sections.push(
        renderSection(
          `${prefix} — Age range unlisted — confirm directly`,
          unlistedSubtitle || "Age limits are not published — check directly with the academy",
          unlisted
        )
      );
    }
  }

  function render({ skipUrlSync = false } = {}) {
    updateControls();
    if (!skipUrlSync) {
      syncUrlState();
    }

    const { exactEntries, nearbyEntries, allEntries, nearbyLocalities, tokens } =
      buildAcademyGroups();

    if (state.locality !== "all") {
      activeAcademyEntries = [...exactEntries, ...nearbyEntries];
      const total = activeAcademyEntries.length;

      if (total === 0) {
        els.resultsSummary.textContent = `No matching academies in ${state.locality} or nearby areas`;
      } else if (state.age !== "all") {
        const listedCount = activeAcademyEntries.filter((e) => e.ageRank === 0).length;
        const unlistedCount = activeAcademyEntries.filter((e) => e.ageRank === 1).length;
        els.resultsSummary.textContent = `${exactEntries.length} in ${state.locality} · ${nearbyEntries.length} nearby (${listedCount} with listed age range · ${unlistedCount} age range unlisted)`;
      } else {
        els.resultsSummary.textContent = `${exactEntries.length} ${exactEntries.length === 1 ? "academy" : "academies"} in ${state.locality} · ${nearbyEntries.length} in nearby areas`;
      }

      const ageText = getSelectedAgeLabel();
      const sections = [];
      appendAgeClassifiedSections(
        sections,
        `In ${state.locality}`,
        exactEntries,
        state.age !== "all" ? `Stated age range covers ${ageText}` : null,
        "Age limits are not published — check directly with the academy"
      );
      appendAgeClassifiedSections(
        sections,
        `Nearby areas (${nearbyLocalities.join(", ")})`,
        nearbyEntries,
        state.age !== "all"
          ? `Nearby academies whose stated age range covers ${ageText}`
          : "Academies with branches in nearby neighbourhoods",
        "Nearby academies whose age limits are not published — check directly"
      );

      if (sections.length === 0) {
        const allLocalityCheck = buildAcademyGroups("all").allEntries.length > 0;
        const msg = allLocalityCheck
          ? `No matching listings in ${state.locality} or nearby areas (${nearbyLocalities.join(", ")}), though matching academies exist elsewhere in our covered Ahmedabad areas.`
          : state.query.trim()
            ? `No matching listings are currently available in our covered Ahmedabad areas for "${state.query.trim()}".`
            : `No matching listings found in ${state.locality} or nearby areas (${nearbyLocalities.join(", ")}).`;

        renderEmptyState({
          message: msg,
          hasMatchesAcrossAllLocalities: allLocalityCheck,
          tokens
        });
      } else {
        els.resultsContainer.replaceChildren(...sections);
      }
      return;
    }

    activeAcademyEntries = allEntries;

    if (allEntries.length === 0) {
      els.resultsSummary.textContent = "Showing 0 academies";
      const msg = state.query.trim()
        ? `No matching listings are currently available in our covered Ahmedabad areas for "${state.query.trim()}".`
        : "No academies match your current filters.";
      renderEmptyState({
        message: msg,
        hasMatchesAcrossAllLocalities: false,
        tokens
      });
      return;
    }

    if (state.age !== "all") {
      const confirmedAge = allEntries.filter((e) => e.ageRank === 0);
      const unlistedAge = allEntries.filter((e) => e.ageRank === 1);
      const ageText = getSelectedAgeLabel();

      const academyWord = allEntries.length === 1 ? "academy" : "academies";
      els.resultsSummary.textContent = `Showing ${allEntries.length} ${academyWord} (${confirmedAge.length} with listed age range · ${unlistedAge.length} age range unlisted)`;

      const sections = [];
      if (confirmedAge.length > 0) {
        sections.push(
          renderSection(
            `Listed for ${ageText}`,
            `Stated age range covers ${ageText}`,
            confirmedAge
          )
        );
      }
      if (unlistedAge.length > 0) {
        sections.push(
          renderSection(
            "Age range unlisted — confirm directly",
            "Age limits are not published — check directly with the academy",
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

  function applyUrlParamsToState() {
    const params = new URLSearchParams(window.location.search);

    const q = params.get("q") || "";
    state.query = q;
    els.searchInput.value = q;

    const cat = params.get("category");
    state.category =
      cat && state.meta.categories.some((c) => c.id === cat) ? cat : "all";

    const loc = params.get("locality");
    state.locality =
      loc && state.meta.localities.includes(loc) ? loc : "all";
    els.localitySelect.value = state.locality;

    const age = params.get("age");
    state.age =
      age && state.meta.ageGroups.some((a) => a.id === age) ? age : "all";
    els.ageSelect.value = state.age;

    return params;
  }

  function findAcademyEntryById(orgId) {
    let entry = activeAcademyEntries.find((e) => e.org.id === orgId);
    if (!entry) {
      const fallbackOrg = state.organizations.find((o) => o.id === orgId);
      if (fallbackOrg) {
        entry = summarizeAcademyEntry(
          fallbackOrg,
          fallbackOrg.branches,
          [],
          [],
          "all",
          []
        );
      }
    }
    return entry || null;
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

    els.dialog.addEventListener("close", handleDialogClosed);

    els.dialog.addEventListener("click", (event) => {
      if (event.target === els.dialog) closeDialog();
    });

    window.addEventListener("popstate", () => {
      if (!state.meta) return;
      if (dialogClosingViaBack) {
        dialogClosingViaBack = false;
        return;
      }
      const params = applyUrlParamsToState();
      render({ skipUrlSync: true });

      const academyId = params.get("academy");
      if (academyId) {
        const entry = findAcademyEntryById(academyId);
        if (entry) {
          openDialog(entry, null, { pushHistory: false });
        }
      } else {
        dialogPushedHistory = false;
        activeOrgId = null;
        if (els.dialog.open) {
          suppressCloseHistory = true;
          els.dialog.close();
        }
      }
    });

    els.dialogCopyLink.addEventListener("click", async () => {
      if (!activeOrgId) return;
      try {
        await navigator.clipboard.writeText(buildUrlWithState(activeOrgId));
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
      const params = applyUrlParamsToState();

      const requestedAcademy = params.get("academy");
      const requestedBranch = params.get("listing");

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
        const initialEntry = findAcademyEntryById(activeOrgId);
        if (initialEntry) {
          openDialog(initialEntry, highlightBranchId, { pushHistory: false });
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
