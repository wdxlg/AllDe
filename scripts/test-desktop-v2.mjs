import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DESKTOP_TOOL_DEFINITIONS,
  DESKTOP_TOOL_NAMES,
  DESKTOP_READ_TOOL_NAMES,
  DESKTOP_ACT_TOOL_NAMES,
  isDesktopToolName,
  invokeDesktopTool,
  invokeDesktopRemote,
  shutdownDesktopControl
} from '../recovered/shared/desktop-control.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
process.env.ALLDE_WINCTL_EXE = path.join(root, 'vendor', 'allde-winctl', 'bin', 'allde-winctl.exe');

test('desktop v2 tool catalog & permissions split', () => {
  assert.deepEqual(DESKTOP_TOOL_NAMES, [
    'desktop_see', 'desktop_inspect', 'desktop_guide', 'desktop_prompt', 'desktop_wait',
    'desktop_act', 'desktop_uia', 'desktop_send_text', 'desktop_app'
  ]);
  assert.deepEqual(DESKTOP_READ_TOOL_NAMES, ['desktop_see', 'desktop_inspect', 'desktop_guide', 'desktop_prompt', 'desktop_wait']);
  assert.deepEqual(DESKTOP_ACT_TOOL_NAMES, ['desktop_act', 'desktop_uia', 'desktop_send_text', 'desktop_app']);
  for (const def of DESKTOP_TOOL_DEFINITIONS) {
    assert.ok(isDesktopToolName(def.name));
    assert.equal(def.inputSchema.type, 'object');
    assert.equal(def.inputSchema.additionalProperties, false);
  }
  assert.equal(isDesktopToolName('desktop_click'), false);
});

test('desktop v2 live winctl integration (see, inspect, guide, wait, act, remote)', { skip: process.platform !== 'win32' }, async () => {
  try {
    const st = await invokeDesktopTool('desktop_inspect', { view: 'status' });
    assert.equal(st.isError, undefined, st.text);
    assert.equal(st.structuredContent?.data?.version, '2.1.0');

    const wins = await invokeDesktopTool('desktop_inspect', { view: 'windows', include_minimized: false });
    assert.equal(wins.isError, undefined, wins.text);
    assert.ok(Array.isArray(wins.structuredContent?.data?.windows));

    const seeGrid = await invokeDesktopTool('desktop_see', { annotate: 'grid', max_width: 640, include_status: true });
    assert.equal(seeGrid.isError, undefined, seeGrid.text);
    assert.equal(seeGrid.content?.length, 2);
    assert.equal(seeGrid.content[1].type, 'image');
    assert.equal(seeGrid.content[1].mimeType, 'image/jpeg');
    assert.ok(seeGrid.content[1].data.length > 1000);
    assert.equal(seeGrid.structuredContent?.data?.image_base64, undefined, 'image_base64 must not bloat structuredContent');

    const seeControls = await invokeDesktopTool('desktop_see', { annotate: 'controls', max_width: 640, diff_from_last: true });
    assert.equal(seeControls.isError, undefined, seeControls.text);
    assert.equal(seeControls.content?.[1]?.type, 'image');
    assert.equal(typeof seeControls.structuredContent?.data?.changed_pct, 'number');

    const stable = await invokeDesktopTool('desktop_wait', { condition: 'screen_stable', stable_ms: 200, timeout: 4 });
    assert.equal(stable.isError, undefined, stable.text);

    const guideShow = await invokeDesktopTool('desktop_guide', {
      action: 'show',
      duration_ms: 500,
      items: [{ type: 'banner', title: 'Test', label: 'Skydive guide ok', color: 'blue' }]
    });
    assert.equal(guideShow.isError, undefined, guideShow.text);

    const guideClear = await invokeDesktopTool('desktop_guide', { action: 'clear' });
    assert.equal(guideClear.isError, undefined, guideClear.text);

    const actRes = await invokeDesktopTool('desktop_act', {
      steps: [{ op: 'sleep', ms: 50 }],
      after_see: 'clean',
      settle_ms: 0,
      max_width: 640
    });
    assert.equal(actRes.isError, undefined, actRes.text);
    assert.equal(actRes.structuredContent?.data?.completed, 1);
    assert.equal(actRes.content?.[1]?.type, 'image');

    const remStatus = await invokeDesktopRemote('desktop_status', {});
    assert.equal(remStatus.isError, undefined, remStatus.text);
    const remWins = await invokeDesktopRemote('desktop_windows', { include_minimized: true });
    assert.equal(remWins.isError, undefined, remWins.text);
  } finally {
    shutdownDesktopControl();
  }
});
