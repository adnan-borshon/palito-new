// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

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
