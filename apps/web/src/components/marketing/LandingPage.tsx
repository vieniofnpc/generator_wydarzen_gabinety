'use client';

import { Demo } from './Demo';
import { FAQ } from './FAQ';
import { Features } from './Features';
import { FinalCTA } from './FinalCTA';
import { Footer } from './Footer';
import { Hero } from './Hero';
import { Pricing } from './Pricing';
import { Problem } from './Problem';
import { SocialProof } from './SocialProof';
import { Solution } from './Solution';

export function LandingPage() {
  return (
    <>
      <Hero />
      <Problem />
      <Solution />
      <Features />
      <Demo />
      <SocialProof />
      <Pricing />
      <FAQ />
      <FinalCTA />
      <Footer />
    </>
  );
}
