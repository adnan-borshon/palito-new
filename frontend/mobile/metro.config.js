// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(projectRoot);

// Only watch mobile and shared workspaces so Windows FallbackWatcher does not
// stall opening tens of thousands of fs.watch handles on hoisted node_modules,
// frontend/web, and backend.
config.watchFolders = [
  projectRoot,
  path.resolve(monorepoRoot, 'frontend/shared'),
];

// Keep hoisted monorepo node_modules resolvable
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Prevent Metro from bundling Next.js or backend build outputs in this monorepo
config.resolver.blockList = [
  ...(Array.isArray(config.resolver.blockList)
    ? config.resolver.blockList
    : config.resolver.blockList
      ? [config.resolver.blockList]
      : []),
  /frontend[\\/]web[\\/]\.next[\\/].*/,
  /backend[\\/]dist(-test)?[\\/].*/,
  /backend[\\/]\.firebase-local[\\/].*/,
];

module.exports = config;
