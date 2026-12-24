import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { prefersReducedMotion } from "../../../../lib/motion";

const THREAD_ITEM_SELECTOR = ".agents-thread-item[data-thread-id]";
const MOTION_FALLBACK_MS = 350;

type ThreadPosition = {
  rect: DOMRect;
  section: "project" | "working";
  listClassName: string;
};

function measureThreads(root: HTMLElement): Map<string, ThreadPosition> {
  const positions = new Map<string, ThreadPosition>();
  for (const element of root.querySelectorAll<HTMLElement>(
    THREAD_ITEM_SELECTOR,
  )) {
    const id = element.dataset.threadId;
    if (!id) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.width && !rect.height) continue;
    positions.set(id, {
      rect,
      section: element.closest(".agents-active-working")
        ? "working"
        : "project",
      listClassName: element.parentElement?.className ?? "agents-thread-list",
    });
  }
  return positions;
}

function createGhost(
  element: HTMLElement,
  before: ThreadPosition,
  after: ThreadPosition,
  dx: number,
  dy: number,
) {
  const list = document.createElement("ul");
  list.className = before.listClassName;
  list.setAttribute("aria-hidden", "true");
  list.setAttribute("inert", "");
  const ghost = element.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("data-thread-id");
  ghost.removeAttribute("id");
  ghost.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  ghost.setAttribute("aria-hidden", "true");
  ghost.classList.add("agents-thread-move-ghost");
  ghost.style.left = `${after.rect.left}px`;
  ghost.style.top = `${after.rect.top}px`;
  ghost.style.width = `${after.rect.width}px`;
  ghost.style.height = `${after.rect.height}px`;
  ghost.style.setProperty("--agents-thread-move-x", `${dx}px`);
  ghost.style.setProperty("--agents-thread-move-y", `${dy}px`);
  list.append(ghost);
  return { list, ghost };
}

export function useSidebarThreadMotion(
  rootRef: RefObject<HTMLElement | null>,
) {
  const positionsRef = useRef<Map<string, ThreadPosition>>(new Map());
  const cleanupsRef = useRef<Map<string, () => void>>(new Map());

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const next = measureThreads(root);
    const previous = positionsRef.current;
    positionsRef.current = next;

    if (prefersReducedMotion()) {
      for (const cleanup of cleanupsRef.current.values()) cleanup();
      cleanupsRef.current.clear();
      return;
    }

    for (const element of root.querySelectorAll<HTMLElement>(
      THREAD_ITEM_SELECTOR,
    )) {
      const id = element.dataset.threadId;
      if (!id) continue;
      const before = previous.get(id);
      const after = next.get(id);
      if (!before || !after) continue;
      const dx = before.rect.left - after.rect.left;
      const dy = before.rect.top - after.rect.top;
      const crossSection = before.section !== after.section;
      if (!crossSection && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;

      cleanupsRef.current.get(id)?.();

      if (crossSection) {
        const { list, ghost } = createGhost(element, before, after, dx, dy);
        const hiddenVisibility = element.style.visibility;
        element.style.visibility = "hidden";
        let finished = false;
        let timer = 0;
        const cleanup = () => {
          if (finished) return;
          finished = true;
          window.clearTimeout(timer);
          ghost.removeEventListener("animationend", handleEnd);
          list.remove();
          element.style.visibility = hiddenVisibility;
          if (cleanupsRef.current.get(id) === cleanup) {
            cleanupsRef.current.delete(id);
          }
        };
        const handleEnd = (event: AnimationEvent) => {
          if (event.target === ghost) cleanup();
        };
        ghost.addEventListener("animationend", handleEnd);
        timer = window.setTimeout(cleanup, MOTION_FALLBACK_MS);
        cleanupsRef.current.set(id, cleanup);
        document.body.append(list);
        continue;
      }

      let finished = false;
      let timer = 0;
      const cleanup = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        element.classList.remove("agents-thread-item-moving");
        element.style.removeProperty("--agents-thread-move-x");
        element.style.removeProperty("--agents-thread-move-y");
        element.removeEventListener("animationend", handleEnd);
        if (cleanupsRef.current.get(id) === cleanup) {
          cleanupsRef.current.delete(id);
        }
      };
      const handleEnd = (event: AnimationEvent) => {
        if (event.target === element) cleanup();
      };
      element.classList.remove("agents-thread-item-moving");
      void element.offsetWidth;
      element.style.setProperty("--agents-thread-move-x", `${dx}px`);
      element.style.setProperty("--agents-thread-move-y", `${dy}px`);
      element.classList.add("agents-thread-item-moving");
      element.addEventListener("animationend", handleEnd);
      timer = window.setTimeout(cleanup, MOTION_FALLBACK_MS);
      cleanupsRef.current.set(id, cleanup);
    }
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const cleanups = cleanupsRef.current;
    const syncPositions = () => {
      if (cleanups.size) return;
      positionsRef.current = measureThreads(root);
    };
    root.addEventListener("scroll", syncPositions, true);
    window.addEventListener("resize", syncPositions);
    return () => {
      root.removeEventListener("scroll", syncPositions, true);
      window.removeEventListener("resize", syncPositions);
      for (const cleanup of cleanups.values()) cleanup();
      cleanups.clear();
    };
  }, [rootRef]);
}
