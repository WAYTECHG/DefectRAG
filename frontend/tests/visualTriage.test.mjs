import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {canRunVisualTriage, formatVisualTriage, visualTriagePath} from '../src/visualTriage.mjs';

const require = createRequire(new URL('../package.json', import.meta.url));
const React = require('react');
const render = require('react-dom/server').renderToStaticMarkup;

test('visual triage helpers build endpoint path and format plain-language summaries', () => {
  assert.equal(visualTriagePath('abc123'), '/api/inspections/abc123/visual-triage');
  assert.equal(canRunVisualTriage({enabled: false, record: {id: 'abc'}}), false);
  assert.equal(canRunVisualTriage({enabled: true, record: null}), false);
  assert.equal(canRunVisualTriage({enabled: true, record: {id: 'abc'}}), true);

  const flagged = formatVisualTriage({
    defect_detected: true,
    defect_type: 'Chip around edge or corner',
    location: 'Top left.',
    used_reference: true,
    inference_ms: 1460,
  });
  assert.equal(flagged.headline, 'Possible defect spotted');
  assert.equal(flagged.tone, 'bad');
  assert.equal(flagged.timing, '1.5s');
  assert.equal(flagged.items.length, 2);
  assert.match(flagged.referenceNote, /closest normal reference photo/);

  const normal = formatVisualTriage({
    defect_detected: false,
    defect_type: '',
    location: '',
    used_reference: false,
    inference_ms: 900,
  });
  assert.equal(normal.headline, 'Looks normal on second check');
  assert.equal(normal.tone, 'ok');
  assert.equal(normal.items.length, 0);
  assert.match(normal.referenceNote, /inspection photo alone/);
});

test('VisualTriage hides when disabled and uses plain end-user wording when enabled', async () => {
  const out = await build({
    entryPoints: [fileURLToPath(new URL('../src/VisualTriage.jsx', import.meta.url))],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    external: ['react', 'lucide-react'],
  });
  const mod = {exports: {}};
  const fakeRequire = name => (name === 'lucide-react' ? {Eye: () => null, LoaderCircle: () => null} : require(name));
  new Function('require', 'module', 'exports', out.outputFiles[0].text)(fakeRequire, mod, mod.exports);
  const VisualTriage = mod.exports.default;

  const hidden = render(React.createElement(VisualTriage, {
    record: {id: 'a'.repeat(32)},
    api: async () => ({}),
    enabled: false,
  }));
  assert.equal(hidden, '');

  const visible = render(React.createElement(VisualTriage, {
    record: {id: 'a'.repeat(32)},
    api: async () => ({}),
    enabled: true,
  }));
  assert.match(visible, /Visual second check/);
  assert.match(visible, /Check photo details/);
  assert.doesNotMatch(visible, /Qwen|LoRA|VLM|VisA/i);
});
