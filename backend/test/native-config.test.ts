import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const configure=createRequire(import.meta.url)('../../../frontend/mobile/app.config.js') as (input:{config:Record<string,unknown>})=>Record<string,unknown>;
test('native auth defaults off; missing provider files and identifiers cannot produce an enabled build',()=>{
 const previous=process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;
 try{
  delete process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;
  const base={name:'Palito',plugins:['expo-router']};assert.equal(configure({config:base}),base);
  process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED='true';assert.throws(()=>configure({config:base}),/requires app identifiers/);
 }finally{if(previous===undefined)delete process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;else process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED=previous;}
});

test('native push builds require authentication and the selected Expo project ID', () => {
  const fixturePath = fileURLToPath(import.meta.url);
  const env = {
    EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED: 'false', EXPO_PUBLIC_PUSH_ENABLED: 'true',
    GOOGLE_SERVICES_JSON: fixturePath, GOOGLE_SERVICES_PLIST: fixturePath,
    PALITO_ANDROID_PACKAGE: 'test.palito.app', PALITO_IOS_BUNDLE: 'test.palito.app',
    EXPO_PUBLIC_PALITO_API_ORIGIN: 'https://test.palito.example', PALITO_EXPO_PROJECT_ID: '',
  };
  const keys = Object.keys(env);
  const previous = keys.map(key => [key, process.env[key]] as const);
  try {
    Object.assign(process.env, env);
    const config = { name: 'Palito' };
    assert.throws(() => configure({ config }), /requires native authentication/);
    process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = 'true';
    assert.throws(() => configure({ config }), /requires a valid Expo project ID/);
    const projectId = '50000000-0000-4000-8000-000000000023';
    process.env.PALITO_EXPO_PROJECT_ID = projectId;
    assert.deepEqual(configure({ config }).extra, { eas: { projectId } });
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
