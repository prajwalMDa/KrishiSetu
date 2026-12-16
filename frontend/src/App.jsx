import React from 'react';
import { BrowserRouter, Routes, Route, Outlet } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { SiteHeader, SiteFooter } from './components/Layout';
import { KrishiChatbot } from './components/KrishiChatbot';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { HomePage } from './pages/HomePage';
import { MarketAnalyticsPage } from './pages/MarketAnalyticsPage';
import { BuyMarketplacePage } from './pages/BuyMarketplacePage';
import { FarmerPortalPage } from './pages/FarmerPortalPage';
import { CartCheckoutPage } from './pages/CartCheckoutPage';
import { OrdersPage } from './pages/OrdersPage';
import { AuthPage, AboutPage } from './pages/AuxiliaryPages';
import { PrivacyPolicyPage, TermsPage } from './pages/LegalPages';
import { NotFoundPage } from './pages/NotFoundPage';

const MainLayout = () => (
  <div className="d-flex flex-column min-vh-100">
    <SiteHeader />
    <main className="flex-grow-1">
      <Outlet />
    </main>
    <SiteFooter />
    <KrishiChatbot />
    <CookieConsentBanner />
  </div>
);

export const App = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/market-prices" element={<MarketAnalyticsPage />} />
            <Route path="/buy" element={<BuyMarketplacePage />} />
            <Route path="/sell" element={<FarmerPortalPage />} />
            <Route path="/sell/products/new" element={<FarmerPortalPage />} />
            <Route path="/cart" element={<CartCheckoutPage />} />
            <Route path="/checkout" element={<CartCheckoutPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/signup" element={<AuthPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
