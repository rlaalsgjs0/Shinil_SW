// Fixed/sticky chrome can grow when text wraps or its font metrics change.
// Keep scroll clearance tied to the actual border box, not a guessed row height.
export function createLayoutMetrics(root, Observer = globalThis.ResizeObserver) {
 let nav, modal, header;
 const setHeight = (element, property, source) => {
  const value = `${Math.ceil(source?.getBoundingClientRect().height || 0)}px`;
  if (element.style.getPropertyValue(property) !== value) element.style.setProperty(property, value);
 };
 function measure() {
  setHeight(root, '--mobile-nav-height', nav);
  if (modal && header) setHeight(modal, '--modal-header-height', header);
 }
 const observer = Observer ? new Observer(measure) : null;
 return function sync(nextNav, nextModal) {
  // The app replaces its markup during render; never retain detached targets.
  observer?.disconnect();
  nav = nextNav;
  modal = nextModal;
  header = modal?.querySelector(':scope > header');
  measure();
  if (nav) observer?.observe(nav, {box:'border-box'});
  if (header) observer?.observe(header, {box:'border-box'});
 };
}
