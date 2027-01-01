// Line icons drawn to match the reference images. All inherit currentColor.
const svg = (body, { w = 24, h = 24, sw = 2, cls = '' } = {}) =>
  `<svg class="i ${cls}" viewBox="0 0 ${w} ${h}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const icon = {
  logo: `<svg class="logo" viewBox="0 0 50 28" aria-hidden="true"><g fill="var(--orange)" stroke="var(--orange)" stroke-width="2.4" stroke-linejoin="round"><path d="M1.4 1.4h9.4l9.6 25.2h-8.2z"/><path d="M48.6 1.4h-9.4l-9.6 25.2h8.2z"/><path d="M14 26.6h6.4L25 14.8l4.600 11.800H36L28 6.600h-6z"/></g><path d="M17.200 15.200 21.600 6.200l3.400 7.600-4.100 11.600z" fill="#d94f00" opacity=".55"/></svg>`,
  rss: svg('<path d="M4 4.200c8.800 0 15.800 7 15.800 15.800M4 11.200c4.900 0 8.800 3.900 8.800 8.800"/><circle cx="5.400" cy="18.600" r="2.500" fill="currentColor" stroke="none"/>', { sw: 3.2, cls: 'rss' }),
  layers: svg('<path d="M12 2.600 21 7.200l-9 4.600-9-4.600z"/><path d="m3 12 9 4.600 9-4.600M3 16.800l9 4.600 9-4.600"/>', { sw: 1.7 }),
  phone: svg('<rect x="5.500" y="2" width="13" height="20" rx="2.600"/><path d="M12 18.400h.01"/>', { sw: 1.7 }),
  box: svg('<path d="M3.500 7.800 12 3.200l8.500 4.600v8.600L12 20.800l-8.500-4.400z"/><path d="m3.700 7.900 8.300 4.300 8.300-4.300M12 12.200v8.400"/>', { sw: 1.7 }),
  search: svg('<circle cx="10.600" cy="10.600" r="7.800"/><path d="m16.400 16.400 5.200 5.200"/>'),
  filter: svg('<path d="M2.600 3.600h18.800l-7.200 8.800v8l-4.400-2v-6z"/>', { sw: 1.8 }),
  plus: svg('<path d="M12 3.500v17M3.500 12h17"/>', { sw: 2.1 }),
  dots: svg('<g fill="currentColor" stroke="none"><circle cx="3.600" cy="12" r="2.500"/><circle cx="12" cy="12" r="2.500"/><circle cx="20.400" cy="12" r="2.500"/></g>'),
  up: svg('<path d="m3 17 9-9 9 9"/>', { sw: 2.6 }),
  down: svg('<path d="m4 8.500 8 8 8-8"/>', { sw: 2.3 }),
  close: svg('<path d="m4 4 16 16M20 4 4 20"/>'),
  reply: svg('<path d="M8.600 3.600 2.800 9.400l5.800 5.800"/><path d="M3.200 9.400h10.300c5 0 7.700 3.200 7.700 8.200v1.800"/>', { sw: 2.1 }),
  enter: svg('<path d="M21 5v7.200H4"/><path d="m8.600 7.400-4.800 4.800 4.800 4.800"/>', { sw: 2.2 }),
  arrow: svg('<path d="M3 12h18M13.400 4.400 21 12l-7.600 7.600"/>', { sw: 2.7 }),
  chevrons: svg('<path d="m3.600 4.800 7.200 7.200-7.200 7.200M13.200 4.800l7.200 7.200-7.200 7.200"/>', { sw: 3.1 }),
  tag: svg('<path d="M3.100 13 11 4.700c.5-.5 1-.7 1.700-.7H19c1.200 0 2.100.9 2.100 2.100v6.100c0 .7-.2 1.200-.7 1.700l-7.700 7.400c-.9.800-2 .8-2.800 0l-6.800-5.600c-.9-.8-.9-1.900 0-2.700Z"/><path d="M17 8.300h.01"/>', { sw: 1.9 }),
  person: svg('<circle cx="12" cy="7.800" r="4.300"/><path d="M3.800 21c.5-4.500 3.800-6.800 8.200-6.800s7.700 2.300 8.200 6.800"/>', { sw: 1.9 }),
  check: svg('<path d="m4 12.600 5.200 5.200L20 6.600"/>', { sw: 2.4 }),
  list: svg('<path d="M8.400 5h13M8.400 12h13M8.400 19h13"/><path d="M2.800 5h.01M2.800 12h.01M2.800 19h.01"/>', { sw: 2.2 }),
  board: svg('<rect x="2.400" y="2.400" width="19.200" height="19.200" rx="2"/><path d="M9.600 2.600v18.800"/>', { sw: 2 }),
};

const statusIcon = {
  todo: svg('<circle cx="15" cy="15" r="13.400"/>', { w: 30, h: 30, sw: 2.1, cls: 'status' }),
  doing: `<svg class="i status" viewBox="0 0 30 30" fill="none" stroke="var(--orange)" stroke-width="4" aria-hidden="true"><circle cx="15" cy="15" r="13"/><path class="rest" d="M15 2A13 13 0 0 0 2.800 10.500"/></svg>`,
  done: svg('<circle cx="15" cy="15" r="13.400"/><path d="m9.400 15.400 3.900 3.900 7.400-8"/>', { w: 30, h: 30, sw: 2.1, cls: 'status' }),
};

// Three bars; the filled count is the priority level, 0 means none set.
const bars = level =>
  `<svg class="bars l${level}" viewBox="0 0 35 32" aria-hidden="true"><rect x="0" y="16" width="8.400" height="16" rx="4"/><rect x="13" y="8" width="8.400" height="24" rx="4"/><rect x="26" y="0" width="8.400" height="32" rx="4"/></svg>`;
