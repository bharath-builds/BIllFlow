import { lazy, Suspense, useEffect, useState } from 'react';
import { PinLock } from './components/PinLock';
import { isUnlocked } from './state/pin';
import { AssistantSheet } from './components/AssistantSheet';
import { BillSavedOverlay } from './components/BillSavedOverlay';
import { MicButton } from './components/MicButton';
import { BottomNav, Sidebar } from './components/Nav';
import { ReceiptSheet } from './components/ReceiptSheet';
import { ReminderSheet } from './components/ReminderSheet';
import { Toast } from './components/Toast';
import { OfflineBanner } from './components/OfflineBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PasswordRecovery } from './components/PasswordRecovery';
import { Billing } from './screens/Billing';
import { Home } from './screens/Home';
import { Onboarding } from './screens/Onboarding';
import { useRoute, type Route } from './state/router';
import { toast, useStore } from './state/store';
import { useDevice, usesNaturalVoice } from './assistant/device';
import { warmAllNatural } from './voice/naturalVoice';

const Customers = lazy(() => import('./screens/Customers').then((m) => ({ default: m.Customers })));
const CustomerProfile = lazy(() => import('./screens/Customers').then((m) => ({ default: m.CustomerProfile })));
const CatalogueSetup = lazy(() => import('./screens/CatalogueSetup').then((m) => ({ default: m.CatalogueSetup })));
const ImportProducts = lazy(() => import('./screens/ImportProducts').then((m) => ({ default: m.ImportProducts })));
const Metrics = lazy(() => import('./screens/Metrics').then((m) => ({ default: m.Metrics })));
const Products = lazy(() => import('./screens/Products').then((m) => ({ default: m.Products })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));
const Transactions = lazy(() => import('./screens/Transactions').then((m) => ({ default: m.Transactions })));
// Developer-only; a separate chunk, so the shop's app never downloads it.
const DevVoices = lazy(() => import('./screens/DevVoices').then((m) => ({ default: m.DevVoices })));

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'billing':
      return <Billing />;
    case 'products':
      return <Products />;
    case 'import':
      return <ImportProducts />;
    case 'customers':
      return <Customers />;
    case 'customer':
      return <CustomerProfile id={route.id} />;
    case 'transactions':
      return <Transactions />;
    case 'settings':
      return <Settings />;
    case 'metrics':
      return <Metrics />;
    case 'dev-voices':
      return <DevVoices />;
    default:
      return <Home />;
  }
}

export function App() {
  const onboarded = useStore((s) => s.data.settings.onboarded);
  const lang = useStore((s) => s.data.settings.lang);
  const storageStatus = useStore((s) => s.storageStatus);
  const route = useRoute();
  const scope = useStore((s) => s.scope);
  const pinHash = useStore((s) => s.data.settings.pinHash);
  const [, setUnlockTick] = useState(0);

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en-IN' : lang;
  }, [lang]);

  const natural = useDevice().settings.tts;
  useEffect(() => {
    // Load the natural voices when the app opens (the shop's language first), so no reply is a cold start.
    if (natural.natural) void warmAllNatural(natural.url, lang, fetch, (l) => usesNaturalVoice(l, natural));
  }, [natural, lang]);

  useEffect(() => {
    if (storageStatus === 'recovered') toast('Saved data could not be read, so the sample shop was restored. A backup was kept.', 'error');
  }, [storageStatus]);

  useEffect(() => {
    // The plain link is sent to #/welcome in main.tsx. A new visitor at #/ lands there too, so browser Back returns to it after the demo.
    if (!onboarded && window.location.hash === '#/') window.history.replaceState(null, '', '#/welcome');
  }, [onboarded]);

  useEffect(() => {
    // Newer Chrome returns a Promise from scrollTo, so don't use it as the effect's return value.
    window.scrollTo?.(0, 0);
  }, [route.name]);

  // The landing page is public, so it shows before the PIN lock; "Back to shop" then asks for the PIN.
  if (!onboarded || route.name === 'welcome') {
    return (
      <>
        <Onboarding />
        <PasswordRecovery />
        <Toast />
      </>
    );
  }

  if (pinHash && !isUnlocked(scope)) {
    return <PinLock onUnlock={() => setUnlockTick((n) => n + 1)} />;
  }

  if (route.name === 'setup') {
    return (
      <>
        <Suspense fallback={null}>
          <CatalogueSetup />
        </Suspense>
        <Toast />
      </>
    );
  }

  // Home has its own large microphone and Billing has one in its payable bar.
  const showFab = route.name !== 'home' && route.name !== 'billing';

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <Sidebar route={route} />
      <main id="main" className="min-w-0 flex-1">
        <OfflineBanner />
        <ErrorBoundary scope="screen" resetKey={route.name + ('id' in route ? route.id : '')}>
          <Suspense fallback={null}>
            <Screen route={route} />
          </Suspense>
        </ErrorBoundary>
      </main>
      {showFab && (
        <div className="fixed right-5 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 md:hidden">
          <MicButton />
        </div>
      )}
      <BottomNav route={route} />
      <AssistantSheet />
      <ReminderSheet />
      <PasswordRecovery />
      <ReceiptSheet />
      <BillSavedOverlay />
      <Toast />
    </div>
  );
}
