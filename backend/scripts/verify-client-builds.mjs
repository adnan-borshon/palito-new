import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const native = process.argv[2] === '--native';
const directories = [];
if (native) {
  const bundles = resolve(root, 'frontend/mobile/.expo/verify-native/_expo/static/js');
  directories.push(resolve(bundles, 'android'), resolve(bundles, 'ios'));
} else {
  const web = resolve(root, 'frontend/web/.next');
  const routes = JSON.parse(await readFile(resolve(web, 'server/app-paths-manifest.json'), 'utf8'));

  for (const route of ['/page', '/login/page', '/identity/page', '/care/page', '/inbox/page']) {
    const workspaceRoute = `/(workspace)${route}`;
    assert.ok(
      Object.hasOwn(routes, route) || Object.hasOwn(routes, workspaceRoute),
      'Missing web route ' + route,
    );
  }
  for (const route of Object.keys(routes)) {
    assert.doesNotMatch(route, /(?:^|\/)(?:demo|pilot-demo|\(demo\)|\[role\])(?:\/|$)/);
  }
  directories.push(resolve(web, 'static'), resolve(web, 'server'), resolve(root, 'frontend/mobile/dist/_expo/static/js'));
}

const retiredCode = /palito\.demo\.v1|(?:^|[^\w])(?:createDemoRepository|DEMO_ACCOUNTS)(?:[^\w]|$)|Try the demo|Pilot preview|Loading financial sandbox|Open the financial sandbox|Native financial sandbox|requires a configured development build/;
for (const directory of directories) {
  const files = (await readdir(directory, { recursive: true })).filter(file => file.endsWith('.js'));
  assert.ok(files.length > 0, 'No JavaScript artifacts under ' + directory);
  for (const file of files) {
    const content = await readFile(resolve(directory, file), 'utf8');
    assert.ok(!retiredCode.test(content), 'Retired demo code detected in ' + resolve(directory, file));
  }
}
console.log(native
  ? 'Checked Android and iOS JavaScript bundles for retired demo code.'
  : 'Verified web routes and checked Next.js and Expo web bundles for retired demo code.');
