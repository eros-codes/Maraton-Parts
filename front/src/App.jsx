import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/layout/Layout';
import Home from './pages/Home';
import Products from './pages/Products';
import ProductDetail from './pages/ProductDetail';
import NotFound from './pages/NotFound';

// The pages people arrive on are in the first download; the rest - the
// account, the checkout, signing in - come when they are opened.
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const PaymentResult = lazy(() => import('./pages/PaymentResult'));
const FavoritesPage = lazy(() => import('./pages/FavoritesPage'));
const ReturnPolicy = lazy(() => import('./pages/info/ReturnPolicy'));
const Terms = lazy(() => import('./pages/info/Terms'));
const Privacy = lazy(() => import('./pages/info/Privacy'));
const Contact = lazy(() => import('./pages/info/Contact'));
const AccountLayout = lazy(() => import('./pages/account/AccountLayout'));
const Dashboard = lazy(() => import('./pages/account/Dashboard'));
const Orders = lazy(() => import('./pages/account/Orders'));
const OrderDetail = lazy(() => import('./pages/account/OrderDetail'));
const Addresses = lazy(() => import('./pages/account/Addresses'));
const WalletPage = lazy(() => import('./pages/account/WalletPage'));
const Returns = lazy(() => import('./pages/account/Returns'));
const Tickets = lazy(() => import('./pages/account/Tickets'));
const NewTicket = lazy(() => import('./pages/account/NewTicket'));
const TicketDetail = lazy(() => import('./pages/account/TicketDetail'));
const Favorites = lazy(() => import('./pages/account/Favorites'));
const ChangePassword = lazy(() => import('./pages/account/ChangePassword'));
const Partner = lazy(() => import('./pages/account/Partner'));

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="products" element={<Products />} />
        <Route path="product/:slug" element={<ProductDetail />} />
        <Route path="cart" element={<Cart />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="favorites" element={<FavoritesPage />} />
        <Route path="return-policy" element={<ReturnPolicy />} />
        <Route path="terms" element={<Terms />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="contact" element={<Contact />} />

        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="forgot-password" element={<ForgotPassword />} />

        {/* Where the API redirects after the payment gateway. */}
        <Route path="payment-success" element={<PaymentResult outcome="success" />} />
        <Route path="payment-failed" element={<PaymentResult outcome="failed" />} />
        <Route path="payment-refunded" element={<PaymentResult outcome="refunded" />} />
        <Route path="payment-pending" element={<PaymentResult outcome="pending" />} />

        <Route path="account" element={<AccountLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<OrderDetail />} />
          <Route path="returns" element={<Returns />} />
          <Route path="tickets" element={<Tickets />} />
          <Route path="tickets/new" element={<NewTicket />} />
          <Route path="tickets/:id" element={<TicketDetail />} />
          <Route path="addresses" element={<Addresses />} />
          <Route path="wallet" element={<WalletPage />} />
          <Route path="favorites" element={<Favorites />} />
          <Route path="password" element={<ChangePassword />} />
          <Route path="partner" element={<Partner />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
