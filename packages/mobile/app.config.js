const LOCATION_USAGE =
  "Midpoint uses your location to show how far away your saved spots are and to list nearby places first when you add one.";

export default {
  expo: {
    name: "Midpoint Meet",
    slug: "midpoint",
    scheme: "midpoint",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff",
    },
    ios: {
      supportsTablet: false,
      bundleIdentifier: "com.midpoint.ios",
      usesAppleSignIn: true,
      config: {
        googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
      },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSAppTransportSecurity: {
          NSAllowsArbitraryLoads: false,
          NSAllowsLocalNetworking: true,
        },
        CFBundleURLTypes: [
          {
            CFBundleURLSchemes: [
              process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME,
            ],
          },
        ],
      },
    },
    android: {
      package: "com.midpoint.app",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff",
      },
      edgeToEdgeEnabled: true,
      predictiveBackGestureEnabled: false,
      permissions: [
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
      ],
      config: {
        googleMaps: {
          apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
        },
      },
      intentFilters: [
        {
          action: "VIEW",
          category: ["DEFAULT", "BROWSABLE"],
          data: {
            scheme: "com.midpoint.app",
          },
        },
      ],
    },
    web: {
      favicon: "./assets/favicon.png",
    },
    plugins: [
      "@react-native-community/datetimepicker",
      "expo-secure-store",
      "expo-web-browser",
      "expo-apple-authentication",
      [
        "expo-location",
        {
          locationWhenInUsePermission: LOCATION_USAGE,
          // Location is only requested in the foreground, but expo-location links
          // the "always" APIs, so Apple expects these strings to be present too.
          locationAlwaysAndWhenInUsePermission: LOCATION_USAGE,
          locationAlwaysPermission: LOCATION_USAGE,
        },
      ],
      [
        "./plugins/with-adi-registration",
        { snippet: process.env.ADI_REGISTRATION_SNIPPET },
      ],
    ],
    extra: {
      eas: {
        projectId: "0c812406-04b3-4a25-9c76-6d0f4ebb5210",
      },
    },
  },
};
