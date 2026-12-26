const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// pnpm keeps dependencies in a virtual store outside the app folder, so Metro
// needs to watch the workspace root and resolve modules from both locations.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Packages that must exist exactly once in the bundle. Several Expo packages import
// `react` without declaring it as a dependency, so pnpm gives them no link to it and
// Node-style lookup falls back to the copy pnpm hoists into node_modules/.pnpm/node_modules.
// That copy is whatever version other workspace apps use (React 19 for the Next.js apps),
// and two Reacts in one bundle crash the app ("Objects are not valid as a React child").
// Resolve these from this app's own dependencies no matter who imports them.
const SINGLETONS = ['react', 'react-dom', 'react-native', 'react-native-web'];
const appEntry = path.join(projectRoot, 'index.js');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // App-local images need the same registry as React Native under pnpm's isolated layout.
  if (moduleName === '@react-native/assets-registry/registry') {
    return context.resolveRequest({ ...context, originModulePath: require.resolve('react-native') }, moduleName, platform);
  }
  const singleton = SINGLETONS.some((name) => moduleName === name || moduleName.startsWith(`${name}/`));
  return context.resolveRequest(singleton ? { ...context, originModulePath: appEntry } : context, moduleName, platform);
};

module.exports = config;
