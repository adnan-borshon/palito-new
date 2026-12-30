// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Prevent Metro from crawling Next.js build output or backend artifacts in the monorepo
config.resolver.blockList = [
  ...(Array.isArray(config.resolver.blockList)
    ? config.resolver.blockList
    : config.resolver.blockList
      ? [config.resolver.blockList]
      : []),
  /frontend[\\/]web[\\/]\.next[\\/].*/,
  /backend[\\/]dist(-test)?[\\/].*/,
  /backend[\\/]\.firebase-local[\\/].*/,
  /backend[\\/]prisma[\\/].*/,
];

module.exports = config;
