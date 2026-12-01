import type { Configuration } from 'webpack';
import CopyWebpackPlugin from 'copy-webpack-plugin';
import { merge } from 'webpack-merge';
import grafanaConfig, { type Env } from './.config/webpack/webpack.config';

// Extends the scaffolded config (see https://grafana.com/developers/plugin-tools/how-to-guides/extend-configurations)
// to ship the draw.io viewer, its stencils/shapes and the static files the panel loads at runtime.
const config = async (env: Env): Promise<Configuration> => {
  const baseConfig = await grafanaConfig(env);
  // Ship the third-party draw.io files unchanged: keep Terser away from the copied libs/ folder.
  let terserFound = false;
  for (const minimizer of baseConfig.optimization?.minimizer ?? []) {
    const options = (minimizer as any)?.options;
    if (options && minimizer?.constructor?.name === 'TerserPlugin') {
      options.exclude = /^libs\//;
      terserFound = true;
    }
  }
  if (env.production && !terserFound) {
    throw new Error('webpack.config.ts: TerserPlugin not found in .config; update the libs/ exclusion');
  }
  return merge(baseConfig, {
    plugins: [
      new CopyWebpackPlugin({
        patterns: [
          { from: 'libs/drawio/**/*', to: '.', noErrorOnMissing: false },
          { from: 'static/**/*', to: '.' },
          { from: 'img/**/*', to: '.' },
          { from: '../NOTICE', to: '.' },
          { from: '../THIRD_PARTY_LICENSES.txt', to: '.' },
        ],
      }),
    ],
  });
};

export default config;
