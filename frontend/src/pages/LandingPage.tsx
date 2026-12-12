import { useState } from 'react';
import LandingNav from '../components/landing/LandingNav';
import LandingHero from '../components/landing/LandingHero';
import LandingStatement from '../components/landing/LandingStatement';
import LandingFeatures from '../components/landing/LandingFeatures';
import LandingCoaches from '../components/landing/LandingCoaches';
import LandingFooter from '../components/landing/LandingFooter';
import { isAndroidApp } from '../lib/android/app';
import '../components/landing/landing.css';

// The entry for signed-out visitors everywhere (website, installed app and the Google Play app): what
// the app does, a playable demo and the real app in a phone. Signing in opens on top of it (/login).
// Inside the Google Play app the coaches' section goes: it shows the plans' prices.
export default function LandingPage() {
  const [androidApp] = useState(isAndroidApp);
  return (
    <div className="landing fam">
      <LandingNav showCoaches={!androidApp} />
      <main>
        <LandingHero />
        <LandingStatement />
        <LandingFeatures />
        {!androidApp && <LandingCoaches />}
      </main>
      <LandingFooter />
    </div>
  );
}
