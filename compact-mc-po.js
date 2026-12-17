// Run from the project root:  node compact-mc-po.js
const fs = require('fs');

const file = process.argv[2] || 'frontend/app/(MC-Pages)/mc-purchase-order/page.js';
const original = fs.readFileSync(file, 'utf8');
let s = original.replace(/\r\n/g, '\n');

// Replace every match; stop (and write nothing) if the text is not there.
function rep(find, to) {
  const next = typeof find === 'string' ? s.split(find).join(to) : s.replace(find, () => to);
  if (next === s) throw new Error('Not found (already compact?): ' + find);
  s = next;
}
const line = (name, value) => rep(new RegExp(`^const ${name} = .*$`, 'm'), `const ${name} = ${value};`);

/* ---- sizes ---- */
rep(/const inputCls =\n\s*'[^']*';/, `const inputCls =
  'w-full rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[11px] text-zinc-900 outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700/30 disabled:bg-zinc-50 disabled:text-zinc-500';`);
line('th', "'border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold leading-tight whitespace-nowrap text-zinc-700'");
line('td', "'border border-zinc-300 px-1.5 py-0 align-middle text-[11px] leading-5'");
line('cellInput', "'block h-5 w-full min-w-0 border border-transparent bg-transparent px-1 text-right text-[11px] tabular-nums outline-none focus:border-teal-700 focus:bg-teal-50 disabled:text-zinc-500'");
line('btnSecondary', '`rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 ${focus}`');
line('btnPrimary', '`rounded bg-teal-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-60 ${focus}`');
line('btnSmall', '`rounded border border-zinc-300 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 ${focus}`');
line('btnDanger', '`rounded border border-red-300 bg-white px-1.5 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 ${focus}`');

/* ---- one line per row: long text is cut off, hover to read it ---- */
rep(/const MatCells = [\s\S]*?(?=\/\* -+ PO search)/, `const MatCells = ({ row }) =>
  MAT_COLS.map((c) => (
    <td key={c.key} className={\`\${td} whitespace-nowrap \${c.num ? 'text-right' : ''}\`}>
      <div className="max-w-[150px] truncate" title={String(matValue(c, row))}>{matValue(c, row)}</div>
    </td>
  ));

`);
// "GMTS model" repeats "Model no" on bulk orders.
rep("  { key: 'gmtsModel', label: 'GMTS model' },\n", '');

/* ---- tables: fit the content, header stays on top while scrolling ---- */
for (const w of ['3500', '3000', '2700']) rep(`w-full min-w-[${w}px]`, 'w-max min-w-full border-collapse');
rep('w-full min-w-[1200px]', 'w-full min-w-[900px] border-collapse');
rep('overflow-auto rounded-md border border-zinc-300">', 'max-h-[70vh] overflow-auto border border-zinc-300">');
rep('${td} w-28', '${td} w-20');
rep('${td} w-32', '${td} w-20');
rep('${td} w-44', '${td} w-28');

/* ---- spacing around the tables ---- */
rep('text-2xl font-semibold', 'text-lg font-semibold');
rep('mb-4 flex flex-wrap', 'mb-2 flex flex-wrap');
rep('space-y-3 px-4 py-3', 'space-y-2 px-2 py-2');
rep('bg-zinc-50 px-4 py-3">', 'bg-zinc-50 p-1">');
rep('border-b border-zinc-200 px-4 py-3">', 'border-b border-zinc-200 px-2 py-1">');

fs.writeFileSync(file + '.bak', original);
fs.writeFileSync(file, s);
console.log('Compacted', file, '(backup: page.js.bak)');