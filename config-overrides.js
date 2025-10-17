module.exports = function override(config, env) {
  // Add fallbacks for node modules
  config.resolve.fallback = {
    ...config.resolve.fallback,
    "fs": false,
    "path": false,
    "crypto": false
  };

  // Add rule for .wasm files
  config.module.rules.push({
    test: /\.wasm$/,
    type: "asset/resource"
  });

  return config;
} 