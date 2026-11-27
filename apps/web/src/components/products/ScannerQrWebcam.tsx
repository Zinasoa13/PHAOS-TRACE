import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { produitsApi } from '../../services/produits.api';

export default function ScannerQrWebcam() {
  const id = useId().replace(/:/g, '');
  const navigate = useNavigate();
  const [message, setMessage] = useState('');

  useEffect(() => {
    const scanner = new Html5Qrcode(id);
    let traite = false;
    void scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, async (code) => {
      if (traite) return;
      traite = true;
      try {
        const produits = await produitsApi.rechercher(code.trim());
        if (produits[0]) navigate(`/products/${produits[0].id}`);
        else setMessage('Produit non trouvé');
      } catch (e) {
        setMessage((e as Error).message === 'Produit non trouvé' ? 'Produit non trouvé' : 'Impossible de vérifier ce code.');
        traite = false;
      }
    }, () => undefined).catch(() => setMessage('Accès à la webcam impossible. Vérifiez les autorisations du navigateur.'));
    return () => { void scanner.stop().catch(() => undefined).finally(() => scanner.clear()); };
  }, [id, navigate]);

  return <section><div id={id} className="w-full max-w-md overflow-hidden rounded-xl" />
    <p role="status" className="mt-2 text-sm">{message || 'Placez le QR code dans le cadre.'}</p></section>;
}
