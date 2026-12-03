const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("wasm");

const nativewind = withNativeWind(config, { input: "./global.css" });
const previousEnhance = nativewind.server.enhanceMiddleware.bind(nativewind.server);
nativewind.server.enhanceMiddleware = (middleware, metroServer) => {
  const next = previousEnhance(middleware, metroServer);
  return (req, res, done) => {
    res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    next(req, res, done);
  };
};

module.exports = nativewind;
