import "./globals.css";
import "./compact-ui.css";
import ReferralClaim from "./components/ReferralClaim";
import PhotoTheme from "./components/ui/PhotoTheme";
import AnnouncementBar from "./components/AnnouncementBar";
import AppRoleSwitch from "./components/AppRoleSwitch";

export const metadata = {
  metadataBase: new URL("https://interior-film-ai.vercel.app"),
  title: {
    default: "인천 인테리어필름 기분좋은공간 | 싱크대·가구 필름 시공",
    template: "%s | 기분좋은공간 인테리어필름",
  },
  description:
    "인천 인테리어필름 시공 전문 기분좋은공간입니다. 싱크대, 가구, 문, 샷시 필름 리폼 전후 사례와 AI 사진 견적을 확인하세요.",
  keywords: ["인천 인테리어필름", "싱크대 필름", "싱크대 리폼", "가구 리폼", "문 필름", "기분좋은공간"],
  applicationName: "필름장이",
  manifest: "/manifest.json",
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "기분좋은공간 인테리어필름",
    title: "인천 인테리어필름 기분좋은공간 | 싱크대·가구 필름 시공",
    description:
      "교체 없이 새것처럼. 싱크대·가구·문 필름 시공 전후 사례와 AI 사진 견적을 확인하세요.",
    images: [{ url: "/images/landing/filbanjang-hero.webp", alt: "기분좋은공간 인테리어필름 시공" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "인천 인테리어필름 기분좋은공간",
    description: "싱크대·가구·문 필름 시공 전후 사례와 AI 사진 견적",
    images: ["/images/landing/filbanjang-hero.webp"],
  },

  appleWebApp: {
    capable: true,
    title: "필름장이",
    statusBarStyle: "default",
  },

  verification: {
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

