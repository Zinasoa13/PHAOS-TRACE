import { Link } from 'react-router-dom';
import TopBar from '../components/layout/TopBar';
import Sidebar from '../components/layout/Sidebar';
import Footer from '../components/layout/Footer';
import RechercheProduitDebounce from '../components/products/RechercheProduitDebounce';
import ScannerQrWebcam from '../components/products/ScannerQrWebcam';

export default function RechercheProduitPage() {
  return <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}><TopBar admin tag="· PHAOS — Produits et traçabilité" /><div className="shell"><Sidebar /><main className="main"><div className="container">
    <header className="page-heading"><div><h1>Produits / traçabilité</h1><p className="sub">Retrouvez un équipement par numéro de série, code QR, lot ou modèle, puis consultez son parcours.</p></div><Link to="/admin" className="btn">Administration</Link></header>
    <section className="card product-search-card"><h2>Recherche produit</h2><RechercheProduitDebounce /></section>
    <section className="card product-search-card"><h2>Scanner un QR code</h2><p className="sub">Autorisez l’accès à la caméra pour ouvrir directement la fiche de l’équipement reconnu.</p><ScannerQrWebcam /></section>
  </div></main></div><Footer /></div>;
}
