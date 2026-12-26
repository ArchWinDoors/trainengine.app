import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.trainengine.mobile",
  appName: "TrainEngine",
  webDir: "dist",
  backgroundColor: "#111112",
  server: {
    iosScheme: "https",
    androidScheme: "https",
    hostname: "app.trainengine.local",
  },
  ios: {
    contentInset: "never",
    preferredContentMode: "mobile",
    allowsLinkPreview: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: "css",
      style: "DARK",
      initialViewportFitValueHint: "cover",
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#111112",
      overlaysWebView: false,
    },
  },
};

export default config;
