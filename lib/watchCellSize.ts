/**
 * Calls `onSize` with a report cell's width and its row's settled height, now and on every later change.
 * The row writes `--block-height` after the charts mount, sometimes without resizing the card, so the row's style is
 * watched as well as the boxes. The row's height is used, so the answer never depends on what the cell draws.
 */
export function watchCellSize(anchor: HTMLElement, onSize: (width: number, height: number) => void): () => void {
  const card = () => anchor.closest<HTMLElement>('.report-chart');
  const read = () => {
    const el = card();
    if (!el) return;
    onSize(el.clientWidth, parseFloat(getComputedStyle(el).getPropertyValue('--block-height')) || el.clientHeight);
  };
  read();
  const resize = new ResizeObserver(read);
  resize.observe(anchor);
  const el = card();
  if (el) resize.observe(el);
  const row = anchor.closest<HTMLElement>('[style*="--block-height"]') ?? el?.parentElement?.parentElement;
  const style = new MutationObserver(read);
  if (row) style.observe(row, { attributes: true, attributeFilter: ['style'] });
  return () => {
    resize.disconnect();
    style.disconnect();
  };
}
