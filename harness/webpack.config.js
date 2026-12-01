// Test harness bundle (NOT part of the plugin): real @grafana/* 13.2.4 + @grafana/scenes 8.13.5
// It loads the BUILT plugin (dist/module.js) through an AMD loader, like Grafana does.
const path = require('path');
const root = path.resolve(__dirname, '..');
module.exports = {
  mode: 'development',
  devtool: 'cheap-module-source-map',
  entry: path.resolve(__dirname, 'src/index.tsx'),
  output: { path: path.resolve(__dirname, 'www'), filename: 'harness.js', publicPath: '/' },
  resolve: {
    extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs'],
    modules: [path.join(root, 'node_modules')],
    fallback: { fs: false, path: false },
    alias: { 'slate-react-placeholder': false },
  },
  module: {
    rules: [
      { test: /\.m?js$/, resolve: { fullySpecified: false } },
      {
        test: /\.[tj]sx?$/,
        exclude: /node_modules/,
        use: { loader: 'swc-loader', options: { jsc: { parser: { syntax: 'typescript', tsx: true }, transform: { react: { runtime: 'automatic' } }, target: 'es2020' } } },
      },
      { test: /\.css$/, use: ['style-loader', 'css-loader'] },
      { test: /\.(png|svg|woff2?|ttf|eot)$/, type: 'asset/resource' },
    ],
  },
  performance: { hints: false },
  stats: 'errors-warnings',
};
