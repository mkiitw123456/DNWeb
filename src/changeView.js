import {flushSync} from "react-dom";

let latest = 0;
export async function changeView(update, preload) {
  const revision = ++latest;
  if (preload) {
    // Leave the current page interactive while the next bundle arrives.
    await Promise.race([preload().catch(() => {}), new Promise(resolve => setTimeout(resolve, 500))]);
  }
  if (revision !== latest) return;
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  document.startViewTransition(() => {
    if (revision === latest) flushSync(update);
  });
}
