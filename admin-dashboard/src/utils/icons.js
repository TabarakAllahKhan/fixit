const PATHS = {
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7 7.5 6 7.5-6"/>',
  eye: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.7"/>',
  'eye-off':
    '<path d="m4.5 4.5 15 15"/><path d="M9.7 6.9A10.8 10.8 0 0 1 12 6.5c6 0 9.5 5.5 9.5 5.5a16 16 0 0 1-2.5 3"/><path d="M6.3 8.3A16 16 0 0 0 2.5 12S6 17.5 12 17.5c1 0 1.9-.15 2.7-.4"/><path d="M10.2 10.3a2.7 2.7 0 0 0 3.6 3.8"/>',
  alert:
    '<path d="M10.4 4.8 3.2 17a2 2 0 0 0 1.7 3h14.2a2 2 0 0 0 1.7-3L13.6 4.8a1.8 1.8 0 0 0-3.2 0Z"/><path d="M12 9.5v4.2"/><path d="M12 17h.01"/>',
  arrow: '<path d="M5 12h13"/><path d="m13 7 5 5-5 5"/>',
  shield: '<path d="M12 3.5 19 6v5.7c0 4.2-2.7 7.4-7 9-4.3-1.6-7-4.8-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><path d="M12 7.8h.01"/>',
  appliance:
    '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M5 8.5h14"/><circle cx="12" cy="14.2" r="3.2"/>',
  chat:
    '<path d="M6.8 4h10.4A2.8 2.8 0 0 1 20 6.8v7.4a2.8 2.8 0 0 1-2.8 2.8H12l-4 3.4V17H6.8A2.8 2.8 0 0 1 4 14.2V6.8A2.8 2.8 0 0 1 6.8 4z"/><path d="M8.4 10.5h.01M12 10.5h.01M15.6 10.5h.01" stroke-width="2.4"/>',
  history:
    '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v3.6h3.6"/><path d="M12 8v4.3l2.8 1.7"/>',
  user:
    '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c1.2-3.6 4-5.2 7-5.2s5.8 1.6 7 5.2"/>',
  chevron:
    '<path d="m9 5 7 7-7 7"/>',
  'chevron-left':
    '<path d="m15 5-7 7 7 7"/>',
  flag:
    '<path d="M6 21V4"/><path d="M6 4.5c4-2 7 2 12 0v9c-5 2-8-2-12 0"/>',
  copy:
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  search:
    '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  filter:
    '<path d="M4 6h16M7 12h10M10 18h4"/>',
  refresh:
    '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
  'shield-x':
    '<path d="M12 3.5 19 6v5.7c0 4.2-2.7 7.4-7 9-4.3-1.6-7-4.8-7-9V6z"/><path d="M12 8.5v4"/><path d="M12 15.6h.01"/>',
  thumb:
    '<path d="M7 10v10H4.5V10z"/><path d="M7 10.5 11 4c1.6 0 2.6 1.2 2.2 2.8L12.6 10H18a2 2 0 0 1 2 2.3l-1.1 6A2 2 0 0 1 16.9 20H7"/>',
  note:
    '<path d="M6 4h9l4 4v12H6z"/><path d="M14.5 4v4.5H19"/><path d="M9 13h6M9 16.5h4"/>',
  route:
    '<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8.2 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.8"/>',
  status:
    '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  signout:
    '<path d="M14 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h7"/><path d="M10.5 12H20M16.5 8l4 4-4 4"/>',
};

// Returns static markup only; never pass user data through it.
export function icon(name, size = 'sm') {
  return `<svg class="ico ${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
}

// Fills the `<i data-icon="name">` placeholders of a static HTML view.
export function renderIcons(root) {
  root.querySelectorAll('[data-icon]').forEach((node) => {
    node.outerHTML = icon(node.dataset.icon, node.dataset.size);
  });
}
