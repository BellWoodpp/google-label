"use strict";

const MAX_TILE_COUNT = 100;
const STORAGE_KEY = "customSites";
const HIDDEN_KEY = "hiddenTopSites";
const ORDER_KEY = "tileOrder";
const SUGGESTION_LIMIT = 12;
const BLANK_TILE_PREFIX = "__blank_slot__";
const BOOKMARK_IMPORT_LIMIT = 200;
const SIDEBAR_KEY = "sidebarSites";
const SIDEBAR_TITLE_KEY = "sidebarTitle";
const SIDEBAR_GROUPS_KEY = "sidebarGroups";
const SIDEBAR_DEFAULT_GROUP_TITLE = "收藏";
const SIDEBAR_ROOT_COLLAPSED_KEY = "sidebarRootCollapsed";
const RIGHT_SIDEBAR_TITLE_KEY = "rightSidebarTitle";
const RIGHT_SIDEBAR_GROUPS_KEY = "rightSidebarGroups";
const RIGHT_SIDEBAR_ROOT_COLLAPSED_KEY = "rightSidebarRootCollapsed";
const DAILY_CLICK_COUNTS_KEY = "dailyClickCountsV1";
const BACKUP_SCHEMA_VERSION = 1;
const BACKUP_STORAGE_KEYS = [
  STORAGE_KEY,
  HIDDEN_KEY,
  ORDER_KEY,
  SIDEBAR_KEY,
  SIDEBAR_TITLE_KEY,
  SIDEBAR_GROUPS_KEY,
  SIDEBAR_ROOT_COLLAPSED_KEY,
  RIGHT_SIDEBAR_TITLE_KEY,
  RIGHT_SIDEBAR_GROUPS_KEY,
  RIGHT_SIDEBAR_ROOT_COLLAPSED_KEY,
  DAILY_CLICK_COUNTS_KEY,
];

const tilesContainer = document.getElementById("tiles");
const tileTemplate = document.getElementById("tile-template");
const addTemplate = document.getElementById("add-template");
const blankTemplate = document.getElementById("blank-template");
const emptyHint = document.getElementById("empty-hint");
let sidebarGroupCounter = 0;

function ensureSidebarDropElements(dropZone) {
  if (!dropZone) {
    return { dropPlaceholder: null, dropList: null };
  }

  let dropPlaceholder = dropZone.querySelector(".sidebar-drop-placeholder");
  let dropList = dropZone.querySelector(".sidebar-drop-list");

  if (!dropPlaceholder) {
    dropPlaceholder = document.createElement("p");
    dropPlaceholder.className = "sidebar-drop-placeholder";
    dropPlaceholder.textContent = "";
    dropZone.appendChild(dropPlaceholder);
  }

  if (!dropList) {
    dropList = document.createElement("div");
    dropList.className = "sidebar-drop-list";
    dropZone.appendChild(dropList);
  }

  return { dropPlaceholder, dropList };
}

const leftSidebar = {
  name: "left",
  titleKey: SIDEBAR_TITLE_KEY,
  groupsKey: SIDEBAR_GROUPS_KEY,
  rootCollapsedKey: SIDEBAR_ROOT_COLLAPSED_KEY,
  legacyItemsKey: SIDEBAR_KEY,
  migrateDefaultGroupTitle: SIDEBAR_DEFAULT_GROUP_TITLE,
  dropZone: document.getElementById("sidebar-drop-zone"),
  titleInput: document.getElementById("sidebar-title-input"),
  rootToggle: document.getElementById("sidebar-root-toggle"),
  addButton: document.getElementById("sidebar-add-button"),
  clearButton: document.getElementById("sidebar-clear-button"),
  dropPlaceholder: null,
  dropList: null,
  activeGroupId: null,
  rootCollapsed: true,
};

const rightSidebar = {
  name: "right",
  titleKey: RIGHT_SIDEBAR_TITLE_KEY,
  groupsKey: RIGHT_SIDEBAR_GROUPS_KEY,
  rootCollapsedKey: RIGHT_SIDEBAR_ROOT_COLLAPSED_KEY,
  legacyItemsKey: null,
  migrateDefaultGroupTitle: "",
  dropZone: document.getElementById("right-sidebar-drop-zone"),
  titleInput: document.getElementById("right-sidebar-title-input"),
  rootToggle: document.getElementById("right-sidebar-root-toggle"),
  addButton: document.getElementById("right-sidebar-add-button"),
  clearButton: document.getElementById("right-sidebar-clear-button"),
  dropPlaceholder: null,
  dropList: null,
  activeGroupId: null,
  rootCollapsed: true,
};

// Backward-compatibility shims for older references.
// Some versions of the sidebar code used these identifiers directly; keep them defined to avoid runtime ReferenceErrors.
// Prefer using `leftSidebar` / `rightSidebar` for all new code.
// eslint-disable-next-line no-var
var sidebarDropZone;
// eslint-disable-next-line no-var
var sidebarDropList;
// eslint-disable-next-line no-var
var sidebarDropPlaceholder;
// eslint-disable-next-line no-var
var sidebarTitleInput;
// eslint-disable-next-line no-var
var sidebarRootToggle;
// eslint-disable-next-line no-var
var sidebarAddButton;
// eslint-disable-next-line no-var
var sidebarClearButton;

for (const sidebar of [leftSidebar, rightSidebar]) {
  const ensured = ensureSidebarDropElements(sidebar.dropZone);
  sidebar.dropPlaceholder = ensured.dropPlaceholder;
  sidebar.dropList = ensured.dropList;
}

sidebarDropZone = leftSidebar.dropZone;
sidebarDropList = leftSidebar.dropList;
sidebarDropPlaceholder = leftSidebar.dropPlaceholder;
sidebarTitleInput = leftSidebar.titleInput;
sidebarRootToggle = leftSidebar.rootToggle;
sidebarAddButton = leftSidebar.addButton;
sidebarClearButton = leftSidebar.clearButton;

const storageArea =
  (chrome?.storage && chrome.storage.sync) ||
  (chrome?.storage && chrome.storage.local);

function shouldAcceptExternalUrlDrop(dataTransfer) {
  if (manualDragSourceId || draggingSidebarItem) {
    return false;
  }

  return (
    dataTransferHasType(dataTransfer, "text/uri-list") ||
    dataTransferHasType(dataTransfer, "text/plain") ||
    dataTransferHasType(dataTransfer, "text/html") ||
    // Extra fallbacks for some drag sources/browsers.
    dataTransferHasType(dataTransfer, "text/x-moz-url") ||
    dataTransferHasType(dataTransfer, "DownloadURL")
  );
}

if (tilesContainer) {
  tilesContainer.addEventListener("dragover", (event) => {
    if (draggingSidebarItem) {
      event.preventDefault();
      try {
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "move";
        }
      } catch (error) {
        // Ignore
      }
      return;
    }

    if (!shouldAcceptExternalUrlDrop(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    tilesContainer.classList.add("is-drop-target");
    try {
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "copy";
      }
    } catch (error) {
      // Ignore
    }
  });

  tilesContainer.addEventListener("dragleave", (event) => {
    if (draggingSidebarItem || manualDragSourceId) {
      return;
    }

    const related = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (related && tilesContainer.contains(related)) {
      return;
    }

    tilesContainer.classList.remove("is-drop-target");
  });

  tilesContainer.addEventListener("drop", async (event) => {
    if (draggingSidebarItem) {
      event.preventDefault();
      event.stopPropagation();

      const payload = draggingSidebarItem;
      draggingSidebarItem = null;
      clearMainTileDropTargets();
      tilesContainer.classList.remove("is-drop-target");

      const targetTile = event.target instanceof Element
        ? event.target.closest(".tile[data-entry-id]")
        : null;

      const targetEntryId =
        targetTile?.dataset?.entryId && targetTile.dataset.entryId !== payload.url
          ? targetTile.dataset.entryId
          : null;

      let position = "before";
      const rect = targetTile?.getBoundingClientRect?.();
      if (rect && event.clientY > rect.top + rect.height / 2) {
        position = "after";
      }

      await moveSidebarItemToMain(payload, {
        targetEntryId,
        position,
        orderOverride: readOrderFromDom(),
      });
      return;
    }

    if (!shouldAcceptExternalUrlDrop(event.dataTransfer)) {
      return;
    }

    const droppedUrl = extractHttpUrlFromDataTransfer(event.dataTransfer);
    if (!droppedUrl) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    tilesContainer.classList.remove("is-drop-target");

    const normalized = normalizeUrl(droppedUrl);
    const inferredTitle = extractTitleFromDataTransfer(event.dataTransfer, normalized.href);

    const targetTile = event.target instanceof Element
      ? event.target.closest(".tile[data-entry-id]")
      : null;

    const targetEntryId =
      targetTile?.dataset?.entryId && targetTile.dataset.entryId !== normalized.href
        ? targetTile.dataset.entryId
        : null;

    let position = "before";
    const rect = targetTile?.getBoundingClientRect?.();
    if (rect && event.clientY > rect.top + rect.height / 2) {
      position = "after";
    }

    await dropUrlIntoMain(
      { url: normalized.href, title: inferredTitle },
      { targetEntryId, position, orderOverride: readOrderFromDom() }
    );
  });
}

let activeAddModal = null;
let currentTileOrder = [];
let blankCounter = 0;
let lastRenderContext = null;
let manualDragSourceId = null;
let manualDragSourceTile = null;
let manualDragSourceIsBlank = false;
let manualDragSourceIsCustom = false;
let manualDragListenersAttached = false;
let manualDragSourceInSidebar = false;
let isNativeDropInProgress = false;
let draggingSidebarItem = null;
let dailyClickCountsState = null;
const manualDragGlobalClickHandler = (event) => {
  if (!manualDragSourceId) {
    return;
  }

  if (manualDragSourceTile) {
    const path = event.composedPath?.()
      ? event.composedPath()
      : undefined;
    if (path && path.includes(manualDragSourceTile)) {
      return;
    }
  }

  const targetElement = event.target instanceof Element ? event.target.closest(".tile") : null;
  if (targetElement) {
    return;
  }

  cancelManualDrag();
};

const manualDragGlobalKeydownHandler = (event) => {
  if (event.key === "Escape") {
    cancelManualDrag();
  }
};

function enableManualDragGlobalListeners() {
  if (manualDragListenersAttached) {
    return;
  }
  manualDragListenersAttached = true;
  document.addEventListener("click", manualDragGlobalClickHandler, false);
  document.addEventListener("keydown", manualDragGlobalKeydownHandler, true);
}

function disableManualDragGlobalListeners() {
  if (!manualDragListenersAttached) {
    return;
  }
  manualDragListenersAttached = false;
  document.removeEventListener("click", manualDragGlobalClickHandler, false);
  document.removeEventListener("keydown", manualDragGlobalKeydownHandler, true);
}

function normalizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return {
      href: url.href,
      hostname: url.hostname,
      titleFallback: url.hostname.replace(/^www\./, ""),
    };
  } catch (error) {
    return {
      href: rawUrl,
      hostname: rawUrl,
      titleFallback: rawUrl,
    };
  }
}

function buildChromeFaviconUrl(pageUrl, size) {
  const safeSize = Math.max(1, Number(size) || 64);
  return `chrome://favicon2/?size=${safeSize}&scale_factor=2x&page_url=${encodeURIComponent(
    pageUrl
  )}`;
}

function buildGoogleFaviconUrl(hostname, size) {
  const safeSize = Math.max(1, Number(size) || 64);
  return `https://www.google.com/s2/favicons?sz=${safeSize}&domain=${encodeURIComponent(
    hostname
  )}`;
}

let chromeFavicon2Supported = null;
let chromeFavicon2ProbePromise = null;

function probeChromeFavicon2Support() {
  if (chromeFavicon2Supported === true) {
    return Promise.resolve(true);
  }
  if (chromeFavicon2Supported === false) {
    return Promise.resolve(false);
  }
  if (chromeFavicon2ProbePromise) {
    return chromeFavicon2ProbePromise;
  }

  chromeFavicon2ProbePromise = new Promise((resolve) => {
    const image = new Image();
    let settled = false;

    const finish = (supported) => {
      if (settled) {
        return;
      }
      settled = true;
      chromeFavicon2Supported = supported === true;
      chromeFavicon2ProbePromise = null;
      resolve(chromeFavicon2Supported);
    };

    image.onload = () => finish(true);
    image.onerror = () => finish(false);

    try {
      image.src = buildChromeFaviconUrl("https://www.google.com/", 16);
    } catch (error) {
      finish(false);
      return;
    }

    window.setTimeout(() => finish(false), 1200);
  });

  return chromeFavicon2ProbePromise;
}

function dataTransferHasType(dataTransfer, type) {
  if (!dataTransfer || !type) {
    return false;
  }
  try {
    return Array.from(dataTransfer.types || []).includes(type);
  } catch (error) {
    return false;
  }
}

function extractFirstHttpUrlFromText(text) {
  if (typeof text !== "string") {
    return null;
  }
  const normalizedText = text.trim();
  if (!normalizedText) {
    return null;
  }
  const candidates = normalizedText.split(/\s+/);
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return url.href;
      }
    } catch (error) {
      // Ignore
    }
  }
  return null;
}

function extractHttpUrlFromDataTransfer(dataTransfer) {
  if (!dataTransfer) {
    return null;
  }

  try {
    const uriList = dataTransfer.getData("text/uri-list");
    if (typeof uriList === "string" && uriList.trim()) {
      const firstLine = uriList
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line && !line.startsWith("#"));
      const extracted = extractFirstHttpUrlFromText(firstLine || "");
      if (extracted) {
        return extracted;
      }
    }
  } catch (error) {
    // Ignore
  }

  try {
    const plain = dataTransfer.getData("text/plain");
    const extracted = extractFirstHttpUrlFromText(plain);
    if (extracted) {
      return extracted;
    }
  } catch (error) {
    // Ignore
  }

  try {
    const mozUrl = dataTransfer.getData("text/x-moz-url");
    const extracted = extractFirstHttpUrlFromText(mozUrl);
    if (extracted) {
      return extracted;
    }
  } catch (error) {
    // Ignore
  }

  try {
    const downloadUrl = dataTransfer.getData("DownloadURL");
    if (typeof downloadUrl === "string" && downloadUrl.trim()) {
      const parts = downloadUrl.split(":");
      const maybeUrl = parts.slice(2).join(":");
      const extracted = extractFirstHttpUrlFromText(maybeUrl);
      if (extracted) {
        return extracted;
      }
    }
  } catch (error) {
    // Ignore
  }

  try {
    const html = dataTransfer.getData("text/html");
    if (typeof html === "string" && html.trim()) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const href = doc.querySelector("a[href]")?.getAttribute?.("href") || "";
      const extracted = extractFirstHttpUrlFromText(href);
      if (extracted) {
        return extracted;
      }

      const extractedFromHtml = extractFirstHttpUrlFromText(html);
      if (extractedFromHtml) {
        return extractedFromHtml;
      }
    }
  } catch (error) {
    // Ignore
  }

  return null;
}

function extractTitleFromDataTransfer(dataTransfer, matchUrl) {
  if (!dataTransfer) {
    return "";
  }

  const normalizedMatchUrl =
    typeof matchUrl === "string" && matchUrl ? normalizeUrl(matchUrl).href : "";

  try {
    const html = dataTransfer.getData("text/html");
    if (typeof html === "string" && html.trim()) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const anchors = Array.from(doc.querySelectorAll("a[href]"));
      const matched = normalizedMatchUrl
        ? anchors.find((anchor) => {
            const href = typeof anchor.href === "string" ? anchor.href : "";
            return href && normalizeUrl(href).href === normalizedMatchUrl;
          })
        : null;
      const chosen = matched || anchors[0];
      const candidate = chosen?.textContent?.trim?.();
      if (typeof candidate === "string" && candidate) {
        return candidate;
      }
    }
  } catch (error) {
    // Ignore
  }

  try {
    const plain = dataTransfer.getData("text/plain");
    if (typeof plain === "string" && plain.trim()) {
      const lines = plain
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length >= 2) {
        const urlLineIndex = lines.findIndex(
          (line) => extractFirstHttpUrlFromText(line) === normalizedMatchUrl
        );
        if (urlLineIndex !== -1) {
          const titleLine = lines.find((_, idx) => idx !== urlLineIndex) || "";
          if (titleLine) {
            return titleLine;
          }
        }
      }
    }
  } catch (error) {
    // Ignore
  }

  return "";
}

function getTileTitleFromDomByUrl(url) {
  if (!tilesContainer || typeof url !== "string" || !url) {
    return "";
  }
  try {
    const tile = tilesContainer.querySelector(
      `.tile[data-entry-id="${CSS.escape(url)}"]`
    );
    const title = tile?.querySelector?.(".tile-title")?.textContent?.trim?.();
    return typeof title === "string" ? title : "";
  } catch (error) {
    return "";
  }
}

async function dropUrlIntoSidebar(sidebar, { url, title }, { groupId } = {}) {
  if (!sidebar || !sidebar.dropZone || !lastRenderContext) {
    return;
  }

  let normalizedUrl;
  try {
    normalizedUrl = normalizeUrl(url).href;
  } catch (error) {
    return;
  }

  const resolvedTitle = (typeof title === "string" && title.trim())
    ? title.trim()
    : normalizeUrl(normalizedUrl).titleFallback;

  const sidebarItem = { url: normalizedUrl, title: resolvedTitle };

  const groups = await getSidebarGroupsFor(sidebar);
  const existingItems = flattenSidebarGroupItems(groups);
  const alreadyInSidebar = existingItems.some((item) => item.url === normalizedUrl);
  if (!alreadyInSidebar) {
    const { groups: nextGroups } = upsertSidebarItemIntoGroups(groups, sidebarItem, {
      groupId: typeof groupId === "string" && groupId ? groupId : sidebar.activeGroupId,
    });
    await saveSidebarGroupsFor(sidebar, nextGroups);
    renderSidebarGroups(sidebar, nextGroups);
  }

  const tileTitle = getTileTitleFromDomByUrl(normalizedUrl);
  const shouldRemoveFromMain = Boolean(tileTitle);
  if (!shouldRemoveFromMain) {
    return;
  }

  isNativeDropInProgress = true;
  try {
    const workingOrder = readOrderFromDom();
    currentTileOrder = normalizeOrderList(withUrlRemoved(workingOrder, normalizedUrl));
    await saveTileOrder(currentTileOrder);

    const lastCustomSites = Array.isArray(lastRenderContext.customSites)
      ? lastRenderContext.customSites.slice()
      : [];
    const lastHiddenTopSites = Array.isArray(lastRenderContext.hiddenTopSites)
      ? lastRenderContext.hiddenTopSites.slice()
      : [];

    const nextCustomSites = lastCustomSites.filter(
      (site) => normalizeUrl(site.url).href !== normalizedUrl
    );

    const hiddenSet = new Set(
      lastHiddenTopSites.map((item) => normalizeUrl(item.url).href)
    );
    const nextHiddenTopSites = hiddenSet.has(normalizedUrl)
      ? lastHiddenTopSites
      : [...lastHiddenTopSites, { url: normalizedUrl, title: tileTitle || resolvedTitle }];

    await Promise.all([
      arraysEqual(nextCustomSites, lastCustomSites) ? null : saveCustomSites(nextCustomSites),
      nextHiddenTopSites === lastHiddenTopSites ? null : saveHiddenTopSites(nextHiddenTopSites),
    ]);

    await renderTiles({
      topSites: lastRenderContext.topSites,
      customSites: nextCustomSites,
      hiddenTopSites: nextHiddenTopSites,
    });
  } finally {
    isNativeDropInProgress = false;
  }
}

function insertUrlIntoOrder(order, url, { targetEntryId, position } = {}) {
  const list = normalizeOrderList(Array.isArray(order) ? order : []);

  let normalizedUrl;
  try {
    normalizedUrl = normalizeUrl(url).href;
  } catch (error) {
    return list;
  }

  const output = withUrlRemoved(list, normalizedUrl);

  const normalizedTarget =
    typeof targetEntryId === "string" && targetEntryId ? targetEntryId : null;

  let insertIndex = output.length;
  if (normalizedTarget) {
    const idx = output.indexOf(normalizedTarget);
    if (idx !== -1) {
      insertIndex = position === "after" ? idx + 1 : idx;
    }
  }

  output.splice(Math.max(0, Math.min(output.length, insertIndex)), 0, normalizedUrl);
  return output;
}

async function dropUrlIntoMain({ url, title }, options = {}) {
  if (!lastRenderContext) {
    return;
  }

  let normalizedUrl;
  try {
    normalizedUrl = normalizeUrl(url).href;
  } catch (error) {
    return;
  }

  const tileTitle = getTileTitleFromDomByUrl(normalizedUrl);
  const resolvedTitle = (typeof title === "string" && title.trim())
    ? title.trim()
    : tileTitle || normalizeUrl(normalizedUrl).titleFallback;

  isNativeDropInProgress = true;
  try {
    const lastCustomSites = Array.isArray(lastRenderContext.customSites)
      ? lastRenderContext.customSites.slice()
      : [];

    const alreadyCustom = lastCustomSites.some(
      (site) => normalizeUrl(site.url).href === normalizedUrl
    );

    const nextCustomSites = alreadyCustom
      ? lastCustomSites
      : [...lastCustomSites, { url: normalizedUrl, title: resolvedTitle }];

    const orderOverride = Array.isArray(options.orderOverride) ? options.orderOverride : null;
    const baseOrder =
      orderOverride && orderOverride.length > 0 ? orderOverride : currentTileOrder.slice();

    const nextOrder = insertUrlIntoOrder(baseOrder, normalizedUrl, {
      targetEntryId: options.targetEntryId,
      position: options.position,
    });

    const shouldSaveCustom = !alreadyCustom;
    const shouldSaveOrder = !arraysEqual(nextOrder, currentTileOrder);

    currentTileOrder = nextOrder;
    await Promise.all([
      shouldSaveCustom ? saveCustomSites(nextCustomSites) : null,
      shouldSaveOrder ? saveTileOrder(nextOrder) : null,
    ]);

    await renderTiles({
      topSites: lastRenderContext.topSites,
      customSites: nextCustomSites,
      hiddenTopSites: lastRenderContext.hiddenTopSites,
    });
  } finally {
    isNativeDropInProgress = false;
  }
}

function setFaviconImage(imgEl, fallbackEl, { pageUrl, hostname, title, size }) {
  if (!imgEl) {
    return;
  }

  const safeTitle = String(title || "").trim();
  const safePageUrl = String(pageUrl || "").trim();
  const safeHostname = String(hostname || "").trim();

  const chromeFavicon = chromeFavicon2Supported === true && safePageUrl
    ? buildChromeFaviconUrl(safePageUrl, size)
    : "";
  const googleFavicon = safeHostname
    ? buildGoogleFaviconUrl(safeHostname, size)
    : "";

  let triedGoogleFallback = false;

  imgEl.hidden = false;
  if (fallbackEl) {
    fallbackEl.hidden = true;
  }

  const showFallbackLetter = () => {
    imgEl.hidden = true;
    if (!fallbackEl) {
      return;
    }
    fallbackEl.textContent = safeTitle ? safeTitle.charAt(0).toUpperCase() : "?";
    fallbackEl.hidden = false;
  };

  const handleError = () => {
    if (!triedGoogleFallback && googleFavicon && imgEl.src !== googleFavicon) {
      triedGoogleFallback = true;
      imgEl.src = googleFavicon;
      return;
    }
    showFallbackLetter();
  };

  imgEl.addEventListener("error", handleError, { once: false });

  if (chromeFavicon) {
    imgEl.src = chromeFavicon;
    return;
  }

  if (googleFavicon) {
    imgEl.src = googleFavicon;
    return;
  }

  showFallbackLetter();
}

function createBlankEntryId() {
  if (typeof crypto?.randomUUID === "function") {
    return `${BLANK_TILE_PREFIX}:${crypto.randomUUID()}`;
  }
  blankCounter += 1;
  return `${BLANK_TILE_PREFIX}:${Date.now()}_${blankCounter}`;
}

function isBlankEntryId(value) {
  return typeof value === "string" && value.startsWith(`${BLANK_TILE_PREFIX}:`);
}

function setupTileMenu(container, menuToggle, menu, handlers = {}) {
  if (!menuToggle || !menu) {
    return;
  }

  menuToggle.draggable = false;
  let isMenuOpen = false;

  const handleOutsideClick = (event) => {
    if (!container?.contains(event.target)) {
      closeMenu();
    }
  };

  function openMenu() {
    if (!menuToggle || !menu || isMenuOpen) {
      return;
    }
    isMenuOpen = true;
    menu.hidden = false;
    menu.classList.add("is-open");
    menuToggle.setAttribute("aria-expanded", "true");
    document.addEventListener("click", handleOutsideClick, true);
  }

  function closeMenu() {
    if (!menuToggle || !menu || !isMenuOpen) {
      return;
    }
    isMenuOpen = false;
    menu.hidden = true;
    menu.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", handleOutsideClick, true);
  }

  menuToggle.hidden = false;
  menuToggle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();

    if (isMenuOpen) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      closeMenu();
      menuToggle.focus();
    }
  });

  menu
    .querySelectorAll(".tile-menu-item")
    .forEach((item) =>
      item.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const action = item.dataset.action;
        closeMenu();

        const handler = handlers[action];
        if (typeof handler === "function") {
          await handler();
        }
      })
    );
}

function readOrderFromDom() {
  if (!tilesContainer) {
    return [];
  }
  return Array.from(
    tilesContainer.querySelectorAll(".tile[data-entry-id]")
  )
    .map((node) => node.dataset.entryId)
    .filter(Boolean);
}

function clearMainTileDropTargets() {
  if (!tilesContainer) {
    return;
  }
  tilesContainer
    .querySelectorAll(".tile.is-drop-target")
    .forEach((tile) => tile.classList.remove("is-drop-target"));
}

function rerenderFromLastContext() {
  if (!lastRenderContext) {
    return Promise.resolve();
  }
  return renderTiles({
    topSites: lastRenderContext.topSites,
    customSites: lastRenderContext.customSites,
    hiddenTopSites: lastRenderContext.hiddenTopSites,
  });
}

function beginManualDrag(tile) {
  if (!tile || !(tile instanceof HTMLElement)) {
    return;
  }
  const entryId = tile.dataset.entryId;
  if (!entryId) {
    return;
  }

  cancelManualDrag();

  manualDragSourceId = entryId;
  manualDragSourceTile = tile;
  manualDragSourceIsBlank = tile.dataset.blank === "true";
  manualDragSourceIsCustom = tile.dataset.custom === "true";

  tile.classList.add("is-manual-dragging");
  tilesContainer?.classList.add("is-manual-dragging");
  leftSidebar.dropZone?.classList.add("is-active");
  rightSidebar.dropZone?.classList.add("is-active");
  enableManualDragGlobalListeners();
}

function cancelManualDrag() {
  if (manualDragSourceTile) {
    manualDragSourceTile.classList.remove("is-manual-dragging");
  }
  manualDragSourceId = null;
  manualDragSourceTile = null;
  manualDragSourceIsBlank = false;
  manualDragSourceIsCustom = false;
  tilesContainer?.classList.remove("is-manual-dragging");
  leftSidebar.dropZone?.classList.remove("is-active");
  rightSidebar.dropZone?.classList.remove("is-active");
  disableManualDragGlobalListeners();
}

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeClickCountsState(state) {
  const today = getLocalDateKey();
  const date = typeof state?.date === "string" ? state.date : today;
  const counts =
    state && typeof state === "object" && state.counts && typeof state.counts === "object"
      ? state.counts
      : {};

  if (date !== today) {
    return { date: today, counts: {} };
  }

  const output = {};
  for (const [key, value] of Object.entries(counts)) {
    if (typeof key !== "string" || !key) {
      continue;
    }
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      continue;
    }
    output[key] = Math.floor(numeric);
  }

  return { date, counts: output };
}

async function getDailyClickCountsState() {
  if (!storageArea) {
    return normalizeClickCountsState(null);
  }

  return new Promise((resolve) => {
    storageArea.get(DAILY_CLICK_COUNTS_KEY, (result) => {
      resolve(normalizeClickCountsState(result?.[DAILY_CLICK_COUNTS_KEY]));
    });
  });
}

async function saveDailyClickCountsState(state) {
  if (!storageArea) {
    return;
  }
  const normalized = normalizeClickCountsState(state);
  dailyClickCountsState = normalized;
  return new Promise((resolve) => {
    storageArea.set({ [DAILY_CLICK_COUNTS_KEY]: normalized }, resolve);
  });
}

function getExtensionVersion() {
  try {
    const manifest = chrome?.runtime?.getManifest?.();
    return typeof manifest?.version === "string" ? manifest.version : "";
  } catch (error) {
    return "";
  }
}

async function storageGetValues(keys) {
  if (!storageArea) {
    return {};
  }

  return new Promise((resolve) => {
    storageArea.get(keys, (result) => {
      resolve(result && typeof result === "object" ? result : {});
    });
  });
}

async function storageRemoveValues(keys) {
  if (!storageArea || typeof storageArea.remove !== "function") {
    return;
  }

  return new Promise((resolve) => {
    storageArea.remove(keys, resolve);
  });
}

async function storageSetValues(values) {
  if (!storageArea) {
    return;
  }

  return new Promise((resolve) => {
    storageArea.set(values, resolve);
  });
}

function buildBackupFilename(exportedAtIso) {
  const safeTimestamp = String(exportedAtIso || "")
    .replaceAll(":", "-")
    .replaceAll(".", "-");
  return safeTimestamp
    ? `google-label-backup-${safeTimestamp}.json`
    : "google-label-backup.json";
}

function downloadTextFile({ filename, text, mimeType }) {
  const blob = new Blob([text], {
    type: mimeType || "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "download.json";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

async function exportBackupFile() {
  if (!storageArea) {
    window.alert("暂时无法导出备份（storage 不可用）。");
    return;
  }

  const exportedAt = new Date().toISOString();
  const stored = await storageGetValues(BACKUP_STORAGE_KEYS);
  const data = {};
  for (const key of BACKUP_STORAGE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(stored, key)) {
      data[key] = stored[key];
    }
  }

  const payload = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    extensionVersion: getExtensionVersion(),
    data,
  };

  downloadTextFile({
    filename: buildBackupFilename(exportedAt),
    text: JSON.stringify(payload, null, 2),
    mimeType: "application/json;charset=utf-8",
  });
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("read failed"));
    reader.readAsText(file);
  });
}

async function pickJsonFileText() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.style.display = "none";
  document.body.appendChild(input);

  try {
    const file = await new Promise((resolve) => {
      input.addEventListener(
        "change",
        () => resolve(input.files && input.files[0] ? input.files[0] : null),
        { once: true }
      );
      input.click();
    });

    if (!file) {
      return null;
    }

    return await readFileAsText(file);
  } finally {
    input.remove();
  }
}

function extractBackupData(payload) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate =
    payload &&
    typeof payload === "object" &&
    "data" in payload &&
    payload.data &&
    typeof payload.data === "object"
      ? payload.data
      : payload;

  const output = {};
  for (const key of BACKUP_STORAGE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(candidate, key)) {
      output[key] = candidate[key];
    }
  }

  return Object.keys(output).length > 0 ? output : null;
}

async function importBackupFromText(text) {
  if (!storageArea) {
    window.alert("暂时无法导入备份（storage 不可用）。");
    return false;
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    window.alert("备份文件不是合法 JSON。");
    return false;
  }

  const data = extractBackupData(payload);
  if (!data) {
    window.alert("备份文件内容不符合预期，未找到可恢复的数据。");
    return false;
  }

  await storageRemoveValues(BACKUP_STORAGE_KEYS);
  await storageSetValues(data);
  return true;
}

async function ensureDailyClickCountsState() {
  if (!dailyClickCountsState) {
    dailyClickCountsState = await getDailyClickCountsState();
  }
  const normalized = normalizeClickCountsState(dailyClickCountsState);
  if (normalized.date !== dailyClickCountsState.date) {
    dailyClickCountsState = normalized;
    await saveDailyClickCountsState(dailyClickCountsState);
  } else {
    dailyClickCountsState = normalized;
  }
  return dailyClickCountsState;
}

function formatClickCount(count) {
  if (!Number.isFinite(count) || count <= 0) {
    return "";
  }
  if (count > 99) {
    return "99";
  }
  return String(Math.floor(count));
}

function getClickBadgeColors(count) {
  const numeric = Number(count);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null;
  }

  const capped = Math.min(99, Math.max(1, Math.floor(numeric)));

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (t) => Math.min(1, Math.max(0, t));

  const parseHex = (hex) => {
    const normalized = hex.replace("#", "");
    const value =
      normalized.length === 3
        ? normalized
            .split("")
            .map((ch) => ch + ch)
            .join("")
        : normalized;
    const int = Number.parseInt(value, 16);
    return {
      r: (int >> 16) & 255,
      g: (int >> 8) & 255,
      b: int & 255,
    };
  };

  const mixRgb = (a, b, t) => ({
    r: Math.round(lerp(a.r, b.r, t)),
    g: Math.round(lerp(a.g, b.g, t)),
    b: Math.round(lerp(a.b, b.b, t)),
  });

  const rgbToCss = (rgb, alpha = 1) =>
    `rgb(${rgb.r} ${rgb.g} ${rgb.b} / ${clamp01(alpha).toFixed(3)})`;

  const srgbToLinear = (channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };

  const luminance = (rgb) => {
    const r = srgbToLinear(rgb.r);
    const g = srgbToLinear(rgb.g);
    const b = srgbToLinear(rgb.b);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  const lightYellow = parseHex("#FFF4B0");
  const yellow = parseHex("#FFD400");
  const orangeYellow = parseHex("#FFB000");
  const red = parseHex("#FF3B30");

  let backgroundRgb = lightYellow;
  let alpha = 1;

  if (capped <= 5) {
    // 0~5: transparent -> light yellow (we only get here for >= 1).
    backgroundRgb = lightYellow;
    alpha = capped / 5;
  } else if (capped <= 10) {
    // 6~10: light yellow -> yellow
    const t = (capped - 6) / 4;
    backgroundRgb = mixRgb(lightYellow, yellow, clamp01(t));
  } else if (capped <= 15) {
    // 11~15: yellow -> orange-yellow
    const t = (capped - 11) / 4;
    backgroundRgb = mixRgb(yellow, orangeYellow, clamp01(t));
  } else if (capped <= 20) {
    // 16~20: orange-yellow -> red
    const t = (capped - 16) / 4;
    backgroundRgb = mixRgb(orangeYellow, red, clamp01(t));
  } else {
    // 20+: red
    backgroundRgb = red;
  }

  const foreground = luminance(backgroundRgb) > 0.6 ? "#1b2d5c" : "#ffffff";
  return { background: rgbToCss(backgroundRgb, alpha), foreground };
}

function updateClickCountBadge(badgeEl, count) {
  if (!badgeEl) {
    return;
  }
  const text = formatClickCount(count);
  if (!text) {
    badgeEl.hidden = true;
    badgeEl.textContent = "";
    badgeEl.removeAttribute("aria-label");
    badgeEl.style.removeProperty("--click-badge-bg");
    badgeEl.style.removeProperty("--click-badge-fg");
    badgeEl.style.removeProperty("--click-badge-border");
    badgeEl.removeAttribute("data-digits");
    return;
  }
  badgeEl.hidden = false;
  badgeEl.textContent = text;
  badgeEl.setAttribute("aria-label", `今日点击 ${text} 次`);
  badgeEl.setAttribute("data-digits", String(text.length));

  const colors = getClickBadgeColors(count);
  if (colors) {
    badgeEl.style.setProperty("--click-badge-bg", colors.background);
    badgeEl.style.setProperty("--click-badge-fg", colors.foreground);
    badgeEl.style.setProperty("--click-badge-border", "rgba(255, 255, 255, 0.95)");
  } else {
    badgeEl.style.removeProperty("--click-badge-bg");
    badgeEl.style.removeProperty("--click-badge-fg");
    badgeEl.style.removeProperty("--click-badge-border");
  }
}

function getDailyClickCountForUrl(url) {
  if (!url) {
    return 0;
  }
  const normalized = normalizeUrl(url).href;
  const state = normalizeClickCountsState(dailyClickCountsState);
  return Number(state?.counts?.[normalized] ?? 0) || 0;
}

async function incrementDailyClickCount(url) {
  const normalized = normalizeUrl(url).href;
  const state = await ensureDailyClickCountsState();
  const nextCounts = { ...(state.counts || {}) };
  const nextValue = (Number(nextCounts[normalized]) || 0) + 1;
  nextCounts[normalized] = nextValue;
  const nextState = { date: state.date, counts: nextCounts };
  await saveDailyClickCountsState(nextState);
  return nextValue;
}

async function handleTrackedLinkOpen(event, url, badgeEl) {
  if (!url) {
    return;
  }
  if (manualDragSourceId) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  const normalized = normalizeUrl(url).href;

  const openInNewTab = event.button === 1 || event.metaKey || event.ctrlKey;
  const openInNewWindow = event.shiftKey;

  event.preventDefault();
  event.stopPropagation();

  try {
    const nextCount = await incrementDailyClickCount(normalized);
    updateClickCountBadge(badgeEl, nextCount);
  } catch (error) {
    // Ignore tracking failures.
  }

  if (openInNewTab || openInNewWindow) {
    window.open(normalized, "_blank");
    return;
  }

  window.location.href = normalized;
}

function moveSidebarGroupByOffset(groups, groupId, offset) {
  const list = Array.isArray(groups) ? groups.slice() : [];
  const fromIndex = list.findIndex((group) => group.id === groupId);
  if (fromIndex === -1) {
    return list;
  }

  const toIndex = fromIndex + offset;
  if (toIndex < 0 || toIndex >= list.length) {
    return list;
  }

  const [moved] = list.splice(fromIndex, 1);
  list.splice(toIndex, 0, moved);
  return list;
}

function getSidebarByName(name) {
  return name === "right" ? rightSidebar : leftSidebar;
}

function getOtherSidebarFor(sidebar) {
  if (!sidebar) {
    return null;
  }
  return sidebar.name === "right" ? leftSidebar : rightSidebar;
}

async function transferSidebarGroupToOtherSide(sourceSidebar, groupId) {
  const targetSidebar = getOtherSidebarFor(sourceSidebar);
  if (!sourceSidebar || !targetSidebar) {
    return;
  }

  const [sourceGroupsNow, targetGroupsNow] = await Promise.all([
    getSidebarGroupsFor(sourceSidebar),
    getSidebarGroupsFor(targetSidebar),
  ]);

  const fromIndex = sourceGroupsNow.findIndex((group) => group.id === groupId);
  if (fromIndex === -1) {
    return;
  }

  const nextSourceGroups = sourceGroupsNow.slice();
  const [movedGroup] = nextSourceGroups.splice(fromIndex, 1);

  let nextMovedId = movedGroup.id;
  if (targetGroupsNow.some((group) => group.id === nextMovedId)) {
    nextMovedId = createSidebarGroupId();
  }

  const nextTargetGroups = targetGroupsNow.concat({ ...movedGroup, id: nextMovedId });

  if (sourceSidebar.activeGroupId === groupId) {
    sourceSidebar.activeGroupId = nextSourceGroups[0]?.id ?? null;
  }
  targetSidebar.activeGroupId = nextMovedId;

  await Promise.all([
    saveSidebarGroupsFor(sourceSidebar, nextSourceGroups),
    saveSidebarGroupsFor(targetSidebar, nextTargetGroups),
  ]);

  renderSidebarGroups(sourceSidebar, nextSourceGroups);
  renderSidebarGroups(targetSidebar, nextTargetGroups);
}

function attachNativeDragStart(handle, tile) {
  if (!handle || !tile || !(handle instanceof HTMLElement)) {
    return;
  }

  handle.draggable = true;
  handle.addEventListener("dragstart", (event) => {
    if (!tile?.dataset?.entryId) {
      return;
    }

    beginManualDrag(tile);

    try {
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", tile.dataset.entryId);
      }
    } catch (error) {
      // Ignore
    }
  });

  handle.addEventListener("dragend", () => {
    // `drop` fires before `dragend`. Delay to avoid racing with drop handler.
    setTimeout(() => {
      if (!isNativeDropInProgress) {
        cancelManualDrag();
      }
    }, 0);
  });
}

async function dropManualDragOnTarget(targetTile) {
  if (!manualDragSourceId || !targetTile) {
    cancelManualDrag();
    return;
  }

  const targetEntryId = targetTile.dataset.entryId;
  if (!targetEntryId || targetEntryId === manualDragSourceId) {
    cancelManualDrag();
    return;
  }

  const order = readOrderFromDom();
  const sourceIndex = order.indexOf(manualDragSourceId);
  const targetIndex = order.indexOf(targetEntryId);
  if (sourceIndex === -1 || targetIndex === -1) {
    cancelManualDrag();
    return;
  }

  const targetIsBlank = targetTile.dataset.blank === "true";
  const sourceIsBlank = manualDragSourceIsBlank;
  if (sourceIsBlank && targetIsBlank) {
    cancelManualDrag();
    return;
  }

  const updatedOrder = order.slice();
  updatedOrder[sourceIndex] = targetEntryId;
  updatedOrder[targetIndex] = manualDragSourceId;

  currentTileOrder = normalizeOrderList(updatedOrder);
  await saveTileOrder(currentTileOrder);

  cancelManualDrag();
  await rerenderFromLastContext();
}

async function moveSidebarItemToMain({
  sidebarName,
  groupId,
  itemIndex,
  url,
  title,
}, {
  targetEntryId = null,
  position = "before",
  orderOverride = null,
} = {}) {
  if (!lastRenderContext) {
    return;
  }

  let targetUrl;
  try {
    targetUrl = normalizeUrl(url).href;
  } catch (error) {
    return;
  }

  const sidebar = getSidebarByName(sidebarName);
  const groupsNow = await getSidebarGroupsFor(sidebar);
  const outputGroups = groupsNow.map((group) => {
    if (group.id !== groupId) {
      return group;
    }
    const items = Array.isArray(group.items) ? group.items.slice() : [];
    if (Number.isInteger(itemIndex) && itemIndex >= 0 && itemIndex < items.length) {
      items.splice(itemIndex, 1);
    } else {
      const fallbackIndex = items.findIndex(
        (entry) =>
          entry?.url === targetUrl &&
          (entry?.title ?? "") === (title ?? "")
      );
      if (fallbackIndex !== -1) {
        items.splice(fallbackIndex, 1);
      }
    }
    return { ...group, items };
  });

  const existing = dedupeByUrl([
    ...lastRenderContext.customSites,
    { url: targetUrl, title: title ?? "" },
  ]);

  const nextHiddenTopSites = Array.isArray(lastRenderContext.hiddenTopSites)
    ? lastRenderContext.hiddenTopSites.filter(
        (entry) => normalizeUrl(entry.url).href !== targetUrl
      )
    : [];

  const baseOrder = normalizeOrderList(orderOverride ?? currentTileOrder);
  const nextOrder = withUrlRemoved(baseOrder, targetUrl);

  let inserted = false;
  if (targetEntryId) {
    if (isBlankEntryId(targetEntryId)) {
      const blankIndex = nextOrder.indexOf(targetEntryId);
      if (blankIndex !== -1) {
        nextOrder.splice(blankIndex, 1, targetUrl);
        inserted = true;
      }
    } else {
      let normalizedTarget;
      try {
        normalizedTarget = normalizeUrl(targetEntryId).href;
      } catch (error) {
        normalizedTarget = null;
      }

      if (normalizedTarget) {
        const targetIndex = nextOrder.indexOf(normalizedTarget);
        if (targetIndex !== -1) {
          const insertIndex = position === "after" ? targetIndex + 1 : targetIndex;
          nextOrder.splice(
            Math.max(0, Math.min(nextOrder.length, insertIndex)),
            0,
            targetUrl
          );
          inserted = true;
        }
      }
    }
  }

  if (!inserted) {
    const blankIndex = nextOrder.findIndex((entry) => isBlankEntryId(entry));
    if (blankIndex !== -1) {
      nextOrder.splice(blankIndex, 1, targetUrl);
      inserted = true;
    }
  }

  if (!inserted) {
    nextOrder.push(targetUrl);
  }

  await Promise.all([
    saveTileOrder(nextOrder),
    saveCustomSites(existing),
    saveHiddenTopSites(nextHiddenTopSites),
    saveSidebarGroupsFor(sidebar, outputGroups),
  ]);

  renderSidebarGroups(sidebar, outputGroups);
  renderTiles({
    topSites: lastRenderContext.topSites,
    customSites: existing,
    hiddenTopSites: nextHiddenTopSites,
  });
}

async function moveSidebarItemWithinSidebars(
  payload,
  { targetSidebar, targetGroupId, targetIndex = null, position = "before" } = {}
) {
  if (!payload || !targetSidebar || !targetGroupId) {
    return;
  }

  const sourceSidebar = getSidebarByName(payload.sidebarName);
  if (!sourceSidebar) {
    return;
  }

  const sourceGroupId = payload.groupId;
  const sourceIndex = payload.itemIndex;

  let normalizedUrl;
  try {
    normalizedUrl = normalizeUrl(payload.url).href;
  } catch (error) {
    return;
  }

  const itemToMove = {
    url: normalizedUrl,
    title: payload.title ?? "",
  };

  const sameSidebar = sourceSidebar.name === targetSidebar.name;
  const [sourceGroupsNow, targetGroupsNow] = await Promise.all([
    getSidebarGroupsFor(sourceSidebar),
    sameSidebar ? Promise.resolve(null) : getSidebarGroupsFor(targetSidebar),
  ]);

  const nextSourceGroups = sourceGroupsNow.map((group) => ({
    ...group,
    items: Array.isArray(group.items) ? group.items.slice() : [],
  }));

  const nextTargetGroups = sameSidebar
    ? nextSourceGroups
    : (targetGroupsNow || []).map((group) => ({
        ...group,
        items: Array.isArray(group.items) ? group.items.slice() : [],
      }));

  const sourceGroup = nextSourceGroups.find((group) => group.id === sourceGroupId);
  const targetGroup = nextTargetGroups.find((group) => group.id === targetGroupId);
  if (!sourceGroup || !targetGroup) {
    return;
  }

  let removalIndex = -1;
  if (Number.isInteger(sourceIndex) && sourceIndex >= 0 && sourceIndex < sourceGroup.items.length) {
    removalIndex = sourceIndex;
  } else {
    removalIndex = sourceGroup.items.findIndex(
      (entry) => entry?.url === itemToMove.url && (entry?.title ?? "") === itemToMove.title
    );
  }

  if (removalIndex === -1) {
    return;
  }

  const [removed] = sourceGroup.items.splice(removalIndex, 1);
  const movingItem = removed || itemToMove;

  const movingWithinSameGroup = sameSidebar && sourceGroupId === targetGroupId;

  let insertIndex = Array.isArray(targetGroup.items) ? targetGroup.items.length : 0;
  if (Number.isInteger(targetIndex)) {
    const base = Math.max(0, Math.min(targetGroup.items.length, targetIndex));
    insertIndex = position === "after" ? base + 1 : base;
    insertIndex = Math.max(0, Math.min(targetGroup.items.length, insertIndex));
  }

  if (movingWithinSameGroup) {
    if (removalIndex < insertIndex) {
      insertIndex = Math.max(0, insertIndex - 1);
    }
    if (insertIndex === removalIndex) {
      sourceGroup.items.splice(removalIndex, 0, movingItem);
      return;
    }
  }

  targetGroup.items.splice(insertIndex, 0, movingItem);
  if (targetGroup.collapsed) {
    targetGroup.collapsed = false;
  }

  if (sourceSidebar.activeGroupId === sourceGroupId && sourceGroup.items.length === 0) {
    sourceSidebar.activeGroupId = nextSourceGroups[0]?.id ?? null;
  }
  targetSidebar.activeGroupId = targetGroupId;

  if (sameSidebar) {
    await saveSidebarGroupsFor(sourceSidebar, nextSourceGroups);
    renderSidebarGroups(sourceSidebar, nextSourceGroups);
    return;
  }

  await Promise.all([
    saveSidebarGroupsFor(sourceSidebar, nextSourceGroups),
    saveSidebarGroupsFor(targetSidebar, nextTargetGroups),
  ]);
  renderSidebarGroups(sourceSidebar, nextSourceGroups);
  renderSidebarGroups(targetSidebar, nextTargetGroups);
}

async function dropManualDragIntoSidebar(sidebar) {
  if (!sidebar || !sidebar.dropZone) {
    cancelManualDrag();
    return;
  }
  if (!manualDragSourceId || !manualDragSourceTile || !lastRenderContext) {
    cancelManualDrag();
    return;
  }

  if (manualDragSourceIsBlank) {
    cancelManualDrag();
    return;
  }

  isNativeDropInProgress = true;

  let normalizedSource;
  try {
    normalizedSource = normalizeUrl(
      manualDragSourceTile.dataset.url || manualDragSourceId
    ).href;
  } catch (error) {
    normalizedSource = manualDragSourceId;
  }

  const titleText =
    manualDragSourceTile.querySelector(".tile-title")?.textContent?.trim() ||
    normalizedSource;

  try {
    const sidebarItem = { url: normalizedSource, title: titleText };
    const groups = await getSidebarGroupsFor(sidebar);
    const existingItems = flattenSidebarGroupItems(groups);
    const alreadyInSidebar = existingItems.some((item) => item.url === normalizedSource);
    if (!alreadyInSidebar) {
      const { groups: nextGroups } = upsertSidebarItemIntoGroups(groups, sidebarItem, {
        groupId: sidebar.activeGroupId,
      });
      await saveSidebarGroupsFor(sidebar, nextGroups);
      renderSidebarGroups(sidebar, nextGroups);
    }

    const workingOrder = readOrderFromDom();
    currentTileOrder = normalizeOrderList(withUrlRemoved(workingOrder, normalizedSource));
    await saveTileOrder(currentTileOrder);

    let customSites = Array.isArray(lastRenderContext.customSites)
      ? lastRenderContext.customSites.slice()
      : [];
    let hiddenTopSites = Array.isArray(lastRenderContext.hiddenTopSites)
      ? lastRenderContext.hiddenTopSites.slice()
      : [];

    const nextCustomSites = customSites.filter(
      (site) => normalizeUrl(site.url).href !== normalizedSource
    );

    const hiddenSet = new Set(
      hiddenTopSites.map((item) => normalizeUrl(item.url).href)
    );
    const nextHiddenTopSites = hiddenSet.has(normalizedSource)
      ? hiddenTopSites
      : [...hiddenTopSites, { url: normalizedSource, title: titleText }];

    await Promise.all([
      arraysEqual(nextCustomSites, customSites) ? null : saveCustomSites(nextCustomSites),
      nextHiddenTopSites === hiddenTopSites ? null : saveHiddenTopSites(nextHiddenTopSites),
    ]);

    await renderTiles({
      topSites: lastRenderContext.topSites,
      customSites: nextCustomSites,
      hiddenTopSites: nextHiddenTopSites,
    });
  } finally {
    isNativeDropInProgress = false;
  }
}

function attachManualDropListener(tile) {
  if (!tile) {
    return;
  }

  tile.addEventListener("dragenter", (event) => {
    if (!manualDragSourceId && !draggingSidebarItem) {
      return;
    }
    event.preventDefault();
    tile.classList.add("is-drop-target");
  });

  tile.addEventListener("dragleave", (event) => {
    if (!manualDragSourceId && !draggingSidebarItem) {
      return;
    }
    const related = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (related && tile.contains(related)) {
      return;
    }
    tile.classList.remove("is-drop-target");
  });

  tile.addEventListener("dragover", (event) => {
    if (!manualDragSourceId && !draggingSidebarItem) {
      return;
    }
    event.preventDefault();
    tile.classList.add("is-drop-target");
    try {
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
      }
    } catch (error) {
      // Ignore
    }
  });

  tile.addEventListener("drop", async (event) => {
    if (draggingSidebarItem && !manualDragSourceId) {
      tile.classList.remove("is-drop-target");
      return;
    }

    if (!manualDragSourceId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    tile.classList.remove("is-drop-target");
    isNativeDropInProgress = true;
    try {
      await dropManualDragOnTarget(tile);
    } finally {
      isNativeDropInProgress = false;
    }
  });

  tile.addEventListener(
    "click",
    (event) => {
      if (!manualDragSourceId) {
        return;
      }
      const targetTile = event.currentTarget
        ? event.currentTarget instanceof HTMLElement
          ? event.currentTarget
          : tile
        : tile;

      event.preventDefault();
      event.stopPropagation();

      if (targetTile === manualDragSourceTile) {
        cancelManualDrag();
        return;
      }

      dropManualDragOnTarget(targetTile);
    },
    true
  );
}

function attachManualDragStart(target, tile) {
  // Deprecated: previously used right-click to enter "manual drag" mode.
  // Kept as a no-op for backward compatibility with existing call sites.
  void target;
  void tile;
}

function makeSidebarDropZoneClickHandler(sidebar) {
  return async (event) => {
    if (!manualDragSourceId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    await dropManualDragIntoSidebar(sidebar);
  };
}

function makeSidebarAddGroupHandler(sidebar) {
  return async (event) => {
    event.preventDefault();
    event.stopPropagation();

    if (manualDragSourceId) {
      return;
    }

    const groupsNow = await getSidebarGroupsFor(sidebar);
    const newGroup = {
      id: createSidebarGroupId(),
      title: "",
      collapsed: true,
      items: [],
    };
    const outputGroups = [...groupsNow, newGroup];
    sidebar.activeGroupId = newGroup.id;
    await saveSidebarGroupsFor(sidebar, outputGroups);
    renderSidebarGroups(sidebar, outputGroups);

    const titleEl = sidebar.dropList?.querySelector?.(
      `.sidebar-group[data-group-id="${CSS.escape(newGroup.id)}"] .sidebar-group-title`
    );
    if (titleEl && typeof titleEl.focus === "function") {
      titleEl.focus();
    }
  };
}

function makeSidebarClearHandler(sidebar) {
  return async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const confirmed = window.confirm("确定要清空侧边栏中的所有分类和条目吗？");
    if (!confirmed) {
      return;
    }
    await saveSidebarGroupsFor(sidebar, []);
    renderSidebarGroups(sidebar, []);
  };
}

function flattenBookmarkNodes(nodes, output, limit) {
  if (!Array.isArray(nodes)) {
    return;
  }
  for (const node of nodes) {
    if (output.length >= limit) {
      return;
    }
    if (node?.url && /^https?:\/\//i.test(node.url)) {
      output.push({
        url: node.url,
        title: node.title || node.url,
      });
      if (output.length >= limit) {
        return;
      }
    }
    if (node?.children && node.children.length) {
      flattenBookmarkNodes(node.children, output, limit);
      if (output.length >= limit) {
        return;
      }
    }
  }
}

async function getBookmarkEntries(limit = BOOKMARK_IMPORT_LIMIT) {
  if (!chrome?.bookmarks?.getTree) {
    return [];
  }

  return new Promise((resolve) => {
    try {
      chrome.bookmarks.getTree((nodes) => {
        const collected = [];
        flattenBookmarkNodes(nodes || [], collected, limit);
        resolve(collected);
      });
    } catch (error) {
      console.error(error);
      resolve([]);
    }
  });
}

async function importBookmarksIntoCustom() {
  if (!lastRenderContext) {
    return { added: 0, reason: "no-context" };
  }

  const bookmarkEntries = await getBookmarkEntries(BOOKMARK_IMPORT_LIMIT);
  if (!bookmarkEntries.length) {
    return { added: 0, reason: "empty" };
  }

  const customSites = Array.isArray(lastRenderContext.customSites)
    ? lastRenderContext.customSites.slice()
    : [];

  const existing = new Set(
    customSites.map((site) => normalizeUrl(site.url).href)
  );

  const newEntries = [];
  for (const entry of bookmarkEntries) {
    if (!entry?.url) {
      continue;
    }
    const normalized = normalizeUrl(entry.url).href;
    if (existing.has(normalized)) {
      continue;
    }
    existing.add(normalized);
    newEntries.push({
      url: normalized,
      title: entry.title?.trim() || normalizeUrl(entry.url).titleFallback,
    });
  }

  if (!newEntries.length) {
    return { added: 0, reason: "duplicate" };
  }

  const remainingSlots = Math.max(0, MAX_TILE_COUNT - customSites.length);
  if (remainingSlots <= 0) {
    return { added: 0, reason: "limit" };
  }

  const entriesToAdd = newEntries.slice(0, remainingSlots);
  const nextCustomSites = [...customSites, ...entriesToAdd];
  await saveCustomSites(nextCustomSites);

  await renderTiles({
    topSites: lastRenderContext.topSites,
    customSites: nextCustomSites,
    hiddenTopSites: lastRenderContext.hiddenTopSites,
  });

  return { added: entriesToAdd.length };
}

async function handleImportBookmarksClick(event) {
  event.preventDefault();
  const result = await importBookmarksIntoCustom();

  if (result.added > 0) {
    window.alert(`已导入 ${result.added} 个书签。`);
    return;
  }

  switch (result.reason) {
    case "limit":
      window.alert("常用标签数量已达上限，无法继续导入。");
      break;
    case "duplicate":
      window.alert("书签已全部存在于常用标签中。");
      break;
    case "empty":
      window.alert("未找到可导入的书签。");
      break;
    case "no-context":
    default:
      window.alert("暂时无法导入，请稍后重试。");
      break;
  }
}

function createTile(site, { onEdit, onRemove } = {}) {
  const fragment = tileTemplate.content.cloneNode(true);
  const container = fragment.querySelector(".tile");
  const anchor = fragment.querySelector(".tile-link");
  const titleElement = fragment.querySelector(".tile-title");
  const urlElement = fragment.querySelector(".tile-url");
  const iconImage = fragment.querySelector(".tile-icon-img");
  const iconFallback = fragment.querySelector(".tile-icon-fallback");
  const menuToggle = fragment.querySelector(".tile-menu-toggle");
  const menu = fragment.querySelector(".tile-menu");

  const normalized = normalizeUrl(site.url);
  const normalizedHref = site.normalizedUrl || normalized.href;
  const title = site.title?.trim() || normalized.titleFallback;

  anchor.href = normalized.href;
  anchor.title = title;
  titleElement.textContent = title;
  urlElement.textContent = normalized.hostname;

  let clickBadge = null;
  const iconTrigger = fragment.querySelector(".tile-icon");
  if (iconTrigger) {
    clickBadge = document.createElement("span");
    clickBadge.className = "click-count-badge";
    clickBadge.hidden = true;
    iconTrigger.appendChild(clickBadge);
  }

  if (anchor) {
    anchor.draggable = true;
    anchor.addEventListener("click", (event) => {
      handleTrackedLinkOpen(event, normalized.href, clickBadge);
    });
    anchor.addEventListener("auxclick", (event) => {
      if (event.button !== 1) {
        return;
      }
      handleTrackedLinkOpen(event, normalized.href, clickBadge);
    });
  }

  if (container) {
    container.dataset.custom = site.isCustom ? "true" : "false";
    container.dataset.entryId = normalizedHref;
    container.dataset.url = normalizedHref;
    attachManualDropListener(container);
    attachManualDragStart(container, container);
    if (anchor) {
      attachNativeDragStart(anchor, container);
    }
    if (iconTrigger) {
      attachManualDragStart(iconTrigger, container);
      attachNativeDragStart(iconTrigger, container);
    }
  }

  if (iconImage) {
    iconImage.loading = "lazy";
    iconImage.referrerPolicy = "no-referrer";
    iconImage.alt = `${title} favicon`;
    setFaviconImage(iconImage, iconFallback, {
      pageUrl: normalized.href,
      hostname: normalized.hostname,
      title,
      size: 128,
    });
  }

  if (menuToggle && menu) {
    setupTileMenu(container, menuToggle, menu, {
      edit: async () => {
        if (typeof onEdit === "function") {
          await onEdit(site);
        }
      },
      remove: async () => {
        if (typeof onRemove === "function") {
          await onRemove(site);
        }
      },
    });
  }

  updateClickCountBadge(clickBadge, getDailyClickCountForUrl(normalizedHref));
  return fragment;
}

function createAddTile({ onOpen }) {
  const fragment = addTemplate.content.cloneNode(true);
  const button = fragment.querySelector("button");

  if (button && typeof onOpen === "function") {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      onOpen(button);
    });
  }

  return fragment;
}

function setEmptyState(isEmpty) {
  if (!emptyHint) {
    return;
  }

  emptyHint.hidden = !isEmpty;
}

function capList(items, limit = MAX_TILE_COUNT) {
  return items.slice(0, limit);
}

async function getTopSites() {
  if (!chrome?.topSites?.get) {
    return [];
  }

  return new Promise((resolve) => {
    try {
      chrome.topSites.get((sites) => {
        resolve(Array.isArray(sites) ? sites : []);
      });
    } catch (error) {
      resolve([]);
    }
  });
}

async function getCustomSites() {
  if (!storageArea) {
    return [];
  }

  return new Promise((resolve) => {
    storageArea.get(STORAGE_KEY, (result) => {
      const stored = result?.[STORAGE_KEY];
      if (Array.isArray(stored)) {
        resolve(stored);
      } else {
        resolve([]);
      }
    });
  });
}

async function saveCustomSites(sites) {
  if (!storageArea) {
    return;
  }

  return new Promise((resolve) => {
    storageArea.set({ [STORAGE_KEY]: sites }, resolve);
  });
}

async function getHiddenTopSites() {
  if (!storageArea) {
    return [];
  }

  return new Promise((resolve) => {
    storageArea.get(HIDDEN_KEY, (result) => {
      const stored = result?.[HIDDEN_KEY];
      if (!Array.isArray(stored)) {
        resolve([]);
        return;
      }

      const normalizedEntries = stored
        .map((entry) => {
          if (typeof entry === "string") {
            return { url: entry, title: "" };
          }
          if (entry && typeof entry === "object" && entry.url) {
            return {
              url: entry.url,
              title: entry.title ?? "",
            };
          }
          return null;
        })
        .filter(Boolean);

      resolve(normalizedEntries);
    });
  });
}

async function saveHiddenTopSites(entries) {
  if (!storageArea) {
    return;
  }

  const deduped = [];
  const seen = new Set();

  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (!entry || !entry.url) {
      continue;
    }

    const normalized = normalizeUrl(entry.url).href;
    if (seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    deduped.unshift({
      url: normalized,
      title: entry.title ?? "",
    });
  }

  return new Promise((resolve) => {
    storageArea.set({ [HIDDEN_KEY]: deduped }, resolve);
  });
}

async function getSidebarTitleByKey(titleKey) {
  if (!storageArea) {
    return "";
  }

  return new Promise((resolve) => {
    storageArea.get(titleKey, (result) => {
      const stored = result?.[titleKey];
      resolve(typeof stored === "string" ? stored : "");
    });
  });
}

async function saveSidebarTitleByKey(titleKey, title) {
  if (!storageArea) {
    return;
  }

  const value = typeof title === "string" ? title : "";
  return new Promise((resolve) => {
    storageArea.set({ [titleKey]: value }, resolve);
  });
}

async function getSidebarRootCollapsedByKey(collapsedKey) {
  if (!storageArea) {
    return true;
  }

  return new Promise((resolve) => {
    storageArea.get(collapsedKey, (result) => {
      const stored = result?.[collapsedKey];
      resolve(stored !== false);
    });
  });
}

async function saveSidebarRootCollapsedByKey(collapsedKey, collapsed) {
  if (!storageArea) {
    return;
  }

  return new Promise((resolve) => {
    storageArea.set({ [collapsedKey]: collapsed !== false }, resolve);
  });
}

function applySidebarRootCollapsedState(sidebar, collapsed) {
  if (!sidebar) {
    return;
  }
  sidebar.rootCollapsed = collapsed !== false;
  if (sidebar.rootToggle) {
    sidebar.rootToggle.setAttribute(
      "aria-expanded",
      sidebar.rootCollapsed ? "false" : "true"
    );
    sidebar.rootToggle.title = sidebar.rootCollapsed ? "展开" : "折叠";
  }
  if (sidebar.dropZone) {
    sidebar.dropZone.hidden = sidebar.rootCollapsed;
  }
}

// Backward-compatibility wrappers (left sidebar).
async function getSidebarTitle() {
  return getSidebarTitleByKey(leftSidebar.titleKey);
}

async function saveSidebarTitle(title) {
  return saveSidebarTitleByKey(leftSidebar.titleKey, title);
}

async function getSidebarRootCollapsed() {
  return getSidebarRootCollapsedByKey(leftSidebar.rootCollapsedKey);
}

async function saveSidebarRootCollapsed(collapsed) {
  return saveSidebarRootCollapsedByKey(leftSidebar.rootCollapsedKey, collapsed);
}

function createSidebarGroupId() {
  if (typeof crypto?.randomUUID === "function") {
    return crypto.randomUUID();
  }
  sidebarGroupCounter += 1;
  return `sidebar_group_${Date.now()}_${sidebarGroupCounter}`;
}

function normalizeSidebarItems(items) {
  const output = [];
  for (const entry of Array.isArray(items) ? items : []) {
    if (!entry?.url) {
      continue;
    }
    let normalizedUrl;
    try {
      normalizedUrl = normalizeUrl(entry.url).href;
    } catch (error) {
      continue;
    }
    output.push({
      url: normalizedUrl,
      title: entry.title ?? "",
    });
  }
  return output;
}

function normalizeSidebarGroups(groups) {
  const output = [];
  const seenIds = new Set();

  for (const group of Array.isArray(groups) ? groups : []) {
    if (!group || typeof group !== "object") {
      continue;
    }

    const rawId = typeof group.id === "string" ? group.id : "";
    const id = rawId && !seenIds.has(rawId) ? rawId : createSidebarGroupId();
    seenIds.add(id);

    output.push({
      id,
      title: typeof group.title === "string" ? group.title : "",
      collapsed: group.collapsed === true,
      items: normalizeSidebarItems(group.items),
    });
  }

  return output;
}

function flattenSidebarGroupItems(groups) {
  const output = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    output.push(...(Array.isArray(group.items) ? group.items : []));
  }
  return normalizeSidebarItems(output);
}

async function getSidebarGroupsByKey(groupsKey) {
  if (!storageArea) {
    return [];
  }

  return new Promise((resolve) => {
    storageArea.get(groupsKey, (result) => {
      const stored = result?.[groupsKey];
      resolve(normalizeSidebarGroups(stored));
    });
  });
}

async function saveSidebarGroupsByKey(groupsKey, groups) {
  if (!storageArea) {
    return;
  }

  const normalized = normalizeSidebarGroups(groups);
  return new Promise((resolve) => {
    storageArea.set({ [groupsKey]: normalized }, resolve);
  });
}

async function getSidebarGroupsFor(sidebar) {
  if (!sidebar) {
    return [];
  }

  const groups = await getSidebarGroupsByKey(sidebar.groupsKey);
  if (groups.length > 0) {
    return groups;
  }

  if (!sidebar.legacyItemsKey) {
    return [];
  }

  const legacyItems = await getSidebarItems(sidebar.legacyItemsKey);
  if (!legacyItems.length) {
    return [];
  }

  const migrated = [
    {
      id: createSidebarGroupId(),
      title: sidebar.migrateDefaultGroupTitle || "",
      collapsed: true,
      items: normalizeSidebarItems(legacyItems),
    },
  ];
  await saveSidebarGroupsByKey(sidebar.groupsKey, migrated);
  return migrated;
}

async function saveSidebarGroupsFor(sidebar, groups) {
  if (!sidebar) {
    return;
  }
  return saveSidebarGroupsByKey(sidebar.groupsKey, groups);
}

// Backward-compatibility wrappers (left sidebar).
async function getSidebarGroups() {
  return getSidebarGroupsByKey(leftSidebar.groupsKey);
}

async function saveSidebarGroups(groups) {
  return saveSidebarGroupsFor(leftSidebar, groups);
}

async function getSidebarGroupsWithMigration() {
  return getSidebarGroupsFor(leftSidebar);
}

function upsertSidebarItemIntoGroups(groups, item, options = {}) {
  const normalizedGroups = normalizeSidebarGroups(groups);
  const normalizedItems = normalizeSidebarItems([item]);
  if (!normalizedItems.length) {
    return { groups: normalizedGroups, inserted: false };
  }
  const normalizedItem = normalizedItems[0];

  const desiredGroupId =
    typeof options.groupId === "string" && options.groupId
      ? options.groupId
      : null;

  let targetGroupIndex = -1;
  if (desiredGroupId) {
    targetGroupIndex = normalizedGroups.findIndex((g) => g.id === desiredGroupId);
  }
  if (targetGroupIndex === -1 && normalizedGroups.length > 0) {
    targetGroupIndex = 0;
  }

  const nextGroups = normalizedGroups.map((group) => ({
    ...group,
    items: Array.isArray(group.items) ? group.items.slice() : [],
  }));

  if (targetGroupIndex === -1) {
    nextGroups.push({
      id: createSidebarGroupId(),
      title: "",
      collapsed: true,
      items: [normalizedItem],
    });
    return { groups: nextGroups, inserted: true };
  }

  const targetGroup = nextGroups[targetGroupIndex];
  nextGroups[targetGroupIndex] = {
    ...targetGroup,
    items: [normalizedItem, ...targetGroup.items],
  };

  return { groups: nextGroups, inserted: true };
}

async function getSidebarItems(itemsKey = SIDEBAR_KEY) {
  if (!storageArea) {
    return [];
  }

  return new Promise((resolve) => {
    storageArea.get(itemsKey, (result) => {
      const stored = result?.[itemsKey];
      if (!Array.isArray(stored)) {
        resolve([]);
        return;
      }

      const normalizedEntries = stored
        .map((entry) => {
          if (typeof entry === "string") {
            return { url: entry, title: "" };
          }
          if (entry && typeof entry === "object" && entry.url) {
            return {
              url: entry.url,
              title: entry.title ?? "",
            };
          }
          return null;
        })
        .filter(Boolean)
        .map((entry) => {
          try {
            return {
              url: normalizeUrl(entry.url).href,
              title: entry.title ?? "",
            };
          } catch (error) {
            return null;
          }
        })
        .filter(Boolean);

      const deduped = [];
      const seen = new Set();
      for (const entry of normalizedEntries) {
        if (seen.has(entry.url)) {
          continue;
        }
        seen.add(entry.url);
        deduped.push(entry);
      }

      resolve(deduped);
    });
  });
}

async function saveSidebarItems(entries, itemsKey = SIDEBAR_KEY) {
  if (!storageArea) {
    return;
  }

  const output = [];
  const seen = new Set();

  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry?.url) {
      continue;
    }

    let normalized;
    try {
      normalized = normalizeUrl(entry.url).href;
    } catch (error) {
      continue;
    }

    if (seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    output.push({
      url: normalized,
      title: entry.title ?? "",
    });
  }

  return new Promise((resolve) => {
    storageArea.set({ [itemsKey]: output }, resolve);
  });
}

async function getTileOrder() {
  if (!storageArea) {
    currentTileOrder = [];
    return currentTileOrder;
  }

  return new Promise((resolve) => {
    storageArea.get(ORDER_KEY, (result) => {
      const stored = result?.[ORDER_KEY];
      const normalized = normalizeOrderList(stored);
      currentTileOrder = normalized;
      resolve(normalized);
    });
  });
}

async function saveTileOrder(order) {
  currentTileOrder = normalizeOrderList(order);
  if (!storageArea) {
    return;
  }

  return new Promise((resolve) => {
    storageArea.set({ [ORDER_KEY]: currentTileOrder }, resolve);
  });
}

function normalizeOrderList(order) {
  if (!Array.isArray(order)) {
    return [];
  }

  const seen = new Set();
  const normalized = [];

  for (const entry of order) {
    if (!entry) {
      continue;
    }

    if (isBlankEntryId(entry)) {
      if (seen.has(entry)) {
        continue;
      }
      seen.add(entry);
      normalized.push(entry);
      continue;
    }

    try {
      const normalizedUrl = normalizeUrl(entry).href;
      if (seen.has(normalizedUrl)) {
        continue;
      }
      seen.add(normalizedUrl);
      normalized.push(normalizedUrl);
    } catch (error) {
      // Ignore invalid URLs.
    }
  }

  return normalized;
}

function withUrlRemoved(order, url) {
  const list = Array.isArray(order) ? [...order] : [];
  if (isBlankEntryId(url)) {
    return list.filter((entry) => entry !== url);
  }

  let normalized;
  try {
    normalized = normalizeUrl(url).href;
  } catch (error) {
    return list;
  }

  return list.filter((entry) => {
    if (isBlankEntryId(entry)) {
      return true;
    }
    return entry !== normalized;
  });
}

function withUrlReplaced(order, oldUrl, newUrl) {
  const list = Array.isArray(order) ? [...order] : [];
  const oldIsBlank = isBlankEntryId(oldUrl);
  const newIsBlank = isBlankEntryId(newUrl);

  if (oldIsBlank && newIsBlank) {
    return list.map((entry) => (entry === oldUrl ? newUrl : entry));
  }

  if (oldIsBlank || newIsBlank) {
    return list;
  }

  let normalizedOld;
  let normalizedNew;
  try {
    normalizedOld = normalizeUrl(oldUrl).href;
    normalizedNew = normalizeUrl(newUrl).href;
  } catch (error) {
    return list;
  }

  if (normalizedOld === normalizedNew) {
    return list;
  }

  const output = [];
  let replaced = false;

  for (const entry of list) {
    if (isBlankEntryId(entry)) {
      if (!output.includes(entry)) {
        output.push(entry);
      }
      continue;
    }

    if (entry === normalizedOld && !replaced) {
      if (!output.includes(normalizedNew)) {
        output.push(normalizedNew);
      }
      replaced = true;
      continue;
    }

    if (entry === normalizedNew && !replaced) {
      replaced = true;
    }

    if (entry !== normalizedNew) {
      output.push(entry);
    }
  }

  if (!replaced && !output.includes(normalizedNew)) {
    output.push(normalizedNew);
  }

  return output;
}

function arraysEqual(a, b) {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function closeActiveAddModal() {
  if (!activeAddModal) {
    return;
  }

  const { backdrop, onKeyDown } = activeAddModal;
  if (backdrop?.parentNode) {
    backdrop.parentNode.removeChild(backdrop);
  }

  if (onKeyDown) {
    document.removeEventListener("keydown", onKeyDown);
  }

  activeAddModal = null;
}

function createSection(titleText, items, options = {}) {
  const { onSelect, allowRemove = false, onRemove } = options;
  const section = document.createElement("section");
  section.className = "add-modal-section";

  const heading = document.createElement("h3");
  heading.className = "add-modal-section-title";
  heading.textContent = titleText;
  section.appendChild(heading);

  const list = document.createElement("div");
  list.className = "add-modal-list";
  section.appendChild(list);

  for (const item of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "add-modal-item";

    const iconWrapper = document.createElement("span");
    iconWrapper.className = "add-modal-item-icon";

    const iconImg = document.createElement("img");
    iconImg.className = "add-modal-item-icon-img";
    iconImg.loading = "lazy";
    iconImg.referrerPolicy = "no-referrer";
    iconImg.alt = "";

    const normalized = normalizeUrl(item.url);
    const displayTitle = item.title?.trim() || normalized.titleFallback;

    const iconFallback = document.createElement("span");
    iconFallback.className = "add-modal-item-icon-fallback";
    setFaviconImage(iconImg, iconFallback, {
      pageUrl: normalized.href,
      hostname: normalized.hostname,
      title: displayTitle,
      size: 128,
    });

    iconWrapper.appendChild(iconImg);
    iconWrapper.appendChild(iconFallback);

    button.appendChild(iconWrapper);

    const textWrapper = document.createElement("span");
    textWrapper.className = "add-modal-item-text";

    const titleSpan = document.createElement("span");
    titleSpan.className = "add-modal-item-title";
    titleSpan.textContent = displayTitle;
    textWrapper.appendChild(titleSpan);

    const urlSpan = document.createElement("span");
    urlSpan.className = "add-modal-item-url";
    urlSpan.textContent = item.hostname;
    textWrapper.appendChild(urlSpan);

    button.appendChild(textWrapper);

    if (allowRemove && typeof onRemove === "function") {
      const removeControl = document.createElement("span");
      removeControl.className = "add-modal-item-remove";
      removeControl.setAttribute("role", "button");
      removeControl.tabIndex = 0;
      removeControl.title = "移除该推荐";
      removeControl.textContent = "×";

      const handleRemove = async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (removeControl.dataset.loading === "true") {
          return;
        }
        removeControl.dataset.loading = "true";
        try {
          const success = await onRemove(item);
          if (!success) {
            removeControl.dataset.loading = "false";
          }
        } catch (error) {
          console.error(error);
          removeControl.dataset.loading = "false";
        }
      };

      removeControl.addEventListener("click", handleRemove);
      removeControl.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
          handleRemove(event);
        }
      });

      button.appendChild(removeControl);
    }

    button.addEventListener("click", async () => {
      if (typeof onSelect !== "function") {
        return;
      }

      button.disabled = true;
      try {
        const success = await onSelect(item);
        if (success) {
          closeActiveAddModal();
        } else {
          button.disabled = false;
        }
      } catch (error) {
        console.error(error);
        button.disabled = false;
      }
    });

    list.appendChild(button);
  }

  return section;
}

function openAddModal({
  hiddenSuggestions,
  topSuggestions,
  onSelectHidden,
  onSelectTop,
  onManualAdd,
  onRemoveHidden,
}) {
  closeActiveAddModal();

  const backdrop = document.createElement("div");
  backdrop.className = "add-modal-backdrop";
  backdrop.tabIndex = -1;

  const modal = document.createElement("div");
  modal.className = "add-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.tabIndex = -1;
  backdrop.appendChild(modal);

  const header = document.createElement("header");
  header.className = "add-modal-header";
  header.innerHTML = `
    <h2 class="add-modal-title">添加常用标签</h2>
    <p class="add-modal-subtitle">从推荐站点中选择，或自定义输入。</p>
  `;
  modal.appendChild(header);

  const content = document.createElement("div");
  content.className = "add-modal-content";
  modal.appendChild(content);

  let hiddenList = Array.isArray(hiddenSuggestions)
    ? hiddenSuggestions.slice()
    : [];
  let topList = Array.isArray(topSuggestions) ? topSuggestions.slice() : [];

  const renderSections = () => {
    content.textContent = "";

    const hasHidden = hiddenList.length > 0;
    const hasTop = topList.length > 0;

    if (hasHidden) {
      content.appendChild(
        createSection("最近移除", hiddenList, {
          allowRemove: typeof onRemoveHidden === "function",
          onRemove: async (item) => {
            if (typeof onRemoveHidden !== "function") {
              return false;
            }
            const success = await onRemoveHidden(item);
            if (success) {
              const targetUrl = normalizeUrl(item.url).href;
              hiddenList = hiddenList.filter(
                (entry) => normalizeUrl(entry.url).href !== targetUrl
              );
              renderSections();
            }
            return success;
          },
          onSelect: async (item) => {
            if (typeof onSelectHidden !== "function") {
              return false;
            }
            return onSelectHidden(item);
          },
        })
      );
    }

    if (hasTop) {
      content.appendChild(
        createSection("常访问站点", topList, {
          onSelect: async (item) => {
            if (typeof onSelectTop !== "function") {
              return false;
            }
            return onSelectTop(item);
          },
        })
      );
    }

    if (!hasHidden && !hasTop) {
      const emptyState = document.createElement("p");
      emptyState.className = "add-modal-empty";
      emptyState.textContent = "暂时没有推荐，可通过自定义添加新的快捷方式。";
      content.appendChild(emptyState);
    }
  };

  renderSections();

  const footer = document.createElement("footer");
  footer.className = "add-modal-footer";
  modal.appendChild(footer);

  const importBackupButton = document.createElement("button");
  importBackupButton.type = "button";
  importBackupButton.className = "add-modal-button";
  importBackupButton.textContent = "导入备份";
  importBackupButton.addEventListener("click", async () => {
    const confirmed = window.confirm("导入备份会覆盖当前数据，是否继续？");
    if (!confirmed) {
      return;
    }

    importBackupButton.disabled = true;
    try {
      const text = await pickJsonFileText();
      if (!text) {
        importBackupButton.disabled = false;
        return;
      }

      const imported = await importBackupFromText(text);
      if (imported) {
        window.alert("备份已导入，即将刷新页面。");
        window.location.reload();
      }
      importBackupButton.disabled = false;
    } catch (error) {
      console.error(error);
      importBackupButton.disabled = false;
      window.alert("导入失败，请稍后重试。");
    }
  });

  const exportBackupButton = document.createElement("button");
  exportBackupButton.type = "button";
  exportBackupButton.className = "add-modal-button";
  exportBackupButton.textContent = "导出备份";
  exportBackupButton.addEventListener("click", async () => {
    exportBackupButton.disabled = true;
    try {
      await exportBackupFile();
    } finally {
      exportBackupButton.disabled = false;
    }
  });

  const importBookmarksButton = document.createElement("button");
  importBookmarksButton.type = "button";
  importBookmarksButton.className = "add-modal-button";
  importBookmarksButton.textContent = "导入书签";
  importBookmarksButton.disabled = !chrome?.bookmarks?.getTree;
  if (importBookmarksButton.disabled) {
    importBookmarksButton.title = "当前环境不可用或未授予书签权限。";
  }
  importBookmarksButton.addEventListener("click", async () => {
    const confirmed = window.confirm(
      `将从书签中导入最多 ${BOOKMARK_IMPORT_LIMIT} 个链接到自定义常用标签（不会覆盖现有）。是否继续？`
    );
    if (!confirmed) {
      return;
    }

    importBookmarksButton.disabled = true;
    try {
      const result = await importBookmarksIntoCustom();
      if (result.added > 0) {
        window.alert(`已导入 ${result.added} 个书签。`);
        closeActiveAddModal();
        return;
      }

      switch (result.reason) {
        case "limit":
          window.alert("常用标签数量已达上限，无法继续导入。");
          break;
        case "duplicate":
          window.alert("书签已全部存在于常用标签中。");
          break;
        case "empty":
          window.alert("未找到可导入的书签。");
          break;
        case "no-context":
        default:
          window.alert("暂时无法导入，请稍后重试。");
          break;
      }
    } catch (error) {
      console.error(error);
      window.alert("导入失败，请稍后重试。");
    } finally {
      importBookmarksButton.disabled = !chrome?.bookmarks?.getTree;
    }
  });

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.className = "add-modal-button";
  cancelButton.textContent = "取消";
  cancelButton.addEventListener("click", () => {
    closeActiveAddModal();
  });

  const manualButton = document.createElement("button");
  manualButton.type = "button";
  manualButton.className = "add-modal-button add-modal-button-primary";
  manualButton.textContent = "自定义添加";
  manualButton.addEventListener("click", async () => {
    manualButton.disabled = true;
    try {
      const success = await onManualAdd();
      if (success) {
        closeActiveAddModal();
      } else {
        manualButton.disabled = false;
      }
    } catch (error) {
      console.error(error);
      manualButton.disabled = false;
    }
  });

  footer.appendChild(importBackupButton);
  footer.appendChild(exportBackupButton);
  footer.appendChild(importBookmarksButton);
  footer.appendChild(cancelButton);
  footer.appendChild(manualButton);

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      closeActiveAddModal();
    }
  });

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeActiveAddModal();
    }
  };

  document.addEventListener("keydown", handleKeyDown);
  activeAddModal = {
    backdrop,
    onKeyDown: handleKeyDown,
  };

  document.body.appendChild(backdrop);
  modal.focus();
}

function dedupeByUrl(sites) {
  const seen = new Set();
  const output = [];

  for (const site of sites) {
    const key = normalizeUrl(site.url).href;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    output.push({
      ...site,
      normalizedUrl: key,
    });
  }

  return output;
}

async function promptForCustomSite(existingSites, options = {}) {
  const allowDuplicate = options?.allowDuplicate === true;
  const defaultUrl = "https://";
  const urlInput = window.prompt("请输入要添加的网站 URL：", defaultUrl);
  if (!urlInput) {
    return null;
  }

  const sanitizedUrl = urlInput.trim();
  if (!/^https?:\/\//i.test(sanitizedUrl)) {
    window.alert("请输入合法的 http 或 https 地址。");
    return null;
  }

  let titleInput = window.prompt("请输入显示名称（可选）：", "");
  if (titleInput === null) {
    return null;
  }
  titleInput = titleInput.trim();

  const normalized = normalizeUrl(sanitizedUrl);
  const title = titleInput || normalized.titleFallback;

  const newSite = { url: normalized.href, title };
  if (!allowDuplicate) {
    const isDuplicate = existingSites.some(
      (site) => normalizeUrl(site.url).href === normalized.href
    );

    if (isDuplicate) {
      window.alert("该站点已在列表中。");
      return null;
    }
  }

  return newSite;
}

async function promptForEditSite(site) {
  const normalized = normalizeUrl(site.url);
  const defaultTitle = site.title?.trim() || normalized.titleFallback;

  const urlInput = window.prompt("更新后的网站 URL：", normalized.href);
  if (urlInput === null) {
    return null;
  }

  const sanitizedUrl = urlInput.trim();
  if (!/^https?:\/\//i.test(sanitizedUrl)) {
    window.alert("请输入合法的 http 或 https 地址。");
    return null;
  }

  const titleInput = window.prompt("更新后的显示名称：", defaultTitle);
  if (titleInput === null) {
    return null;
  }

  const normalizedNew = normalizeUrl(sanitizedUrl);
  const title = titleInput.trim() || normalizedNew.titleFallback;

  return {
    url: normalizedNew.href,
    title,
  };
}

function renderSidebarGroups(sidebar, groups) {
  if (!sidebar || !sidebar.dropZone || !sidebar.dropList || !sidebar.dropPlaceholder) {
    return;
  }

  sidebar.dropList.textContent = "";

  const safeGroups = normalizeSidebarGroups(groups);
  const hasGroups = safeGroups.length > 0;

  if (hasGroups) {
    sidebar.dropZone.classList.add("has-items");
    sidebar.dropPlaceholder.hidden = true;
  } else {
    sidebar.dropZone.classList.remove("has-items");
    sidebar.dropPlaceholder.hidden = true;
  }

  if (!sidebar.activeGroupId && hasGroups) {
    sidebar.activeGroupId = safeGroups[0].id;
  }

  const createSidebarItemCard = (groupId, item, itemIndex) => {
    const card = document.createElement("div");
    card.className = "sidebar-chip";
    card.dataset.groupId = groupId;
    card.dataset.index = String(itemIndex);

    const mainLink = document.createElement("a");
    mainLink.className = "sidebar-chip-main";

    const iconWrapper = document.createElement("span");
    iconWrapper.className = "sidebar-chip-icon";

    const iconImg = document.createElement("img");
    iconImg.className = "sidebar-chip-icon-img";
    iconImg.loading = "lazy";
    iconImg.referrerPolicy = "no-referrer";
    iconImg.alt = "";

    const iconFallback = document.createElement("span");
    iconFallback.className = "sidebar-chip-icon-fallback";

    const normalized = normalizeUrl(item.url);
    const displayTitle = item.title?.trim() || normalized.titleFallback;

    const clickBadge = document.createElement("span");
    clickBadge.className = "click-count-badge";
    clickBadge.hidden = true;

    setFaviconImage(iconImg, iconFallback, {
      pageUrl: normalized.href,
      hostname: normalized.hostname,
      title: displayTitle,
      size: 64,
    });

    iconWrapper.appendChild(iconImg);
    iconWrapper.appendChild(iconFallback);
    iconWrapper.appendChild(clickBadge);

    const body = document.createElement("span");
    body.className = "sidebar-chip-body";

    const title = document.createElement("span");
    title.className = "sidebar-chip-title";
    title.textContent = displayTitle;

    const subtitle = document.createElement("span");
    subtitle.className = "sidebar-chip-subtitle";
    subtitle.textContent = normalized.hostname;

    body.appendChild(title);
    body.appendChild(subtitle);

    mainLink.href = normalized.href;
    mainLink.title = displayTitle;
    mainLink.appendChild(iconWrapper);
    mainLink.appendChild(body);
    mainLink.draggable = true;

    const startSidebarItemDrag = (event) => {
      draggingSidebarItem = {
        sidebarName: sidebar.name,
        groupId,
        itemIndex,
        url: normalized.href,
        title: displayTitle,
      };

      try {
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData(
            "text/plain",
            `sidebar-item:${sidebar.name}:${groupId}:${itemIndex}`
          );
        }
      } catch (error) {
        // Ignore
      }

      tilesContainer?.classList.add("is-drop-target");
    };

    const endSidebarItemDrag = () => {
      draggingSidebarItem = null;
      clearMainTileDropTargets();
      tilesContainer?.classList.remove("is-drop-target");
    };

    mainLink.addEventListener("dragstart", startSidebarItemDrag);
    mainLink.addEventListener("dragend", endSidebarItemDrag);

    const clearChipDropTarget = () => {
      card.classList.remove("is-drop-target");
    };

    card.addEventListener("dragenter", (event) => {
      if (!draggingSidebarItem) {
        return;
      }
      event.preventDefault();
      card.classList.add("is-drop-target");
    });

    card.addEventListener("dragleave", (event) => {
      if (!draggingSidebarItem) {
        return;
      }
      const related = event.relatedTarget instanceof Node ? event.relatedTarget : null;
      if (related && card.contains(related)) {
        return;
      }
      clearChipDropTarget();
    });

    card.addEventListener("dragover", (event) => {
      if (!draggingSidebarItem) {
        return;
      }
      event.preventDefault();
      try {
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "move";
        }
      } catch (error) {
        // Ignore
      }
    });

    card.addEventListener("drop", async (event) => {
      if (!draggingSidebarItem) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      clearChipDropTarget();

      const payload = draggingSidebarItem;
      const targetGroupId = card.dataset.groupId;
      const rawIndex = Number(card.dataset.index);
      const targetIndex = Number.isFinite(rawIndex) ? rawIndex : null;

      if (!targetGroupId) {
        return;
      }

      const rect = card.getBoundingClientRect?.();
      const position =
        rect && event.clientY > rect.top + rect.height / 2 ? "after" : "before";

      try {
        await moveSidebarItemWithinSidebars(payload, {
          targetSidebar: sidebar,
          targetGroupId,
          targetIndex,
          position,
        });
      } finally {
        draggingSidebarItem = null;
        tilesContainer?.classList.remove("is-drop-target");
      }
    });

    const controls = document.createElement("div");
    controls.className = "sidebar-chip-controls";

    const restoreButton = document.createElement("button");
    restoreButton.type = "button";
    restoreButton.className = "sidebar-chip-control";
    restoreButton.title = "移回主页";
    restoreButton.textContent = "↩";

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "sidebar-chip-control";
    editButton.title = "编辑";
    editButton.textContent = "✎";

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "sidebar-chip-control sidebar-chip-control-remove";
    removeButton.title = "移除";
    removeButton.textContent = "×";

    controls.appendChild(restoreButton);
    controls.appendChild(editButton);
    controls.appendChild(removeButton);

    mainLink.addEventListener("click", (event) => {
      if (manualDragSourceId) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      handleTrackedLinkOpen(event, normalized.href, clickBadge);
    });

    mainLink.addEventListener("auxclick", (event) => {
      if (event.button !== 1) {
        return;
      }
      handleTrackedLinkOpen(event, normalized.href, clickBadge);
    });

    const loadGroupsForUpdate = async () => getSidebarGroupsFor(sidebar);

    restoreButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (manualDragSourceId) {
        return;
      }
      if (!lastRenderContext) {
        return;
      }

      const target = normalized.href;
      const existing = dedupeByUrl([
        ...lastRenderContext.customSites,
        { url: target, title: item.title },
      ]);

      const nextOrder = normalizeOrderList(currentTileOrder);
      const blankIndex = nextOrder.findIndex((entry) => isBlankEntryId(entry));
      if (blankIndex !== -1) {
        nextOrder.splice(blankIndex, 1, target);
      } else if (!nextOrder.includes(target)) {
        nextOrder.push(target);
      }
      await saveTileOrder(nextOrder);

      const nextHiddenTopSites = Array.isArray(lastRenderContext.hiddenTopSites)
        ? lastRenderContext.hiddenTopSites.filter(
            (entry) => normalizeUrl(entry.url).href !== target
          )
        : [];

      const groupsNow = await loadGroupsForUpdate();
      const updatedGroups = groupsNow
        .map((group) => {
          if (group.id !== groupId) {
            return group;
          }
          return {
            ...group,
            items: group.items.filter((_, idx) => idx !== itemIndex),
          };
        })
        .filter(Boolean);

      await Promise.all([
        saveCustomSites(existing),
        saveHiddenTopSites(nextHiddenTopSites),
        saveSidebarGroupsFor(sidebar, updatedGroups),
      ]);

      renderSidebarGroups(sidebar, updatedGroups);
      renderTiles({
        topSites: lastRenderContext.topSites,
        customSites: existing,
        hiddenTopSites: nextHiddenTopSites,
      });
    });

    editButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (manualDragSourceId) {
        return;
      }

      const updated = await promptForEditSite({
        url: normalized.href,
        title: displayTitle,
      });
      if (!updated) {
        return;
      }

      const updatedUrl = normalizeUrl(updated.url).href;
      const updatedTitle =
        updated.title?.trim() || normalizeUrl(updated.url).titleFallback;

      const groupsNow = await loadGroupsForUpdate();
      const outputGroups = groupsNow.map((group) => {
        if (group.id !== groupId) {
          return group;
        }
        const nextItems = group.items.map((entry, idx) =>
          idx === itemIndex
            ? { url: updatedUrl, title: updatedTitle }
            : entry
        );
        return {
          ...group,
          items: normalizeSidebarItems(nextItems),
        };
      });

      await saveSidebarGroupsFor(sidebar, outputGroups);
      renderSidebarGroups(sidebar, outputGroups);
    });

    removeButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (manualDragSourceId) {
        return;
      }

      const groupsNow = await loadGroupsForUpdate();
      const outputGroups = groupsNow.map((group) => {
        if (group.id !== groupId) {
          return group;
        }
        return {
          ...group,
          items: group.items.filter((_, idx) => idx !== itemIndex),
        };
      });

      await saveSidebarGroupsFor(sidebar, outputGroups);
      renderSidebarGroups(sidebar, outputGroups);
    });

    card.appendChild(mainLink);
    card.appendChild(controls);
    updateClickCountBadge(clickBadge, getDailyClickCountForUrl(normalized.href));
    return card;
  };

  safeGroups.forEach((group, groupIndex) => {
    const groupEl = document.createElement("section");
    groupEl.className = "sidebar-group";
    groupEl.dataset.groupId = group.id;
    if (group.collapsed) {
      groupEl.classList.add("is-collapsed");
    }

    groupEl.addEventListener("dragover", (event) => {
      if (
        !manualDragSourceId &&
        !draggingSidebarItem &&
        !dataTransferHasType(event.dataTransfer, "text/uri-list") &&
        !dataTransferHasType(event.dataTransfer, "text/plain")
      ) {
        return;
      }
      event.preventDefault();
      try {
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "move";
        }
      } catch (error) {
        // Ignore
      }
    });

    groupEl.addEventListener("drop", async (event) => {
      if (draggingSidebarItem) {
        event.preventDefault();
        event.stopPropagation();
        groupEl.classList.remove("is-drop-target");

        const payload = draggingSidebarItem;
        try {
          await moveSidebarItemWithinSidebars(payload, {
            targetSidebar: sidebar,
            targetGroupId: group.id,
            targetIndex: null,
            position: "after",
          });
        } finally {
          draggingSidebarItem = null;
          tilesContainer?.classList.remove("is-drop-target");
        }
        return;
      }

      if (!manualDragSourceId) {
        const droppedUrl = extractHttpUrlFromDataTransfer(event.dataTransfer);
        if (!droppedUrl) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        groupEl.classList.remove("is-drop-target");
        sidebar.activeGroupId = group.id;

        if (group.collapsed) {
          try {
            const groupsNow = await getSidebarGroupsFor(sidebar);
            const outputGroups = groupsNow.map((entry) =>
              entry.id === group.id ? { ...entry, collapsed: false } : entry
            );
            await saveSidebarGroupsFor(sidebar, outputGroups);
            renderSidebarGroups(sidebar, outputGroups);
          } catch (error) {
            // Ignore
          }
        }

        const normalized = normalizeUrl(droppedUrl);
        const domTitle = getTileTitleFromDomByUrl(normalized.href);
        const inferredTitle = domTitle || normalized.titleFallback;
        await dropUrlIntoSidebar(sidebar, { url: normalized.href, title: inferredTitle }, { groupId: group.id });
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      groupEl.classList.remove("is-drop-target");

      // Expanding a collapsed group can trigger layout work that fires `dragend`
      // before `dropManualDragIntoSidebar` sets its own guard flag. Keep the
      // drag state alive for the entire async handler.
      const wasNativeDropInProgress = isNativeDropInProgress;
      isNativeDropInProgress = true;
      try {
        sidebar.activeGroupId = group.id;
        if (group.collapsed) {
          try {
            const groupsNow = await getSidebarGroupsFor(sidebar);
            const outputGroups = groupsNow.map((entry) =>
              entry.id === group.id ? { ...entry, collapsed: false } : entry
            );
            await saveSidebarGroupsFor(sidebar, outputGroups);
            renderSidebarGroups(sidebar, outputGroups);
          } catch (error) {
            // Ignore
          }
        }
        await dropManualDragIntoSidebar(sidebar);
      } finally {
        isNativeDropInProgress = wasNativeDropInProgress;
      }
    });

    groupEl.addEventListener("dragenter", (event) => {
      if (!manualDragSourceId && !draggingSidebarItem) {
        return;
      }
      event.preventDefault();
      groupEl.classList.add("is-drop-target");
    });

    groupEl.addEventListener("dragleave", (event) => {
      if (!manualDragSourceId && !draggingSidebarItem) {
        return;
      }
      const related = event.relatedTarget instanceof Node ? event.relatedTarget : null;
      if (related && groupEl.contains(related)) {
        return;
      }
      groupEl.classList.remove("is-drop-target");
    });

    const header = document.createElement("div");
    header.className = "sidebar-group-header";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "sidebar-group-toggle";
    toggle.setAttribute("aria-expanded", group.collapsed ? "false" : "true");
    toggle.title = group.collapsed ? "展开" : "折叠";
    toggle.textContent = "▸";

    const titleInput = document.createElement("input");
    titleInput.className = "sidebar-group-title";
    titleInput.type = "text";
    titleInput.placeholder = "新分类";
    titleInput.value = group.title || "";
    titleInput.setAttribute("aria-label", "分类名称");

    const headerControls = document.createElement("div");
    headerControls.className = "sidebar-group-controls";

    const countBadge = document.createElement("span");
    countBadge.className = "sidebar-group-count";
    countBadge.textContent = String(group.items.length);
    countBadge.title = `${group.items.length} 个链接`;

    const moveUpButton = document.createElement("button");
    moveUpButton.type = "button";
    moveUpButton.className = "sidebar-group-control sidebar-group-move";
    moveUpButton.title = "上移";
    moveUpButton.setAttribute("aria-label", "上移");
    moveUpButton.textContent = "↑";
    moveUpButton.disabled = groupIndex === 0;

    const moveDownButton = document.createElement("button");
    moveDownButton.type = "button";
    moveDownButton.className = "sidebar-group-control sidebar-group-move";
    moveDownButton.title = "下移";
    moveDownButton.setAttribute("aria-label", "下移");
    moveDownButton.textContent = "↓";
    moveDownButton.disabled = groupIndex === safeGroups.length - 1;

    const transferButton = document.createElement("button");
    transferButton.type = "button";
    transferButton.className = "sidebar-group-control";
    transferButton.title = sidebar.name === "right" ? "移动到左侧栏" : "移动到右侧栏";
    transferButton.setAttribute(
      "aria-label",
      sidebar.name === "right" ? "移动到左侧栏" : "移动到右侧栏"
    );
    transferButton.textContent = sidebar.name === "right" ? "←" : "→";

    const addItemButton = document.createElement("button");
    addItemButton.type = "button";
    addItemButton.className = "sidebar-group-control";
    addItemButton.title = "添加链接";
    addItemButton.textContent = "+";

    const removeGroupButton = document.createElement("button");
    removeGroupButton.type = "button";
    removeGroupButton.className =
      "sidebar-group-control sidebar-group-control-remove";
    removeGroupButton.title = "删除分类";
    removeGroupButton.textContent = "×";

    headerControls.appendChild(transferButton);
    headerControls.appendChild(moveUpButton);
    headerControls.appendChild(moveDownButton);
    headerControls.appendChild(countBadge);
    headerControls.appendChild(addItemButton);
    headerControls.appendChild(removeGroupButton);

    header.appendChild(toggle);
    header.appendChild(titleInput);
    header.appendChild(headerControls);

    header.addEventListener("click", async (event) => {
      if (!manualDragSourceId) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      sidebar.activeGroupId = group.id;
      await dropManualDragIntoSidebar(sidebar);
    });

    const moveGroup = async (offset) => {
      if (manualDragSourceId) {
        sidebar.activeGroupId = group.id;
        await dropManualDragIntoSidebar(sidebar);
        return;
      }

      const groupsNow = await getSidebarGroupsFor(sidebar);
      const outputGroups = moveSidebarGroupByOffset(groupsNow, group.id, offset);
      await saveSidebarGroupsFor(sidebar, outputGroups);
      renderSidebarGroups(sidebar, outputGroups);
    };

    moveUpButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (moveUpButton.disabled) {
        return;
      }
      await moveGroup(-1);
    });

    moveDownButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (moveDownButton.disabled) {
        return;
      }
      await moveGroup(1);
    });

    transferButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (manualDragSourceId) {
        sidebar.activeGroupId = group.id;
        await dropManualDragIntoSidebar(sidebar);
        return;
      }
      await transferSidebarGroupToOtherSide(sidebar, group.id);
    });

    const body = document.createElement("div");
    body.className = "sidebar-group-body";
    body.hidden = group.collapsed;

    const itemsContainer = document.createElement("div");
    itemsContainer.className = "sidebar-group-items";

    group.items.forEach((item, idx) => {
      itemsContainer.appendChild(createSidebarItemCard(group.id, item, idx));
    });

    body.appendChild(itemsContainer);

    const persistCollapsed = async (collapsed) => {
      const groupsNow = await getSidebarGroupsFor(sidebar);
      const outputGroups = groupsNow.map((entry) =>
        entry.id === group.id ? { ...entry, collapsed } : entry
      );
      await saveSidebarGroupsFor(sidebar, outputGroups);
      renderSidebarGroups(sidebar, outputGroups);
    };

    toggle.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (manualDragSourceId) {
        sidebar.activeGroupId = group.id;
        await dropManualDragIntoSidebar(sidebar);
        return;
      }
      sidebar.activeGroupId = group.id;
      await persistCollapsed(!group.collapsed);
    });

    titleInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        titleInput.blur();
      }
    });

    const persistTitle = async () => {
      const groupsNow = await getSidebarGroupsFor(sidebar);
      const outputGroups = groupsNow.map((entry) =>
        entry.id === group.id ? { ...entry, title: titleInput.value.trim() } : entry
      );
      await saveSidebarGroupsFor(sidebar, outputGroups);
      renderSidebarGroups(sidebar, outputGroups);
    };

    titleInput.addEventListener("change", persistTitle);
    titleInput.addEventListener("blur", persistTitle);

    addItemButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (manualDragSourceId) {
        return;
      }

      const groupsNow = await getSidebarGroupsFor(sidebar);
      const all = flattenSidebarGroupItems(groupsNow);
      const newEntry = await promptForCustomSite(all, { allowDuplicate: true });
      if (!newEntry) {
        return;
      }

      const normalizedUrl = normalizeUrl(newEntry.url).href;
      const title =
        newEntry.title?.trim() || normalizeUrl(newEntry.url).titleFallback;

      const { groups: outputGroups } = upsertSidebarItemIntoGroups(
        groupsNow,
        { url: normalizedUrl, title },
        { groupId: group.id }
      );
      sidebar.activeGroupId = group.id;
      await saveSidebarGroupsFor(sidebar, outputGroups);
      renderSidebarGroups(sidebar, outputGroups);
    });

    removeGroupButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (manualDragSourceId) {
        return;
      }
      const groupsNow = await getSidebarGroupsFor(sidebar);
      const currentGroup = groupsNow.find((entry) => entry.id === group.id);
      const itemCount = Array.isArray(currentGroup?.items) ? currentGroup.items.length : 0;
      if (itemCount > 0) {
        const confirmed = window.confirm(`该分类下有 ${itemCount} 个链接，确定要删除吗？`);
        if (!confirmed) {
          return;
        }
      }
      const outputGroups = groupsNow.filter((entry) => entry.id !== group.id);
      if (sidebar.activeGroupId === group.id) {
        sidebar.activeGroupId = outputGroups[0]?.id ?? null;
      }
      await saveSidebarGroupsFor(sidebar, outputGroups);
      renderSidebarGroups(sidebar, outputGroups);
    });

    groupEl.appendChild(header);
    groupEl.appendChild(body);
    sidebar.dropList.appendChild(groupEl);
  });
}

async function renderTiles({ topSites, customSites, hiddenTopSites }) {
  if (!tilesContainer) {
    return;
  }

  cancelManualDrag();

  lastRenderContext = {
    topSites: Array.isArray(topSites) ? topSites.slice() : [],
    customSites: Array.isArray(customSites) ? customSites.slice() : [],
    hiddenTopSites: Array.isArray(hiddenTopSites) ? hiddenTopSites.slice() : [],
  };

  tilesContainer.textContent = "";

  let hiddenEntries = Array.isArray(hiddenTopSites) ? [...hiddenTopSites] : [];
  const hiddenSet = new Set(
    hiddenEntries.map((entry) => normalizeUrl(entry.url).href)
  );

  const customEntries = customSites.map((site) => ({
    ...site,
    isCustom: true,
  }));
  const topEntries = [];

  for (const site of topSites) {
    const normalizedUrl = normalizeUrl(site.url).href;
    if (hiddenSet.has(normalizedUrl)) {
      continue;
    }
    topEntries.push({
      ...site,
      isCustom: false,
    });
  }

  const combined = dedupeByUrl([...customEntries, ...topEntries]);

  const capped = capList(combined, MAX_TILE_COUNT);

  const sanitizedOrder = normalizeOrderList(currentTileOrder);
  const previousOrder = sanitizedOrder.slice();
  currentTileOrder = previousOrder.slice();

  const siteMap = new Map();
  for (const site of capped) {
    siteMap.set(site.normalizedUrl, site);
  }

  const orderedItems = [];
  for (const entry of previousOrder) {
    if (isBlankEntryId(entry)) {
      orderedItems.push({ type: "blank", id: entry });
      continue;
    }

    const site = siteMap.get(entry);
    if (site) {
      orderedItems.push({ type: "site", id: entry, site });
      siteMap.delete(entry);
    }
  }

  for (const site of capped) {
    if (!siteMap.has(site.normalizedUrl)) {
      continue;
    }
    orderedItems.push({ type: "site", id: site.normalizedUrl, site });
    siteMap.delete(site.normalizedUrl);
  }

  const nextOrder = orderedItems.map((item) =>
    item.type === "blank" ? item.id : item.site.normalizedUrl
  );

  const shouldPersistOrder = !arraysEqual(nextOrder, previousOrder);
  currentTileOrder = nextOrder;
  if (shouldPersistOrder) {
    saveTileOrder(nextOrder);
  }

  const orderedSites = orderedItems
    .filter((item) => item.type === "site")
    .map((item) => item.site);

  const currentUrls = new Set(orderedSites.map((site) => site.normalizedUrl));

  const hiddenSuggestions = hiddenEntries
    .map((entry) => {
      const normalized = normalizeUrl(entry.url);
      return {
        url: normalized.href,
        title: entry.title?.trim() || normalized.titleFallback,
        hostname: normalized.hostname,
      };
    })
    .filter((entry) => !currentUrls.has(entry.url))
    .slice(0, SUGGESTION_LIMIT);

  const topSuggestions = [];
  for (const site of topSites) {
    const normalized = normalizeUrl(site.url);
    const url = normalized.href;
    if (currentUrls.has(url) || hiddenSet.has(url)) {
      continue;
    }
    topSuggestions.push({
      url,
      title: site.title?.trim() || normalized.titleFallback,
      hostname: normalized.hostname,
    });
    if (topSuggestions.length >= SUGGESTION_LIMIT) {
      break;
    }
  }

  if (orderedSites.length === 0) {
    setEmptyState(true);
  } else {
    setEmptyState(false);
  }

  const rerenderCurrent = () =>
    renderTiles({
      topSites,
      customSites,
      hiddenTopSites: hiddenEntries,
    });

  const getWorkingOrder = () => {
    const domOrder = readOrderFromDom();
    return domOrder.length > 0 ? domOrder : currentTileOrder.slice();
  };

  const removeBlankById = async (blankId) => {
    const order = getWorkingOrder();
    const updatedOrder = order.filter((entry) => entry !== blankId);
    await saveTileOrder(updatedOrder);
    rerenderCurrent();
  };

  for (const item of orderedItems) {
    if (item.type === "blank") {
      tilesContainer.appendChild(
        createBlankTile(item.id, {
          onRemoveBlank: () => removeBlankById(item.id),
        })
      );
      continue;
    }

    const site = item.site;

    tilesContainer.appendChild(
      createTile(site, {
        async onEdit(siteToEdit) {
          const updatedSite = await promptForEditSite(siteToEdit);
          if (!updatedSite) {
            return;
          }

          const targetUrl = normalizeUrl(siteToEdit.url).href;
          const updatedUrl = normalizeUrl(updatedSite.url).href;

          if (siteToEdit.isCustom) {
            const hasConflict = customSites.some((item) => {
              const normalizedItem = normalizeUrl(item.url).href;
              return normalizedItem === updatedUrl && normalizedItem !== targetUrl;
            });

            if (hasConflict) {
              window.alert("已有相同网址的自定义标签，请使用不同的网址。");
              return;
            }

            const nextCustomSites = customSites.map((item) => {
              const normalizedItem = normalizeUrl(item.url).href;
              return normalizedItem === targetUrl ? updatedSite : item;
            });

            await saveTileOrder(
              withUrlReplaced(currentTileOrder, targetUrl, updatedUrl)
            );
            await saveCustomSites(nextCustomSites);
            renderTiles({
              topSites,
              customSites: nextCustomSites,
              hiddenTopSites: hiddenEntries,
            });
            return;
          }

          const hasConflict = customSites.some(
            (item) => normalizeUrl(item.url).href === updatedUrl
          );
          if (hasConflict) {
            window.alert("已有相同网址的自定义标签，请使用不同的网址。");
            return;
          }

          const hiddenEntry = {
            url: targetUrl,
            title:
              siteToEdit.title?.trim() ||
              normalizeUrl(siteToEdit.url).titleFallback,
          };
          const nextHiddenTopSites = [...hiddenEntries, hiddenEntry];
          const nextCustomSites = [...customSites, updatedSite];

          await saveTileOrder(
            withUrlReplaced(currentTileOrder, targetUrl, updatedUrl)
          );
          await saveHiddenTopSites(nextHiddenTopSites);
          await saveCustomSites(nextCustomSites);

          renderTiles({
            topSites,
            customSites: nextCustomSites,
            hiddenTopSites: nextHiddenTopSites,
          });
        },
        async onRemove(siteToDelete) {
          const targetUrl = normalizeUrl(siteToDelete.url).href;
          const workingOrder = getWorkingOrder();
          const orderIndex = workingOrder.indexOf(targetUrl);
          if (orderIndex !== -1) {
            const updatedOrder = workingOrder.slice();
            updatedOrder.splice(orderIndex, 1);
            await saveTileOrder(updatedOrder);
          } else {
            await saveTileOrder(withUrlRemoved(workingOrder, targetUrl));
          }
          if (siteToDelete.isCustom) {
            const nextCustomSites = customSites.filter(
              (item) => normalizeUrl(item.url).href !== targetUrl
            );

            await saveCustomSites(nextCustomSites);
            renderTiles({
              topSites,
              customSites: nextCustomSites,
              hiddenTopSites: hiddenEntries,
            });
          } else {
            const hiddenEntry = {
              url: targetUrl,
              title:
                siteToDelete.title?.trim() ||
                normalizeUrl(siteToDelete.url).titleFallback,
            };
            const nextHiddenTopSites = [...hiddenEntries, hiddenEntry];
            await saveHiddenTopSites(nextHiddenTopSites);
            renderTiles({
              topSites,
              customSites,
              hiddenTopSites: nextHiddenTopSites,
            });
          }
        },
      })
    );
  }

  tilesContainer.appendChild(
    createAddTile({
      onOpen: () => {
        openAddModal({
          hiddenSuggestions,
          topSuggestions,
          onSelectHidden: async (entry) => {
            const targetUrl = normalizeUrl(entry.url).href;
            if (!hiddenSet.has(targetUrl)) {
              return false;
            }

            const nextHiddenTopSites = hiddenEntries.filter(
              (item) => normalizeUrl(item.url).href !== targetUrl
            );

            if (nextHiddenTopSites.length === hiddenEntries.length) {
              return false;
            }

            hiddenEntries = nextHiddenTopSites;
            hiddenSet.delete(targetUrl);
            await saveHiddenTopSites(nextHiddenTopSites);
            renderTiles({
              topSites,
              customSites,
              hiddenTopSites: nextHiddenTopSites,
            });
            return true;
          },
          onSelectTop: async (entry) => {
            const targetUrl = entry.url;
            const duplicate = customSites.some(
              (item) => normalizeUrl(item.url).href === targetUrl
            );
            if (duplicate) {
              window.alert("该站点已存在于自定义列表中。");
              return false;
            }

            const nextCustomSites = [
              ...customSites,
              { url: targetUrl, title: entry.title },
            ];

            await saveCustomSites(nextCustomSites);
            renderTiles({
              topSites,
              customSites: nextCustomSites,
              hiddenTopSites: hiddenEntries,
            });
            return true;
          },
          onRemoveHidden: async (entry) => {
            const targetUrl = normalizeUrl(entry.url).href;
            if (!hiddenSet.has(targetUrl)) {
              return false;
            }

            const nextHiddenTopSites = hiddenEntries.filter(
              (item) => normalizeUrl(item.url).href !== targetUrl
            );

            if (nextHiddenTopSites.length === hiddenEntries.length) {
              return false;
            }

            hiddenEntries = nextHiddenTopSites;
            hiddenSet.delete(targetUrl);
            await saveHiddenTopSites(nextHiddenTopSites);
            return true;
          },
          onManualAdd: async () => {
            const newSite = await promptForCustomSite([
              ...orderedSites,
              ...customSites,
            ]);

            if (!newSite) {
              return false;
            }

            const nextCustomSites = [...customSites, newSite];
            await saveCustomSites(nextCustomSites);
            renderTiles({
              topSites,
              customSites: nextCustomSites,
              hiddenTopSites: hiddenEntries,
            });
            return true;
          },
        });
      },
    })
  );
}

async function init() {
  const [
    topSites,
    customSites,
    hiddenTopSites,
    leftTitle,
    leftGroups,
    rightTitle,
    rightGroups,
    storedDailyClicks,
    _chromeFavicon2Support,
  ] = await Promise.all([
    getTopSites(),
    getCustomSites(),
    getHiddenTopSites(),
    getSidebarTitleByKey(leftSidebar.titleKey),
    getSidebarGroupsFor(leftSidebar),
    getSidebarTitleByKey(rightSidebar.titleKey),
    getSidebarGroupsFor(rightSidebar),
    getDailyClickCountsState(),
    probeChromeFavicon2Support(),
  ]);
  await getTileOrder();

  dailyClickCountsState = storedDailyClicks;

  const initialTopSites = Array.isArray(topSites) ? topSites : [];
  const initialCustomSites = Array.isArray(customSites) ? customSites : [];
  const initialHiddenTopSites = Array.isArray(hiddenTopSites)
    ? hiddenTopSites
    : [];
  const initialLeftGroups = Array.isArray(leftGroups) ? leftGroups : [];
  const initialRightGroups = Array.isArray(rightGroups) ? rightGroups : [];

  if (leftSidebar.titleInput) {
    leftSidebar.titleInput.value = typeof leftTitle === "string" ? leftTitle : "";
  }

  if (rightSidebar.titleInput) {
    rightSidebar.titleInput.value =
      typeof rightTitle === "string" ? rightTitle : "";
  }

  renderSidebarGroups(leftSidebar, initialLeftGroups);
  renderSidebarGroups(rightSidebar, initialRightGroups);
  renderTiles({
    topSites: initialTopSites,
    customSites: initialCustomSites,
    hiddenTopSites: initialHiddenTopSites,
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}

for (const sidebar of [leftSidebar, rightSidebar]) {
  if (sidebar.dropZone) {
    sidebar.dropZone.addEventListener(
      "click",
      makeSidebarDropZoneClickHandler(sidebar)
    );

    sidebar.dropZone.addEventListener("dragover", (event) => {
      if (
        !manualDragSourceId &&
        !dataTransferHasType(event.dataTransfer, "text/uri-list") &&
        !dataTransferHasType(event.dataTransfer, "text/plain")
      ) {
        return;
      }
      event.preventDefault();
      try {
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "move";
        }
      } catch (error) {
        // Ignore
      }
    });

    sidebar.dropZone.addEventListener("drop", async (event) => {
      if (!manualDragSourceId) {
        const droppedUrl = extractHttpUrlFromDataTransfer(event.dataTransfer);
        if (!droppedUrl) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        const normalized = normalizeUrl(droppedUrl);
        const domTitle = getTileTitleFromDomByUrl(normalized.href);
        const inferredTitle = domTitle || normalized.titleFallback;
        await dropUrlIntoSidebar(sidebar, { url: normalized.href, title: inferredTitle });
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      await dropManualDragIntoSidebar(sidebar);
    });
  }

  if (sidebar.titleInput) {
    sidebar.titleInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        sidebar.titleInput.blur();
      }
    });

    sidebar.titleInput.addEventListener("change", () => {
      saveSidebarTitleByKey(sidebar.titleKey, sidebar.titleInput.value.trim());
    });

    sidebar.titleInput.addEventListener("blur", () => {
      saveSidebarTitleByKey(sidebar.titleKey, sidebar.titleInput.value.trim());
    });
  }

  if (sidebar.addButton) {
    sidebar.addButton.addEventListener("click", makeSidebarAddGroupHandler(sidebar));
  }

  if (sidebar.clearButton) {
    sidebar.clearButton.addEventListener(
      "click",
      makeSidebarClearHandler(sidebar)
    );
  }
}

function createBlankTile(
  blankId,
  { onRemoveBlank } = {}
) {
  if (!blankTemplate) {
    return document.createDocumentFragment();
  }

  const fragment = blankTemplate.content.cloneNode(true);
  const container = fragment.querySelector(".tile");
  const menuToggle = fragment.querySelector(".tile-menu-toggle");
  const menu = fragment.querySelector(".tile-menu");

  if (container) {
    container.dataset.entryId = blankId;
    container.dataset.blank = "true";
    container.dataset.url = blankId;
    attachManualDropListener(container);
    attachManualDragStart(container, container);
  }

  if (menuToggle && menu) {
    setupTileMenu(container, menuToggle, menu, {
      "remove-blank": async () => {
        if (typeof onRemoveBlank === "function") {
          await onRemoveBlank();
        }
      },
    });
  }

  return fragment;
}
