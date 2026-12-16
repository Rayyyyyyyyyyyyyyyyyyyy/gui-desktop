// Pane resize: a splitter on each pane border. Dragging it or pressing an arrow key resizes the pane; the sizes are a global setting.
import type { App } from '../../public/core.ts';
import { clamp, MIN } from './ui/clamp.ts';

interface Splitter { key: string; pane: string; neighbor: string; axis: 'x' | 'y'; sign: 1 | -1; after: boolean; label: string }

// neighbor is the flex: 1 pane that gives or takes the room. sign is the size change for a +1px pointer move along axis.
const SPLITTERS: Splitter[] = [
  { key: 'commit', pane: '#commitPane', neighbor: '#diffPane', axis: 'x', sign: 1, after: true, label: 'Resize Commit pane' },
  { key: 'git', pane: '#gitPane', neighbor: '#top', axis: 'y', sign: -1, after: false, label: 'Resize Git pane' },
  { key: 'branchTree', pane: '#branchTree', neighbor: '#logPane', axis: 'x', sign: 1, after: true, label: 'Resize branch tree' },
  { key: 'details', pane: '#details', neighbor: '#logPane', axis: 'x', sign: -1, after: false, label: 'Resize Commit details' },
];
const SETTING = 'paneResize.sizes';
const STEP: Record<string, number> = { ArrowLeft: -10, ArrowRight: 10, ArrowUp: -10, ArrowDown: 10 };
const ALONG = { x: ['ArrowLeft', 'ArrowRight'], y: ['ArrowUp', 'ArrowDown'] };

export function install(app: App) {
  const sizes: Record<string, number> = {};
  const save = app.run(() => app.settings.set(SETTING, sizes));
  const el = (sel: string) => document.querySelector<HTMLElement>(sel)!;
  const dim = (s: Splitter) => (s.axis === 'x' ? 'width' : 'height');
  // Content size, which is what style.width and style.height set.
  const measure = (s: Splitter, sel: string) => parseFloat(getComputedStyle(el(sel))[dim(s)]);

  function apply(s: Splitter, splitter: HTMLElement, size: number) {
    sizes[s.key] = size;
    el(s.pane).style[dim(s)] = `${size}px`;
    splitter.setAttribute('aria-valuenow', String(Math.round(size)));
  }
  // Sizes at the start of a move, then the pointer or key delta along the axis.
  const resize = (s: Splitter, splitter: HTMLElement, start: number, neighborStart: number, delta: number) =>
    apply(s, splitter, clamp(start + s.sign * delta, MIN, start + neighborStart - MIN));

  function insert(s: Splitter, saved: unknown) {
    const splitter = document.createElement('div');
    splitter.className = 'pane-splitter';
    splitter.setAttribute('role', 'separator');
    splitter.setAttribute('aria-orientation', s.axis === 'x' ? 'vertical' : 'horizontal');
    splitter.setAttribute('aria-label', s.label);
    splitter.setAttribute('aria-valuemin', String(MIN));
    splitter.tabIndex = 0;
    el(s.pane).insertAdjacentElement(s.after ? 'afterend' : 'beforebegin', splitter);
    if (typeof saved === 'number' && Number.isFinite(saved) && saved >= MIN) apply(s, splitter, saved);
    else splitter.setAttribute('aria-valuenow', String(Math.round(measure(s, s.pane))));

    const at = (e: PointerEvent) => (s.axis === 'x' ? e.clientX : e.clientY);
    splitter.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const start = measure(s, s.pane), neighborStart = measure(s, s.neighbor), from = at(e);
      splitter.setPointerCapture(e.pointerId);
      splitter.classList.add('dragging');
      document.body.classList.add('pane-resizing');
      splitter.onpointermove = (m) => resize(s, splitter, start, neighborStart, at(m) - from);
      // Fires after pointerup and after pointercancel alike.
      splitter.onlostpointercapture = () => {
        splitter.onpointermove = splitter.onlostpointercapture = null;
        splitter.classList.remove('dragging');
        document.body.classList.remove('pane-resizing');
        save();
      };
    };
    splitter.onkeydown = (e) => {
      if (!ALONG[s.axis].includes(e.key)) return;
      e.preventDefault();
      resize(s, splitter, measure(s, s.pane), measure(s, s.neighbor), STEP[e.key]);
      save();
    };
  }

  // install must not touch the DOM; the first refresh runs right after it.
  let done = false;
  app.onRefresh(async () => {
    if (done) return;
    done = true;
    const saved = await app.settings.get<Record<string, unknown>>(SETTING);
    for (const s of SPLITTERS) insert(s, saved?.[s.key]);
  });
}
