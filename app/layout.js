import "./globals.css";
import "./compact-ui.css";
import ReferralClaim from "./components/ReferralClaim";
import PhotoTheme from "./components/ui/PhotoTheme";
import AnnouncementBar from "./components/AnnouncementBar";
import AppRoleSwitch from "./components/AppRoleSwitch";

export const metadata = {
  title: "기분좋은공간 AI 견적",
  description: "인테리어필름 AI 견적 시스템",
  applicationName: "필름장이",
  manifest: "/manifest.json",

  appleWebApp: {
    capable: true,
    title: "필름장이",
    statusBarStyle: "default",
  },

  verification: {
    google: "여기에_구글_인증값",
    other: {
      "naver-site-verification": "c78d91d28668aba9f46861f4c71710e8ab4ea746",
    },
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#182620",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>
        <PhotoTheme>
          <AnnouncementBar />
          <AppRoleSwitch />
          <ReferralClaim />
          {children}
        </PhotoTheme>
      </body>
    </html>
  );
}

