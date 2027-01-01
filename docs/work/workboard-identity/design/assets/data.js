// Sample data. Everything lives in memory: a reload restores this file.
const PEOPLE = {
  you: 'You', maya: 'Maya Chen', eli: 'Eli Park', omar: 'Omar Haddad', june: 'June Sato',
  nora: 'Nora Lind', theo: 'Theo Tran', sam: 'Sam Rossi',
};
const STATUS = { todo: 'To do', doing: 'In progress', done: 'Done' };
const PRIORITY = { 3: 'High', 2: 'Medium', 1: 'Low', 0: 'No priority' };
const LABELS = ['Content', 'Data', 'Design', 'Ops', 'Reliability', 'UX'];

const issue = (n, title, status, priority, who, label, desc = '', comments = []) =>
  ({ n, title, status, priority, who, label, desc, comments });

const PROJECTS = [
  { id: 'feed', key: 'FR', name: 'Feed reader', icon: 'rss', next: 47, sel: 42, draft: null, issues: [
    issue(40, 'Save scroll position', 'done', 2, 'omar', 'UX', 'Return to the same paragraph when an article is reopened.'),
    issue(41, 'Retry failed feeds', 'done', 2, 'june', 'Reliability', 'Try a failed feed three times before marking it as broken.'),
    issue(42, 'Refresh the reading view', 'doing', 3, 'maya', 'Design', 'Give long articles a calmer layout with adjustable margins.',
      [{ who: 'eli', text: 'The new spacing feels much easier to read.' }]),
    issue(43, 'Import OPML files', 'todo', 2, 'nora', 'Ops', 'Bring subscriptions over from another reader in one step.'),
    issue(44, 'Fix duplicate articles', 'todo', 2, 'theo', 'Data', 'Some feeds change an article’s ID on every edit, so it shows up twice.',
      [{ who: 'june', text: 'Matching on the canonical link catches most of them.' }]),
    issue(45, 'Add keyboard shortcuts', 'todo', 3, 'sam', 'UX', 'Cover next, previous, save and open original.'),
    issue(46, 'Sync read history', 'doing', 2, 'june', 'Data', 'Keep read state the same on every device.'),
  ] },
  { id: 'studio', key: 'SS', name: 'Studio site', icon: 'layers', next: 15, sel: null, draft: null, issues: [
    issue(11, 'Compress portfolio images', 'done', 1, 'omar', 'Ops', 'Serve smaller images to phones.'),
    issue(12, 'Keep captions, pull quotes and full-bleed images aligned when a case study headline runs to three lines on a narrow screen', 'doing', 3, 'maya', 'Design',
      'The template was drawn for short headlines. Longer ones push the first image below the caption that describes it.',
      [{ who: 'nora', text: 'The Harbour House page shows it best: the quote lands between the image and its credit.' }]),
    issue(13, 'Write the about page', 'todo', 2, 'nora', 'Content'),
    issue(14, 'Check contact form delivery', 'todo', 0, null, null, 'Two messages went missing last week.'),
  ] },
  { id: 'mobile', key: 'MA', name: 'Mobile app', icon: 'phone', next: 1, sel: null, draft: null, issues: [] },
];
