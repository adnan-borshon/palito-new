const fs = require('node:fs');
module.exports = ({ config }) => {
  const push = process.env.EXPO_PUBLIC_PUSH_ENABLED === 'true';
  if (push && process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED !== 'true') throw new Error('Mobile push requires native authentication');
  if (process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED !== 'true') return config;
  const androidFile = process.env.GOOGLE_SERVICES_JSON;
  const iosFile = process.env.GOOGLE_SERVICES_PLIST;
  const androidPackage = process.env.PALITO_ANDROID_PACKAGE;
  const iosBundle = process.env.PALITO_IOS_BUNDLE;
  if (!androidPackage || !iosBundle || !androidFile || !iosFile || !fs.existsSync(androidFile) || !fs.existsSync(iosFile)) throw new Error('Native Firebase requires app identifiers and existing Android/iOS service files');
  if (!process.env.EXPO_PUBLIC_PALITO_API_ORIGIN?.startsWith('https://')) throw new Error('Native Firebase requires HTTPS API origin');
  const projectId = process.env.PALITO_EXPO_PROJECT_ID || config.extra?.eas?.projectId;
  if (push && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(projectId || '')) throw new Error('Mobile push requires a valid Expo project ID');
  return { ...config,
    ...(projectId ? { extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } } } : {}),
    android: { ...config.android, package: androidPackage, googleServicesFile: androidFile },
    ios: { ...config.ios, bundleIdentifier: iosBundle, googleServicesFile: iosFile },
    plugins: [
      ...(config.plugins || []).filter(p => !['@react-native-firebase/app','@react-native-firebase/auth','expo-build-properties'].includes(Array.isArray(p)?p[0]:p)),
      ['@react-native-firebase/app', { ios: { disableSPM: true } }],
      '@react-native-firebase/auth',
      ['expo-build-properties', { ios: { useFrameworks: 'static' } }],
      '@livekit/react-native-expo-plugin',
      ['@config-plugins/react-native-webrtc', {
        cameraPermission: 'Share your camera during a veterinary video consultation.',
        microphonePermission: 'Speak during a veterinary video consultation or when you choose voice assistance.',
      }],
    ],
  };
};
