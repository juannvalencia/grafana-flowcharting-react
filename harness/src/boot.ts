const params = new URLSearchParams(window.location.search);
const theme = params.get('theme') === 'light' ? 'light' : 'dark';
document.body.className = `theme-${theme}`;
(window as any).grafanaBootData = {
  assets: { dark: '', light: '' },
  settings: {
    appSubUrl: '',
    buildInfo: { version: '13.2.4', commit: 'harness', env: 'production', edition: 'Open Source' },
    featureToggles: {},
    datasources: {},
    panels: {},
    theme2: undefined,
  },
  user: { theme, lightTheme: theme === 'light', timezone: 'utc', orgRole: 'Admin', isSignedIn: true, login: 'admin' },
  navTree: [],
};
export {};
