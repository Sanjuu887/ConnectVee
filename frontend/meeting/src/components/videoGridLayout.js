// Pure responsive video grid & pagination helpers (free of DOM/React state for testing).

export const MAX_GRID_TILES_PER_PAGE = 9;

/**
 * Deduplicate participant records by stable id while keeping order intact.
 */
export function deduplicateParticipants(participants = []) {
  const seen = new Set();
  const unique = [];
  for (const p of participants) {
    if (!p || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    unique.push(p);
  }
  return unique;
}

/**
 * Resolve the effective grid presentation mode given user preference, participant
 * count, pin state, and active screen share.
 *
 * Returns: "solo" | "equal" | "stage-strip"
 */
export function resolveGridMode({
  participantCount = 0,
  preferredLayout = "auto",
  hasPinned = false,
  hasScreenShare = false,
} = {}) {
  if (participantCount <= 1) return "solo";
  if (hasPinned || hasScreenShare) return "stage-strip";
  if (preferredLayout === "speaker") return "stage-strip";
  return "equal";
}

/**
 * Return Tailwind responsive column classes and max-height constraint for an
 * equal balanced grid of 2..9 tiles.
 */
export function getEqualGridLayout(visibleCount) {
  const count = Math.max(1, Math.min(MAX_GRID_TILES_PER_PAGE, Number(visibleCount) || 1));

  if (count <= 2) {
    return {
      colsClass: "grid-cols-1 md:grid-cols-2 max-w-[1280px]",
      maxTileHeightClass: "max-h-[min(68vh,560px)]",
    };
  }
  if (count === 3) {
    return {
      colsClass: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1400px]",
      maxTileHeightClass: "max-h-[min(56vh,440px)]",
    };
  }
  if (count === 4) {
    return {
      colsClass: "grid-cols-1 sm:grid-cols-2 max-w-[1120px]",
      maxTileHeightClass: "max-h-[min(37vh,340px)]",
    };
  }
  if (count <= 6) {
    return {
      colsClass: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1380px]",
      maxTileHeightClass: "max-h-[min(36vh,320px)]",
    };
  }
  // 7–9 participants: crisp 3x3 on desktop, 2 cols on tablet, single column on narrow mobile
  return {
    colsClass: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1440px]",
    maxTileHeightClass: "max-h-[min(25vh,230px)]",
  };
}

/**
 * Paginate participants for large meetings (10+) so tiles stay legible.
 */
export function paginateParticipants(participants = [], page = 0, pageSize = MAX_GRID_TILES_PER_PAGE) {
  const safeSize = Math.max(1, Number(pageSize) || MAX_GRID_TILES_PER_PAGE);
  const totalPages = Math.max(1, Math.ceil(participants.length / safeSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, Number(page) || 0));
  const start = safePage * safeSize;
  return {
    items: participants.slice(start, start + safeSize),
    page: safePage,
    totalPages,
    hasPagination: totalPages > 1,
  };
}
