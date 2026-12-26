import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* Load the chat's real TS module under node --test (built-in type transform + the chat's '@/' alias). */
const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chatSrc = path.join(desktopDir, 'chat', 'src');

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
globalThis.window = {
  localStorage: globalThis.localStorage,
  addEventListener() {},
  removeEventListener() {},
  openfilmDesktop: { localAgents: {} },
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const base = path.join(chatSrc, specifier.slice(2));
      for (const cand of [base, base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return { url: pathToFileURL(cand).href, shortCircuit: true };
      }
    }
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      if (!fs.existsSync(base) || !fs.statSync(base).isFile()) {
        for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
          if (fs.existsSync(base + ext)) return { url: pathToFileURL(base + ext).href, shortCircuit: true };
        }
      }
    }
    return nextResolve(specifier);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && (url.endsWith('.ts') || url.endsWith('.tsx'))) {
      const file = fileURLToPath(url);
      return { format: 'module', source: stripTypeScriptTypes(fs.readFileSync(file, 'utf8'), { mode: 'transform' }), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const run = await import('../chat/src/lib/local-agent-run.ts');

/** What a tool printed, as the built-in agent sends it (ACP content blocks). */
const printed = (text) => [{ type: 'content', content: { type: 'text', text } }];

test('what a tool printed stays on its row, without the app\'s own note to the model', () => {
  const turn = run.createLocalAgentTurn('local:output-1', 'openfilm', 1);
  turn.apply({ sessionUpdate: 'tool_call', toolCallId: 'c1', status: 'in_progress', kind: 'execute', title: 'ls', rawInput: { command: 'ls' } });
  turn.apply({ sessionUpdate: 'tool_call_update', toolCallId: 'c1', content: printed('film.html') });
  assert.equal(turn.items.find((i) => i.id === 'act:c1')?.output, 'film.html', 'a command still running already shows what it printed');
  turn.apply({
    sessionUpdate: 'tool_call_update',
    toolCallId: 'c1',
    status: 'completed',
    content: printed('film.html\ncut.mp4\n\n<studio_note>You changed film.html</studio_note>'),
    rawOutput: 'film.html\ncut.mp4\n\n<studio_note>You changed film.html</studio_note>',
  });
  const row = turn.items.find((i) => i.id === 'act:c1');
  assert.equal(row?.act, 'command.run');
  assert.equal(row?.output, 'film.html\ncut.mp4');
  assert.equal(row?.pending, false);
});

test('a tool that printed a whole file keeps the start of it and says how much was left out', () => {
  const turn = run.createLocalAgentTurn('local:output-2', 'openfilm', 1);
  turn.apply({ sessionUpdate: 'tool_call', toolCallId: 'c1', status: 'in_progress', kind: 'read', title: 'Read film.html', rawInput: { path: 'film.html' } });
  turn.apply({ sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'completed', content: printed('x'.repeat(10_000)) });
  const output = turn.items.find((i) => i.id === 'act:c1')?.output ?? '';
  assert.ok(output.length <= 4_000, `kept ${output.length} characters`);
  assert.ok(output.startsWith('x'.repeat(100)), 'the start of what it printed is kept');
  assert.match(output, /…\(\+\d+\)$/);
});

test('a tool\'s command is kept on its row whole, not cut short', () => {
  const turn = run.createLocalAgentTurn('local:detail-1', 'claude', 1);
  const long = 'node scripts/render.mjs --project "a film with a long folder name" --from 0 --to 12 --out outputs/final-cut-with-a-very-long-name.mp4 && echo done';
  turn.apply({ sessionUpdate: 'tool_call', toolCallId: 'c1', status: 'in_progress', kind: 'execute', title: 'Terminal', rawInput: { command: long } });
  assert.equal(turn.items.find((i) => i.id === 'act:c1')?.detail, long);
  const multi = "cat > notes.txt <<'EOF'\nline one\nline two\nEOF";
  turn.apply({ sessionUpdate: 'tool_call', toolCallId: 'c2', status: 'in_progress', kind: 'execute', title: 'Terminal', rawInput: { command: ['/bin/zsh', '-lc', multi] } });
  assert.equal(turn.items.find((i) => i.id === 'act:c2')?.detail, multi, 'the wrapper comes off, the command stays whole');
});

test('a question\'s row shows the answer, not the tool\'s raw result', () => {
  const turn = run.createLocalAgentTurn('local:output-3', 'openfilm', 1);
  turn.apply({ sessionUpdate: 'tool_call', toolCallId: 'q1', status: 'in_progress', kind: 'other', title: 'Ask', rawInput: {} });
  turn.ask('req-1', 'q1', [{ id: 'q1', question: 'Which one?', header: null, options: [{ label: 'A' }], customId: null, multi: false }]);
  turn.apply({ sessionUpdate: 'tool_call_update', toolCallId: 'q1', status: 'completed', content: printed('A') });
  const row = turn.items.find((i) => i.id === 'act:q1');
  assert.ok(row?.ask, 'the question stays on its row');
  assert.equal(row?.output, undefined);
});

test('our own tools\' results are already projected: their rows keep no raw output', () => {
  const turn = run.createLocalAgentTurn('local:output-4', 'claude', 1);
  turn.apply({ sessionUpdate: 'tool_call', toolCallId: 'm1', status: 'in_progress', kind: 'execute', title: 'mcp__openfilm__check', rawInput: {} });
  turn.apply({ sessionUpdate: 'tool_call_update', toolCallId: 'm1', status: 'completed', content: printed('{"ok":true}') });
  const row = turn.items.find((i) => i.id === 'act:m1');
  assert.equal(row?.act, 'film.check');
  assert.equal(row?.output, undefined);
});
