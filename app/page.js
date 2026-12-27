import CustomerHomepage from "./components/CustomerHomepage";

export const dynamic = "force-dynamic";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return <CustomerHomepage slug="gibun" />;
}
