export function pollWhileVisible(poll: () => void, interval: number): () => void {
  let intervalId: number | undefined;

  const stop = () => {
    window.clearInterval(intervalId);
    intervalId = undefined;
  };

  const start = () => {
    intervalId = window.setInterval(poll, interval);
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === "visible" && intervalId === undefined) {
      poll();
      start();
    } else if (document.visibilityState !== "visible") {
      stop();
    }
  };

  if (document.visibilityState === "visible") {
    start();
  }
  document.addEventListener("visibilitychange", onVisibilityChange);

  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    stop();
  };
}
